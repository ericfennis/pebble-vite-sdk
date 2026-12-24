import { device } from "./device.js";

const UNITS = { secondchange: 1000, minutechange: 60_000, hourchange: 3_600_000, daychange: 86_400_000 };
type TimeEvent = keyof typeof UNITS;
type Listener = (event: never) => void;

const isTimeEvent = (type: string): type is TimeEvent => Object.hasOwn(UNITS, type);

/** Which clock changes happened between two moments, in local time. */
export function changesBetween(before: Date, now: Date): TimeEvent[] {
  const local = (date: Date): number => date.getTime() - date.getTimezoneOffset() * 60_000;
  return (Object.keys(UNITS) as TimeEvent[]).filter(
    (type) => Math.floor(local(before) / UNITS[type]) !== Math.floor(local(now) / UNITS[type]),
  );
}

/** Events that report the current value as soon as a listener is added. */
const STATES: Partial<Record<keyof AlloyWatchEventMap, () => unknown>> = {
  notifications: () => device.state.notifications,
  darkMode: () => device.state.darkMode,
  backlight: () => device.lightOn,
};

const MOVEMENT = ["steps", "distance", "activeMinutes", "activeCalories", "restingCalories", "activity"] as const;
const SLEEP = ["sleepMinutes", "restfulSleepMinutes"] as const;

/** `watch.light(true)` and so on, with its `isColor` property. */
const light: AlloyWatch["light"] = Object.assign(
  (...args: [(boolean | { r?: number; g?: number; b?: number })?]): void => {
    const [value] = args;
    if (!args.length) device.flashLight();
    else if (value && typeof value === "object") {
      const { r, g, b } = value;
      const custom = r !== undefined || g !== undefined || b !== undefined;
      device.lightColor = custom ? `rgb(${[r, g, b].map((v = 0) => v & 255).join(" ")})` : "#fff";
      device.emit("backlight", device.lightOn);
    } else device.holdLight(!!value);
  },
  { isColor: true },
);

/** Stands in for the `watch` global: a running clock, and the state set in the preview. */
export class EmulatedWatch implements AlloyWatch {
  /** The number of the Pebble Time 2 in PebbleOS. */
  readonly model = 11;
  /** A placeholder; the preview is no particular version. */
  readonly firmwareVersion = { major: 4, minor: 9, patch: 0 };
  readonly launch = { reason: 1, arguments: 0, button: "select" as const };
  readonly wake = undefined;
  readonly alarm = undefined;
  readonly muted = false;
  readonly light = light;
  readonly #listeners = new Map<string, Listener[]>();
  #ticking = false;

  constructor() {
    for (const key of ["phoneConnected", "pebblekitConnected"] as const) {
      device.on(key, () => this.#dispatch("connected", undefined));
    }
    device.on("timelinePeek", () => {
      if (device.watchface) this.#dispatch("resize", undefined);
    });
    device.on("covered", (covered) => {
      this.#dispatch("willFocus", !covered);
      this.#dispatch("didFocus", !covered);
    });
    for (const event of ["notifications", "darkMode", "backlight"] as const) {
      device.on(event, () => this.#dispatch(event, STATES[event]!()));
    }
    for (const key of MOVEMENT) device.on(key, () => this.#dispatch("health", "movement"));
    for (const key of SLEEP) device.on(key, () => this.#dispatch("health", "sleep"));
    device.on("heartRate", () => this.#dispatch("health", "heart rate"));
    device.on("healthAlert", () => this.#dispatch("health", "metric"));
  }

  get connected(): { app: boolean; pebblekit: boolean } {
    const { phoneConnected, pebblekitConnected } = device.state;
    // Without the phone there is no JavaScript on it either.
    return { app: phoneConnected, pebblekit: phoneConnected && pebblekitConnected };
  }

  get hour12(): boolean {
    return device.state.hour12;
  }

  get quietTime(): boolean {
    return device.state.quietTime;
  }

  exit(_reason?: number): void {
    device.emit("close", undefined);
  }

  addEventListener<K extends keyof AlloyWatchEventMap>(
    type: K,
    listener: (event: AlloyWatchEventMap[K]) => void,
  ): void {
    const listeners = this.#listeners.get(type) ?? [];
    this.#listeners.set(type, [...listeners, listener as Listener]);
    const current = STATES[type];
    if (current) setTimeout(() => (listener as (value: unknown) => void)(current()), 0);
    // PebbleOS sends this one to every listener each time.
    if (type === "health") setTimeout(() => this.#dispatch("health", "significant"), 0);
    if (!isTimeEvent(type)) return;
    // The watch reports the time once right away, then on every change.
    const time = listener as (event: AlloyTimeEvent) => void;
    setTimeout(() => time({ date: new Date() }), 0);
    if (!this.#ticking) {
      this.#ticking = true;
      this.#tick(new Date());
    }
  }

  removeEventListener<K extends keyof AlloyWatchEventMap>(
    type: K,
    listener: (event: AlloyWatchEventMap[K]) => void,
  ): void {
    const listeners = this.#listeners.get(type) ?? [];
    const index = listeners.indexOf(listener as Listener);
    if (index >= 0) this.#listeners.set(type, listeners.toSpliced(index, 1));
  }

  #tick(before: Date): void {
    // Aim just past the second, so an early timer cannot repeat the old one.
    setTimeout(() => {
      const now = new Date();
      this.#tick(now);
      for (const type of changesBetween(before, now)) {
        this.#dispatch(type, () => ({ date: new Date(now) }));
      }
    }, 1050 - (Date.now() % 1000));
  }

  /** `value` can be a function that makes a new value for each listener. */
  #dispatch(type: keyof AlloyWatchEventMap, value: unknown): void {
    for (const listener of this.#listeners.get(type) ?? []) {
      (listener as (event: unknown) => void)(typeof value === "function" ? value() : value);
    }
  }
}
