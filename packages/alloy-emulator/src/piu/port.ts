/** A content that draws itself, in the `onDraw` of its behavior. */
import type { Rect } from "../framebuffer.js";
import type { PiuColor } from "piu/MC-types";
import type { Application } from "./application.js";
import { parseColor } from "./colors.js";
import { askSize } from "./container.js";
import { Content, type Direction, HORIZONTAL, VERTICAL } from "./content.js";
import { combineStyles } from "./label.js";
import type { Skin } from "./skin.js";
import type { Style } from "./style.js";
import type { Texture } from "./texture.js";
import { int } from "./values.js";
import type { View } from "./view.js";

const toBox = (x: number, y: number, width: number, height: number): Rect => ({
  x: int(x),
  y: int(y),
  width: int(width),
  height: int(height),
});

export class Port extends Content {
  #combined: Style | undefined;
  #drawing: View | undefined;

  get #view(): View {
    if (!this.#drawing) throw new Error("out of sequence");
    return this.#drawing;
  }

  /** @internal */
  override bind(application: Application): void {
    super.bind(application);
    this.restyle();
  }

  /** @internal */
  override restyle(): void {
    this.#combined = combineStyles(this);
  }

  /** @internal It decides itself when to draw again. */
  protected override lookChanged(): void {}

  /** @internal */
  override measureAxis(direction: Direction): void {
    super.measureAxis(direction);
    askSize(this, direction);
  }

  /** @internal */
  protected override draw(view: View, area: Rect): void {
    super.draw(view, area);
    this.#drawing = view;
    try {
      this.tell("onDraw", area.x, area.y, area.width, area.height);
    } finally {
      this.#drawing = undefined;
    }
  }

  override invalidate(x?: number, y?: number, width?: number, height?: number): void {
    if (this.#drawing) throw new Error("out of sequence");
    // The watch draws everything again, but not for an area without a size.
    if (height !== undefined && (int(width) <= 0 || int(height) <= 0)) return;
    super.invalidate();
  }

  /** Draws the skin of the port in a box. */
  drawContent(x: number, y: number, width: number, height: number): void {
    this.skin?.draw(this.#view, toBox(x, y, width, height), this.variant, this.state);
  }

  /** Draws the skin of the port in a box, with text in its style on top. */
  drawLabel(string: string, x: number, y: number, width: number, height: number, ellipsis = false): void {
    this.drawContent(x, y, width, height);
    this.#combined?.draw(this.#view, String(string), toBox(x, y, width, height), !!ellipsis, this.state);
  }

  drawSkin(skin: Skin, x: number, y: number, width: number, height: number, variant = 0, state = 0): void {
    skin.draw(this.#view, toBox(x, y, width, height), int(variant), Number(state));
  }

  drawString(string: string, style: Style, color: PiuColor, x: number, y: number, _width?: number): void {
    this.#view.drawText(parseColor(color), style.font, String(string), int(x), int(y));
  }

  drawStyle(
    string: string,
    style: Style,
    x: number,
    y: number,
    width: number,
    height: number,
    ellipsis = false,
    state = 0,
  ): void {
    style.draw(this.#view, String(string), toBox(x, y, width, height), !!ellipsis, Number(state));
  }

  drawTexture(
    texture: Texture,
    color: PiuColor,
    x: number,
    y: number,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
  ): void {
    this.#view.drawTexture(texture, parseColor(color), int(x), int(y), int(sx), int(sy), int(sw), int(sh));
  }

  fillColor(color: PiuColor, x: number, y: number, width: number, height: number): void {
    this.#view.fill(parseColor(color), int(x), int(y), int(width), int(height));
  }

  fillTexture(
    texture: Texture,
    color: PiuColor,
    x: number,
    y: number,
    width: number,
    height: number,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
  ): void {
    this.#view.fillTexture(
      texture, parseColor(color), int(x), int(y), int(width), int(height), int(sx), int(sy), int(sw), int(sh),
    );
  }

  measureString(string: string, style: Style): { width: number; height: number } {
    return { width: style.font.measure(String(string)), height: style.font.height };
  }

  popClip(): void {
    this.#view.popClip();
  }

  pushClip(x = 0, y = 0, width = this.axes[HORIZONTAL].length, height = this.axes[VERTICAL].length): void {
    this.#view.pushClip(int(x), int(y), int(width), int(height));
  }
}
