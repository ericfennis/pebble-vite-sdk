# alloy-kit

Write Pebble Alloy watchfaces and apps in TypeScript, bundled with Vite.

Status: **phase 4**. The build pipeline and the browser preview work. The preview covers drawing, the real Pebble fonts, bitmaps, the clock, buttons, touch and the sensors.

## Layout

| Path | What it is |
| --- | --- |
| `packages/vite-plugin-alloy` | Vite plugin: bundles `src/watch/main.ts` into one module at `src/embeddedjs/main.js`, leaving Alloy's own modules as imports |
| `packages/alloy-emulator` | Browser stand-ins for `screen`, `watch`, `device`, Poco, buttons and sensors, plus the preview page |
| `packages/alloy-types` | Typings for `screen`, `watch`, `device`, Poco, buttons, sensors, vibration and health |
| `template` | A watchface project using them |

## Use

Requires Node 20+ and the Pebble SDK 4.44 (`uv tool install pebble-tool && pebble sdk install latest`).

```bash
npm install
npm run dev                      # preview in the browser, reloads on save
npm run build                    # packages, then the template's watch bundle
npm test
cd template
npm run pbw                      # vite build && pebble build
npm run emulator                 # ...and install into the emery emulator
```

## How it works

- Sources live in `template/src/watch/`. Vite writes one file, `src/embeddedjs/main.js`, which the Pebble build compiles to bytecode. It is build output and is gitignored.
- `src/embeddedjs/manifest.json` is never touched by Vite.
- Anything matching `commodetto/*`, `piu/*`, `pebble/*`, `embedded:*`, `Resource`, `qrcode` or `timer` stays an import for the watch to resolve. Add more with the plugin's `external` option.
- Everything else, including npm packages, is bundled in. One module keeps memory use down on the watch.

The app's own `package.json` must not contain `"type": "module"`: the Pebble SDK writes a CommonJS webpack config into `build/`, and Node would refuse to load it. That is why the Vite config is named `vite.config.mts`.

## Plugin options

| Option | Default | |
| --- | --- | --- |
| `entry` | `src/watch/main.ts` | Watch-side entry file |
| `outDir` | `src/embeddedjs` | Where `main.js` is written |
| `external` | `[]` | Extra runtime module ids |
| `minify` | `false` | Minify the bundle |
| `maxBundleBytes` | none | Warn above this size |

## Not verified yet

- `alloy-types` is hand-written from the official examples and the Moddable sources, and does not cover every module.
- Buttons, touch and sensors follow the Moddable and PebbleOS sources, but have not been compared with a watch or the Pebble emulator.

The app does build with SDK 4.44 and run in the Pebble emulator. On one test screen, 381 of the 45,600 pixels differed between the emulator and the preview, all of them on smoothed edges and line ends.

## Browser preview

`npm run dev` shows the app on a 200x228 canvas, the size of the Pebble Time 2. Drawing goes to a copy of the watch's screen memory, so only its 64 colours can appear. What each call draws was taken from the PebbleOS and Moddable sources.

### Fonts

The preview uses the watch's own font files. They are not in this repository, because PebbleOS has no licence file for some of them. The first `npm run dev` downloads them from the [PebbleOS repository](https://github.com/coredevices/PebbleOS) into `node_modules/.cache/vite-plugin-alloy`, so that run needs internet access. Behind a proxy, set `NODE_USE_ENV_PROXY=1` (Node 22.21 or 24 and later).

A font name or size that the watch does not have is an error that lists the ones it does.

### Bitmaps

List images in `package.json` under `pebble.resources.media`, with the files in `resources/`. `new Poco.PebbleBitmap(1)` is the first entry in that list. File variants such as `sun~color.png` are picked as the SDK does, and colours are reduced to the watch's 64.

### Buttons and touch

Buttons and touch only work in apps, so set `pebble.watchapp.watchface` to `false` in `package.json`. In a watchface, importing `pebble/button` is an error and `device.sensor.Touch.available` is `false`, as on the watch.

Click the buttons beside the screen, or use the arrow keys: left is Back, up is Up, right is Select and down is Down. Repeats, long clicks and multiple clicks have the watch's timing. Back closes the app unless the app listens to it. Press or drag on the screen for touch.

### Sensors and system state

The panel next to the screen sets what the app reads:

| Group | Modules |
| --- | --- |
| Battery | `embedded:sensor/Battery` |
| Phone | `watch.connected` and its event |
| Motion | `embedded:sensor/Accelerometer`, `embedded:sensor/Compass` |
| Health | `pebble/health` |
| System | 12-hour clock, dark mode, quiet time, focus, notifications, and the timeline peek for watchfaces |

The values survive a reload; "Reset all" puts them back. `pebble/vibes` shakes the watch on the page, and `watch.light()` makes it glow.

### What differs from the watch

- **Smoothed edges** of thick lines and curves can differ by single pixels.
- **Roboto** is drawn from an outline font by the browser, so single pixels can differ. All other fonts are bitmaps.
- **Emoji** show as a box.
- **Health history** is made up from the day's totals in the panel.
- **The timeline peek** appears in one step, without its animation.
- **The firmware version** and serial number are placeholders.
- **Memory and speed** are your computer's. Check the real limits in the Pebble emulator.

Not in the preview yet: vector images, your own font resources, the microphone, wakeups, location, `localStorage`, files, the network and the phone side. Importing a module that is missing shows an error that names it.

## Next: phase 5

The phone side: `localStorage`, `fetch`, messages to the phone and location.

## Third-party

`template/src/c/mdbl.c` and `template/wscript` come from the Alloy project template in [pebble-tool](https://github.com/coredevices/pebble-tool) (MIT).
