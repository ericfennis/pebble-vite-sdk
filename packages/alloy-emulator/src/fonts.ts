/**
 * Stand-ins for the watch's built-in fonts. The real ones are bitmaps, so for
 * now each family maps to a similar browser font, drawn without smoothing like
 * on the watch. Text widths are therefore approximate.
 */
interface Family {
  css: string;
  weight: number;
  /** Rough height of a capital letter, as a share of the font size. */
  capHeight: number;
  /** Sizes in the PebbleOS resources. */
  sizes: number[];
}

const FAMILIES: Record<string, Family> = {
  "Gothic-Regular": {
    css: '"Open Sans Condensed", "Arial Narrow", "Liberation Sans Narrow", sans-serif',
    weight: 400,
    capHeight: 0.6,
    sizes: [9, 14, 18, 24, 28, 36],
  },
  "Gothic-Bold": {
    css: '"Open Sans Condensed", "Arial Narrow", "Liberation Sans Narrow", sans-serif',
    weight: 700,
    capHeight: 0.6,
    sizes: [14, 18, 24, 28, 36],
  },
  "Bitham-Black": {
    css: 'Gotham, Montserrat, "Helvetica Neue", Arial, sans-serif',
    weight: 900,
    capHeight: 0.7,
    sizes: [30],
  },
  "Bitham-Bold": {
    css: 'Gotham, Montserrat, "Helvetica Neue", Arial, sans-serif',
    weight: 700,
    capHeight: 0.7,
    sizes: [42],
  },
  "Roboto-Condensed": {
    css: '"Roboto Condensed", "Arial Narrow", "Liberation Sans Narrow", sans-serif',
    weight: 400,
    capHeight: 0.7,
    sizes: [21],
  },
  "Leco-Regular": {
    css: 'Leco, "DIN Condensed", Bahnschrift, "Arial Narrow", sans-serif',
    weight: 700,
    capHeight: 0.7,
    sizes: [20, 26, 28, 32, 36, 38, 42, 60],
  },
  "Droid-Serif": {
    css: '"Droid Serif", "Noto Serif", Georgia, serif',
    weight: 700,
    capHeight: 0.7,
    sizes: [28],
  },
};

let context: CanvasRenderingContext2D | undefined;

function scratch(): CanvasRenderingContext2D {
  if (!context) {
    const created = document.createElement("canvas").getContext("2d", {
      willReadFrequently: true,
    });
    if (!created) throw new Error("this browser has no 2D canvas");
    context = created;
  }
  return context;
}

export class EmulatedFont {
  readonly height: number;
  readonly ascent: number;
  readonly #css: string;
  readonly #advances = new Map<string, number>();

  constructor(name: string, size: number) {
    const family = FAMILIES[name];
    if (!family) {
      throw new Error(
        `font not found: "${name}". Built-in families: ${Object.keys(FAMILIES).join(", ")}`,
      );
    }
    if (!family.sizes.includes(size)) {
      console.warn(
        `[alloy] ${name} has no known size ${size} on the watch, so loading it there ` +
          `may fail. Known sizes: ${family.sizes.join(", ")}.`,
      );
    }
    const css = (px: number): string => `${family.weight} ${px}px ${family.css}`;
    const ctx = scratch();
    // Scale the stand-in so that its capitals are as tall as the watch font's.
    const capHeight = Math.round(size * family.capHeight);
    ctx.font = css(100);
    const measured = ctx.measureText("H").actualBoundingBoxAscent / 100;
    this.#css = css(capHeight / measured);
    this.height = size;
    this.ascent = capHeight + 1; // the watch leaves one row above the capitals
  }

  // The watch places every glyph on a whole pixel, so advances are rounded.
  #advance(glyph: string): number {
    let advance = this.#advances.get(glyph);
    if (advance === undefined) {
      const ctx = scratch();
      ctx.font = this.#css;
      advance = Math.round(ctx.measureText(glyph).width);
      this.#advances.set(glyph, advance);
    }
    return advance;
  }

  measure(text: string): number {
    let widest = 0;
    for (const line of text.split("\n")) {
      let width = 0;
      for (const glyph of line) width += this.#advance(glyph);
      widest = Math.max(widest, width);
    }
    return widest;
  }

  /** Calls `plot` for every inked pixel, relative to the text's top left. */
  render(text: string, plot: (x: number, y: number) => void): void {
    const lines = text.split("\n");
    const ctx = scratch();
    // Glyphs can reach outside their advance and line box.
    const margin = this.height;
    const width = this.measure(text) + margin * 2;
    const height = this.height * lines.length + margin * 2;
    ctx.canvas.width = width; // also clears the canvas and its state
    ctx.canvas.height = height;
    ctx.font = this.#css;
    ctx.textBaseline = "alphabetic";

    lines.forEach((line, row) => {
      let x = margin;
      for (const glyph of line) {
        ctx.fillText(glyph, x, margin + row * this.height + this.ascent);
        x += this.#advance(glyph);
      }
    });

    const { data } = ctx.getImageData(0, 0, width, height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3]! >= 128) plot(x - margin, y - margin);
      }
    }
  }
}
