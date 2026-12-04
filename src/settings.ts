export const PLATFORM_NAME = 'EufyPrivacySwitch';
export const PLUGIN_NAME = 'homebridge-eufy-privacy-switch';
/** Folder inside the Homebridge storage path; also read by the settings screen (homebridge-ui/server.js). */
export const STORAGE_SUBDIR = 'eufy-privacy-switch';
export const CAMERA_LIST_FILE = 'cameras.json';

export interface CameraSetting {
  serial: string;
  expose: boolean;
}

export interface PluginConfig {
  username?: string;
  password?: string;
  country?: string;
  verificationCode?: string;
  captchaCode?: string;
  /** Per-camera choice made in the settings screen. Cameras not listed use the default. */
  cameras?: CameraSetting[];
  /** Older setting, still honoured. */
  excludeSerials?: string[];
  confirmTimeoutSeconds?: number;
}
