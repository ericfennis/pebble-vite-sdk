/** What Piu draws with: the watch's screen, with a stack of origins and clips. */
import type { EmulatedFont } from "../fonts.js";
import { OPAQUE } from "../color.js";
import { device } from "../device.js";
import { type Framebuffer, type Rect, intersect } from "../framebuffer.js";
import { fillRect, fillRoundRect } from "../raster.js";
import { WATCHES, hiddenAtEnds } from "../watches.js";
import { toScreenColor } from "./colors.js";
import type { Texture } from "./texture.js";

const WHITE = 0xff;
const isVisible = (color: number): boolean => color >> 6 > 0;

/** The watch fills with whole colours. For one that is mostly transparent, PebbleOS takes white. */
const toFill = (color: number): number => (color >> 6 > 1 ? color : WHITE);

export class View {
  readonly #fb: Framebuffer;
  readonly #clips: Rect[] = [];
  readonly #origins: { x: number; y: number }[] = [];
  origin = { x: 0, y: 0 };

  constructor(framebuffer: Framebuffer) {
    this.#fb = framebuffer;
  }

  get framebuffer(): Framebuffer {
    return this.#fb;
  }

  begin(): void {
    this.#fb.clip = this.#fb.bounds;
    this.origin = { x: 0, y: 0 };
    this.#clips.length = this.#origins.length = 0;
  }

  end(): void {
    this.#fb.clip = this.#fb.bounds;
  }

  pushOrigin(x: number, y: number): void {
    this.#origins.push(this.origin);
    this.origin = { x: this.origin.x + x, y: this.origin.y + y };
  }

  popOrigin(): void {
    this.origin = this.#origins.pop()!;
  }

  pushClip(x: number, y: number, width: number, height: number): void {
    this.#clips.push(this.#fb.clip);
    this.#fb.clip = intersect(this.#fb.clip, this.toScreen(x, y, width, height));
  }

  popClip(): void {
    const clip = this.#clips.pop();
    if (clip) this.#fb.clip = clip;
    else console.warn("popClip() without pushClip()");
  }

  toScreen(x: number, y: number, width: number, height: number): Rect {
    return { x: this.origin.x + x, y: this.origin.y + y, width, height };
  }

  fill(color: number, x: number, y: number, width: number, height: number): void {
    const shown = toScreenColor(color);
    if (width > 0 && height > 0 && isVisible(shown)) fillRect(this.#fb, toFill(shown), this.toScreen(x, y, width, height));
  }

  fillRound(color: number, width: number, height: number, radius: number, corners: number): void {
    if (width > 0 && height > 0) {
      fillRoundRect(this.#fb, toFill(toScreenColor(color)), this.toScreen(0, 0, width, height), radius, corners);
    }
  }

  /** Draws a part of an earlier screen. */
  drawScreen(pixels: Uint8Array, width: number, height: number): void {
    const { width: across, height: down } = this.#fb;
    const { x, y } = this.origin;
    const { round } = WATCHES[device.platform];
    for (let v = 0; v < Math.min(height, down); v++) {
      // A round screen has nothing to copy in its corners.
      const hidden = round ? hiddenAtEnds(across, v) : 0;
      for (let u = hidden; u < Math.min(width, across - hidden); u++) {
        // The watch adds the place of the content twice.
        this.#fb.plot(2 * x + u, 2 * y + v, pixels[v * across + u]!);
      }
    }
  }

  /** `y` is the top of the line. */
  drawText(color: number, font: EmulatedFont, text: string, x: number, y: number): void {
    const shown = toScreenColor(color);
    if (!isVisible(shown)) return;
    const { origin } = this;
    font.render(text, (px, py) => this.#fb.plot(origin.x + x + px, origin.y + y + py, shown));
  }

  /** Draws a part of a texture. `color` is for textures that only have a shape. */
  drawTexture(
    texture: Texture,
    color: number,
    x: number,
    y: number,
    sx: number,
    sy: number,
    width: number,
    height: number,
  ): void {
    const left = Math.max(0, -sx);
    const top = Math.max(0, -sy);
    const right = Math.min(width, texture.width - sx);
    const bottom = Math.min(height, texture.height - sy);
    const { origin } = this;
    const tint = toScreenColor(color);
    // The watch has no use for the opacity of a tint, except when there is none.
    if (texture.tinted && !isVisible(tint)) return;
    for (let v = top; v < bottom; v++) {
      for (let u = left; u < right; u++) {
        const pixel = texture.pixelAt(sx + u, sy + v);
        const level = pixel >> 6;
        if (level) this.#fb.plot(origin.x + x + u, origin.y + y + v, texture.tinted ? tint | OPAQUE : pixel | OPAQUE, level);
      }
    }
  }

  /** Repeats a part of a texture over an area, from its top left corner. */
  fillTexture(
    texture: Texture,
    color: number,
    x: number,
    y: number,
    width: number,
    height: number,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
  ): void {
    // Where the part sticks out of the texture, less of it repeats.
    const across = fitTile(x, width, sx, sw, texture.width);
    const down = fitTile(y, height, sy, sh, texture.height);
    if (across.size <= 0 || down.size <= 0 || across.tile <= 0 || down.tile <= 0) return;
    for (let v = 0; v < down.size; v += down.tile) {
      for (let u = 0; u < across.size; u += across.tile) {
        this.drawTexture(
          texture,
          color,
          across.at + u,
          down.at + v,
          across.from,
          down.from,
          Math.min(across.tile, across.size - u),
          Math.min(down.tile, down.size - v),
        );
      }
    }
  }
}

function fitTile(at: number, size: number, from: number, tile: number, limit: number) {
  const before = Math.max(0, -from);
  const after = Math.max(0, from + tile - limit);
  const shown = { at, size, from: from + before, tile: tile - before - after };
  // An area of one tile shrinks with it; a larger one fills up.
  if (size === tile) {
    shown.at += before;
    shown.size -= before + after;
  }
  return shown;
}

