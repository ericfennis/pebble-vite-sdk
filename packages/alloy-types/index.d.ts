/**
 * Starter typings for the Pebble Alloy runtime.
 *
 * Hand-written from the official examples and guides, and deliberately small:
 * it covers the globals, Poco drawing, buttons and sensors. It is the contract that the
 * browser preview (`alloy-emulator`) implements, so grow the two together.
 * The Moddable SDK ships fuller typings; generating this file from those is a
 * later step.
 */

// ---------------------------------------------------------------- globals

interface AlloyScreen {
  readonly width: number;
  readonly height: number;
  /** True on round displays (gabbro). */
  readonly round: boolean;
  /** True on colour displays. */
  readonly color: boolean;
}

interface AlloyTimeEvent {
  readonly date: Date;
}

interface AlloyWatchEventMap {
  /** Time events also fire once, right after the listener is added. */
  secondchange: AlloyTimeEvent;
  minutechange: AlloyTimeEvent;
  hourchange: AlloyTimeEvent;
  daychange: AlloyTimeEvent;
  /** Watchfaces only: the timeline peek covers or uncovers part of the screen. */
  resize: void;
  /** `watch.connected` changed. */
  connected: void;
  /** False when something covers the app, true when it is back; before and after the change. */
  willFocus: boolean;
  didFocus: boolean;
  health: "significant" | "movement" | "sleep" | "metric" | "heart rate" | "heart rate variability";
  wakeup: { readonly id: number; readonly cookie: number };
  /** These three also fire once, right after the listener is added. */
  notifications: number;
  darkMode: boolean;
  backlight: boolean;
}

interface AlloyLight {
  /** True or false holds the backlight on or releases it; without a value it lights up for a moment. */
  (on?: boolean): void;
  /** Sets the backlight's colour, 0 to 255 per channel; `{}` restores the default. */
  (color: { r?: number; g?: number; b?: number }): void;
  readonly isColor: boolean;
}

interface AlloyWatch {
  addEventListener<K extends keyof AlloyWatchEventMap>(
    type: K,
    listener: (event: AlloyWatchEventMap[K]) => void,
  ): void;
  removeEventListener<K extends keyof AlloyWatchEventMap>(
    type: K,
    listener: (event: AlloyWatchEventMap[K]) => void,
  ): void;
  /** Whether the phone's Pebble app, and this app's JavaScript on the phone, can be reached. */
  readonly connected: { readonly app: boolean; readonly pebblekit: boolean };
  /** True when the user prefers a 12 hour clock. */
  readonly hour12: boolean;
  readonly quietTime: boolean;
  readonly muted: boolean;
  /** A number from PebbleOS; 11 is the Pebble Time 2. */
  readonly model: number;
  readonly firmwareVersion: { readonly major: number; readonly minor: number; readonly patch: number };
  readonly launch: {
    readonly reason: number;
    readonly arguments: number;
    readonly button?: "back" | "up" | "down" | "select";
    readonly quickLaunch?: "hold" | "tap" | "combo";
  };
  /** Set when a wakeup started the app. */
  readonly wake: { readonly id: number; readonly cookie: number } | undefined;
  /** When the next alarm goes off, in milliseconds since 1970. */
  readonly alarm: number | undefined;
  readonly light: AlloyLight;
  /** Closes the app. */
  exit(reason?: number): void;
}

interface AlloyTouchPoint {
  readonly x: number;
  readonly y: number;
  readonly id: number;
}

interface AlloyTouch {
  target?: unknown;
  /** The finger's position, an empty list once it lifts, or undefined when nothing changed. */
  sample(): AlloyTouchPoint[] | undefined;
  close(): void;
}

interface AlloyDevice {
  readonly sensor: {
    /** Apps only. Throws when `available` is false, which it always is in a watchface. */
    readonly Touch: {
      new (options: { onSample?(this: AlloyTouch): void; target?: unknown }): AlloyTouch;
      readonly available: boolean;
    };
  };
  readonly info: { readonly serialNumber: string; readonly language: string };
}

declare const screen: AlloyScreen;
declare const watch: AlloyWatch;
declare const device: AlloyDevice;
declare const console: { log(...args: unknown[]): void };

declare function setTimeout(callback: () => void, delay?: number): number;
declare function setInterval(callback: () => void, delay?: number): number;
declare function clearTimeout(id: number | undefined): void;
declare function clearInterval(id: number | undefined): void;

interface Math {
  /** XS extension: integer division. */
  idiv(a: number, b: number): number;
}

// ------------------------------------------------------------------ Poco

declare module "commodetto/Poco" {
  /** Opaque colour value from `makeColor`. */
  export type Color = number & { readonly __color?: unique symbol };

  export interface Font {
    readonly height: number;
    readonly ascent: number;
  }

  export interface FontConstructor {
    new (name: string, size: number): Font;
  }

  export interface Bitmap {
    readonly width: number;
    readonly height: number;
  }

  export default class Poco {
    constructor(screen: AlloyScreen);

    readonly width: number;
    readonly height: number;
    /** Area not covered by system overlays such as timeline peek. */
    readonly unobstructed: { readonly width: number; readonly height: number };

    /** Built-in Pebble fonts, e.g. `new render.Font("Bitham-Black", 30)`. */
    readonly Font: FontConstructor;

    begin(x?: number, y?: number, width?: number, height?: number): void;
    end(): void;

    /** Limits drawing to an area. Call without arguments to restore the last one. */
    clip(x: number, y: number, width: number, height: number): void;
    clip(): void;
    /** Moves the point that coordinates count from. Call without arguments to restore it. */
    origin(x: number, y: number): void;
    origin(): void;

    /** Each channel is 0 to 255; the watch keeps four levels of it. */
    makeColor(r: number, g: number, b: number): Color;
    /** A Pebble colour name, such as "red" or "cobalt blue". */
    makeColor(name: string): Color;

    fillRectangle(color: Color, x: number, y: number, width: number, height: number): void;
    drawPixel(color: Color, x: number, y: number): void;
    /** Filled. `corners` adds up 1 (top left), 2 (top right), 4 (bottom left), 8 (bottom right). */
    drawRoundRect(x: number, y: number, width: number, height: number, color: Color, radius?: number, corners?: number): void;
    /** A one pixel outline. */
    frameRoundRect(x: number, y: number, width: number, height: number, color: Color, radius?: number): void;
    drawLine(x1: number, y1: number, x2: number, y2: number, color: Color, thickness?: number): void;
    /** Filled. Angles in degrees, clockwise from 12 o'clock. */
    drawCircle(color: Color, cx: number, cy: number, radius: number, startAngle?: number, endAngle?: number): void;

    getTextWidth(text: string, font: Font): number;
    drawText(text: string, font: Font, color: Color, x: number, y: number): void;

    /** `sx`, `sy`, `sw` and `sh` pick a part of the bitmap; without them all of it is drawn. */
    drawBitmap(bitmap: Bitmap, x: number, y: number, sx?: number, sy?: number, sw?: number, sh?: number): void;

    /** A bitmap from `resources.media` in package.json, by its place in the list, from 1. */
    static PebbleBitmap: new (resource: number) => Bitmap;
  }
}

// --------------------------------------------------------------- buttons

/** Apps only: importing this in a watchface is an error. */
declare module "pebble/button" {
  export type ButtonType = "back" | "up" | "down" | "select";
  export type Recognizer = "raw" | "single" | "long" | "multi";

  export interface ButtonOptions {
    /** One button, or `types` for several. */
    type?: ButtonType;
    types?: ButtonType[];
    /** `count` is the number of clicks so far; `repeat` is true for clicks made by holding the button. */
    onPush(this: Button, down: number, type: ButtonType, recognizer: Recognizer, count: number, repeat: boolean): void;
    /** Every press and release. The default when nothing else is set. */
    raw?: boolean;
    /** `repeat` is the interval in milliseconds, from 30, while the button is held. */
    single?: boolean | { repeat?: number };
    /** Not for the back button. `delay` is 400 ms by default. */
    long?: boolean | { delay?: number };
    /** By default two clicks, at most 300 ms apart. */
    multi?: boolean | { min?: number; max?: number; lastOnly?: boolean; timeout?: number };
  }

  export default class Button {
    constructor(options: ButtonOptions);
    close(): void;
  }
}

// --------------------------------------------------------------- sensors

/*
 * One instance of each sensor can be open. With `onSample`, `sample()` gives
 * each new reading once and undefined after that; without it, always the
 * current one.
 */

declare module "embedded:sensor/Battery" {
  export interface BatterySample {
    readonly percent: number;
    readonly charging: boolean;
    readonly plugged: boolean;
  }

  export default class Battery {
    constructor(options?: { onSample?(this: Battery): void; target?: unknown });
    target?: unknown;
    sample(): BatterySample | undefined;
    close(): void;
  }
}

declare module "embedded:sensor/Accelerometer" {
  /** Metres per second squared; lying flat and face up, z is 9.8. */
  export interface AccelerometerSample {
    readonly x: number;
    readonly y: number;
    readonly z: number;
  }
  export type TapDirection = "x+" | "x-" | "y+" | "y-" | "z+" | "z-";

  export default class Accelerometer {
    constructor(options?: {
      onSample?(this: Accelerometer): void;
      onTap?(this: Accelerometer, direction: TapDirection): void;
      onDoubleTap?(this: Accelerometer, direction: TapDirection): void;
      target?: unknown;
    });
    target?: unknown;
    /** The watch samples 10, 25, 50 or 100 times per second. */
    configure(options: { hz?: number }): void;
    sample(): AccelerometerSample | undefined;
    close(): void;
  }
}

declare module "embedded:sensor/Compass" {
  export interface CompassSample {
    /** Degrees clockwise from magnetic north. */
    readonly heading: number;
  }

  export default class Compass {
    constructor(options?: { onSample?(this: Compass): void; target?: unknown });
    static readonly available: boolean;
    target?: unknown;
    /** `filter` is the smallest turn, in degrees, that gives a new sample. */
    configure(options: { filter?: number }): void;
    sample(): CompassSample | undefined;
    close(): void;
  }
}

declare module "pebble/vibes" {
  export default class Vibes {
    static shortPulse(): void;
    static longPulse(): void;
    static doublePulse(): void;
    /** Milliseconds on, off, on and so on. */
    static pattern(durations: number[]): void;
    static cancel(): void;
  }
}

declare module "pebble/health" {
  export type HealthMetric =
    | "step count"
    | "active seconds"
    | "walked distance"
    | "sleep seconds"
    | "sleep restful seconds"
    | "resting calories"
    | "active calories"
    | "heart rate"
    | "heart rate raw";

  /** Milliseconds since 1970. */
  export interface HealthRange {
    start: number;
    end: number;
  }

  export interface HealthMetricQuery extends Partial<HealthRange> {
    metric: HealthMetric;
    /** Default "sum". Heart rates have no sum, and the other metrics have nothing else. */
    aggregation?: "sum" | "average" | "min" | "max";
    scope?: "once" | "weekly" | "weekday or weekend" | "daily";
  }

  export interface HealthActivityQuery extends HealthRange {
    /** Adds up values such as `Health.activity.walk`. */
    activities: number;
    direction?: "past" | "future";
    /** Return true to go on. */
    callback?(activity: number, start: number, end: number): boolean;
  }

  export interface HealthMinute {
    readonly steps: number;
    readonly orientation: number;
    readonly vmc: number;
    readonly light: number;
    readonly heartRate: number;
  }

  const Health: {
    readonly metric: {
      /** The value of this moment. Only useful for heart rates; use `query` for the rest. */
      get(metric: HealthMetric): number;
      /** Without a range: today's total. */
      query(options: HealthMetricQuery): number;
      /** Adds up values of `Health.access`. */
      accessible(options: HealthMetricQuery & HealthRange): number;
      /** Sends the "metric" health event when the heart rate crosses the threshold. */
      readonly Alert: new (options: { metric: HealthMetric; threshold: number }) => { close(): void };
    };
    readonly activity: {
      /** What the wearer is doing, as a sum of the values below. */
      get(): number;
      iterate(options: HealthActivityQuery): void;
      accessible(options: HealthActivityQuery): number;
      readonly sleep: number;
      readonly restfulSleep: number;
      readonly walk: number;
      readonly run: number;
      readonly openWorkout: number;
    };
    readonly heartRate: {
      set samplePeriod(milliseconds: number);
      get samplePeriodExpiration(): number;
      set variabilitySamplePeriod(milliseconds: number);
      get variability(): number | undefined;
    };
    readonly history: {
      byMinute(options: HealthRange & { length: number }): (HealthMinute | undefined)[] & HealthRange;
    };
    readonly access: {
      readonly available: number;
      readonly permission: number;
      readonly supported: number;
      readonly data: number;
    };
    displayMeasurementSystem(metric: HealthMetric): "metric" | "imperial" | undefined;
  };
  export default Health;
}
