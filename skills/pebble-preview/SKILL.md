---
name: pebble-preview
description: Run a Pebble app from this repository in the browser preview, press its buttons, touch it, set battery, time and other sensors, and take screenshots of the watch screen. Use after changing how a watchface or app looks or behaves, and whenever someone asks what it looks like.
---

# Look at an app in the browser preview

The preview draws the app on a canvas of the watch's size, with the watch's own fonts and colours. It starts in seconds and needs no Pebble SDK.

## Take screenshots

From the repository's root, with the packages built (`pnpm build:packages`, again after changing anything in `packages/`):

```bash
node skills/pebble-preview/scripts/preview.mjs apps/tide-clock --time 2026-01-31T10:09 shot:/tmp/shots/day.png
```

The script starts the dev server and a browser, runs the steps in order, and stops both. It prints the app's `console.log`, the preview's own hints and any crash. It exits with 1 when the app fails.

| Step | What it does |
| --- | --- |
| `shot:<file.png>` | saves the watch screen; `--scale 3` enlarges it |
| `press:up`, `press:select:800` | presses back, up, select or down, or holds it for some milliseconds |
| `tap:100,180`, `drag:20,200,180,200` | touches the screen, in watch pixels |
| `set:Charge=15`, `set:Connected=off` | sets a control of the panel beside the watch |
| `click:Shake`, `"click:Wake up now"` | clicks a button of that panel |
| `wait:2000` | lets the app run, for animations and web requests |

Use the labels as the panel shows them. A wrong one prints the list. Quote labels with spaces: `"set:Timeline peek=on"`.

`--watch gabbro` shows the round Pebble Round 2. Without it you get the first watch in `pebble.targetPlatforms`.

`--time` freezes the clock, so shots can be compared. Leave it out to test `secondchange` or `minutechange`, or an animation that uses the date.

## Check every shot

Open each PNG and look at it. Check that:

- nothing is cut off, overlaps or touches the edge by accident
- text can be read against its background, and shows letters rather than boxes
- centred things are centred

Then take shots of the hard cases, not only the first screen:

- **Every watch in `targetPlatforms`:** the corners of the Round 2 are not there, so look at the top and bottom rows.
- **Watchfaces:** wide and narrow times (`20:08`, `11:11`), both clock formats (`"set:12-hour clock=on"`), a long day and month name, an empty battery, `"click:Trigger notification"`, which covers the bottom of the screen.
- **Apps:** every screen, the largest and smallest values, each button, a tap just outside a target.
- **Apps with web data:** `set:Connected=off` before the first answer and after it.

## Show it to a person

`pnpm --filter <name> dev` prints an address with the live preview. On save the app starts again; the page and the panel stay as they are.

## What it cannot tell you

- For memory, speed and battery use, take the `pebble-emulator` skill.
- Some modules are missing, such as vector images and your own fonts. Importing one shows an error that names it. [docs/preview.md](../../docs/preview.md) lists them under "What differs from the watch".

## When it fails

- **`Playwright is missing`:** run the command it prints.
- **`Failed to resolve entry` or a missing `dist`:** run `pnpm build:packages`.
- **Fonts do not load:** the first run downloads them from GitHub. Behind a proxy, set `NODE_USE_ENV_PROXY=1`.
