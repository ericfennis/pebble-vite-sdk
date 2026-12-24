import { type Glyph, type GlyphSource, PebbleFontFile } from "./pbf.js";
import { OutlineFont } from "./ttf.js";

interface BuiltIn {
  family: string;
  size: number;
  /** Path in the PebbleOS font resources. */
  file: string;
  /** Outline fonts only: the characters that the watch has. */
  characters?: RegExp;
}

const pbf = (family: string, size: number, name: string): BuiltIn => ({
  family,
  size,
  file: `pbf/${name}.pbf`,
});

// The SDK packs only these characters of the outline fonts.
const LATIN = /[ -[\]-~\xa0¡¢£©«®°µ»¼½¾¿ÁÃÇÉÍÑÓÚàáäåçèéìíñòóöùúüý]/;

// The families and sizes that `new render.Font()` accepts on the watch.
const BUILT_IN: BuiltIn[] = [
  pbf("Gothic-Regular", 9, "GOTHIC_09"),
  pbf("Gothic-Regular", 14, "GOTHIC_14"),
  pbf("Gothic-Regular", 18, "GOTHIC_18"),
  pbf("Gothic-Regular", 24, "GOTHIC_24"),
  pbf("Gothic-Regular", 28, "GOTHIC_28"),
  pbf("Gothic-Regular", 36, "GOTHIC_36"),
  pbf("Gothic-Bold", 14, "GOTHIC_14_BOLD"),
  pbf("Gothic-Bold", 18, "GOTHIC_18_BOLD"),
  pbf("Gothic-Bold", 24, "GOTHIC_24_BOLD"),
  pbf("Gothic-Bold", 28, "GOTHIC_28_BOLD"),
  pbf("Gothic-Bold", 36, "GOTHIC_36_BOLD"),
  pbf("Bitham-Black", 30, "BITHAM_30_BLACK"),
  pbf("Bitham-Bold", 42, "BITHAM_42_BOLD"),
  pbf("Bitham-Light", 18, "BITHAM_18_LIGHT_SUBSET"),
  pbf("Bitham-Light", 34, "BITHAM_34_LIGHT_SUBSET"),
  pbf("Bitham-Light", 42, "BITHAM_42_LIGHT"),
  pbf("Bitham-Medium", 34, "BITHAM_34_MEDIUM_NUMBERS"),
  pbf("Bitham-Medium", 42, "BITHAM_42_MEDIUM_NUMBERS"),
  { family: "Roboto-Condensed", size: 21, file: "ttf/Roboto-Condensed.ttf", characters: LATIN },
  { family: "Roboto-Bold", size: 49, file: "ttf/Roboto-Bold.ttf", characters: /[:0-9]/ },
  pbf("DroidSerif-Bold", 28, "DROID_SERIF_28_BOLD"),
  pbf("Leco-Bold", 20, "LECO_20_BOLD_NUMBERS"),
  pbf("Leco-Bold", 26, "LECO_26_BOLD_NUMBERS_AM_PM"),
  pbf("Leco-Bold", 32, "LECO_32_BOLD_NUMBERS"),
  pbf("Leco-Bold", 36, "LECO_36_BOLD_NUMBERS"),
  pbf("Leco-Bold", 38, "LECO_38_BOLD_NUMBERS"),
  pbf("Leco-Bold", 60, "LECO_60_BOLD_NUMBERS_AM_PM"),
  pbf("Leco-Regular", 42, "LECO_42_NUMBERS"),
  pbf("Leco-Regular", 60, "LECO_60_NUMBERS_AM_PM"),
  pbf("Leco-Light", 28, "LECO_28_LIGHT_NUMBERS"),
];

const FALLBACK = { family: "Gothic-Regular", size: 14 };
const SPACE = 32;

const loaded = new Map<string, GlyphSource>();
const key = (family: string, size: number): string => `${family} ${size}`;

/** Loads every built-in font, because the watch's font constructor cannot wait. */
export async function loadFonts(read: (file: string) => Promise<ArrayBuffer>): Promise<void> {
  await Promise.all(
    BUILT_IN.map(async ({ family, size, file, characters }) => {
      const data = await read(file);
      const source = characters
        ? await OutlineFont.load(key(family, size), data, size, characters)
        : new PebbleFontFile(data);
      loaded.set(key(family, size), source);
    }),
  );
}

export class EmulatedFont {
  readonly height: number;
  readonly ascent: number;
  /** Rows between the top of the font's line and the y that drawText gets. */
  readonly #rise: number;
  readonly #source: GlyphSource;

  constructor(name: string, size: number) {
    const sizes = BUILT_IN.filter((font) => font.family === name).map((font) => font.size);
    if (!sizes.includes(size)) {
      const families = [...new Set(BUILT_IN.map((font) => font.family))];
      throw new Error(
        sizes.length
          ? `font not found: ${name} has no size ${size}, only ${sizes.join(", ")}`
          : `font not found: "${name}". Built-in families: ${families.join(", ")}`,
      );
    }
    const source = loaded.get(key(name, size));
    if (!source) throw new Error(`the preview has not loaded ${name} ${size}`);
    this.#source = source;
    const capOffset = Math.trunc((size * 22) / 100);
    this.height = size;
    this.ascent = size - capOffset - 1;
    this.#rise = capOffset - 1;
  }

  /** A character the font lacks comes from the fallback font, or becomes a box. */
  #glyph(character: string): { glyph: Glyph; drop: number } | undefined {
    const codepoint = character.codePointAt(0)!;
    const own = this.#source.glyph(codepoint);
    if (own) return { glyph: own, drop: 0 };
    const fallback = loaded.get(key(FALLBACK.family, FALLBACK.size));
    const other = fallback?.glyph(codepoint);
    // Both fonts share a baseline, so a taller font moves the glyph down.
    if (other) return { glyph: other, drop: Math.max(0, this.height - FALLBACK.size) };
    const wildcard = this.#source instanceof PebbleFontFile ? this.#source.wildcard : SPACE;
    const box = this.#source.glyph(wildcard) ?? this.#source.glyph(SPACE);
    return box && { glyph: box, drop: 0 };
  }

  measure(text: string): number {
    let widest = 0;
    for (const line of text.split("\n")) {
      let width = 0;
      for (const character of line) width += this.#glyph(character)?.glyph.advance ?? 0;
      widest = Math.max(widest, width);
    }
    return widest;
  }

  /** Calls `plot` for every inked pixel, relative to where the text is drawn. */
  render(text: string, plot: (x: number, y: number) => void): void {
    text.split("\n").forEach((line, row) => {
      let pen = 0;
      for (const character of line) {
        const found = this.#glyph(character);
        if (!found) continue;
        const { glyph, drop } = found;
        const top = row * this.height - this.#rise + glyph.top + drop;
        glyph.bits.forEach((ink, i) => {
          if (ink) plot(pen + glyph.left + (i % glyph.width), top + Math.floor(i / glyph.width));
        });
        pen += glyph.advance;
      }
    });
  }
}
