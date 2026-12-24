# alloy-kit

Write Pebble Alloy watchfaces and apps in TypeScript, bundled with Vite.

Status: **phase 3**. The build pipeline and the browser preview work; the preview covers drawing, the real Pebble fonts, bitmaps and the clock so far.

## Layout

| Path | What it is |
| --- | --- |
| `packages/vite-plugin-alloy` | Vite plugin: bundles `src/watch/main.ts` into one module at `src/embeddedjs/main.js`, leaving Alloy's own modules as imports |
| `packages/alloy-emulator` | Browser stand-ins for `screen`, `watch` and `commodetto/Poco`, plus the preview page |
| `packages/alloy-types` | Starter typings for `screen`, `watch`, Poco and buttons |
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

- The built app on a real watch or in the Pebble emulator. `pebble build` succeeds with SDK 4.44 and produces a `.pbw` for emery and gabbro.
- `alloy-types` is hand-written from the official examples and covers only what the template needs.
- The preview has not been compared with a real watch or the Pebble emulator. One text sample and some rounded rectangles were compared with the test images in PebbleOS: the text was identical, and the rounded corners differed by one shade in a few pixels.

## Browser preview

`npm run dev` shows the app on a 200x228 canvas, the size of the Pebble Time 2. Drawing goes to a copy of the watch's screen memory, so only its 64 colours can appear. What each call draws was taken from the PebbleOS and Moddable sources.

### Fonts

The preview uses the watch's own font files. They are not in this repository, because PebbleOS has no licence file for some of them. The first `npm run dev` downloads them from the [PebbleOS repository](https://github.com/coredevices/PebbleOS) into `node_modules/.cache/vite-plugin-alloy`, so that run needs internet access. Behind a proxy, set `NODE_USE_ENV_PROXY=1` (Node 22.21 or 24 and later).

A font name or size that the watch does not have is an error that lists the ones it does.

### Bitmaps

List images in `package.json` under `pebble.resources.media`, with the files in `resources/`. `new Poco.PebbleBitmap(1)` is the first entry in that list. File variants such as `sun~color.png` are picked as the SDK does, and colours are reduced to the watch's 64.

### What differs from the watch

- **Smoothed edges** of thick lines and curves can differ by single pixels.
- **Roboto** is drawn from an outline font by the browser, so single pixels can differ. All other fonts are bitmaps.
- **Emoji** show as a box.
- **Memory and speed** are your computer's. Check the real limits in the Pebble emulator.

Not in the preview yet: vector images, your own font resources, buttons and other sensors, `localStorage` and the phone side. Importing a module that is missing shows an error that names it.

## Next: phase 4

Buttons, touch, battery and the other sensors, with controls next to the canvas.

## Third-party

`template/src/c/mdbl.c` and `template/wscript` come from the Alloy project template in [pebble-tool](https://github.com/coredevices/pebble-tool) (MIT).
