/**
 * Starter typings for the Pebble Alloy runtime.
 *
 * Hand-written from the official examples and guides, and deliberately small:
 * it covers the globals, Poco drawing and buttons. It is the contract the
 * browser emulator (phase 2) will implement, so grow it together with the shims.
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

interface AlloyWatchEventMap {
  secondchange: void;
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
  readonly connected: unknown;
  readonly model: unknown;
  readonly firmwareVersion: unknown;
}

declare const screen: AlloyScreen;
declare const watch: AlloyWatch;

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

    makeColor(r: number, g: number, b: number): Color;

    fillRectangle(color: Color, x: number, y: number, width: number, height: number): void;
    drawRoundRect(x: number, y: number, width: number, height: number, color: Color, radius: number, corners?: number): void;
    frameRoundRect(x: number, y: number, width: number, height: number, color: Color, radius: number, corners?: number): void;
    drawLine(x1: number, y1: number, x2: number, y2: number, color: Color, thickness: number): void;
    /** Angles in degrees. */
    drawCircle(color: Color, cx: number, cy: number, radius: number, startAngle: number, endAngle: number): void;

    getTextWidth(text: string, font: Font): number;
    drawText(text: string, font: Font, color: Color, x: number, y: number): void;

    drawBitmap(bitmap: Bitmap, x: number, y: number): void;

    /** A bitmap from `resources.media` in package.json, by resource number. */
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
