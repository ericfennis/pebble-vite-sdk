/** Runs the app in its frame: puts the watch's globals in place, and connects them to the preview page. */
import { type Resource, loadBitmaps } from "./bitmaps.js";
import { device } from "./device.js";
import { extendEngine } from "./engine.js";
import { loadFonts } from "./fonts.js";
import type { AppFrame } from "./frame.js";
import HTTPClient from "./http-client.js";
import { link } from "./link.js";
import { drawPeek } from "./peek.js";
import { type PhoneCode, startPhone } from "./phone.js";
import { startPiu } from "./piu/host.js";
import { piu } from "./piu/index.js";
import { type PiuImage, loadPiuImages } from "./piu/texture.js";
import { EmulatedScreen, peekVisible } from "./screen.js";
import { WatchStorage, files, keyValue, openStorage } from "./storage.js";
import { EmulatedTouch } from "./touch.js";
import { EmulatedWatch } from "./watch.js";
import type { Platform } from "./watches.js";
import { nativeFetch, useRelay } from "./web-request.js";
import { WatchHeaders, WatchWebSocket, watchFetch } from "./web.js";
import WebSocketClient from "./websocket-client.js";

const deviceGlobal: AlloyDevice = {
  sensor: { Touch: EmulatedTouch },
  info: { serialNumber: "PREVIEW", language: "en_US" },
  network: {
    http: { io: HTTPClient, protocol: "http" },
    https: { io: HTTPClient, protocol: "https" },
    ws: { io: WebSocketClient, secure: false },
    wss: { io: WebSocketClient, secure: true },
  },
  // The types follow from the arguments, which a cast is needed for.
  files: files as unknown as AlloyDirectory,
  keyValue: keyValue as unknown as AlloyDevice["keyValue"],
};

function install(globals: Record<string, unknown>): void {
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
}

async function readFont(url: string): Promise<ArrayBuffer> {
  const response = await nativeFetch(url);
  if (!response.ok) throw new Error(await response.text());
  return response.arrayBuffer();
}

export interface AppOptions {
  phone: PhoneCode;
  /** Where the dev server makes web requests for the app, if there is one. */
  relayUrl?: string;
  /** Where the PebbleOS font files are. */
  fontsUrl: string;
  /** The images for each watch that the app is for. */
  resources: Partial<Record<Platform, Resource[]>>;
  /** The images of manifest.json, for Piu. */
  piuImages: Partial<Record<Platform, PiuImage[]>>;
  /** Imports the app, after everything it relies on is in place. */
  load: () => Promise<unknown>;
}

export async function startApp({ phone, relayUrl, fontsUrl, resources, piuImages, load }: AppOptions): Promise<void> {
  const { host } = window.frameElement as AppFrame;
  window.addEventListener("error", (event) => host.showError(event.error ?? event.message));
  window.addEventListener("unhandledrejection", (event) => host.showError(event.reason));

  device.platform = host.platform;
  device.watchface = host.watchface;
  // Takes the browser's own localStorage, before the app's replaces it.
  openStorage(host.uuid, window.localStorage);
  const screen = new EmulatedScreen();
  useRelay(relayUrl);
  extendEngine();
  await Promise.all([
    loadFonts((file) => readFont(`${fontsUrl}/${file}`)),
    loadBitmaps(resources[device.platform] ?? []),
    loadPiuImages(piuImages[device.platform] ?? []),
    startPiu(screen),
  ]);

  // The panel can have changed while the fonts loaded.
  device.restore(host.state);
  install({
    screen,
    watch: new EmulatedWatch(host.wake),
    device: deviceGlobal,
    localStorage: new WatchStorage(),
    fetch: watchFetch,
    Headers: WatchHeaders,
    WebSocket: WatchWebSocket,
    ...piu,
  });
  device.on("handled", () => device.flashLight());
  device.on("timelinePeek", host.changed);
  screen.onFrame = host.changed;
  host.connect({
    device,
    paint(pixels) {
      let shown = screen.framebuffer;
      if (peekVisible()) {
        shown = shown.copy();
        drawPeek(shown, device.platform);
      }
      shown.toRGBA(pixels);
    },
  });

  const app = load();
  // The phone starts later than the watch, so its first message finds the app ready. The app can
  // also wait for the phone while it loads.
  const patience = new Promise((done) => setTimeout(done, 2000));
  void Promise.race([app.catch(() => {}), link.used, patience]).then(() => startPhone(phone));
  await app;
  // An app that draws nothing has a black screen.
  host.changed();
}
