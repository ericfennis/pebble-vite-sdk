import type { Platform } from "./watches.js";

/**
 * Everything about the simulated watch that the preview's controls can change.
 * The stand-ins for the watch's modules read it and listen to it.
 */
export type ButtonName = "back" | "up" | "select" | "down";

const DEFAULTS = {
  batteryPercent: 80,
  charging: false,
  /** The phone's Pebble app, and the JavaScript part of this app on it. */
  phoneConnected: true,
  pebblekitConnected: true,
  /** Degrees; positive when the right or the top edge points down. */
  tiltRight: 0,
  tiltForward: 0,
  /** Degrees clockwise from magnetic north. */
  heading: 0,
  heartRate: 72,
  steps: 4200,
  /** Metres. */
  distance: 3100,
  activeMinutes: 45,
  sleepMinutes: 440,
  restfulSleepMinutes: 130,
  activeCalories: 210,
  restingCalories: 900,
  /** Where the phone says it is. */
  locationKnown: true,
  latitude: 37.4419,
  longitude: -122.143,
  /** Metres. */
  accuracy: 20,
  /** A key of `Health.activity`, or "none". */
  activity: "none",
  hour12: false,
  /** The system's notice of an upcoming event, over the bottom of a watchface. */
  timelinePeek: false,
  /** A system window on top of the app. */
  covered: false,
};

export type DeviceState = typeof DEFAULTS;

export interface TouchPoint {
  x: number;
  y: number;
}

interface Actions {
  buttonDown: ButtonName;
  buttonUp: ButtonName;
  /** The finger's position, or undefined when it lifts. */
  touch: TouchPoint | undefined;
  /** The user does something that turns the backlight on for a while. */
  handled: void;
  shake: void;
  doubleTap: void;
  /** Milliseconds on, off, on and so on. An empty list stops the motor. */
  vibrate: number[];
  backlight: boolean;
  /** The heart rate crossed the app's threshold. */
  healthAlert: void;
  wakeup: { id: number; cookie: number };
  wakeupsChanged: void;
  /** The app leaves the screen. */
  close: void;
  /** Something that goes wrong on the watch without any error; the preview explains it. */
  problem: string;
}

type Topics = DeviceState & Actions;
type Handler = (value: never) => void;

export class Device {
  /** Set before the app starts; it does not change while it runs. */
  platform: Platform = "emery";
  /** Watchfaces get no buttons or touch; apps do not see the timeline peek. */
  watchface = false;
  /** Set while the app listens to the back button, which closes it otherwise. */
  overridesBack = false;
  readonly #state: DeviceState = { ...DEFAULTS };
  readonly #handlers = new Map<keyof Topics, Set<Handler>>();
  #lightHeld = false;
  #lightTimer: ReturnType<typeof setTimeout> | undefined;

  get state(): Readonly<DeviceState> {
    return this.#state;
  }

  get lightOn(): boolean {
    return this.#lightHeld || this.#lightTimer !== undefined;
  }

  set<K extends keyof DeviceState>(key: K, value: DeviceState[K]): void {
    if (this.#state[key] === value) return;
    this.#state[key] = value;
    this.emit(key, value as Topics[K]);
  }

  /** Takes over saved values, without telling anyone. */
  restore(saved: Partial<DeviceState>): void {
    for (const key of Object.keys(DEFAULTS) as (keyof DeviceState)[]) {
      if (typeof saved[key] === typeof DEFAULTS[key]) Object.assign(this.#state, { [key]: saved[key] });
    }
  }

  /** Returns a function that stops listening. */
  on<K extends keyof Topics>(topic: K, handler: (value: Topics[K]) => void): () => void {
    let handlers = this.#handlers.get(topic);
    if (!handlers) this.#handlers.set(topic, (handlers = new Set()));
    // Wrapped, so that adding one function twice gives two subscriptions.
    const entry: Handler = (value) => handler(value);
    handlers.add(entry);
    return () => handlers.delete(entry);
  }

  emit<K extends keyof Topics>(topic: K, value: Topics[K]): void {
    for (const handler of [...(this.#handlers.get(topic) ?? [])]) {
      (handler as (value: Topics[K]) => void)(value);
    }
  }

  /** Keeps the backlight on, or lets it go off. */
  holdLight(on: boolean): void {
    this.#changeLight(() => {
      this.#lightHeld = on;
      if (!on) this.#stopLightTimer();
    });
  }

  /** Lights up for a few seconds, as a button press does. */
  flashLight(): void {
    this.#changeLight(() => {
      this.#stopLightTimer();
      this.#lightTimer = setTimeout(() => this.#changeLight(() => this.#stopLightTimer()), 3000);
    });
  }

  #stopLightTimer(): void {
    clearTimeout(this.#lightTimer);
    this.#lightTimer = undefined;
  }

  #changeLight(change: () => void): void {
    const before = this.lightOn;
    change();
    if (this.lightOn !== before) this.emit("backlight", this.lightOn);
  }
}

export const device = new Device();
