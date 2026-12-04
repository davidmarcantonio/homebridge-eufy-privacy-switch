// Throwaway test: does the eufy S350 obey a privacy-mode command sent from this Mac?
//
//   node toggle.mjs            list cameras and their current "enabled" state
//   node toggle.mjs on         camera ON  (privacy mode off)
//   node toggle.mjs off        camera OFF (privacy mode on)
//   node toggle.mjs on T8416…  target one camera by serial when there are several
//
// Reads ./credentials.json (copy credentials.example.json). Never prints it.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pkg from 'eufy-security-client';
const { EufySecurity, PropertyName, P2PConnectionType } = pkg;

const root = dirname(fileURLToPath(import.meta.url));
// EUFY_PROFILE=guest keeps a second account's login and session in spike/guest/, separate from the main one.
const here = process.env.EUFY_PROFILE ? join(root, process.env.EUFY_PROFILE) : root;
const credsPath = join(here, 'credentials.json');
if (!existsSync(credsPath)) {
  console.error(`Missing ${credsPath}. Copy credentials.example.json there and fill it in.`);
  process.exit(1);
}
const creds = JSON.parse(readFileSync(credsPath, 'utf8'));
const action = (process.argv[2] || 'list').toLowerCase();
const wantSerial = process.argv[3];
if (!['list', 'on', 'off'].includes(action)) {
  console.error('Usage: node toggle.mjs [list|on|off] [serial]');
  process.exit(1);
}

const sessionDir = join(here, 'session');
mkdirSync(sessionDir, { recursive: true });
const rl = createInterface({ input: process.stdin, output: process.stdout });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = () => new Date().toTimeString().slice(0, 8);
const log = (...a) => console.log(stamp(), ...a);

const eufy = await EufySecurity.initialize({
  username: creds.username,
  password: creds.password,
  country: creds.country || 'US',
  language: 'en',
  trustedDeviceName: 'eufy-privacy-spike',
  persistentDir: sessionDir, // keeps the login token so later runs skip 2FA/captcha
  p2pConnectionSetup: P2PConnectionType.QUICKEST,
  pollingIntervalMinutes: 10,
  eventDurationSeconds: 10,
});

const connectedStations = new Set();
eufy.on('station connect', (s) => { connectedStations.add(s.getSerial()); log(`P2P connected: ${s.getName()} (${s.getSerial()})`); });
eufy.on('station connection error', (s, e) => log(`P2P connection error on ${s.getSerial()}: ${e.message}`));
eufy.on('station command result', (s, r) => log(`Command result from ${s.getSerial()}:`, JSON.stringify(r)));
eufy.on('device property changed', (d, name, value) => { if (name === PropertyName.DeviceEnabled) log(`Camera reports enabled=${value} (${d.getSerial()})`); });
eufy.on('connection error', (e) => log('Cloud connection error:', e.message));
let connected = false, asking = false;
eufy.on('tfa request', async () => {
  if (connected || asking) return; // the library can fire this twice; only ask once
  asking = true;
  const code = (await rl.question('eufy sent a verification code. Enter it: ')).trim();
  await eufy.connect({ verifyCode: code, force: false });
});
eufy.on('captcha request', async (id, captcha) => {
  const b64 = captcha.includes(',') ? captcha.split(',')[1] : captcha;
  const file = join(here, 'captcha.png');
  writeFileSync(file, Buffer.from(b64, 'base64'));
  const code = (await rl.question(`Captcha saved to ${file}. Open it and type the characters: `)).trim();
  await eufy.connect({ captcha: { captchaId: id, captchaCode: code }, force: false });
});

const loggedIn = new Promise((resolve) => eufy.once('connect', () => { connected = true; resolve(); }));
await eufy.connect();
log('Waiting for eufy cloud login…');
await loggedIn;
log('Logged in to eufy cloud.');
let devices = [];
for (let i = 0; i < 30 && devices.length === 0; i++) { await sleep(1000); devices = await eufy.getDevices(); } // device list loads after login
if (devices.length === 0) { log('No devices on this account. If the camera is shared, accept the share first.'); done(1); }
console.log('\nDevices on this account:');
for (const d of devices) {
  const has = d.hasProperty(PropertyName.DeviceEnabled);
  console.log(`  ${d.getName()} | serial ${d.getSerial()} | model ${d.getModel()} | type ${d.getDeviceType()} | fw ${d.getSoftwareVersion()}`
    + ` | S350=${d.isIndoorPanAndTiltCameraS350?.()} | has enabled=${has} | enabled=${has ? d.getPropertyValue(PropertyName.DeviceEnabled) : 'n/a'}`);
}
console.log('');
if (action === 'list') done(0);

const candidates = devices.filter((d) => d.hasProperty(PropertyName.DeviceEnabled) && (!wantSerial || d.getSerial() === wantSerial));
if (candidates.length !== 1) {
  log(candidates.length === 0 ? 'No matching camera with an "enabled" property.' : 'More than one camera; pass the serial as the second argument.');
  done(1);
}
const cam = candidates[0];
const target = action === 'on';
const before = cam.getPropertyValue(PropertyName.DeviceEnabled);

// The command travels over the P2P session, so wait for it to come up.
for (let i = 0; i < 30 && !connectedStations.has(cam.getStationSerial()); i++) await sleep(1000);
if (!connectedStations.has(cam.getStationSerial())) { log('P2P session did not connect within 30s; cannot send the command.'); done(1); }

log(`Sending enabled=${target} to ${cam.getName()} (was ${before})…`);
await eufy.setDeviceProperty(cam.getSerial(), PropertyName.DeviceEnabled, target);
await sleep(12000);
const after = cam.getPropertyValue(PropertyName.DeviceEnabled);
log(`Library now reports enabled=${after}.`);
console.log('\nThe real test: look at the camera and the eufy app. Did it actually turn ' + action.toUpperCase() + '?');
done(0);

function done(code) { try { eufy.close(); } catch {} rl.close(); process.exit(code); }
