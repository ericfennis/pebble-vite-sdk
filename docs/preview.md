# The browser preview

`pnpm dev` shows the app on a canvas with the pixels of the watch: 200x228 for the Pebble Time 2 (emery), 260x260 and round for the Pebble Round 2 (gabbro). Pick the watch under the screen, or put `?watch=gabbro` after the address. The list has the watches in `pebble.targetPlatforms` in `package.json`. Drawing goes to a copy of the watch's screen memory, so only its 64 colours can appear. What each call draws was taken from the PebbleOS and Moddable sources.

## Saving a change

When you save a file, the app starts again from the beginning with the new code, as after an install on the watch. The page stays as it is, with its zoom, the panel and the last picture until the new app draws. The app's variables start fresh; what it keeps in storage stays. For this the app runs in a frame of its own, so that its old timers, listeners and requests end with it. In the browser's console, choose that frame to reach globals such as `screen`.

A change in `package.json` or in the preview itself reloads the whole page.

## Fonts

The preview uses the watch's own font files. They are not in this repository, because PebbleOS has no licence file for some of them. The first `pnpm dev` downloads them from the [PebbleOS repository](https://github.com/coredevices/PebbleOS) into `node_modules/.cache/vite-plugin-alloy`, so that run needs internet access. Behind a proxy, set `NODE_USE_ENV_PROXY=1` (Node 22.21 or 24 and later).

A font name or size that the watch does not have is an error that lists the ones it does.

## Bitmaps

List images in `package.json` under `pebble.resources.media`, with the files in `resources/`. `new Poco.PebbleBitmap(1)` is the first entry in that list. File variants such as `sun~color.png` or `sun~round.png` are picked as the SDK does, and colours are reduced to the watch's 64.

## Piu

An app can use Piu instead of Poco. `import {} from "piu/MC"` makes `Application`, `Label`, `Skin` and the others global, as on the watch, and `piu/Timeline` is there for animations. `alloy-types` has typings for them.

Images for `new Texture("sun.png")` come from `resources` in `src/embeddedjs/manifest.json`, with the file next to it:

```json
{
  "include": ["$(MODDABLE)/examples/manifest_mod.json"],
  "modules": { "*": "./main" },
  "resources": { "*": "./sun" }
}
```

The preview follows the endings `-alpha`, `-color` and `-monochrome`, and the parts under `platforms`. It reads PNG files only. `new Texture(1)` is the first image in `package.json`, as for Poco.

`Inverter` draws nothing, as on the watch, because PebbleOS cannot invert colours there. A colour with an opacity below 50% fills with white, also as on the watch.

Not there yet: `SVGImage`, `QRCode`, `Locals` and your own fonts. Using one is an error that says so.

## Buttons and touch

Buttons and touch only work in apps, so set `pebble.watchapp.watchface` to `false` in `package.json`. In a watchface, importing `pebble/button` is an error, as on the watch, and touch reports nothing. SDK 4.44 has no `device.sensor.Touch.available`.

Click the buttons beside the screen, or use the arrow keys: left is Back, up is Up, right is Select and down is Down. Repeats, long clicks and multiple clicks have the watch's timing. Back closes the app unless the app listens to it. Press or drag on the screen for touch.

## Sensors and system state

The panel next to the screen sets what the app reads:

| Group | Modules |
| --- | --- |
| Battery | `embedded:sensor/Battery` |
| Phone | `watch.connected` and its event |
| Location | `embedded:sensor/Location`, and `navigator.geolocation` on the phone |
| Motion | `embedded:sensor/Accelerometer` (thousandths of gravity, z is -1000 when the watch lies flat), `embedded:sensor/Compass` (counts counterclockwise) |
| Health | `pebble/health` |
| System | 12-hour clock, focus, the timeline peek for watchfaces, and the next wakeup |

The values survive a reload; "Reset all" puts them back. `pebble/vibes` shakes the watch on the page, and `watch.light()` makes it glow.

## Notifications over a watchface

"Trigger notification" under the screen shows the bar with which the watch announces an event, such as an alarm of the phone (the timeline peek). The watchface gets a `resize` event and has less room: draw inside `render.unobstructed`, as [the example](../skills/pebble-app/examples/watchface.ts) does. "Dismiss notification" takes the bar away. The checkbox "Timeline peek" in the panel does the same. Apps that are not a watchface have no button, because the watch does not show the bar over them.

## Storage

`localStorage`, `device.keyValue` and `device.files` keep their contents in the browser, per app `uuid`. "Clear the app's storage" in the panel empties them. The watch's limits apply: 2045 bytes for a value, 8 KB for a store, and files with a fixed size in which each part can be written once. Reading past the end of a file is an error.

## Wakeups and timers

`pebble/wakeup` starts the app at a time you choose. The limits are those of PebbleOS: 8 wakeups for an app, at least a minute apart. If the app runs, it gets the "wakeup" event. If it closed, the page starts it again, and `watch.wake` says which wakeup it was. A wakeup that passes while the page is closed starts the app when you open the page. "Wake up now" in the System group skips the wait. The watch can be some seconds late: in the emulator a wakeup started the app 9 seconds after its time.

The `timer` module is there too, with timers that you can pause and change.

## The phone

The preview runs `src/pkjs/index.js` as the phone does, with `Pebble`, `XMLHttpRequest`, `fetch`, `localStorage` and `navigator.geolocation`. `pebble/message` talks to it. Give the class the same `keys`, in the same order, as `pebble.messageKeys` in `package.json`. The Phone group in the panel breaks the connection.

`fetch`, `WebSocket`, `device.network` and location on the watch need Moddable's proxy on the phone. Run `pnpm --filter <name> add @moddable/pebbleproxy` in the root, because `pebble build` only finds packages in the app's own `node_modules`. Declare the sites under `usesPermissions` in `package.json`, as [skills/pebble-app/references/phone.md](../skills/pebble-app/references/phone.md) shows. Then put this in `src/pkjs/index.js`:

```js
const proxy = require("@moddable/pebbleproxy");
Pebble.addEventListener("ready", proxy.readyReceived);
Pebble.addEventListener("appmessage", (event) => {
  if (proxy.appMessageReceived(event)) return;
  // Your own messages.
});
```

The phone also needs a permission for each site and for location, under `pebble.usesPermissions` in `package.json`. The preview does not check it. [skills/pebble-app/references/phone.md](../skills/pebble-app/references/phone.md) shows how.

With SDK 4.44 some things go wrong on the watch without a clear error. The same happens in the preview, which says why under the screen:

- The phone's JavaScript never answers the watch, so the app cannot send messages.
- The proxy is missing, so requests and location never start.
- A message has a key that is not in `keys`. After that error the app cannot send anything anymore.
- WebSocket text with letters such as é arrives garbled, because of a mistake in the proxy.
- A site cannot be reached. The request never ends, and neither do later ones to that site.

The dev server makes the web requests, because a browser page may not read every site. Only the preview page can use it for that. With `vite --host`, anyone on your network can open that page, and so reach what your computer can reach.

## Host the preview

`pnpm build:preview` (or `vite build --mode preview` in the app's folder) writes the preview of your app to `dist/`. Put that folder on any web host, also in a subfolder of a site. To look at it first, run `pnpm vite preview` in the app's folder. Vite's `--outDir` changes the folder.

The page works like the one of the dev server, with these differences:

- There is no dev server to make web requests, so the app only reaches sites that let other pages read them (CORS). The page says so when a request fails for that reason. On a page with `https`, sites with `http` fail too.
- Each visitor's browser downloads the fonts from the PebbleOS repository on GitHub. They are not in `dist/`, because PebbleOS has no licence file for some of them.
- Everything in the app and in `src/pkjs/` is public, including any API key.

## What differs from the watch

- **Smoothed edges** of thick lines and curves can differ by single pixels.
- **Roboto** is drawn from an outline font by the browser, so single pixels can differ. All other fonts are bitmaps.
- **Emoji** show as a box.
- **Health history** is made up from the day's totals in the panel.
- **The timeline peek** appears in one step, without its animation, and always announces the same alarm.
- **The firmware version** and serial number are placeholders.
- **The proxy** is the preview's own version. It skips the messages between watch and phone, so requests are faster than on the watch.
- **Globals** of the browser that the watch lacks, such as `TextEncoder` and `btoa`, also work in the preview. `pnpm typecheck` finds them.
- **Memory and speed** are your computer's. Check the real limits in the Pebble emulator.

Not in the preview yet: vector images, your own font resources, dictation, QR codes, some drawing calls, your own C code and the settings page of an app. The [README](../README.md#not-there-yet) has the full list. Importing a module that is missing shows an error that names it.

## What was compared with the watch

- `alloy-types` is hand-written from the official examples and the Moddable sources, and does not cover every module.
- Storage, files, messages, `fetch`, WebSocket, location and the accelerometer gave the same results in the Pebble emulator and the preview, in two test apps. The compass, health and the other sensors follow the sources of SDK 4.44 only. Nothing beyond drawing was compared with a watch.
- A test app for Piu, with ten screens of layout, skins, images, text, scrolling and drawing, logged the same values in the Pebble emulator and the preview. Eight screens gave the same pixels on both watches. The other two differ on the edges of round corners, by at most 146 pixels. Touch and running transitions in Piu follow the sources only.

The app does build with SDK 4.44 and run in the Pebble emulator. On one test screen, 381 of the 45,600 pixels differed between the emulator and the preview, all of them on smoothed edges and line ends. A watchface with text and filled rectangles gave the same pixels as the emulator on both watches.
