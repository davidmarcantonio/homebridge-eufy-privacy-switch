// Local test harness: runs the built plugin inside a throwaway Homebridge.
// Uses spike/credentials.json and the login saved by the spike, so no new
// verification code is needed. Nothing here is used in production.
//   node dev/run.mjs            start Homebridge with the plugin (Ctrl-C to stop)
//   node dev/run.mjs exercise <serial>   flip one camera and flip it back, via the plugin's eufy service
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const storage = join(root, 'dev', 'storage');
const pluginStore = join(storage, 'eufy-privacy-switch');
const creds = JSON.parse(readFileSync(join(root, 'spike', 'credentials.json'), 'utf8'));
mkdirSync(pluginStore, { recursive: true });
const saved = join(root, 'spike', 'session', 'persistent.json');
if (existsSync(saved) && !existsSync(join(pluginStore, 'persistent.json'))) cpSync(saved, join(pluginStore, 'persistent.json'));

if (process.argv[2] === 'exercise') {
  const serial = process.argv[3];
  const { EufyService } = await import(join(root, 'dist', 'eufyService.js'));
  const stamp = () => new Date().toTimeString().slice(0, 8);
  const log = Object.fromEntries(['info', 'warn', 'error', 'debug'].map((l) => [l, (m) => console.log(stamp(), `[${l}]`, m)]));
  const svc = new EufyService(log, { username: creds.username, password: creds.password, country: creds.country || 'US', storageDir: pluginStore, confirmTimeoutMs: 15000 });
  const seen = new Set();
  svc.onCameraFound = (c) => { seen.add(c.serial); log.info(`found ${c.name} ${c.model} ${c.serial}`); };
  svc.onEnabledChanged = (s, v) => log.info(`state ${s} enabled=${v}`);
  await svc.start();
  for (let i = 0; i < 40 && !seen.has(serial); i++) await new Promise((r) => setTimeout(r, 500));
  const before = await svc.isEnabled(serial);
  log.info(`before: enabled=${before}`);
  if (before === undefined) { log.error('camera not found'); svc.stop(); process.exit(1); }
  for (const target of [!before, before]) {
    const t0 = Date.now();
    try { await svc.setEnabled(serial, target); log.info(`setEnabled(${target}) confirmed by camera in ${Date.now() - t0} ms`); }
    catch (e) { log.error(`setEnabled(${target}) FAILED: ${e.message}`); }
    await new Promise((r) => setTimeout(r, 4000));
  }
  log.info(`after: enabled=${await svc.isEnabled(serial)} (started at ${before})`);
  svc.stop();
  process.exit(0);
}

writeFileSync(join(storage, 'config.json'), JSON.stringify({
  bridge: { name: 'Eufy Dev Bridge', username: '0E:5A:11:D3:E0:01', port: 51999, pin: '031-45-154' },
  platforms: [{ platform: 'EufyPrivacySwitch', name: 'Eufy Privacy Switch', username: creds.username, password: creds.password, country: creds.country || 'US' }],
}, null, 2), { mode: 0o600 });

const hb = spawn(process.execPath, [join(root, 'node_modules', 'homebridge', 'bin', 'homebridge.js'), '-U', storage, '-P', root, '-D', '-I'], { stdio: 'inherit' });
process.on('SIGINT', () => hb.kill('SIGINT'));
hb.on('exit', (code) => process.exit(code ?? 0));
