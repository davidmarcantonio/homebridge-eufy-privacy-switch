// Which eufy camera and doorbell models already work with Apple Home.
//
// Used only to label cameras in the settings screen and to pick a default:
// a model that Apple Home can already control gets no switch unless the user
// turns one on. The user's own choice always wins.
//
// Compiled 2027-01-01 from eufy's support pages:
//   https://service.eufy.com/article-description/HomeKit-on-eufy-Devices
//   https://service.eufy.com/article-description/Compatibility-Between-eufy-Devices-and-Smart-Home-Devices
//   https://service.eufy.com/article-description/Indoor-Cam-S350-FAQ
//   https://service.eufy.com/article-description/Are-eufy-SoloCams-HomeKit-compatible
//   https://service.eufy.com/article-description/Is-eufy-floodlight-HomeKit-compatible
//   https://service.eufy.com/article-description/Is-eufy-doorbell-HomeKit-compatible
//   https://www.eufy.com/blogs/video-doorbell/homekit-video-doorbell
//   https://www.eufy.com/products/t8l60110
//   https://www.eufy.com/eufy-tracklight-cam-s1
// To add a model: add a line below. 'yes' and 'no' should each rest on a eufy
// statement; leave a model out (it shows as "unknown") when eufy says nothing.

export type HomeKitSupport = 'yes' | 'no' | 'unknown';

export interface ModelInfo {
  name?: string;
  homekit: HomeKitSupport;
  note?: string;
}

const VIA_HB2 = 'Through HomeBase 2';
const VIA_HB3 = 'Through HomeBase 3 (S380)';

const MODELS: Record<string, ModelInfo> = {
  // Works with Apple Home
  T8400: { name: 'Indoor Cam 2K / C24 / C120', homekit: 'yes' },
  T8410: { name: 'Indoor Cam 2K Pan & Tilt / P24 / E220', homekit: 'yes' },
  T8417: { name: 'Indoor Cam E30', homekit: 'yes' },
  T8113: { name: 'eufyCam 2C', homekit: 'yes', note: VIA_HB2 },
  T8114: { name: 'eufyCam 2', homekit: 'yes', note: VIA_HB2 },
  T8140: { name: 'eufyCam 2 Pro', homekit: 'yes', note: VIA_HB2 },
  T8142: { name: 'eufyCam 2C Pro', homekit: 'yes', note: VIA_HB2 },
  T8162: { name: 'eufyCam S3 Pro', homekit: 'yes', note: VIA_HB3 },
  T8215: { name: 'Video Doorbell S4', homekit: 'yes', note: VIA_HB3 },
  T8L60: { name: 'TrackLight Cam S1', homekit: 'yes', note: VIA_HB3 },

  // No Apple Home support, stated by eufy for the model or its product family
  T8416: { name: 'Indoor Cam S350', homekit: 'no' },
  T8414: { name: 'Indoor Cam Mini 2K', homekit: 'no' },
  T8401: { name: 'Indoor Cam 1080p', homekit: 'no' },
  T8411: { name: 'Indoor Cam 1080p Pan & Tilt', homekit: 'no' },
  T8441: { name: 'Outdoor Cam Pro', homekit: 'no' },
  T8442: { name: 'Outdoor Cam', homekit: 'no' },
  T8111: { name: 'eufyCam', homekit: 'no' },
  T8112: { name: 'eufyCam E', homekit: 'no' },
  T8130: { name: 'SoloCam E20', homekit: 'no' },
  T8131: { name: 'SoloCam E40', homekit: 'no' },
  T8122: { name: 'SoloCam L20', homekit: 'no' },
  T8123: { name: 'SoloCam L40', homekit: 'no' },
  T8124: { name: 'SoloCam S40 / S230', homekit: 'no' },
  T8134: { name: 'SoloCam S220', homekit: 'no' },
  T8170: { name: 'SoloCam S340', homekit: 'no' },
  T8420: { name: 'Floodlight Cam', homekit: 'no' },
  T8422: { name: 'Floodlight Cam', homekit: 'no' },
  T8423: { name: 'Floodlight Cam 2 Pro', homekit: 'no' },
  T8424: { name: 'Floodlight Cam 2', homekit: 'no' },
  T8425: { name: 'Floodlight Cam E340', homekit: 'no' },
  T8200: { name: 'Video Doorbell 2K (wired)', homekit: 'no' },
  T8201: { name: 'Video Doorbell 1080p (wired)', homekit: 'no' },
  T8210: { name: 'Video Doorbell 2K (battery)', homekit: 'no' },
  T8213: { name: 'Video Doorbell Dual', homekit: 'no' },
  T8214: { name: 'Video Doorbell E340', homekit: 'no' },

  // eufy says nothing either way; named here only so the settings screen can show a product name
  T8160: { name: 'eufyCam 3 / S330', homekit: 'unknown' },
  T8161: { name: 'eufyCam 3C / S300', homekit: 'unknown' },
  T8172: { name: 'eufyCam S4', homekit: 'unknown' },
  T8600: { name: 'eufyCam E330', homekit: 'unknown' },
  T8419: { name: 'Indoor Cam C210 / C220', homekit: 'unknown' },
  T8W11: { name: 'Indoor Cam C220', homekit: 'unknown' },
};

/** Looks a camera up by its model code, e.g. "T8416" or "T8416P". */
export function lookupModel(model: string): ModelInfo {
  return MODELS[model.trim().toUpperCase().slice(0, 5)] ?? { homekit: 'unknown' };
}

export function allModels(): Array<{ model: string } & ModelInfo> {
  return Object.entries(MODELS).map(([model, info]) => ({ model, ...info }));
}
