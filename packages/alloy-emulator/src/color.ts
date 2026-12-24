/**
 * Pebble colours are one byte, laid out as aarrggbb with two bits per channel.
 * That gives the 64 opaque colours of the watch's display.
 */
export const OPAQUE = 0xc0;

// In ascending rrggbb order, so a name's index is its colour value.
const NAMES = [
  "black", "oxford blue", "duke blue", "blue",
  "dark green", "midnight green", "cobalt blue", "blue moon",
  "islamic green", "jaeger green", "tiffany blue", "vivid cerulean",
  "green", "malachite", "medium spring green", "cyan",
  "bulgarian rose", "imperial purple", "indigo", "electric ultramarine",
  "army green", "dark gray", "liberty", "very light blue",
  "kelly green", "may green", "cadet blue", "picton blue",
  "bright green", "screamin green", "medium aquamarine", "electric blue",
  "dark candy apple red", "jazzberry jam", "purple", "vivid violet",
  "windsor tan", "rose vale", "purpureus", "lavender indigo",
  "limerick", "brass", "light gray", "baby blue eyes",
  "spring bud", "inchworm", "mint green", "celeste",
  "red", "folly", "fashion magenta", "magenta",
  "orange", "sunset orange", "brilliant rose", "shocking pink",
  "chrome yellow", "rajah", "melon", "rich brilliant lavender",
  "yellow", "icterine", "pastel yellow", "white",
];

/** Keeps the top two bits of each channel, as the watch does. It does not round. */
export function colorFromRGB(r: number, g: number, b: number): number {
  const top = (v: number): number => (v & 0xff) >> 6;
  return OPAQUE | (top(r) << 4) | (top(g) << 2) | top(b);
}

export function colorFromName(name: string): number {
  // The watch ignores the alpha of "clear", which leaves black.
  const index = name === "clear" ? 0 : NAMES.indexOf(name);
  if (index < 0) throw new Error(`invalid color: "${name}"`);
  return OPAQUE | index;
}

/** Mixes `src` over `dst`. `level` runs from 0 (keep dst) to 3 (all src). */
export function blend(src: number, dst: number, level: number): number {
  let out = OPAQUE;
  for (const shift of [4, 2, 0]) {
    const s = (src >> shift) & 3;
    const d = (dst >> shift) & 3;
    out |= Math.trunc((s * level + d * (3 - level)) / 3) << shift;
  }
  return out;
}
