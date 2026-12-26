/** The browser's `commodetto/Poco`. The Vite plugin swaps it in during dev. */
import type { Bitmap, Color, Font } from "commodetto/Poco";
import { EmulatedBitmap } from "./bitmaps.js";
import { colorFromName, colorFromRGB } from "./color.js";
import { EmulatedFont } from "./fonts.js";
import { type Rect, intersect } from "./framebuffer.js";
import { ALL_CORNERS, drawLine, fillRadial, fillRect, fillRoundRect, frameRoundRect } from "./raster.js";
import { type EmulatedScreen, unobstructedHeight } from "./screen.js";

const STACK_LIMIT = 7;

/** The watch cuts coordinates off to whole numbers. */
const int = (value: number): number => Math.trunc(Number(value)) || 0;

class EmulatedPoco {
  static PebbleBitmap = EmulatedBitmap;

  readonly Font = EmulatedFont;
  readonly #screen: EmulatedScreen;
  readonly #clips: Rect[] = [];
  readonly #origins: { x: number; y: number }[] = [];
  #origin = { x: 0, y: 0 };

  constructor(screen: AlloyScreen) {
    if (!("framebuffer" in screen)) {
      throw new Error("new Poco() needs the `screen` global");
    }
    this.#screen = screen as EmulatedScreen;
  }

  get width(): number {
    return this.#screen.width;
  }

  get height(): number {
    return this.#screen.height;
  }

  get unobstructed(): Rect {
    return { x: 0, y: 0, width: this.width, height: unobstructedHeight() };
  }

  #rect(x: number, y: number, width: number, height: number): Rect {
    return {
      x: int(x) + this.#origin.x,
      y: int(y) + this.#origin.y,
      width: int(width),
      height: int(height),
    };
  }

  begin(x = 0, y = 0, width = this.width - x, height = this.height - y): void {
    const { framebuffer } = this.#screen;
    this.#origin = { x: 0, y: 0 };
    framebuffer.clip = intersect(this.#rect(x, y, width, height), framebuffer.bounds);
  }

  end(): void {
    if (this.#clips.length || this.#origins.length) {
      throw new Error("render.end(): every clip() and origin() needs a matching call without arguments");
    }
    const { framebuffer } = this.#screen;
    framebuffer.clip = framebuffer.bounds;
    this.#screen.onFrame();
  }

  clip(): void;
  clip(x: number, y: number, width: number, height: number): void;
  clip(...args: number[]): void {
    const { framebuffer } = this.#screen;
    if (args.length === 0) {
      const previous = this.#clips.pop();
      if (!previous) throw new Error("render.clip(): no clip to restore");
      framebuffer.clip = previous;
      return;
    }
    if (this.#clips.length === STACK_LIMIT) throw new Error("render.clip(): nested too deep");
    const [x = 0, y = 0, width = 0, height = 0] = args;
    this.#clips.push(framebuffer.clip);
    framebuffer.clip = intersect(framebuffer.clip, this.#rect(x, y, width, height));
  }

  origin(): void;
  origin(x: number, y: number): void;
  origin(...args: number[]): void {
    if (args.length === 0) {
      const previous = this.#origins.pop();
      if (!previous) throw new Error("render.origin(): no origin to restore");
      this.#origin = previous;
      return;
    }
    if (this.#origins.length === STACK_LIMIT) throw new Error("render.origin(): nested too deep");
    const [x = 0, y = 0] = args;
    this.#origins.push(this.#origin);
    this.#origin = { x: this.#origin.x + int(x), y: this.#origin.y + int(y) };
  }

  makeColor(name: string): Color;
  makeColor(r: number, g: number, b: number): Color;
  makeColor(r: number | string, g = 0, b = 0): Color {
    return typeof r === "string" ? colorFromName(r) : colorFromRGB(int(r), int(g), int(b));
  }

  fillRectangle(color: Color, x: number, y: number, width: number, height: number): void {
    fillRect(this.#screen.framebuffer, color, this.#rect(x, y, width, height));
  }

  drawPixel(color: Color, x: number, y: number): void {
    this.fillRectangle(color, x, y, 1, 1);
  }

  drawRoundRect(
    x: number,
    y: number,
    width: number,
    height: number,
    color: Color,
    radius = 4,
    corners = ALL_CORNERS,
  ): void {
    const rect = this.#rect(x, y, width, height);
    fillRoundRect(this.#screen.framebuffer, color, rect, int(radius), int(corners));
  }

  frameRoundRect(x: number, y: number, width: number, height: number, color: Color, radius = 4): void {
    frameRoundRect(this.#screen.framebuffer, color, this.#rect(x, y, width, height), int(radius));
  }

  drawLine(x1: number, y1: number, x2: number, y2: number, color: Color, thickness = 1): void {
    const from = this.#rect(x1, y1, 0, 0);
    const to = this.#rect(x2, y2, 0, 0);
    drawLine(this.#screen.framebuffer, color, from.x, from.y, to.x, to.y, int(thickness));
  }

  drawCircle(color: Color, cx: number, cy: number, radius: number, startAngle = 0, endAngle = 360): void {
    const { x, y } = this.#rect(cx, cy, 0, 0);
    fillRadial(this.#screen.framebuffer, color, x, y, int(radius), int(startAngle), int(endAngle));
  }

  getTextWidth(text: string, font: Font): number {
    return (font as EmulatedFont).measure(String(text));
  }

  drawText(text: string, font: Font, color: Color, x: number, y: number): void {
    const { framebuffer } = this.#screen;
    const at = this.#rect(x, y, 0, 0);
    (font as EmulatedFont).render(String(text), (px, py) => {
      framebuffer.plot(at.x + px, at.y + py, color);
    });
  }

  drawBitmap(
    bitmap: Bitmap,
    x: number,
    y: number,
    sx = 0,
    sy = 0,
    sw = bitmap.width - sx,
    sh = bitmap.height - sy,
  ): void {
    const { framebuffer } = this.#screen;
    const at = this.#rect(x, y, 0, 0);
    (bitmap as EmulatedBitmap).render(int(sx), int(sy), int(sw), int(sh), (px, py, color, level) => {
      framebuffer.plot(at.x + px, at.y + py, color, level);
    });
  }
}

// Fails to compile when the emulator drifts from the published typings.
const Poco: typeof import("commodetto/Poco").default = EmulatedPoco;
export default Poco;
