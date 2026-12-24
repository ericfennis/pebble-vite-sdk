/** The browser's `embedded:sensor/Location`, and the phone's own geolocation. */
import type { LocationOptions, LocationSample } from "embedded:sensor/Location";
import { device } from "./device.js";
import { type Endpoint, link } from "./link.js";

const POSITION_KEYS = ["locationKnown", "latitude", "longitude", "accuracy"] as const;

/** Calls back once for values that change together. */
function onMove(moved: () => void): () => void {
  let queued = false;
  let stopped = false;
  const stops = POSITION_KEYS.map((key) =>
    device.on(key, () => {
      if (queued) return;
      queued = true;
      queueMicrotask(() => {
        queued = false;
        if (!stopped) moved();
      });
    }),
  );
  return () => {
    stopped = true;
    stops.forEach((stop) => stop());
  };
}

let busy = false;

class Location {
  target?: unknown;
  readonly #endpoint: Endpoint = { takes: () => false, receive() {}, writable() {}, suspend() {} };
  #sample: LocationSample | undefined;
  #stop: (() => void) | undefined;
  #closed = false;

  constructor(options: LocationOptions) {
    if (busy) throw new Error("single instance only");
    busy = true;
    if ("target" in options) this.target = options.target;
    link.open(this.#endpoint);
    void link.proxyReady().then(() => {
      if (this.#closed) return;
      const report = (): void => {
        const { locationKnown, latitude, longitude, accuracy } = device.state;
        if (!link.connected) return;
        if (!locationKnown) {
          this.#stop?.();
          options.onError?.call(this as never, new Error("get location failed"));
          return;
        }
        this.#sample = { latitude, longitude, accuracy, timestamp: Date.now() };
        options.onSample?.call(this as never);
      };
      this.#stop = onMove(report);
      report();
    });
  }

  configure(_options?: { enableHighAccuracy?: boolean; timeout?: number; maximumAge?: number }): void {}

  /** Each position once. */
  sample(): LocationSample | undefined {
    const sample = this.#sample;
    this.#sample = undefined;
    return sample;
  }

  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    busy = false;
    this.#stop?.();
    link.close(this.#endpoint);
  }
}

type Found = (position: { coords: object; timestamp: number }) => void;
type Failed = (error: { code: number; message: string }) => void;
const watches = new Map<number, () => void>();
let lastWatch = 0;

function tell(found: Found, failed?: Failed): void {
  const { locationKnown, latitude, longitude, accuracy } = device.state;
  if (!locationKnown) return failed?.({ code: 2, message: "position unavailable" });
  const unknown = { altitude: null, altitudeAccuracy: null, heading: null, speed: null };
  found({ coords: { latitude, longitude, accuracy, ...unknown }, timestamp: Date.now() });
}

/** `navigator.geolocation` in the phone's JavaScript, at the place set in the panel. */
export const phoneGeolocation = {
  getCurrentPosition(found: Found, failed?: Failed): void {
    setTimeout(() => tell(found, failed), 0);
  },
  watchPosition(found: Found, failed?: Failed): number {
    const id = ++lastWatch;
    watches.set(id, onMove(() => tell(found, failed)));
    setTimeout(() => watches.has(id) && tell(found, failed), 0);
    return id;
  },
  clearWatch(id: number): void {
    watches.get(id)?.();
    watches.delete(id);
  },
};

const Checked: typeof import("embedded:sensor/Location").default = Location;
export default Checked;
