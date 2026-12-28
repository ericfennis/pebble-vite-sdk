/** Piu's colours: whole numbers of the form 0xRRGGBBAA, until they are drawn. */
import type { PiuColor } from "piu/MC-types";
import { int } from "./values.js";

const NAMES: Record<string, number> = {
  black: 0x000000ff,
  silver: 0xc0c0c0ff,
  gray: 0x808080ff,
  white: 0xffffffff,
  maroon: 0x800000ff,
  red: 0xff0000ff,
  purple: 0x800080ff,
  fuchsia: 0xff00ffff,
  green: 0x008000ff,
  lime: 0x00ff00ff,
  olive: 0x808000ff,
  yellow: 0xffff00ff,
  navy: 0x000080ff,
  blue: 0x0000ffff,
  teal: 0x008080ff,
  aqua: 0x00ffffff,
  orange: 0xffa500ff,
  transparent: 0x00000000,
};

export const BLACK = 0x000000ff;
export const TRANSPARENT = 0x00000000;

/** One colour for each whole state, from 0 to 3. */
export type Shades = readonly [number, number, number, number];

const channels = (color: number): number[] => [24, 16, 8, 0].map((shift) => (color >>> shift) & 0xff);

const pack = (r: number, g: number, b: number, a: number): number =>
  ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;

const clampByte = (value: number): number => Math.min(255, Math.max(0, value));

function parseHex(digits: string): number | undefined {
  // Digits that are none end the number, as on the watch.
  const value = (part: string): number => parseInt(part, 16) || 0;
  const wide = (index: number): number => value(digits.slice(index, index + 2));
  const narrow = (index: number): number => value(digits.charAt(index)) * 17;
  switch (digits.length) {
    case 3:
      return pack(narrow(0), narrow(1), narrow(2), 255);
    case 4:
      // The watch takes the opacity from the red digit, not from the fourth.
      return pack(narrow(0), narrow(1), narrow(2), narrow(0));
    case 6:
      return pack(wide(0), wide(2), wide(4), 255);
    case 8:
      return pack(wide(0), wide(2), wide(4), wide(6));
    default:
      return undefined;
  }
}

export function parseColor(value: unknown): number {
  if (typeof value === "number") return value >>> 0;
  const text = String(value);
  const color = text.startsWith("#") ? parseHex(text.slice(1)) : Object.hasOwn(NAMES, text) ? NAMES[text] : undefined;
  if (color === undefined) throw new Error(`invalid color: "${text}"`);
  return color;
}

/** A list can be short; the states it leaves out keep `rest`. */
export function parseShades(value: unknown, rest: number): Shades {
  const shades = [rest, rest, rest, rest];
  if (Array.isArray(value)) value.slice(0, 4).forEach((color, i) => (shades[i] = parseColor(color)));
  else shades.fill(parseColor(value));
  return shades as unknown as Shades;
}

function mix(from: number, to: number, amount: number): number {
  const target = channels(to);
  const [r, g, b, a] = channels(from).map((v, i) => Math.round(v * (1 - amount) + target[i]! * amount) & 0xff);
  return pack(r!, g!, b!, a!);
}

/** The colour of a state from 0 to 3, which can lie between two whole ones. */
export function shadeAt(shades: Shades, state: number): number {
  const index = Math.floor(state);
  return state === index ? shades[index]! : mix(shades[index]!, shades[index + 1]!, state - index);
}

/** The watch's aarrggbb byte: the top two bits of each channel. */
export function toScreenColor(color: number): number {
  const [r, g, b, a] = channels(color).map((v) => v >> 6);
  return (a! << 6) | (r! << 4) | (g! << 2) | b!;
}

export const blendColors = (amount: number, from: PiuColor, to: PiuColor): number =>
  mix(parseColor(from), parseColor(to), Number(amount));

export const rgb = (r: number, g: number, b: number): number => rgba(r, g, b, 1);

export const rgba = (r: number, g: number, b: number, a: number): number =>
  pack(clampByte(int(r)), clampByte(int(g)), clampByte(int(b)), clampByte(Math.round(a * 255)));

export const hsl = (h: number, s: number, l: number): number => hsla(h, s, l, 1);

export function hsla(h: number, s: number, l: number, a: number): number {
  const saturation = Math.min(1, Math.max(0, s));
  const lightness = Math.min(1, Math.max(0, l));
  const reach = saturation * Math.min(lightness, 1 - lightness);
  // 0 to 12, one step for every 30 degrees.
  const hue = (((h % 360) + 360) % 360) / 30;
  const channel = (offset: number): number => {
    const k = (offset + hue) % 12;
    const value = lightness - reach * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    // Leaves out rounding errors, because the fraction is cut off.
    return clampByte(Math.trunc(value * 255 + 1e-9));
  };
  return pack(channel(0), channel(8), channel(4), clampByte(Math.round(a * 255)));
}
