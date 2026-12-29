# Pebble Vite SDK

Write watchfaces and apps for the Pebble Time 2 and Pebble Round 2 in TypeScript, and see them in your browser while you type.

![The browser preview: a watch screen with its buttons, and a panel that sets the battery, phone and motion](docs/preview.png)

Pebble's [Alloy](https://developer.repebble.com/guides/alloy/) runs JavaScript on the watch. This toolkit adds:

- **TypeScript**, with typings for the Alloy modules.
- **Bundling with [Vite](https://vite.dev)**, so you can split your code into files and use npm packages. The watch gets one small module.
- **A browser preview** that draws with the watch's own fonts and 64 colours, for the Pebble Time 2 and the round Pebble Round 2. It has the buttons, touch, sensors, storage, web requests and the phone. You can also [host it as a web page](docs/preview.md#host-the-preview).
- **[Skills for coding agents](skills/README.md)**, which teach them to make, preview and run an app.

This is an early version, and the API can still change. The preview follows Pebble SDK 4.44.

This is a community project. It is not made or endorsed by Core Devices or Moddable.

## Get started

You need Node 20.19 or later, or 22.12 or later, and [pnpm](https://pnpm.io/installation). The preview does not need the Pebble SDK.

### 1. Create a project

```bash
pnpm create pebble-vite
```

It asks for a name, and whether you want a watchface or an app. A watchface shows the time. An app has buttons and touch.

### 2. Open the preview

```bash
cd my-watchface    # the name you chose
pnpm install
pnpm dev
```

Open the address it prints to see your project on a watch screen. The first run downloads the watch's fonts, so it needs internet access.

### 3. Start programming

**Open `src/watch/main.ts`.** This is where your code starts running on the watch. Save a change, and the app starts again in the preview.

To begin with something small, replace everything in it with this:

```ts
import Poco from "commodetto/Poco";

// Poco draws on the screen. Make fonts and colours once, up here.
const render = new Poco(screen);
const font = new render.Font("Bitham-Black", 30);
const black = render.makeColor(0, 0, 0);
const white = render.makeColor(255, 255, 255);

function draw(): void {
  render.begin();
  render.fillRectangle(black, 0, 0, render.width, render.height);
  render.drawText("Hello", font, white, 10, 10);
  render.end();
}

draw();
```

Change `"Hello"`, or the `10, 10` that says how far from the left and the top the text starts. To draw again every minute, as a watchface does, add `watch.addEventListener("minutechange", draw);` at the end.

As your code grows, split it into more files in `src/watch/` and import them from `main.ts`. These are the files you will use:

| File | What it is for |
| --- | --- |
| `src/watch/main.ts` | Your code for the watch. Start here |
| `src/pkjs/index.js` | Code that runs on the phone. You can leave it alone at first |
| `package.json` | The name on the watch (`displayName`), and images under `resources` |

Leave `src/embeddedjs/` and `src/c/` alone: they belong to the build.

For more, see the [examples](skills/pebble-app/examples), the [fonts, colours and shapes](skills/pebble-app/references/drawing.md) you can draw with, and the [Alloy guides](https://developer.repebble.com/guides/alloy/).

## Run it on a watch

This needs the Pebble SDK 4.44:

```bash
uv tool install pebble-tool
pebble sdk install latest
```

Then, in your project's folder:

```bash
pnpm pbw         # writes the .pbw file to build/
pnpm emulator    # builds it and opens it in the Pebble emulator
```

To put it on your own watch, turn on **Dev Connection** in the Pebble app on your phone: Devices, then the three dots next to your watch. We recommend installing through Pebble's cloud, because it works from any network and you don't need your phone's IP address:

```bash
pebble login                    # once, in your browser
pebble install --cloudpebble    # or --cloud for short
```

If your computer and phone are on the same network, you can also install without signing in: `pebble install --phone <IP address of your phone>`.

Does a coding agent work for you on another computer, such as a cloud container? The [pebble-cloud-install skill](skills/pebble-cloud-install/SKILL.md) teaches it to send you a sign-in link and put the app on your watch.

## Work inside this repository

Use this to change the toolkit itself, or to work with the [agent skills](skills/README.md):

```bash
git clone https://github.com/ericfennis/pebble-vite-sdk.git
cd pebble-vite-sdk
node skills/pebble-app/scripts/new-app.mjs my-watchface    # add --app for an app
pnpm install
pnpm build:packages
pnpm --filter my-watchface dev
```

Your app is now in `apps/my-watchface`, and you start in `apps/my-watchface/src/watch/main.ts`. To see the template itself, run `pnpm dev`.

Keep apps in `apps/`, and keep `"type": "module"` out of their `package.json`. Otherwise `pebble build` fails: it looks for packages in the app's own `node_modules`, and it writes a CommonJS config that Node would refuse to load. That is also why the Vite config is named `vite.config.mts`.

Vite, the plugin and the typings are dependencies of the root, not of the app. When an app has dependencies of its own, `pebble build` runs `npm install` in its folder, and npm cannot read pnpm's `workspace:` versions. The `package-lock.json` that this leaves in the app is gitignored.

## What is in this repository

| Path | What it is |
| --- | --- |
| `packages/vite-plugin-alloy` | The Vite plugin that bundles the watch code and serves the preview |
| `packages/alloy-emulator` | The preview page, and browser versions of the watch's modules |
| `packages/alloy-types` | Typings for the watch's modules |
| `packages/create-pebble-vite` | The command that sets up a new project |
| `template` | The watchface that new apps start from |
| `skills` | Instructions for coding agents |
| `docs` | [How the preview works, and where it differs from the watch](docs/preview.md) |

## How the build works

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

## Not there yet

These work on the watch, but have no typings yet and do not work in the preview:

| Feature | On the watch |
| --- | --- |
| Vector images and animations | `Poco.PebbleDrawCommandImage`, `Poco.PebbleDrawCommandSequence` and `drawDCI`; `SVGImage` in Piu |
| Dictation (speech to text) | `pebble/dictation` |
| QR codes | `qrcode`; `QRCode` in Piu |
| Translations | `Locals` in Piu |
| Some drawing calls | `fillPattern`, `drawMonochrome`, `drawGray` and `drawMasked` in Poco |

These are only missing from the preview:

- Your own font resources. The preview has the watch's built-in fonts.
- An app's settings page.
- Your own C code, which cannot run in a browser.

Importing a missing module in the preview shows an error that names it.

## Contributing

Bug reports and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to set up, test and send a change. Report security problems as [SECURITY.md](SECURITY.md) describes.

## Licence

[MIT](LICENSE). Two template files come from pebble-tool, also under MIT; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The watch's fonts are not in this repository, because some of them have no licence file. The preview downloads them from [PebbleOS](https://github.com/coredevices/PebbleOS).
