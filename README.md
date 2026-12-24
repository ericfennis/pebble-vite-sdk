# alloy-kit

Write Pebble Alloy watchfaces and apps in TypeScript, bundled with Vite.

Status: **phase 2**. The build pipeline and the browser preview work; the preview covers drawing and the clock so far.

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

## Plugin options

| Option | Default | |
| --- | --- | --- |
| `entry` | `src/watch/main.ts` | Watch-side entry file |
| `outDir` | `src/embeddedjs` | Where `main.js` is written |
| `external` | `[]` | Extra runtime module ids |
| `minify` | `false` | Minify the bundle |
| `maxBundleBytes` | none | Warn above this size |

## Not verified yet

- `pebble build` on the generated bundle. The Vite half is tested; the Pebble SDK could not be installed where this was scaffolded.
- `alloy-types` is hand-written from the official examples and covers only what the template needs.

- The preview has not been compared pixel by pixel with a watch or the Pebble emulator.

## Browser preview

`npm run dev` shows the app on a 200x228 canvas, the size of the Pebble Time 2. Drawing goes to a copy of the watch's screen memory, so only its 64 colours can appear. What each call draws was taken from the PebbleOS and Moddable sources.

What differs from the watch:

- **Fonts** are look-alikes from your computer, so text widths are approximate.
- **Smoothed edges** of thick lines and curves can differ by single pixels.
- **Memory and speed** are your computer's. Check the real limits in the Pebble emulator.

Not in the preview yet: bitmaps and vector images, buttons and other sensors, `localStorage` and the phone side. Importing a module that is missing shows an error that names it.

## Next: phase 3

The real Pebble fonts, and images from `resources.media`.

## Third-party

`template/src/c/mdbl.c` and `template/wscript` come from the Alloy project template in [pebble-tool](https://github.com/coredevices/pebble-tool) (MIT).
