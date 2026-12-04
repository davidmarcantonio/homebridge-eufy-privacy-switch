import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { API, Characteristic, DynamicPlatformPlugin, Logging, PlatformAccessory, PlatformConfig, Service } from 'homebridge';
import { EufyService, type Camera, type LoginStatus } from './eufyService.js';
import { lookupModel } from './homekitModels.js';
import { CAMERA_LIST_FILE, PLATFORM_NAME, PLUGIN_NAME, STORAGE_SUBDIR, type PluginConfig } from './settings.js';

const PRUNE_AFTER_MS = 90_000;

export class EufyPrivacyPlatform implements DynamicPlatformPlugin {
  private readonly Service: typeof Service;
  private readonly Characteristic: typeof Characteristic;
  private readonly cached = new Map<string, PlatformAccessory>();
  private readonly active = new Map<string, PlatformAccessory>(); // by camera serial
  private readonly lastKnown = new Map<string, boolean>();
  private readonly discovered = new Map<string, Camera>();
  private readonly storageDir: string;
  private login: LoginStatus | 'not-configured' = 'not-configured';
  private readonly cfg: PluginConfig;
  private eufy?: EufyService;

  constructor(private readonly log: Logging, config: PlatformConfig, private readonly api: API) {
    this.Service = api.hap.Service;
    this.Characteristic = api.hap.Characteristic;
    this.cfg = config as PluginConfig;
    this.storageDir = join(api.user.storagePath(), STORAGE_SUBDIR);

    api.on('didFinishLaunching', () => void this.launch());
    api.on('shutdown', () => this.eufy?.stop());
  }

  configureAccessory(accessory: PlatformAccessory): void {
    this.cached.set(accessory.UUID, accessory);
  }

  private async launch(): Promise<void> {
    if (!this.cfg.username || !this.cfg.password) {
      this.log.error('Set the eufy account email and password in the plugin settings.');
      this.writeCameraList();
      return;
    }
    const eufy = new EufyService(this.log, {
      username: this.cfg.username,
      password: this.cfg.password,
      country: (this.cfg.country || 'US').toUpperCase(),
      verificationCode: this.cfg.verificationCode,
      captchaCode: this.cfg.captchaCode,
      storageDir: this.storageDir,
      confirmTimeoutMs: (this.cfg.confirmTimeoutSeconds ?? 15) * 1000,
    });
    this.eufy = eufy;

    let sawCamera = false;
    eufy.onCameraFound = (camera) => { sawCamera = true; this.addCamera(camera); };
    eufy.onCameraRemoved = (serial) => this.removeCamera(serial);
    eufy.onEnabledChanged = (serial, enabled) => this.reflect(serial, enabled);
    eufy.onLoginStatus = (status) => { this.login = status; this.writeCameraList(); };

    try {
      await eufy.start();
    } catch (e) {
      this.log.error(`Could not start the eufy connection: ${(e as Error).message}`);
      this.login = 'error';
      this.writeCameraList();
      return;
    }

    // Drop switches for cameras that no longer exist, but only once eufy has
    // actually returned a device list: a failed login must not wipe HomeKit.
    setTimeout(() => {
      if (!sawCamera) return;
      for (const [uuid, accessory] of this.cached) {
        if ([...this.active.values()].includes(accessory)) continue;
        this.log.info(`Removing switch for a camera that is gone or excluded: ${accessory.displayName}`);
        this.api.unregisterPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [accessory]);
        this.cached.delete(uuid);
      }
    }, PRUNE_AFTER_MS);
  }

  private addCamera(camera: Camera): void {
    this.discovered.set(camera.serial, camera);
    this.writeCameraList();
    if (this.active.has(camera.serial)) return;
    const uuid = this.api.hap.uuid.generate(`${PLUGIN_NAME}:${camera.serial}`);
    let accessory = this.cached.get(uuid);
    const decision = this.shouldExpose(camera);
    if (!decision.expose) {
      this.log.info(`No switch for ${camera.name} (${camera.model}, ${camera.serial}): ${decision.reason}.`);
      if (accessory) {
        this.api.unregisterPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [accessory]);
        this.cached.delete(uuid);
      }
      return;
    }
    const isNew = !accessory;
    if (!accessory) accessory = new this.api.platformAccessory(`${camera.name} Camera`, uuid);

    accessory.getService(this.Service.AccessoryInformation)!
      .setCharacteristic(this.Characteristic.Manufacturer, 'eufy')
      .setCharacteristic(this.Characteristic.Model, camera.model)
      .setCharacteristic(this.Characteristic.SerialNumber, camera.serial)
      .setCharacteristic(this.Characteristic.FirmwareRevision, camera.firmware || '0.0.0');

    const sw = accessory.getService(this.Service.Switch) ?? accessory.addService(this.Service.Switch, `${camera.name} Camera`);
    sw.getCharacteristic(this.Characteristic.On)
      .onGet(async () => {
        // Ask the eufy client first: its value is current even when no change event has fired yet.
        const live = await this.eufy?.isEnabled(camera.serial);
        if (live !== undefined) this.lastKnown.set(camera.serial, live);
        return live ?? this.lastKnown.get(camera.serial) ?? false;
      })
      .onSet(async (value) => {
        const enabled = value as boolean;
        this.log.info(`${camera.name}: turning camera ${enabled ? 'ON' : 'OFF (privacy mode)'}.`);
        try {
          const before = this.lastKnown.get(camera.serial);
          await this.eufy!.setEnabled(camera.serial, enabled);
          this.lastKnown.set(camera.serial, enabled);
          // A real change is logged when the camera reports it; say so here when there was nothing to change.
          if (before === enabled) this.log.info(`${camera.name}: camera confirmed it was already ${enabled ? 'ON' : 'OFF (privacy mode)'}.`);
        } catch (e) {
          this.log.error(`${camera.name}: ${(e as Error).message}`);
          // Put the tile back to the real state rather than leaving a wrong one showing.
          const actual = this.lastKnown.get(camera.serial);
          if (actual !== undefined) setTimeout(() => sw.updateCharacteristic(this.Characteristic.On, actual), 500);
          throw new this.api.hap.HapStatusError(this.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
        }
      });

    this.active.set(camera.serial, accessory);
    this.eufy?.watch(camera.stationSerial);
    // Properties can load just after the device appears, so sync the tile once they have.
    setTimeout(() => void this.eufy?.isEnabled(camera.serial).then((v) => { if (v !== undefined) this.reflect(camera.serial, v); }), 5000);
    if (isNew) {
      this.api.registerPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [accessory]);
      this.log.info(`Added switch for ${camera.name} (${camera.model}, ${camera.serial}).`);
    } else {
      this.log.info(`Restored switch for ${camera.name} (${camera.serial}).`);
    }
  }

  /** The user's per-camera choice wins; otherwise cameras that already work with Apple Home are skipped. */
  private shouldExpose(camera: Camera): { expose: boolean; reason: string } {
    const chosen = this.cfg.cameras?.find((c) => c.serial === camera.serial);
    if (chosen) return { expose: chosen.expose, reason: 'turned off in the plugin settings' };
    if (this.cfg.excludeSerials?.includes(camera.serial)) return { expose: false, reason: 'listed in excludeSerials' };
    if (lookupModel(camera.model).homekit === 'yes') return { expose: false, reason: 'this model works with Apple Home on its own; turn it on in the plugin settings if you want a switch anyway' };
    return { expose: true, reason: '' };
  }

  /** Lets the settings screen show which cameras exist and what the plugin is doing with each. */
  private writeCameraList(): void {
    const list = [...this.discovered.values()].map((c) => {
      const info = lookupModel(c.model);
      return {
        serial: c.serial,
        name: c.name,
        model: c.model,
        productName: info.name,
        homekit: info.homekit, // 'yes' | 'no' | 'unknown'
        homekitNote: info.note,
        exposed: this.shouldExpose(c).expose,
      };
    });
    try {
      mkdirSync(this.storageDir, { recursive: true });
      writeFileSync(join(this.storageDir, CAMERA_LIST_FILE), JSON.stringify({ updated: new Date().toISOString(), login: this.login, cameras: list }, null, 2), { mode: 0o600 });
    } catch (e) {
      this.log.debug(`Could not write the camera list: ${(e as Error).message}`);
    }
  }

  private removeCamera(serial: string): void {
    this.discovered.delete(serial);
    this.writeCameraList();
    const accessory = this.active.get(serial);
    if (!accessory) return;
    this.api.unregisterPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [accessory]);
    this.active.delete(serial);
    this.cached.delete(accessory.UUID);
  }

  private reflect(serial: string, enabled: boolean): void {
    const previous = this.lastKnown.get(serial);
    this.lastKnown.set(serial, enabled);
    const accessory = this.active.get(serial);
    if (!accessory) return;
    accessory.getService(this.Service.Switch)?.updateCharacteristic(this.Characteristic.On, enabled);
    if (previous !== undefined && previous !== enabled) this.log.info(`${accessory.displayName} is now ${enabled ? 'ON' : 'OFF (privacy mode)'}.`);
  }
}
