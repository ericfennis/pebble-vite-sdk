---
name: pebble-emulator
description: Build a Pebble app from this repository into a .pbw file, run it in the Pebble emulator, read its logs and take screenshots, or install it on a real watch. Use before calling an app finished, for the round Pebble Round 2, for crashes, white screens and memory problems, and when someone wants the app on their watch.
---

# Build an app and run it on a watch or emulator

## Set up once

Needs Node 20 or later and [uv](https://docs.astral.sh/uv/). Checked with SDK 4.44 and pebble tool 5.5.1.

```bash
uv tool install pebble-tool && pebble sdk install latest
```

On a machine without a screen, such as a cloud container, read [references/headless.md](references/headless.md) first.

## Build

```bash
pnpm --filter <name> typecheck
pnpm --filter <name> pbw          # makes apps/<name>/build/<name>.pbw
```

Do not run `pebble build` alone: it packs the bundle that Vite made last. The report's "RAM" line leaves out the JavaScript, so it says nothing about how much memory the app needs.

## Run and look

From `apps/<name>`:

```bash
PYTHONUNBUFFERED=1 timeout 60 pebble logs --emulator emery > /tmp/pebble.log 2>&1 &
sleep 3
pebble install --emulator emery
sleep 3
pebble screenshot --emulator emery --no-open --no-correction /tmp/shots/emery.png
```

Start the log before the install, or you miss what happens at launch. `pebble logs` never ends by itself, hence the `timeout`. Create the folder for screenshots first. `--no-correction` keeps the plain colours, as in the preview.

Open the screenshot and look at it. Then do the same with `gabbro` for the round watch.

The first install starts the emulator and can end in `Connection refused`. Run it once more.

## Operate it

Each of these takes `--emulator emery`:

| Command | Effect |
| --- | --- |
| `pebble emu-button click up` | presses back, up, select or down; `--duration` holds it |
| `pebble emu-battery --percent 15` | battery; add `--charging` |
| `pebble emu-bt-connection --connected no` | disconnects the phone |
| `pebble emu-time-format --format 12h` | clock format |
| `pebble emu-set-timeline-quick-view on` | the timeline peek |
| `pebble emu-tap` | a tap on the case, for the accelerometer |
| `pebble kill` | stops the emulators |

`pebble --help` lists more, such as steps, heart rate and location. There is no command for the touch screen, so test touch in the preview.

These settings stay after the test. `pebble wipe` clears the emulator, including the storage of its apps.

## Read the log

| You see | Meaning |
| --- | --- |
| White screen, `Exception loading main: …` in the log | the code threw while starting; the message says why |
| `font not found` | this name and size do not exist; see the `pebble-app` skill |
| "Alloy: Fatal Error" on the watch, `fxAbort …` in the log | the app stopped |
| `fxAbort memory full` | out of memory: load less, keep fewer objects, or enlarge the machine as in https://developer.repebble.com/guides/alloy/reference.md |
| `dead strip` | the code uses a JavaScript feature that the watch leaves out |
| `output_begin failed` | a web request was made too early; see `references/phone.md` of `pebble-app` |
| `Missing library for …` while building | the package is not in the app's own `node_modules`; see the same file |
| Another app on the screen | yours closed, or the install failed: read the install's output |

Many `Exception decoding QemuInboundPacket.footer` lines are noise from the emulator.

## Install on a real watch

This changes someone's watch, so do it only when they ask.

1. They turn on **Dev Connection** in the Pebble app: Devices, then the three dots next to the watch.
2. On the same network: `pebble install --phone <address that the app shows>`.
3. From anywhere else: `pebble login`, which needs their sign-in, and then `pebble install --cloudpebble`. If it was already waiting when they turned the connection on, stop it and start it again.

"App install succeeded" says that the file arrived. Ask what they see on the watch before you report that it works.
