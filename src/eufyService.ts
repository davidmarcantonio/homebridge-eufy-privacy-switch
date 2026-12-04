// The only file that talks to eufy-security-client, so the library can be
// swapped (it is deprecated on npm) without touching the HomeKit side.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import eufy from 'eufy-security-client';
import type { CommandResult, Device, EufySecurity as EufySecurityType, Station } from 'eufy-security-client';

const { EufySecurity, PropertyName, P2PConnectionType } = eufy;

export interface Camera {
  serial: string;
  stationSerial: string;
  name: string;
  model: string;
  firmware: string;
}

export type LoginStatus = 'connecting' | 'ok' | 'needs-code' | 'needs-captcha' | 'error';

export interface ServiceLog {
  info(msg: string): void;
  warn(msg: string): void;
  error(msg: string): void;
  debug(msg: string): void;
}

export interface ServiceOptions {
  username: string;
  password: string;
  country: string;
  verificationCode?: string;
  captchaCode?: string;
  storageDir: string;
  confirmTimeoutMs: number;
}

interface LoginState {
  usedVerificationCode?: string;
  pendingCaptchaId?: string;
  usedCaptchaCode?: string;
}

const WATCHDOG_MS = 60_000;

export class EufyService {
  private client?: EufySecurityType;
  private watchdog?: NodeJS.Timeout;
  private stopped = false;
  private askedForCode = false;
  private readonly stations = new Set<string>();
  private readonly failures = new Map<string, { count: number; retryAt: number }>();
  private readonly statePath: string;
  private state: LoginState = {};

  onCameraFound: (camera: Camera) => void = () => {};
  onCameraRemoved: (serial: string) => void = () => {};
  onEnabledChanged: (serial: string, enabled: boolean) => void = () => {};
  /** Where the eufy login stands, for the settings screen's setup guide. */
  onLoginStatus: (status: LoginStatus) => void = () => {};

  constructor(private readonly log: ServiceLog, private readonly opts: ServiceOptions) {
    mkdirSync(opts.storageDir, { recursive: true });
    this.statePath = join(opts.storageDir, 'login-state.json');
    if (existsSync(this.statePath)) {
      try { this.state = JSON.parse(readFileSync(this.statePath, 'utf8')); } catch { this.state = {}; }
    }
  }

  async start(): Promise<void> {
    const client = await EufySecurity.initialize({
      username: this.opts.username,
      password: this.opts.password,
      country: this.opts.country,
      language: 'en',
      trustedDeviceName: 'Homebridge',
      // Holds the login token and this install's trusted-device identity, so
      // eufy only asks for a verification code the first time.
      persistentDir: this.opts.storageDir,
      p2pConnectionSetup: P2PConnectionType.QUICKEST,
      pollingIntervalMinutes: 10,
      eventDurationSeconds: 10,
    });
    this.client = client;

    client.on('connect', () => { this.askedForCode = false; this.onLoginStatus('ok'); this.log.info('Logged in to eufy.'); });
    client.on('close', () => { if (!this.stopped) this.log.warn('eufy cloud connection closed; will reconnect.'); });
    client.on('connection error', (e: Error) => { this.onLoginStatus('error'); this.log.warn(`eufy cloud connection error: ${e.message}`); });
    client.on('tfa request', () => void this.handleVerificationRequest());
    client.on('captcha request', (id: string, image: string) => this.handleCaptchaRequest(id, image));

    client.on('station connect', (s: Station) => { this.failures.delete(s.getSerial()); this.log.info(`Connected to ${s.getName()} (${s.getSerial()}).`); });
    client.on('station close', (s: Station) => this.stopped || this.log.debug(`Connection to ${s.getName()} closed; the watchdog will reopen it.`));
    client.on('station connection error', (s: Station, e: Error) => this.noteFailure(s, e));

    client.on('device added', (d: Device) => this.handleDevice(d));
    client.on('device removed', (d: Device) => { this.onCameraRemoved(d.getSerial()); });
    client.on('device property changed', (d: Device, name: string, value: unknown) => {
      if (name === PropertyName.DeviceEnabled && typeof value === 'boolean') this.onEnabledChanged(d.getSerial(), value);
    });

    this.onLoginStatus('connecting');
    await this.firstConnect();
    this.watchdog = setInterval(() => void this.keepAlive(), WATCHDOG_MS);
  }

  stop(): void {
    this.stopped = true;
    if (this.watchdog) clearInterval(this.watchdog);
    try { this.client?.close(); } catch { /* shutting down */ }
  }

  /** Keep this camera's connection open. Cameras without a switch are left alone (they may be asleep or elsewhere). */
  watch(stationSerial: string): void {
    this.stations.add(stationSerial);
  }

  /** Last state the camera reported, or undefined when unknown. */
  async isEnabled(serial: string): Promise<boolean | undefined> {
    if (!this.client) return undefined;
    try {
      const value = (await this.client.getDevice(serial)).getPropertyValue(PropertyName.DeviceEnabled);
      return typeof value === 'boolean' ? value : undefined;
    } catch {
      return undefined;
    }
  }

  /** Sends on/off and resolves only once the camera itself reports the new state. */
  async setEnabled(serial: string, enabled: boolean): Promise<void> {
    const client = this.client;
    if (!client || !client.isConnected()) throw new Error('not logged in to eufy');
    const device = await client.getDevice(serial);
    // Always send, even if the cached state already matches: the cache can lag
    // behind a change made in the eufy app, and a no-op command is harmless.
    const stationSerial = device.getStationSerial();
    await this.ensureStation(stationSerial);

    const confirmed = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { cleanup(); reject(new Error('camera did not confirm in time')); }, this.opts.confirmTimeoutMs);
      const listener = (d: Device, name: string, value: unknown): void => {
        if (d.getSerial() === serial && name === PropertyName.DeviceEnabled && value === enabled) { cleanup(); resolve(); }
      };
      // The camera also acknowledges the command itself; that is the only
      // confirmation when the state did not actually change.
      const resultListener = (st: Station, result: CommandResult): void => {
        const prop = result.customData?.property;
        if (st.getSerial() !== stationSerial || prop?.name !== PropertyName.DeviceEnabled || prop.value !== enabled) return;
        cleanup();
        if (result.return_code === 0) resolve(); else reject(new Error(`camera rejected the command (code ${result.return_code})`));
      };
      const cleanup = (): void => {
        clearTimeout(timer);
        client.off('device property changed', listener);
        client.off('station command result', resultListener);
      };
      client.on('device property changed', listener);
      client.on('station command result', resultListener);
    });
    confirmed.catch(() => { /* handled by the awaiting caller below */ });
    await client.setDeviceProperty(serial, PropertyName.DeviceEnabled, enabled);
    await confirmed;
  }

  private async firstConnect(): Promise<void> {
    const client = this.client!;
    const { captchaCode } = this.opts;
    // A captcha answer from the settings only makes sense for the captcha saved on the previous start.
    if (captchaCode && this.state.pendingCaptchaId && captchaCode !== this.state.usedCaptchaCode) {
      const captchaId = this.state.pendingCaptchaId;
      this.saveState({ ...this.state, pendingCaptchaId: undefined, usedCaptchaCode: captchaCode });
      await client.connect({ captcha: { captchaId, captchaCode }, force: false });
      return;
    }
    await client.connect();
  }

  private async handleVerificationRequest(): Promise<void> {
    const code = this.opts.verificationCode?.trim();
    if (this.askedForCode) return; // the library can raise this twice for one login
    this.askedForCode = true;
    if (code && code !== this.state.usedVerificationCode) {
      this.saveState({ ...this.state, usedVerificationCode: code });
      this.log.info('Submitting the verification code from the plugin settings.');
      try { await this.client!.connect({ verifyCode: code, force: false }); } catch (e) { this.log.error(`Verification failed: ${(e as Error).message}`); }
      return;
    }
    this.onLoginStatus('needs-code');
    this.log.warn('eufy emailed a verification code. Enter it in the plugin settings under "Verification code" and restart the plugin. This is only needed once.');
  }

  private handleCaptchaRequest(id: string, image: string): void {
    const file = join(this.opts.storageDir, 'captcha.png');
    try {
      writeFileSync(file, Buffer.from(image.includes(',') ? image.split(',')[1] : image, 'base64'));
    } catch (e) {
      this.log.error(`Could not save the captcha image: ${(e as Error).message}`);
    }
    this.saveState({ ...this.state, pendingCaptchaId: id });
    this.onLoginStatus('needs-captcha');
    this.log.warn(`eufy asked for a captcha. Open ${file}, type its characters into the plugin settings under "Captcha text" and restart the plugin.`);
  }

  private handleDevice(d: Device): void {
    if (!d.hasProperty(PropertyName.DeviceEnabled)) {
      this.log.debug(`${d.getName()} (${d.getSerial()}) has no on/off property; skipping.`);
      return;
    }
    this.onCameraFound({
      serial: d.getSerial(),
      stationSerial: d.getStationSerial(),
      name: d.getName(),
      model: d.getModel(),
      firmware: d.getSoftwareVersion(),
    });
    const value = d.getPropertyValue(PropertyName.DeviceEnabled);
    if (typeof value === 'boolean') this.onEnabledChanged(d.getSerial(), value);
  }

  /** Keeps the cloud login and each camera's P2P session open so a switch flip is immediate. */
  private async keepAlive(): Promise<void> {
    const client = this.client;
    if (!client || this.stopped) return;
    try {
      if (!client.isConnected()) {
        if (this.askedForCode) return; // waiting on the user; retrying would only trigger more emails
        this.log.debug('Not logged in to eufy; reconnecting.');
        await client.connect();
        return;
      }
      for (const sn of this.stations) {
        if (!(await client.isStationConnected(sn))) {
          if ((this.failures.get(sn)?.retryAt ?? 0) > Date.now()) continue; // backing off
          this.log.debug(`Reopening connection to ${sn}.`);
          await client.connectToStation(sn);
        }
      }
    } catch (e) {
      this.log.debug(`Keep-alive check failed: ${(e as Error).message}`);
    }
  }

  /** Cameras that cannot be reached (asleep on battery, offline) are retried less and less often, up to hourly. */
  private noteFailure(s: Station, e: Error): void {
    const count = (this.failures.get(s.getSerial())?.count ?? 0) + 1;
    const waitMs = Math.min(WATCHDOG_MS * 2 ** count, 60 * 60_000);
    this.failures.set(s.getSerial(), { count, retryAt: Date.now() + waitMs });
    if (!this.stations.has(s.getSerial())) { this.log.debug(`Cannot reach ${s.getName()} (${s.getSerial()}); it has no switch, so it will not be retried.`); return; }
    if (count === 1) this.log.warn(`Cannot reach ${s.getName()} (${s.getSerial()}): ${e.message}. Will keep retrying with a growing delay; its switch will not work until it connects.`);
    else this.log.debug(`Still cannot reach ${s.getSerial()} (attempt ${count}); next try in ${Math.round(waitMs / 60000)} min.`);
  }

  private async ensureStation(stationSerial: string): Promise<void> {
    const client = this.client!;
    if (await client.isStationConnected(stationSerial)) return;
    await client.connectToStation(stationSerial);
    for (let i = 0; i < 20; i++) {
      if (await client.isStationConnected(stationSerial)) return;
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error('could not reach the camera');
  }

  private saveState(state: LoginState): void {
    this.state = state;
    try { writeFileSync(this.statePath, JSON.stringify(state), { mode: 0o600 }); } catch { /* non-fatal */ }
  }
}
