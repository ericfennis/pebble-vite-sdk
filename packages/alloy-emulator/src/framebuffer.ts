import { OPAQUE, blend } from "./color.js";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function intersect(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(0, Math.min(a.x + a.width, b.x + b.width) - x),
    height: Math.max(0, Math.min(a.y + a.height, b.y + b.height) - y),
  };
}

/** The watch's screen memory: one colour byte per pixel. */
export class Framebuffer {
  readonly pixels: Uint8Array;
  readonly bounds: Rect;
  clip: Rect;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.pixels = new Uint8Array(width * height).fill(OPAQUE);
    this.bounds = { x: 0, y: 0, width, height };
    this.clip = this.bounds;
  }

  copy(): Framebuffer {
    const copy = new Framebuffer(this.width, this.height);
    copy.pixels.set(this.pixels);
    return copy;
  }

  /** `level` is the coverage of the pixel, from 0 (none) to 3 (full). */
  plot(x: number, y: number, color: number, level = 3): void {
    const { clip } = this;
    if (
      level <= 0 ||
      x < clip.x ||
      y < clip.y ||
      x >= clip.x + clip.width ||
      y >= clip.y + clip.height
    ) {
      return;
    }
    const i = y * this.width + x;
    this.pixels[i] = level >= 3 ? color | OPAQUE : blend(color, this.pixels[i]!, level);
  }

  /** Expands the pixels to 8-bit RGBA, for `putImageData`. */
  toRGBA(out: Uint8ClampedArray): void {
    for (let i = 0; i < this.pixels.length; i++) {
      const c = this.pixels[i]!;
      out[i * 4] = ((c >> 4) & 3) * 85;
      out[i * 4 + 1] = ((c >> 2) & 3) * 85;
      out[i * 4 + 2] = (c & 3) * 85;
      out[i * 4 + 3] = 255;
    }
  }
}
