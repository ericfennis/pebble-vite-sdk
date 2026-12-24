import type { Glyph, GlyphSource } from "./pbf.js";

/**
 * Glyphs from an outline font. The SDK turns these into bitmaps when it is
 * built; here the browser does it, so single pixels can differ from the watch.
 */
export class OutlineFont implements GlyphSource {
  readonly #css: string;
  readonly #size: number;
  readonly #characters: RegExp;
  readonly #ctx: CanvasRenderingContext2D;
  readonly #glyphs = new Map<number, Glyph>();

  private constructor(family: string, size: number, characters: RegExp) {
    this.#css = `${size}px "${family}"`;
    this.#size = size;
    this.#characters = characters;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size * 3;
    this.#ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  }

  static async load(
    name: string,
    data: ArrayBuffer,
    size: number,
    characters: RegExp,
  ): Promise<OutlineFont> {
    const family = `pebble ${name}`;
    document.fonts.add(await new FontFace(family, data).load());
    return new OutlineFont(family, size, characters);
  }

  glyph(codepoint: number): Glyph | undefined {
    const character = String.fromCodePoint(codepoint);
    if (!this.#characters.test(character)) return undefined;
    let glyph = this.#glyphs.get(codepoint);
    if (!glyph) {
      glyph = this.#draw(character);
      this.#glyphs.set(codepoint, glyph);
    }
    return glyph;
  }

  #draw(character: string): Glyph {
    const ctx = this.#ctx;
    const side = this.#size * 3;
    const pen = this.#size; // leaves room for parts that stick out
    ctx.clearRect(0, 0, side, side);
    ctx.font = this.#css;
    ctx.fillText(character, pen, pen + this.#size);
    const { data } = ctx.getImageData(0, 0, side, side);
    return {
      width: side,
      height: side,
      left: -pen,
      top: -pen,
      advance: Math.round(ctx.measureText(character).width),
      bits: Uint8Array.from({ length: side * side }, (_, i) => (data[i * 4 + 3]! >= 128 ? 1 : 0)),
    };
  }
}
