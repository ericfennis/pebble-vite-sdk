/** One line of text. */
import type { Rect } from "../framebuffer.js";
import type { Application } from "./application.js";
import { Content, type Dictionary, type Direction, HORIZONTAL, RESIZED, VERTICAL } from "./content.js";
import { Style } from "./style.js";
import { flag } from "./values.js";
import type { View } from "./view.js";

/** @internal The styles of a content put together, or undefined where there are none. */
export function combineStyles(content: Content): Style | undefined {
  const { styles } = content;
  return styles.length ? Style.combine(styles) : undefined;
}

export class Label extends Content {
  #string: string | undefined;
  #ellipsis = true;
  #combined: Style | undefined;

  /** @internal */
  protected override read($: unknown, it: Dictionary): void {
    super.read($, it);
    this.#ellipsis = flag(it, "ellipsis") ?? true;
    if (it.string !== undefined) this.#string = String(it.string);
    else if (it.contents !== undefined) this.#string = (it.contents as unknown[]).join("");
  }

  get string(): string | undefined {
    return this.#string;
  }
  set string(string: string) {
    this.#string = String(string);
    this.reflow(RESIZED, RESIZED);
  }

  /** @internal */
  override bind(application: Application): void {
    super.bind(application);
    this.#combined = combineStyles(this);
    // A missing font shows here, as on the watch, and not when it draws.
    void this.#combined?.font;
  }

  /** @internal */
  override restyle(): void {
    this.#combined = combineStyles(this);
    this.reflow(RESIZED, RESIZED);
  }

  /** @internal */
  protected override naturalSize(direction: Direction): number {
    if (this.#string === undefined || !this.#combined) return 0;
    return direction === HORIZONTAL ? this.#combined.widthOf(this.#string) : this.#combined.lineHeight;
  }

  /** @internal */
  protected override draw(view: View, area: Rect): void {
    super.draw(view, area);
    if (this.#string === undefined) return;
    const box = { x: 0, y: 0, width: this.axes[HORIZONTAL].length, height: this.axes[VERTICAL].length };
    this.#combined?.draw(view, this.#string, box, this.#ellipsis, this.state);
  }
}
