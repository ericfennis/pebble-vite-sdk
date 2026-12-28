/** The font, colours, alignment and margins of text. */
import type { StyleDictionary } from "piu/MC-types";
import { EmulatedFont } from "../fonts.js";
import { assetTemplate } from "./assets.js";
import { BLACK, type Shades, parseShades, shadeAt } from "./colors.js";
import { given, wholeNumber } from "./values.js";
import type { View } from "./view.js";

type Horizontal = "left" | "center" | "right" | "justify";
type Vertical = "top" | "middle" | "bottom";
type Size = { px: number } | { percent: number } | { step: 1 | -1 };

/** What a style says; the rest comes from the styles around it. */
interface Settings {
  italic?: boolean;
  /** From 1 to 9. */
  weight?: number;
  relativeWeight?: "bolder" | "lighter";
  condensed?: boolean;
  size?: Size;
  family?: string;
  color?: Shades;
  horizontal?: Horizontal;
  vertical?: Vertical;
  indentation?: number;
  leading?: number;
  left?: number;
  right?: number;
  top?: number;
  bottom?: number;
}

const WEIGHTS = ["ultralight", "thin", "light", "normal", "medium", "semibold", "bold", "heavy", "black"];
const WEIGHT_NAMES = ["Ultralight", "Thin", "Light", "", "Medium", "Semibold", "Bold", "Heavy", "Black"];
const SIZES: Record<string, number> = {
  "xx-small": 9,
  "x-small": 10,
  small: 13,
  medium: 16,
  large: 18,
  "x-large": 24,
  "xx-large": 32,
};

function parseWeight(word: string): Settings | undefined {
  if (word === "bolder" || word === "lighter") return { relativeWeight: word };
  const weight = /^[1-9]00$/.test(word) ? Number(word[0]) : WEIGHTS.indexOf(word) + 1;
  return weight ? { weight } : undefined;
}

function parseSize(word: string): Settings | undefined {
  if (word === "larger" || word === "smaller") return { size: { step: word === "larger" ? 1 : -1 } };
  if (Object.hasOwn(SIZES, word)) return { size: { px: SIZES[word]! } };
  if (!/^[1-9]/.test(word)) return undefined;
  const [, digits, unit] = /^(\d+)(px|%)$/.exec(word) ?? [];
  // A number in another unit takes the place of the size, but changes nothing.
  if (!digits) return {};
  return { size: unit === "px" ? { px: Number(digits) } : { percent: Number(digits) } };
}

/** The parts of a font, in the only order that they can have. The family is what remains. */
const PARTS: ((word: string) => Settings | undefined)[] = [
  (word) => (word === "italic" || word === "normal" ? { italic: word === "italic" } : undefined),
  parseWeight,
  (word) => (word === "condensed" || word === "normal" ? { condensed: word === "condensed" } : undefined),
  parseSize,
];

export function parseFont(font: string): Settings {
  const settings: Settings = {};
  let family = "";
  let next = 0;
  for (const word of font.split(" ").filter(Boolean)) {
    let found: Settings | undefined;
    while (!found && next < PARTS.length) found = word === "inherit" ? {} : PARTS[next]!(word), next++;
    if (found) Object.assign(settings, found);
    else family += word;
  }
  if (family) settings.family = family;
  return settings;
}

function oneOf<T extends string>(it: Record<string, unknown>, key: string, options: readonly T[]): T | undefined {
  if (!given(it, key)) return undefined;
  const found = options.find((option) => option === String(it[key]));
  if (!found) throw new Error(`invalid ${key} alignment`);
  return found;
}

function readSettings(it: Record<string, unknown>): Settings {
  const margins = (given(it, "margins") ? it.margins : it) as Record<string, unknown>;
  return {
    ...(given(it, "font") ? parseFont(String(it.font)) : {}),
    color: given(it, "color") ? parseShades(it.color, BLACK) : undefined,
    horizontal: oneOf(it, "horizontal", ["center", "left", "right", "justify"]),
    vertical: oneOf(it, "vertical", ["middle", "top", "bottom"]),
    indentation: wholeNumber(it, "indentation"),
    leading: wholeNumber(it, "leading"),
    left: wholeNumber(margins, "left"),
    right: wholeNumber(margins, "right"),
    top: wholeNumber(margins, "top"),
    bottom: wholeNumber(margins, "bottom"),
  };
}

/** A relative size moves along the named sizes, and works on no other size. */
function resizeBy(px: number, step: 1 | -1): number {
  const sizes = Object.values(SIZES);
  const index = sizes.indexOf(px);
  return index < 0 ? px : (sizes[index + step] ?? px);
}

function inherit(outer: Settings, inner: Settings): Settings {
  const given = Object.fromEntries(Object.entries(inner).filter(([, value]) => value !== undefined)) as Settings;
  const px = outer.size && "px" in outer.size ? outer.size.px : 0;
  const { size } = given;
  if (size && "percent" in size) given.size = { px: Math.trunc((px * size.percent) / 100) };
  else if (size && "step" in size) given.size = { px: resizeBy(px, size.step) };
  // The watch works a relative weight out, but does not use it.
  delete given.relativeWeight;
  return { ...outer, ...given };
}

const fonts = new Map<string, EmulatedFont>();

function findFont({ family = "undefined", weight = 0, condensed, italic, size }: Settings): EmulatedFont {
  const px = size && "px" in size ? size.px : 0;
  let name = family;
  if (condensed || italic || weight || px) {
    const variant = `${condensed ? "Condensed" : ""}${WEIGHT_NAMES[weight - 1] ?? ""}${italic ? "Italic" : ""}`;
    name += `-${variant || "Regular"}`;
  }
  const key = px ? `${name}-${px}` : name;
  let font = fonts.get(key);
  if (!font) {
    try {
      font = new EmulatedFont(name, px);
    } catch (cause) {
      throw new URIError(
        `font not found: ${key}.fnt. The preview only has the fonts of the watch itself. ${(cause as Error).message}`,
      );
    }
    fonts.set(key, font);
  }
  return font;
}

export class Style {
  readonly #settings: Settings;
  #font: EmulatedFont | undefined;

  constructor(dictionary?: StyleDictionary) {
    this.#settings = readSettings((dictionary || {}) as Record<string, unknown>);
  }

  /** @internal Puts styles together; the first ones are the outer ones. */
  static combine(styles: Style[]): Style {
    const style = new Style();
    Object.assign(style.#settings, styles.reduce<Settings>((outer, { settings }) => inherit(outer, settings), {}));
    return style;
  }

  /** @internal */
  get settings(): Readonly<Settings> {
    return this.#settings;
  }

  /** @internal */
  get font(): EmulatedFont {
    return (this.#font ??= findFont(inherit({}, this.#settings)));
  }

  /** @internal With 0 for the ones that the style leaves out. */
  get allMargins(): { left: number; right: number; top: number; bottom: number } {
    const { left = 0, right = 0, top = 0, bottom = 0 } = this.#settings;
    return { left, right, top, bottom };
  }

  /** @internal */
  colorAt(state: number): number {
    return shadeAt(this.#settings.color ?? [BLACK, BLACK, BLACK, BLACK], Math.min(3, Math.max(0, state)));
  }

  /** @internal The width of a line of text, with the margins. */
  widthOf(text: string): number {
    const { left, right } = this.allMargins;
    return left + this.font.measure(text) + right;
  }

  /** @internal The height of a line of text, with the margins. */
  get lineHeight(): number {
    const { top, bottom } = this.allMargins;
    return top + this.font.height + bottom;
  }

  measure(text: string): { width: number; height: number } {
    return { width: this.widthOf(String(text)), height: this.lineHeight };
  }

  /** @internal Draws one line of text in a box. */
  draw(
    view: View,
    text: string,
    box: { x: number; y: number; width: number; height: number },
    cutsOff: boolean,
    state: number,
  ): void {
    const { horizontal = "center", vertical = "middle" } = this.#settings;
    const { left, right, top, bottom } = this.allMargins;
    let x = box.x + left;
    if (cutsOff && horizontal !== "justify" && box.width < this.widthOf(text)) {
      // The watch cuts off its own fonts nowhere, but a box that is all margin stays empty.
      if (box.width < left + right) return;
    } else if (horizontal === "center") {
      x += (box.width - this.widthOf(text)) >> 1;
    } else if (horizontal === "right") {
      x += box.width - this.widthOf(text);
    } else if (horizontal === "justify") {
      x = box.x;
    }
    let y = box.y;
    if (vertical === "middle") y += top + ((box.height - this.lineHeight) >> 1);
    else if (vertical === "top") y += top;
    else y += box.height - bottom - this.font.height;
    view.drawText(this.colorAt(state), this.font, text, x, y);
  }

  get #marginEntries(): [string, number][] {
    const { left, right, top, bottom } = this.#settings;
    return Object.entries({ left, right, top, bottom }).filter((entry): entry is [string, number] => entry[1] !== undefined);
  }
  get margins(): { left?: number; right?: number; top?: number; bottom?: number } {
    return Object.fromEntries(this.#marginEntries);
  }
  get left(): number | undefined {
    return this.#settings.left;
  }
  get right(): number | undefined {
    return this.#settings.right;
  }
  get top(): number | undefined {
    return this.#settings.top;
  }
  get bottom(): number | undefined {
    return this.#settings.bottom;
  }
  get color(): number[] | undefined {
    return this.#settings.color && [...this.#settings.color];
  }
  get family(): string | undefined {
    return this.#settings.family;
  }
  get horizontal(): Horizontal | undefined {
    return this.#settings.horizontal;
  }
  get vertical(): Vertical | undefined {
    return this.#settings.vertical;
  }
  get indentation(): number | undefined {
    return this.#settings.indentation;
  }
  get leading(): number | undefined {
    return this.#settings.leading;
  }
  get size(): string | undefined {
    const { size } = this.#settings;
    if (!size) return undefined;
    if ("px" in size) return `${size.px}px`;
    return "percent" in size ? `${size.percent}%` : size.step < 0 ? "smaller" : "larger";
  }
  get stretch(): "condensed" | "normal" | undefined {
    const { condensed } = this.#settings;
    return condensed === undefined ? undefined : condensed ? "condensed" : "normal";
  }
  get style(): "italic" | "normal" | undefined {
    const { italic } = this.#settings;
    return italic === undefined ? undefined : italic ? "italic" : "normal";
  }
  get weight(): number | string | undefined {
    const { weight, relativeWeight } = this.#settings;
    return weight ? weight * 100 : relativeWeight;
  }

  static template = assetTemplate(() => Style);
}
