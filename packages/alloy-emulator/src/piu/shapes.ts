/** The contents that only the Pebble version of Piu has. */
import type { Rect } from "../framebuffer.js";
import type { Application } from "./application.js";
import { Content, type Dictionary, HORIZONTAL, VERTICAL } from "./content.js";
import { int, wholeNumber } from "./values.js";
import type { View } from "./view.js";

/** Fills its box, with round corners, with the colour of its skin. */
export class RoundRect extends Content {
  #corners = 0b1111;
  #radius = 8;

  /** @internal */
  protected override read($: unknown, it: Dictionary): void {
    super.read($, it);
    this.#corners = wholeNumber(it, "corners") ?? this.#corners;
    this.#radius = wholeNumber(it, "radius") ?? this.#radius;
  }

  get corners(): number {
    return this.#corners;
  }
  set corners(corners: number) {
    this.#corners = int(corners);
    this.invalidate();
  }
  get radius(): number {
    return this.#radius;
  }
  set radius(radius: number) {
    this.#radius = int(radius);
    this.invalidate();
  }

  /** @internal */
  protected override draw(view: View, _area: Rect): void {
    if (!this.skin) return;
    const [{ length: width }, { length: height }] = this.axes;
    view.fillRound(this.skin.fillAt(this.state), width, height, this.#radius, this.#corners);
  }
}

/** Turns the colours under it around. */
export class Inverter extends Content {
  /** @internal */
  protected override draw(view: View, _area: Rect): void {
    view.invert(this.axes[HORIZONTAL].length, this.axes[VERTICAL].length);
  }
}

/** Keeps what is on the screen at the moment that it gets there itself. */
export class ScreenBuffer extends Content {
  #pixels: Uint8Array | undefined;

  /** @internal */
  override bind(application: Application): void {
    this.#pixels = application.view.framebuffer.pixels.slice();
    super.bind(application);
  }

  /** @internal */
  override unbind(): void {
    this.#pixels = undefined;
    super.unbind();
  }

  /** @internal */
  protected override draw(view: View, _area: Rect): void {
    if (this.#pixels) view.drawScreen(this.#pixels, this.axes[HORIZONTAL].length, this.axes[VERTICAL].length);
  }
}
