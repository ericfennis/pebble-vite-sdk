/** The frame in which the app runs. Closing it ends the app with all its timers, listeners and requests. */
import { type Device, type DeviceState, device } from "./device.js";
import { element } from "./dom.js";
import type { Wake } from "./wakeup.js";
import type { Platform } from "./watches.js";

/** What the page gives to the app's frame. */
export interface Host {
  platform: Platform;
  watchface: boolean;
  uuid: string;
  /** The panel's values. */
  state: Readonly<DeviceState>;
  /** The wakeup that starts the app; without one, the user does. */
  wake: Wake | undefined;
  /** Called once, when the app is about to start. */
  connect(app: RunningApp): void;
  /** There is something new to paint. */
  changed(): void;
  showError(error: unknown): void;
}

/** What the page gets from the app's frame. */
export interface RunningApp {
  /** The frame has its own copy, which hears from the page's one. */
  device: Device;
  /** Fills in the screen's pixels, as red, green, blue and opacity. */
  paint(pixels: Uint8ClampedArray): void;
}

export interface AppFrame extends HTMLIFrameElement {
  host: Host;
}

const TO_APP = ["buttonUp", "touch", "handled", "shake", "doubleTap", "wakeup"] as const;
const FROM_APP = ["vibrate", "backlight", "wakeupsChanged", "close", "problem"] as const;

/** Lets the page's device and the app's hear each other. Returns a function that ends it. */
export function connectDevices(page: Device, app: Device): () => void {
  const forward = <K extends Parameters<Device["on"]>[0]>(from: Device, to: Device, topic: K): (() => void) =>
    from.on(topic, (value) => to.emit(topic, value));
  const state = Object.keys(page.state) as (keyof DeviceState)[];
  const ends = [
    ...state.map((key) => page.on(key, (value) => app.set(key, value))),
    // Back leaves the app, unless the app listens to it.
    page.on("buttonDown", (name) => {
      if (name === "back" && !app.overridesBack) app.emit("close", undefined);
      else app.emit("buttonDown", name);
    }),
    ...TO_APP.map((topic) => forward(page, app, topic)),
    ...FROM_APP.map((topic) => forward(app, page, topic)),
  ];
  return () => ends.forEach((end) => end());
}

/** Imports the module at `url` in a new frame. Returns a function that closes the frame. */
export function openFrame(url: string, host: Host): () => void {
  let disconnect = (): void => {};
  let open = true;
  const frame = Object.assign(element("iframe", { title: "The app", tabIndex: -1 }), {
    host: {
      ...host,
      connect(app) {
        if (!open) return;
        disconnect = connectDevices(device, app.device);
        host.connect(app);
      },
      changed: () => open && host.changed(),
      showError: (error) => open && host.showError(error),
    } satisfies Host,
  });
  frame.setAttribute("aria-hidden", "true");
  // It has the page's own address and storage, and nothing else from it.
  frame.srcdoc =
    '<!doctype html><script type="module">' +
    `import(${JSON.stringify(url).replaceAll("<", "\\u003c")}).catch((error) => frameElement.host.showError(error));` +
    "</script>";
  document.body.append(frame);
  return () => {
    if (!open) return;
    open = false;
    disconnect();
    frame.remove();
  };
}
