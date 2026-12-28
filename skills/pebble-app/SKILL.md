---
name: pebble-app
description: Create or change a Pebble watchface or app in this repository, written in TypeScript with Alloy and Vite. Use for any request to make, design, extend or fix something that runs on a Pebble Time 2 or Pebble Round 2, including buttons, touch, sensors, storage, web requests and phone messages.
---

# Pebble apps in TypeScript

Apps live in `apps/<name>`. Their code runs on the watch in Alloy, Pebble's JavaScript runtime. Vite bundles `src/watch/main.ts` and everything it imports into `src/embeddedjs/main.js`, which `pebble build` compiles.

Alloy runs on two watches only: `emery` (Pebble Time 2, 200x228) and `gabbro` (Pebble Round 2, 260x260, round). Older Pebbles need an app in C, which this repository does not cover.

## Steps

1. **Pick the kind.** A watchface shows the time and gets no buttons or touch. Anything people operate is an app.
2. **Create it**, from the repository's root:
   ```bash
   node skills/pebble-app/scripts/new-app.mjs tide-clock --title "Tide Clock"   # add --app for an app
   pnpm install
   pnpm build:packages
   ```
   Add packages to the app with `pnpm --filter <name> add <package>`. Do not add `alloy-types` or `vite-plugin-alloy`: the app gets them from the root, and `pebble build` fails on `workspace:` versions.
3. **Start from the closest example** and copy it over `src/watch/main.ts`:
   - [examples/watchface.ts](examples/watchface.ts): time, date, battery, timeline peek
   - [examples/app.ts](examples/app.ts): buttons, touch, storage, vibration
   - [examples/web-request.ts](examples/web-request.ts): data from the web
4. **Work out the layout** before drawing. Add up heights and gaps, and derive positions from `render.width`, `render.unobstructed.height`, `font.height` and `getTextWidth()`, so that it fits both watches.
5. **Check types**: `pnpm --filter <name> typecheck`. Vite does not check them.
6. **Look at it** with the `pebble-preview` skill after every change that shows.
7. **Build and run it** with the `pebble-emulator` skill before you call it done. The preview has your computer's memory and speed.

## Rules that prevent the usual failures

- **Fonts:** only exact pairs of name and size exist. A wrong pair stops the app, which leaves a white screen. Pick from [references/drawing.md](references/drawing.md).
- **Redraws:** use `minutechange`, and `secondchange` only when seconds show. Each second costs battery.
- **First draw:** time events also fire right after you add the listener. `connected` and `resize` do not.
- **Every frame:** `render.begin()`, fill the background, draw, `render.end()`. Match each `clip(...)` and `origin(...)` with a call without arguments.
- **Create once:** make fonts, colours, bitmaps, buttons and sensors at the start, never inside `draw()`. Only one instance of each sensor can be open.
- **Buttons:** leave `"back"` out of the list unless the app needs it. With it, Back no longer closes the app.
- **Web requests:** wait a second after the phone connects, and give up by yourself. Read [references/phone.md](references/phone.md) first.
- **Files:** never edit `src/embeddedjs/main.js` or `src/c/mdbl.c`, and leave `manifest.json` alone, except to list the images of a Piu app under `resources`. Vite bundles your own modules, so they need no entry there, unlike what the Alloy guides say.
- **`package.json` of an app:** no `"type": "module"`, because `pebble build` fails on it. Keep the `uuid` once an app is installed anywhere: it identifies the app and its storage.
- **JavaScript engine:** no `eval` or `Function`, and built-in objects are frozen. npm packages that need Node or a browser page do not work.

## Where to look things up

Do not write Alloy calls from memory. In this order:

1. `packages/alloy-types/*.d.ts`: the typings for SDK 4.44, with the watch's limits in the comments.
2. [references/drawing.md](references/drawing.md) for fonts, colours, shapes and images, and [references/phone.md](references/phone.md) for the web, location and messages.
3. The Alloy guides, for what the typings leave out, such as dictation and vector images. All of them in one file: https://developer.repebble.com/guides/alloy/llms-full.txt. One page at a time: add `.md` to its address, as in https://developer.repebble.com/guides/alloy/health.md.
4. The SDK's own typings, in `toolchain/moddable/typings/pebble/` inside the folder that `pebble sdk include-path emery` points into.

The guides describe plain JavaScript projects. Where they differ from this skill about project files, follow this skill. For a module that `alloy-types` lacks, add the declarations you use to it.
