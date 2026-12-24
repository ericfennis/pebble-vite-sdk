/**
 * Reads Pebble's bitmap font files. The format is described in PebbleOS under
 * docs/reference/formats/font.md; all built-in fonts use version 3.
 */
export interface Glyph {
  readonly width: number;
  readonly height: number;
  /** Offset from the pen position to the bitmap. */
  readonly left: number;
  /** Offset from the top of the line to the bitmap. */
  readonly top: number;
  /** How far the pen moves on. */
  readonly advance: number;
  /** One entry per pixel, row by row; 1 is inked. */
  readonly bits: Uint8Array;
}

export interface GlyphSource {
  glyph(codepoint: number): Glyph | undefined;
}

const OFFSET_16 = 1;
const RLE4 = 2;
const HASH_ENTRY_BYTES = 4;
const GLYPH_HEADER_BYTES = 5;

export class PebbleFontFile implements GlyphSource {
  /** Line height, which is also the row the baseline sits on. */
  readonly height: number;
  /** Drawn in place of characters that no font has. */
  readonly wildcard: number;
  readonly #view: DataView;
  readonly #rle: boolean;
  readonly #addresses = new Map<number, number>();
  readonly #glyphs = new Map<number, Glyph>();

  constructor(data: ArrayBuffer) {
    const view = new DataView(data);
    this.#view = view;
    const version = data.byteLength > 10 ? view.getUint8(0) : 0;
    if (version !== 3) throw new Error("not a version 3 Pebble font");
    this.height = view.getUint8(1);
    const count = view.getUint16(2, true);
    this.wildcard = view.getUint16(4, true);
    const buckets = view.getUint8(6);
    const codepointBytes = view.getUint8(7);
    const headerBytes = view.getUint8(8);
    const features = view.getUint8(9);
    this.#rle = (features & RLE4) !== 0;

    // The hash buckets only speed up lookups on the watch. The offset tables
    // behind them lie back to back, so they read as one list.
    const wide = codepointBytes === 4;
    const offset16 = (features & OFFSET_16) !== 0;
    const entryBytes = codepointBytes + (offset16 ? 2 : 4);
    const table = headerBytes + buckets * HASH_ENTRY_BYTES;
    const glyphs = table + count * entryBytes;
    for (let at = table; at < glyphs; at += entryBytes) {
      const codepoint = wide ? view.getUint32(at, true) : view.getUint16(at, true);
      const offset = offset16
        ? view.getUint16(at + codepointBytes, true)
        : view.getUint32(at + codepointBytes, true);
      this.#addresses.set(codepoint, glyphs + offset);
    }
  }

  glyph(codepoint: number): Glyph | undefined {
    const known = this.#glyphs.get(codepoint);
    if (known) return known;
    const address = this.#addresses.get(codepoint);
    if (address === undefined) return undefined;
    const glyph = this.#read(address);
    this.#glyphs.set(codepoint, glyph);
    return glyph;
  }

  #read(address: number): Glyph {
    const view = this.#view;
    const width = view.getUint8(address);
    const size = view.getUint8(address + 1); // rows, or run count when compressed
    const data = address + GLYPH_HEADER_BYTES;
    const bits = this.#rle ? this.#readRuns(data, size) : this.#readBits(data, width * size);
    return {
      width,
      height: this.#rle ? (width ? Math.floor(bits.length / width) : 0) : size,
      left: view.getInt8(address + 2),
      top: view.getInt8(address + 3),
      advance: Math.max(0, view.getInt8(address + 4)),
      bits,
    };
  }

  #readBits(address: number, count: number): Uint8Array {
    return Uint8Array.from(
      { length: count },
      (_, i) => (this.#view.getUint8(address + (i >> 3)) >> (i & 7)) & 1,
    );
  }

  /** Runs are half a byte, low half first: the top bit is the ink, the rest the length less one. */
  #readRuns(address: number, count: number): Uint8Array {
    const bits: number[] = [];
    for (let i = 0; i < count; i++) {
      const run = (this.#view.getUint8(address + (i >> 1)) >> (i & 1 ? 4 : 0)) & 15;
      for (let n = run & 7; n >= 0; n--) bits.push(run >> 3);
    }
    return Uint8Array.from(bits);
  }
}
