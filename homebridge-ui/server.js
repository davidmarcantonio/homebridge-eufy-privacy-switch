// Backend for the plugin's settings screen in the Homebridge UI.
// Its only job is to hand the screen the list of cameras the running plugin found.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HomebridgePluginUiServer } from '@homebridge/plugin-ui-utils';

class UiServer extends HomebridgePluginUiServer {
  constructor() {
    super();
    this.onRequest('/cameras', async () => {
      const file = join(this.homebridgeStoragePath ?? '', 'eufy-privacy-switch', 'cameras.json');
      if (!existsSync(file)) return { updated: null, cameras: [] };
      try {
        return JSON.parse(readFileSync(file, 'utf8'));
      } catch {
        return { updated: null, cameras: [] };
      }
    });
    this.ready();
  }
}

(() => new UiServer())();
