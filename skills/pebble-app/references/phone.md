# The web, location and messages

The watch has no internet of its own. The app's second script, `src/pkjs/index.js`, runs in the Pebble app on the phone and passes requests on.

## Setting up web requests and location

1. Install the proxy into the app's own folder:
   ```bash
   npm install @moddable/pebbleproxy -w <name> --install-strategy=nested
   ```
   Without that option npm puts it in the root's `node_modules`, and `pebble build` stops with `Missing library for @moddable/pebbleproxy`. If it is already there, uninstall it with `-w <name>` first.
2. Put this in `src/pkjs/index.js`:
   ```js
   const proxy = require("@moddable/pebbleproxy");

   Pebble.addEventListener("ready", proxy.readyReceived);
   Pebble.addEventListener("appmessage", (event) => {
     if (proxy.appMessageReceived(event)) return;
     // The app's own messages.
   });
   ```
3. Declare what the phone may do, in `package.json` under `pebble`. Without it the phone refuses requests. Each domain covers its subdomains:
   ```json
   "usesPermissions": [
     {
       "name": "Internet",
       "parameters": { "domains": ["open-meteo.com"] },
       "reason": "To get the forecast",
       "required": true
     }
   ]
   ```
   Location needs an entry with the name `Location`, and `"capabilities": ["location"]` next to `usesPermissions`. Permissions are explained in https://developer.repebble.com/guides/llms-full.txt; search for `usesPermissions`.

## Making requests

Follow [../examples/web-request.ts](../examples/web-request.ts). It handles what goes wrong with SDK 4.44:

- **Too early.** A request in the same moment that `watch.connected.pebblekit` becomes true crashed the app in the emulator every time, with `output_begin failed`. Waiting a second helped every time.
- **No answer.** When the phone cannot reach the site, `fetch` never settles. Race it against a timer.
- **No phone.** Keep the last value in `localStorage`, show it at once, and retry later.

Ask for little: the answer has to fit in the app's memory. Never put a secret key in an app, because anyone can unpack it.

## Location

`embedded:sensor/Location` gives one position. Close it once `sample()` returned something.

## Messages to your own phone code

`pebble/message` sends and receives. This needs no proxy.

- `keys` holds the same names in the same order as `pebble.messageKeys` in `package.json`.
- Write only after `onWritable`, one message per call.
- Read inside `onReadable`: the next message replaces the one before.

## Storage

`localStorage` holds text only: at most 2045 bytes per value and 8 KB in total. `device.keyValue` and `device.files` are for binary data; their rules are in the typings.
