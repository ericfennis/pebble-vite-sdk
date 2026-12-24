# alloy-kit

Write Pebble Alloy watchfaces and apps in TypeScript, bundled with Vite.

Status: **phase 1** (build pipeline). The browser preview comes in phase 2.

## Layout

| Path | What it is |
| --- | --- |
| `packages/vite-plugin-alloy` | Vite plugin: bundles `src/watch/main.ts` into one module at `src/embeddedjs/main.js`, leaving Alloy's own modules as imports |
| `packages/alloy-types` | Starter typings for `screen`, `watch`, Poco and buttons |
| `template` | A watchface project using both |

## Use

Requires Node 20+ and the Pebble SDK 4.44 (`uv tool install pebble-tool && pebble sdk install latest`).

```bash
npm install
npm run build                    # plugin, then the template's watch bundle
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

## Next: phase 2

`vite dev` serves a 200x228 canvas, with `screen`, `watch` and `commodetto/Poco` aliased to browser shims that implement `alloy-types`.

## Third-party

`template/src/c/mdbl.c` and `template/wscript` come from the Alloy project template in [pebble-tool](https://github.com/coredevices/pebble-tool) (MIT).
