/** The watches that run Alloy apps, by the name that `pebble.targetPlatforms` uses. */
export interface WatchKind {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly round: boolean;
  /** The number in PebbleOS, which `watch.model` gives. */
  readonly model: number;
  /** Where the timeline peek starts. On a round watch it does not reach the bottom. */
  readonly peekTop: number;
}

export const PEEK_HEIGHT = 59;

export const WATCHES = {
  emery: { name: "Pebble Time 2", width: 200, height: 228, round: false, model: 11, peekTop: 169 },
  gabbro: { name: "Pebble Round 2", width: 260, height: 260, round: true, model: 12, peekTop: 161 },
} as const satisfies Record<string, WatchKind>;

export type Platform = keyof typeof WATCHES;

export const isPlatform = (name: string): name is Platform => Object.hasOwn(WATCHES, name);

/** How many pixels at each end of a row are outside a round screen. */
export function hiddenAtEnds(size: number, y: number): number {
  const inside = (x: number): boolean => Math.hypot(2 * x + 1 - size, 2 * y + 1 - size) <= size;
  let x = 0;
  while (x < size / 2 && !inside(x)) x++;
  return x;
}
