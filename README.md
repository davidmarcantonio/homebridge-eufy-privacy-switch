# homebridge-eufy-privacy-switch

Some camera makers use your phone's location to turn cameras on when you leave home. Several eufy cameras have no way to know you've left the house. This plugin bridges that gap: it adds a HomeKit switch for each camera's privacy mode, so an Apple Home automation can turn the camera on when you leave and off when you come back.

- **Switch on:** the camera is on and records as you have set it up in the eufy app.
- **Switch off:** the camera is in privacy mode.

It does not stream or record video, and it does not add the camera itself to Apple Home. It is meant for eufy cameras that have no Apple Home support, such as the Indoor Cam S350.

## How this differs from the full eufy plugin

[`@homebridge-plugins/homebridge-eufy`](https://github.com/homebridge-plugins/homebridge-eufy) is the verified, full-featured eufy plugin: live video, HomeKit Secure Video, motion, doorbells, locks and alarm modes. If you want your eufy cameras in Apple Home as cameras, use that.

This plugin does one thing: an on/off switch per camera. There is no camera tile, no video and no arming modes, so there is little to set up and little to go wrong.

One tested difference, on one camera: on an Indoor Cam S350 (firmware 1.5.6.8) on 2026-12-04, version 5.0.0 of the full plugin turned the camera on, but its reported state fell back to "off" shortly after each command while the camera stayed on. Turning the camera off from Apple Home was only possible in the brief moment the switch showed "on", and live view was refused with "the camera is turned off". This plugin switched the same camera both ways and reported the right state.

Treat that as one informal observation, not a benchmark. It was a single camera on a single day, the two plugins were not run under identical conditions, and it may not hold for other models or later versions of either plugin.

## What you need

- Homebridge 2.x (or 1.8+) on Node.js 24 or 26.
- A eufy account with the camera already set up in the eufy Security app.
- For "when I leave home" automations: an Apple home hub (Apple TV or HomePod).

## Setup

1. **Set the camera up in the eufy Security app.** Create a eufy account, add the camera, and check you can switch it on and off in the app. The account is required because the plugin signs in to it to get the keys for talking to your camera.
2. **Choose where recordings go.** eufy cloud storage is optional. A microSD card in the camera, or NAS (RTSP) storage on models that offer it, keeps recordings on your own network.
3. **Install the plugin and open its settings** in the Homebridge UI. Enter a eufy email, password and two-letter country code, save, and restart the plugin. A second eufy account that your cameras are shared with is recommended; see [Staying signed in](#staying-signed-in).
4. **Verification code, if asked.** The first time, eufy may email a code. The settings screen tells you when; enter the code, save and restart once more. The sign-in is then remembered, though eufy can ask again later.
5. **Pick your cameras.** Reopen the settings. Each camera is listed with whether it already works with Apple Home. Cameras that do are off by default.
6. **Add the switches to Apple Home.** Scan the plugin's QR code (its child bridge, if you run it as one) with Add Accessory in the Home app.
7. **Create two automations in the Home app:**
   - When the last person leaves home: turn the camera switches on.
   - When the first person arrives home: turn them off.

Running the plugin as a child bridge is recommended, so a eufy problem cannot affect your other accessories.

## Which cameras

The settings screen labels every camera on your account:

| Label | Meaning | Default |
|---|---|---|
| Works with Apple Home | eufy lists this model as HomeKit-compatible, so Apple Home can already control it. | No switch |
| No Apple Home support | This model has no HomeKit support. This is what the plugin is for. | Switch |
| Not on our list | The plugin has no information about this model. | Switch |

You can override the default for any camera. The model list lives in [`src/homekitModels.ts`](src/homekitModels.ts).

### Models the plugin knows about

Compiled 2027-01-01 from eufy support pages (linked in `src/homekitModels.ts`). eufy changes this over time, so treat it as a starting point.

| Model | Product | Apple Home | Note |
|---|---|---|---|
| T8400 | Indoor Cam 2K / C24 / C120 | Works with Apple Home |  |
| T8410 | Indoor Cam 2K Pan & Tilt / P24 / E220 | Works with Apple Home |  |
| T8417 | Indoor Cam E30 | Works with Apple Home |  |
| T8113 | eufyCam 2C | Works with Apple Home | Through HomeBase 2 |
| T8114 | eufyCam 2 | Works with Apple Home | Through HomeBase 2 |
| T8140 | eufyCam 2 Pro | Works with Apple Home | Through HomeBase 2 |
| T8142 | eufyCam 2C Pro | Works with Apple Home | Through HomeBase 2 |
| T8162 | eufyCam S3 Pro | Works with Apple Home | Through HomeBase 3 (S380) |
| T8215 | Video Doorbell S4 | Works with Apple Home | Through HomeBase 3 (S380) |
| T8L60 | TrackLight Cam S1 | Works with Apple Home | Through HomeBase 3 (S380) |
| T8416 | Indoor Cam S350 | No Apple Home support |  |
| T8414 | Indoor Cam Mini 2K | No Apple Home support |  |
| T8401 | Indoor Cam 1080p | No Apple Home support |  |
| T8411 | Indoor Cam 1080p Pan & Tilt | No Apple Home support |  |
| T8441 | Outdoor Cam Pro | No Apple Home support |  |
| T8442 | Outdoor Cam | No Apple Home support |  |
| T8111 | eufyCam | No Apple Home support |  |
| T8112 | eufyCam E | No Apple Home support |  |
| T8130 | SoloCam E20 | No Apple Home support |  |
| T8131 | SoloCam E40 | No Apple Home support |  |
| T8122 | SoloCam L20 | No Apple Home support |  |
| T8123 | SoloCam L40 | No Apple Home support |  |
| T8124 | SoloCam S40 / S230 | No Apple Home support |  |
| T8134 | SoloCam S220 | No Apple Home support |  |
| T8170 | SoloCam S340 | No Apple Home support |  |
| T8420 | Floodlight Cam | No Apple Home support |  |
| T8422 | Floodlight Cam | No Apple Home support |  |
| T8423 | Floodlight Cam 2 Pro | No Apple Home support |  |
| T8424 | Floodlight Cam 2 | No Apple Home support |  |
| T8425 | Floodlight Cam E340 | No Apple Home support |  |
| T8200 | Video Doorbell 2K (wired) | No Apple Home support |  |
| T8201 | Video Doorbell 1080p (wired) | No Apple Home support |  |
| T8210 | Video Doorbell 2K (battery) | No Apple Home support |  |
| T8213 | Video Doorbell Dual | No Apple Home support |  |
| T8214 | Video Doorbell E340 | No Apple Home support |  |
| T8160 | eufyCam 3 / S330 | Not stated by eufy |  |
| T8161 | eufyCam 3C / S300 | Not stated by eufy |  |
| T8172 | eufyCam S4 | Not stated by eufy |  |
| T8600 | eufyCam E330 | Not stated by eufy |  |
| T8419 | Indoor Cam C210 / C220 | Not stated by eufy |  |
| T8W11 | Indoor Cam C220 | Not stated by eufy |  |

## How it works, and what leaves your network

- The plugin signs in to the eufy cloud with your account to list your cameras and obtain connection keys. Your email and password are stored in the Homebridge config, like other plugins' credentials.
- The on/off command goes to the camera over eufy's own encrypted device connection, directly on your network when the camera is reachable there.
- The plugin keeps the sign-in and the camera connections open, so a switch change takes effect in about a second, and it reports success only once the camera confirms.
- If you change privacy mode in the eufy app, the switch in Apple Home is designed to follow.

## Staying signed in

The plugin can only reach your camera while it is signed in to eufy. Most of the time this looks after itself. Occasionally eufy will ask for proof that the sign-in is yours, and until you provide it the switches stop working. Read this section so that does not catch you out.

### Use a second eufy account

Create a second eufy account for the plugin and share your home, or just the cameras you want switches for, with it from your main account.

- Your phone and the plugin each get their own sign-in, so neither disturbs the other.
- Your main eufy password stays out of the Homebridge config.
- The plugin only sees what you share with it.

The second account needs enough rights to change camera settings. An account invited to the whole home was able to switch an Indoor Cam S350 in testing. A view-only share may sign in and list the camera but fail to switch it.

### What normally happens

- The first sign-in may need a verification code that eufy emails to the account. You enter it once in the plugin settings.
- eufy then treats the plugin as a trusted device, and the plugin saves that in the Homebridge storage folder (`eufy-privacy-switch/`).
- The saved session lasts about 30 days. When it runs out, the plugin signs in again by itself with the email and password from its settings. From a trusted device this normally needs nothing from you.

The automatic renewal is how the underlying library is designed to work. It has not yet been observed over a full 30-day cycle with this plugin.

### When you will need to step in

eufy can ask for a verification code or a captcha again. It is more likely if:

- the account's password changes;
- the plugin's storage folder is deleted, for example when Homebridge is rebuilt without restoring a backup;
- there are many sign-ins in a short time, such as a restart loop;
- eufy changes something on its side.

### How you will know

The plugin does not send a notification. You will see one of these:

- **In Apple Home:** the camera switch stops responding, snaps back when tapped, or shows "No Response". An automation that uses it does nothing.
- **In the plugin settings:** the status line at the top says what eufy is asking for.
- **In the Homebridge log:** a warning starting "eufy emailed a verification code" or "eufy asked for a captcha".
- **In your inbox:** an email from eufy with a code, sent to the account the plugin uses.

Because nothing alerts you, a camera can stay in whatever state it was in. If you rely on the switch to turn a camera on when you leave, check the settings screen now and then, and after any Homebridge maintenance.

### How to fix it

1. Open the plugin settings in the Homebridge UI and read the status line.
2. For a verification code: type the emailed code under "Only if asked".
3. For a captcha: the Homebridge log names an image file. Open it and type its characters under "Only if asked".
4. Save and restart the plugin. The status line should change to "Signed in to eufy" and the switches work again.

Codes expire quickly, so enter one soon after it arrives. If it has expired, restart the plugin to have eufy send a new one.

### Reducing the chance

- Keep the plugin's storage folder in your Homebridge backups.
- Do not sign the second account in on other devices more than you need to.
- If the eufy app lets you turn off two-step verification for the second account, doing so removes the emailed code. That lowers the account's security, so only consider it for an account that exists solely for this plugin and has a strong, unique password.

There is no way to make the session last longer than eufy allows.

## Limits

- This is unofficial and not affiliated with eufy or Anker. A eufy firmware or cloud change could break it.
- It depends on `eufy-security-client`, which npm marks as deprecated. All eufy-specific code is in `src/eufyService.ts` so the library can be replaced.
- Battery cameras that sleep may not accept commands.
- Tested on the Indoor Cam S350 (T8416). Other models use the same library command but have not been tested here.

## Development

```bash
npm install
npm run build
```

`npm run dev` starts a throwaway Homebridge with the plugin, using credentials from `spike/credentials.json`.
