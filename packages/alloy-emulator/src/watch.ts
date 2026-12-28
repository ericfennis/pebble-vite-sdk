import { device } from "./device.js";
import type { Wake } from "./wakeup.js";
import { WATCHES } from "./watches.js";

// Launch reasons of PebbleOS.
const LAUNCHED_BY_USER = 1;
const LAUNCHED_BY_WAKEUP = 3;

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

const MOVEMENT = ["steps", "distance", "activeMinutes", "activeCalories", "restingCalories", "activity"] as const;
const SLEEP = ["sleepMinutes", "restfulSleepMinutes"] as const;

/** Stands in for the `watch` global: a running clock, and the state set in the preview. */
export class EmulatedWatch implements AlloyWatch {
  readonly model: number = WATCHES[device.platform].model;
  /** A placeholder; the preview is no particular version. */
  readonly firmwareVersion = { major: 4, minor: 9, patch: 0 };
  readonly launch: { reason: number; arguments: number };
  readonly wake: Wake | undefined;
  readonly #listeners = new Map<string, Listener[]>();
  #ticking = false;

  /** `wake` is the wakeup that starts the app; otherwise the user does. */
  constructor(wake?: Wake) {
    this.wake = wake;
    this.launch = { reason: wake ? LAUNCHED_BY_WAKEUP : LAUNCHED_BY_USER, arguments: 0 };
    device.on("wakeup", (wake) => this.#dispatch("wakeup", () => ({ ...wake })));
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

  light(...on: [boolean?]): void {
    if (on.length) device.holdLight(!!on[0]);
    else device.flashLight();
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
