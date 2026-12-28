/// <reference path="./piu.d.ts" />
/**
 * Typings for the Pebble Alloy runtime of SDK 4.44, without the web's own
 * globals, which are in web.d.ts.
 *
 * Hand-written, and deliberately small. It is the contract that the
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
  health: "significant" | "movement" | "sleep" | "metric" | "heart rate";
  wakeup: { readonly id: number; readonly cookie: number };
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
  /** A number from PebbleOS; 11 is the Pebble Time 2. */
  readonly model: number;
  readonly firmwareVersion: { readonly major: number; readonly minor: number; readonly patch: number };
  readonly launch: { readonly reason: number; readonly arguments: number };
  /** Set when a wakeup started the app. */
  readonly wake: { readonly id: number; readonly cookie: number } | undefined;
  /** True or false holds the backlight on or releases it; without a value it lights up for a moment. */
  light(on?: boolean): void;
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

/** Keys are at most 63 bytes, values 2045 bytes and a store 8 KB. */
interface AlloyKeyValue<Value> extends Iterable<string> {
  format: "string" | "buffer";
  read(key: string): Value | undefined;
  write(key: string, value: Value | (Value extends string ? number : ArrayBufferView)): void;
  delete(key: string): void;
  close(): void;
}

interface AlloyFileStatus {
  /** Not for directories. */
  readonly size?: number;
  isFile(): boolean;
  isDirectory(): boolean;
  isSymbolicLink(): boolean;
}

interface AlloyFile {
  /** Reading past the end is an error. */
  read(count: number, position: number): ArrayBuffer;
  /** Returns the number of bytes read. */
  read(into: ArrayBuffer | ArrayBufferView, position: number): number;
  /** Each part of a file can be written once. To write it again, delete the file first. */
  write(data: ArrayBuffer | ArrayBufferView, position: number): void;
  status(): AlloyFileStatus;
  flush(): void;
  close(): void;
}

interface AlloyDirectory extends Iterable<string> {
  /** A new file needs a `size`, which stays. "r+" and "w+" keep what is in a file. SDK 4.44 also has "overwrite", but cannot write to such a file. */
  openFile(options: { path: string; mode?: "r" | "r+" | "w+"; size?: number }): AlloyFile;
  /** End the path with a slash: it goes in front of the names as it is. */
  openDirectory(options: { path: string }): AlloyDirectory;
  /** A directory only exists while it holds a file. */
  createDirectory(path: string): boolean;
  /** False when there is no such file. */
  delete(path: string): boolean;
  status(path: string): AlloyFileStatus;
  scan(path?: string): IterableIterator<string>;
  close(): void;
}

interface AlloyDevice {
  readonly sensor: {
    /** Apps only; a watchface hears nothing. */
    readonly Touch: new (options: { onSample?(this: AlloyTouch): void; target?: unknown }) => AlloyTouch;
  };
  /** The classes for requests, with the options that pick the protocol. */
  readonly network: {
    readonly http: { readonly io: typeof import("embedded:network/http/client").default; readonly protocol: "http" };
    readonly https: { readonly io: typeof import("embedded:network/http/client").default; readonly protocol: "https" };
    readonly ws: { readonly io: typeof import("embedded:network/websocket/client").default; readonly secure: false };
    readonly wss: { readonly io: typeof import("embedded:network/websocket/client").default; readonly secure: true };
  };
  readonly files: AlloyDirectory;
  readonly keyValue: {
    /** `path` is a name of at most 26 bytes. Open each store once: a second time crashes the app. */
    open(options: { path: string; format: "string"; mode?: "r" | "r+" }): AlloyKeyValue<string>;
    open(options: { path: string; format?: "buffer"; mode?: "r" | "r+" }): AlloyKeyValue<ArrayBuffer>;
  };
  readonly info: { readonly serialNumber: string; readonly language: string };
}

declare const screen: AlloyScreen;
declare const watch: AlloyWatch;
declare const device: AlloyDevice;
declare const console: { log(...args: unknown[]): void };

declare function setTimeout(callback: () => void, delay?: number): number;
declare function setInterval(callback: () => void, delay?: number): number;
declare function setImmediate(callback: () => void): number;
declare function clearImmediate(id: number | undefined): void;
declare function clearTimeout(id: number | undefined): void;
declare function clearInterval(id: number | undefined): void;

/** Writes to the log, without a new line at the end. */
declare function trace(...args: unknown[]): void;

// Extensions of XS, the watch's JavaScript engine.
interface Math {
  /** Integer division. */
  idiv(a: number, b: number): number;
}
interface ArrayBufferConstructor {
  fromString(text: string): ArrayBuffer;
}
interface ArrayBuffer {
  concat(...parts: (ArrayBuffer | ArrayBufferView)[]): ArrayBuffer;
}
interface StringConstructor {
  fromArrayBuffer(buffer: ArrayBuffer): string;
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
  /** Thousandths of gravity, negative on the axis that points up: lying flat and face up, z is -1000. */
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
    /** Degrees counterclockwise from magnetic north, so east is 270. */
    readonly heading: number;
  }

  export default class Compass {
    constructor(options?: { onSample?(this: Compass): void; target?: unknown });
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

declare module "pebble/wakeup" {
  /** Starts the app at a time, also when it is not running. */
  const WakeUp: {
    /**
     * Returns the id of the wakeup. `time` is in milliseconds since 1970 and is cut off to seconds. `cookie`
     * is a whole number of your own, which comes back in `watch.wake` or the "wakeup" event. With `notifyIfMissed` the watch tells the user when
     * it was off at that time. All three are needed; the watch gives an error without the last one.
     *
     * An error with -4 means that the time is not in the future, -7 that the app has 8 wakeups already, and
     * -8 that it has another one less than a minute away.
     */
    schedule(time: number, cookie: number, notifyIfMissed: boolean): number;
    /** `time` only means something when `scheduled` is true. */
    query(id: number): { time: number; scheduled: boolean };
    /** Without an id: all of the app's wakeups. */
    cancel(id?: number): void;
  };
  export default WakeUp;
}

declare module "timer" {
  export type TimerCallback = (timer: Timer) => void;

  /** One that does not repeat is gone after it fires. */
  class Timer {
    private constructor();
    private readonly brand: unknown;
    /** Fires after `interval` milliseconds, and then every `repeat` milliseconds unless that is 0. */
    static set(callback: TimerCallback, interval?: number, repeat?: number): Timer;
    static repeat(callback: TimerCallback, interval: number): Timer;
    /** Changes the times of a timer. Without an interval it pauses. */
    static schedule(timer: Timer, interval?: number, repeat?: number): void;
    static clear(timer: Timer | undefined | null): void;
    /** Stops the whole app for a while. */
    static delay(milliseconds: number): void;
  }
  export default Timer;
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

declare module "embedded:storage/files" {
  /** The same as `device.files`. */
  const files: AlloyDirectory;
  export default files;
}

// ------------------------------------------------------------- the phone

/*
 * These need the app's JavaScript on the phone, src/pkjs/index.js. All but
 * `pebble/message` need @moddable/pebbleproxy in it too.
 */

declare module "pebble/message" {
  /** Numbers are whole numbers of 32 bits. */
  export type MessageValue = string | number | boolean | ArrayBuffer | ArrayBufferView;

  export interface MessageOptions {
    /** The same names in the same order as `pebble.messageKeys` in package.json, or names with their numbers. */
    keys?: string[] | Map<string, number>;
    format?: "map";
    /** The largest message to and from the watch, in bytes. The first instance decides. */
    input?: number;
    output?: number;
    target?: unknown;
    /** Read the message right away: the next one replaces it. */
    onReadable?(this: Message, count: number): void;
    /** One message can be written, until the next call. */
    onWritable?(this: Message): void;
    /** Writing is not possible until the next `onWritable`. */
    onSuspend?(this: Message): void;
  }

  export default class Message {
    constructor(options?: MessageOptions);
    target?: unknown;
    readonly format: "map";
    readonly input: number;
    readonly output: number;
    /** Throws when there is no message. */
    read(): Map<string | number, string | number | ArrayBuffer>;
    write(message: Map<string | number, MessageValue>): void;
    close(): void;
  }
}

declare module "embedded:sensor/Location" {
  export interface LocationSample {
    readonly latitude: number;
    readonly longitude: number;
    readonly altitude?: number;
    /** Metres. */
    readonly accuracy?: number;
    readonly altitudeAccuracy?: number;
    readonly heading?: number;
    readonly speed?: number;
    readonly timestamp?: number;
  }

  export interface LocationOptions {
    onSample?(this: Location): void;
    onError?(this: Location, error: Error): void;
    target?: unknown;
  }

  /** One instance at a time. */
  export default class Location {
    constructor(options: LocationOptions);
    target?: unknown;
    /** Right after the constructor, or not at all. */
    configure(options?: { enableHighAccuracy?: boolean; timeout?: number; maximumAge?: number }): void;
    /** Each position once. */
    sample(): LocationSample | undefined;
    close(): void;
  }
}

declare module "embedded:network/http/client" {
  export interface HTTPClientOptions {
    host: string;
    port?: number;
    /** Default "https". */
    protocol?: "http" | "https";
  }

  export interface HTTPRequest {
    /** At most `count` bytes, or everything that arrived. */
    read(count?: number): ArrayBuffer | undefined;
    /** Without a buffer: the end of a chunked body. */
    write(buffer?: ArrayBuffer | ArrayBufferView): number;
  }

  export interface HTTPRequestOptions {
    method?: string;
    path?: string;
    /** A body needs "content-length", or "transfer-encoding" with "chunked". */
    headers?: Map<string, string | number>;
    /** Names of the response headers to pass on, in lower case. Default: all. */
    headersMask?: string[];
    onHeaders?(this: HTTPRequest, status: number, headers: Map<string, string>, statusText: string): void;
    onReadable?(this: HTTPRequest, count: number): void;
    onWritable?(this: HTTPRequest, count: number): void;
    onDone?(this: HTTPRequest): void;
  }

  /** SDK 4.44 does not report failures: a request that fails on the phone never ends. */
  export default class HTTPClient {
    constructor(options: HTTPClientOptions);
    request(options: HTTPRequestOptions): void;
    close(): void;
  }
}

declare module "embedded:network/websocket/client" {
  export interface WebSocketClientOptions {
    host: string;
    port?: number;
    path?: string;
    protocol?: string;
    secure?: boolean;
    onReadable?(this: WebSocketClient, count: number, options: { more: boolean; binary: boolean }): void;
    onWritable?(this: WebSocketClient, count: number): void;
    /** When the server closes. SDK 4.44 passes 0 as the data, without a code or reason. */
    onControl?(this: WebSocketClient, opcode: number, data: number): void;
    onClose?(this: WebSocketClient): void;
    onError?(this: WebSocketClient, error: Error): void;
  }

  export interface WebSocketWriteOptions {
    /** Default true. */
    binary?: boolean;
    more?: boolean;
    /** Only `WebSocketClient.close`. */
    opcode?: number;
  }

  export default class WebSocketClient {
    static readonly close: number;
    constructor(options: WebSocketClientOptions);
    read(count?: number): ArrayBuffer | undefined;
    write(buffer: ArrayBuffer | ArrayBufferView, options?: WebSocketWriteOptions): number;
    close(): void;
  }
}
