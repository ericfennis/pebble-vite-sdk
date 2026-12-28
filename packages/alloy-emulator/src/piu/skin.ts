/** What fills the box of a content: colours with borders, or a part of a texture. */
import type { SkinDictionary } from "piu/MC-types";
import { assetTemplate, readAsset } from "./assets.js";
import { BLACK, type Shades, TRANSPARENT, parseShades, shadeAt } from "./colors.js";
import { Texture } from "./texture.js";
import { given, wholeNumber } from "./values.js";
import type { View } from "./view.js";

interface Edges {
  left?: number;
  right?: number;
  top?: number;
  bottom?: number;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where something smaller goes in its box: at the near edge, the far edge, or in the middle. */
export type Alignment = "near" | "far" | "center";

interface Pattern {
  texture: Texture;
  bounds: Box;
  variants: number;
  states: number;
  tiles: Edges;
  color: Shades | undefined;
}

interface Colors {
  fill: Shades;
  stroke: Shades;
  borders: Required<Edges>;
}

const readEdges = (dictionary: Record<string, unknown>): Edges => ({
  left: wholeNumber(dictionary, "left"),
  right: wholeNumber(dictionary, "right"),
  top: wholeNumber(dictionary, "top"),
  bottom: wholeNumber(dictionary, "bottom"),
});

const clampState = (state: number): number => Math.min(3, Math.max(0, state));

const align = (alignment: Alignment, space: number): number =>
  alignment === "near" ? 0 : alignment === "far" ? space : (space + 1) >> 1;

/** The parts of one direction: where they go, and what they show of the texture. */
interface Band {
  at: number;
  size: number;
  from: number;
  tile: number;
  repeats: boolean;
}

/** Cuts a direction in its two ends and the middle that repeats, or leaves it in one piece. */
function bands(
  tiles: [near: number | undefined, far: number | undefined],
  alignment: Alignment,
  at: number,
  size: number,
  from: number,
  part: number,
): Band[] {
  const [near, far] = tiles;
  if (near === undefined && far === undefined) {
    return [{ at: at + align(alignment, size - part), size: part, from, tile: part, repeats: false }];
  }
  const start = near ?? 0;
  const end = far ?? 0;
  return [
    { at, size: start, from, tile: start, repeats: false },
    { at: at + size - end, size: end, from: from + part - end, tile: end, repeats: false },
    { at: at + start, size: size - start - end, from: from + start, tile: part - start - end, repeats: true },
  ];
}

export class Skin {
  readonly #pattern: Pattern | undefined;
  readonly #colors: Colors | undefined;

  constructor(dictionary?: SkinDictionary) {
    const it = (dictionary || {}) as Record<string, unknown>;
    const texture = readAsset(it, "Texture", Texture);
    if (texture) {
      const number = (key: string): number => wholeNumber(it, key) ?? 0;
      this.#pattern = {
        texture,
        bounds: { x: number("x"), y: number("y"), width: number("width"), height: number("height") },
        variants: number("variants"),
        states: number("states"),
        tiles: readEdges((given(it, "tiles") ? it.tiles : it) as Record<string, unknown>),
        color: given(it, "color") ? parseShades(it.color, TRANSPARENT) : undefined,
      };
      return;
    }
    const { left = 0, right = 0, top = 0, bottom = 0 } = readEdges((given(it, "borders") ? it.borders : it) as Record<string, unknown>);
    const shades = (key: string): Shades => parseShades(given(it, key) ? it[key] : [], TRANSPARENT);
    this.#colors = { fill: shades("fill"), stroke: shades("stroke"), borders: { left, right, top, bottom } };
  }

  get borders(): Required<Edges> | undefined {
    return this.#colors && { ...this.#colors.borders };
  }
  get #edges(): Edges {
    return this.#colors?.borders ?? this.#pattern!.tiles;
  }
  get left(): number | undefined {
    return this.#edges.left;
  }
  get right(): number | undefined {
    return this.#edges.right;
  }
  get top(): number | undefined {
    return this.#edges.top;
  }
  get bottom(): number | undefined {
    return this.#edges.bottom;
  }
  get fill(): number[] | undefined {
    return this.#colors && [...this.#colors.fill];
  }
  get stroke(): number[] | undefined {
    return this.#colors && [...this.#colors.stroke];
  }
  get color(): number[] | undefined {
    return this.#pattern && [...(this.#pattern.color ?? [0, 0, 0, 0])];
  }
  get texture(): Texture | undefined {
    return this.#pattern?.texture;
  }
  get tiles(): Edges | undefined {
    if (!this.#pattern) return undefined;
    const given = Object.entries(this.#pattern.tiles).filter(([, size]) => size !== undefined);
    return Object.fromEntries(given);
  }
  get bounds(): Box | undefined {
    return this.#pattern && { ...this.#pattern.bounds };
  }
  get x(): number | undefined {
    return this.#pattern?.bounds.x;
  }
  get y(): number | undefined {
    return this.#pattern?.bounds.y;
  }
  get width(): number | undefined {
    return this.#pattern?.bounds.width;
  }
  get height(): number | undefined {
    return this.#pattern?.bounds.height;
  }
  get variants(): number | undefined {
    return this.#pattern?.variants;
  }
  get states(): number | undefined {
    return this.#pattern?.states;
  }

  /** @internal The size it gives to a content without one: 0 where it can have any size. */
  get naturalSize(): [width: number, height: number] {
    if (!this.#pattern) return [0, 0];
    const { bounds, tiles } = this.#pattern;
    return [
      tiles.left === undefined && tiles.right === undefined ? bounds.width : 0,
      tiles.top === undefined && tiles.bottom === undefined ? bounds.height : 0,
    ];
  }

  /** @internal */
  fillAt(state: number): number {
    return this.#colors ? shadeAt(this.#colors.fill, clampState(state)) : TRANSPARENT;
  }

  /** @internal */
  draw(
    view: View,
    box: Box,
    variant: number,
    state: number,
    horizontal: Alignment = "center",
    vertical: Alignment = "center",
  ): void {
    const shown = clampState(state);
    if (this.#colors) {
      this.#drawColors(view, this.#colors, box, shown);
      return;
    }
    const pattern = this.#pattern!;
    const whole = Math.floor(shown);
    const draw = (color: number, index: number): void =>
      this.#drawPattern(view, pattern, color, box, variant, index, horizontal, vertical);
    draw(pattern.color ? shadeAt(pattern.color, shown) : BLACK, whole);
    // Without a colour to blend, the next state covers this one.
    if (!pattern.color && shown > whole) draw(Math.round((shown - whole) * 255), whole + 1);
  }

  #drawColors(view: View, { fill, stroke, borders }: Colors, { x, y, width, height }: Box, state: number): void {
    const { left, right, top, bottom } = borders;
    view.fill(shadeAt(fill, state), x + left, y + top, width - left - right, height - top - bottom);
    if (!(left || right || top || bottom)) return;
    const line = shadeAt(stroke, state);
    // Each border reaches one corner, so that no corner is drawn twice.
    view.fill(line, x + left, y, width - left, top);
    view.fill(line, x + width - right, y + top, right, height - top);
    view.fill(line, x, y + height - bottom, width - right, bottom);
    view.fill(line, x, y, left, height - bottom);
  }

  #drawPattern(
    view: View,
    { texture, bounds, variants, states, tiles }: Pattern,
    color: number,
    box: Box,
    variant: number,
    state: number,
    horizontal: Alignment,
    vertical: Alignment,
  ): void {
    const u = bounds.x + variants * variant;
    const v = bounds.y + states * state;
    const columns = bands([tiles.left, tiles.right], horizontal, box.x, box.width, u, bounds.width);
    const rows = bands([tiles.top, tiles.bottom], vertical, box.y, box.height, v, bounds.height);
    for (const row of rows) {
      for (const column of columns) {
        if (row.repeats || column.repeats) {
          view.fillTexture(
            texture, color, column.at, row.at, column.size, row.size, column.from, row.from, column.tile, row.tile,
          );
        } else {
          view.drawTexture(texture, color, column.at, row.at, column.from, row.from, column.size, row.size);
        }
      }
    }
  }

  static template = assetTemplate(() => Skin);
}
