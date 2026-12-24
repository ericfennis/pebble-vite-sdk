/**
 * Starter typings for the Pebble Alloy runtime.
 *
 * Hand-written from the official examples and guides, and deliberately small:
 * it covers the globals, Poco drawing and buttons. It is the contract that the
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
  resize: void;
  connected: void;
  health: unknown;
  wakeup: unknown;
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
  readonly connected: unknown;
  readonly model: unknown;
  readonly firmwareVersion: unknown;
}

declare const screen: AlloyScreen;
declare const watch: AlloyWatch;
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

declare module "pebble/button" {
  export type ButtonType = "back" | "up" | "down" | "select";
  export type Recognizer = "raw" | "single" | "long" | "multi";

  export interface ButtonOptions {
    types: ButtonType[];
    onPush(down: number, type: ButtonType, recognizer?: Recognizer): void;
    raw?: boolean;
    single?: boolean;
    long?: boolean;
    multi?: boolean;
  }

  export default class Button {
    constructor(options: ButtonOptions);
    close(): void;
  }
}
