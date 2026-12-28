/** Contents with other contents inside: Container, Column, Row, Layout and Scroller. */
import { type Rect, intersect } from "../framebuffer.js";
import type { Application } from "./application.js";
import {
  Content,
  type Dictionary,
  type Direction,
  DIRECTIONS,
  HORIZONTAL,
  INSIDE,
  MOVED,
  RESIZED,
  type TouchTarget,
  VERTICAL,
} from "./content.js";
import type { Transition } from "./transition.js";
import { flag, int } from "./values.js";
import type { View } from "./view.js";

const integer = (value: unknown): number => (value ? int(value) : 0);

export class Container extends Content {
  /** @internal */
  readonly contents: Content[] = [];
  /** @internal The one that runs, and the ones that wait for it. */
  transitions: Transition[] = [];
  /** @internal Some contents have a new place. */
  protected contentsPlaced = false;
  #clip = false;

  /** @internal */
  protected override read($: unknown, it: Dictionary): void {
    super.read($, it);
    this.#clip = flag(it, "clip") ?? false;
    if (it.contents) this.#addAll(it.contents);
  }

  #addAll(contents: unknown): void {
    if (Array.isArray(contents)) contents.forEach((content) => this.#addAll(content));
    else if (contents instanceof Content) this.add(contents);
    else if (contents) throw new ReferenceError("No contents!");
  }

  get clip(): boolean {
    return this.#clip;
  }
  set clip(clip: boolean) {
    this.#clip = !!clip;
    this.invalidate();
  }
  get first(): Content | undefined {
    return this.contents[0];
  }
  get last(): Content | undefined {
    return this.contents.at(-1);
  }
  get length(): number {
    return this.contents.length;
  }
  get transitioning(): boolean {
    return this.transitions.length > 0;
  }

  // Changing the contents

  add(content: Content): void {
    this.#put(content, this.length);
  }

  insert(content: Content, before: Content): void {
    this.#put(content, this.#find(before));
  }

  remove(content: Content): void {
    this.#take(this.#find(content), 1);
  }

  replace(content: Content, by: Content): void {
    const index = this.#find(content);
    this.#take(index, 1);
    this.#put(by, index);
  }

  swap(content0: Content, content1: Content): void {
    const [index0, index1] = [this.#find(content0), this.#find(content1)];
    this.contents[index0] = content1;
    this.contents[index1] = content0;
    content0.invalidate();
    content1.invalidate();
    content0.reflow(0, 0, true);
    content1.reflow(0, 0, true);
  }

  empty(start?: number, stop?: number): void {
    const { length } = this;
    const from = integer(start);
    const to = integer(stop);
    const first = Math.max(0, from < 0 ? from + length : Math.min(from, length));
    const end = Math.max(0, to <= 0 ? to + length : Math.min(to, length));
    if (first < end) this.#take(first, end - first);
  }

  #find(content: Content): number {
    const index = this.contents.indexOf(content);
    if (index < 0) throw new Error("the content is not in this container");
    return index;
  }

  #put(content: Content, index: number): void {
    if (!(content instanceof Content)) throw new TypeError("no content");
    if (content.container) throw new Error("the content is already in a container");
    this.contents.splice(index, 0, content);
    content.putInto(this);
    if (this.application) content.bind(this.application);
    content.reflow(RESIZED, RESIZED);
  }

  #take(start: number, count: number): void {
    const taken = this.contents.slice(start, start + count);
    for (const content of taken) {
      content.reflow(RESIZED, RESIZED);
      content.invalidate();
      if (this.application) content.unbind();
    }
    this.contents.splice(start, count);
    for (const content of taken) content.putInto(undefined);
  }

  /** Finds a content by its index or its name. */
  content(at: number | string): Content | undefined {
    const index = Number(at);
    return Number.isNaN(index)
      ? this.contents.find(({ name }) => name !== undefined && name === String(at))
      : this.contents[Math.trunc(index)];
  }

  firstThat(name: string, ...extras: unknown[]): Content | undefined {
    return [...this.contents].find((content) => content.tell(name, ...extras));
  }

  lastThat(name: string, ...extras: unknown[]): Content | undefined {
    return [...this.contents].reverse().find((content) => content.tell(name, ...extras));
  }

  /** @internal */
  override distributeTo(name: string, extras: unknown[]): Content | undefined {
    for (const content of [...this.contents]) {
      const answered = content.distributeTo(name, extras);
      if (answered) return answered;
    }
    return super.distributeTo(name, extras);
  }

  /** Runs a transition after the ones that run already, or completes them all. */
  run(transition?: Transition, ...parameters: unknown[]): void {
    if (!this.application) return;
    if (transition) transition.runIn(this, parameters);
    else this.transitions[0]?.complete();
  }

  // Place in the tree

  /** @internal */
  override bind(application: Application): void {
    super.bind(application);
    for (const content of this.contents) content.bind(application);
  }

  /** @internal */
  override unbind(): void {
    this.transitions[0]?.complete();
    for (const content of [...this.contents].reverse()) content.unbind();
    super.unbind();
  }

  /** @internal */
  override restyle(): void {
    super.restyle();
    for (const content of this.contents) content.restyle();
  }

  // Layout

  /** @internal A content in this container has to move or change its size. */
  contentChanged(horizontal: number, vertical: number, reordered: boolean): void {
    this.noteChange(HORIZONTAL, horizontal, reordered);
    this.noteChange(VERTICAL, vertical, reordered);
    this.contentsPlaced = true;
    this.container?.contentChanged(this.axes[HORIZONTAL].changes, this.axes[VERTICAL].changes, false);
  }

  /** @internal */
  protected noteChange(direction: Direction, changes: number, _reordered: boolean): void {
    const axis = this.axes[direction];
    if (changes & (MOVED | RESIZED)) axis.changes |= axis.settled ? INSIDE : RESIZED;
    else axis.changes |= changes & INSIDE;
  }

  /** @internal */
  override measureAxis(direction: Direction): void {
    super.measureAxis(direction);
    const axis = this.axes[direction];
    let largest = axis.measured;
    for (const content of this.contents) {
      content.measureAxis(direction);
      const inner = content.axes[direction];
      largest = Math.max(largest, inner.measured + inner.margins);
    }
    axis.measured = axis.size ?? largest;
  }

  /** @internal */
  override fitAxis(direction: Direction): void {
    super.fitAxis(direction);
    for (const content of this.contents) {
      this.#stretch(content, direction);
      content.fitAxis(direction);
      this.placeContent(content, direction);
    }
    this.contentsPlaced = true;
  }

  #stretch(content: Content, direction: Direction): void {
    const axis = content.axes[direction];
    axis.length = axis.stretches ? this.axes[direction].length - axis.margins : axis.measured;
  }

  /** @internal Lays out only the contents that changed. */
  adjustAxis(direction: Direction): void {
    this.axes[direction].changes &= ~INSIDE;
    for (const content of this.contents) {
      const axis = content.axes[direction];
      if (axis.changes & RESIZED) {
        content.measureAxis(direction);
        this.#stretch(content, direction);
        content.fitAxis(direction);
        axis.changes |= MOVED;
      } else if (axis.changes & INSIDE) {
        (content as Container).adjustAxis(direction);
      }
      if (axis.changes & MOVED) this.placeContent(content, direction);
    }
  }

  /** @internal */
  protected placeContent(content: Content, direction: Direction): void {
    const axis = content.axes[direction];
    const space = this.axes[direction].length - axis.length;
    if (axis.near !== undefined) this.setPosition(content, direction, axis.near);
    else if (axis.far !== undefined) this.setPosition(content, direction, space - axis.far);
    else this.setPosition(content, direction, (space + 1) >> 1);
  }

  /** @internal */
  protected setPosition(content: Content, direction: Direction, position: number): void {
    const axis = content.axes[direction];
    axis.position = position;
    axis.changes &= ~MOVED;
    content.placed = true;
  }

  /** @internal */
  override place(): void {
    if (this.contentsPlaced) {
      this.contentsPlaced = false;
      for (const content of [...this.contents]) content.place();
    }
    super.place();
  }

  // Drawing and touch

  /** @internal */
  override update(view: View, area: Rect): void {
    if (!this.visible) return;
    const [{ position: x, length: width }, { position: y, length: height }] = this.axes;
    super.update(view, area);
    const shown = this.#clip ? intersect(area, { x, y, width, height }) : area;
    if (shown.width <= 0 || shown.height <= 0) return;
    view.pushOrigin(x, y);
    if (this.#clip) view.pushClip(0, 0, width, height);
    this.updateContents(view, { ...shown, x: shown.x - x, y: shown.y - y });
    if (this.#clip) view.popClip();
    view.popOrigin();
  }

  /** @internal */
  protected updateContents(view: View, area: Rect): void {
    for (const content of this.contents) content.update(view, area);
  }

  /** @internal */
  override hitInside(x: number, y: number): TouchTarget | undefined {
    if (!this.visible) return undefined;
    const covered = this.covers(x, y);
    for (let index = this.length - 1; index >= 0; index--) {
      if (!covered && this.#clip && this.clipsTouch(index)) continue;
      const content = this.contents[index]!;
      const { position: left } = content.axes[HORIZONTAL];
      const { position: top } = content.axes[VERTICAL];
      const hit = content.hitInside(x - left, y - top);
      if (hit) return hit;
    }
    return covered && this.active ? this : undefined;
  }

  /** @internal Whether a touch outside the container misses this content. */
  protected clipsTouch(_index: number): boolean {
    return true;
  }
}

/** Puts its contents after each other in one direction. */
abstract class Sequence extends Container {
  /** @internal */
  protected abstract readonly direction: Direction;
  #stretching = 0;
  #sum = 0;

  /** @internal The place of a content depends on the ones before it, so every change is a new layout. */
  protected override noteChange(direction: Direction, changes: number, reordered: boolean): void {
    if (direction === this.direction && (reordered || changes & (MOVED | RESIZED))) {
      this.axes[direction].changes |= RESIZED;
    } else {
      super.noteChange(direction, changes, reordered);
    }
  }

  /** @internal */
  override measureAxis(direction: Direction): void {
    if (direction !== this.direction) return super.measureAxis(direction);
    this.#stretching = this.#sum = 0;
    for (const content of this.contents) {
      const axis = content.axes[direction];
      if (axis.stretches) this.#stretching++;
      content.measureAxis(direction);
      this.#sum += axis.measured + axis.margins;
    }
    const own = this.axes[direction];
    own.measured = own.size ?? this.#sum;
  }

  /** @internal */
  override fitAxis(direction: Direction): void {
    if (direction !== this.direction) return super.fitAxis(direction);
    this.axes[direction].changes &= ~(RESIZED | INSIDE);
    let stretching = this.#stretching;
    let extra = stretching ? this.axes[direction].length - this.#sum : 0;
    const share = stretching ? Math.trunc(extra / stretching) : 0;
    let position = 0;
    for (const content of this.contents) {
      const axis = content.axes[direction];
      axis.length = axis.measured;
      if (axis.stretches) {
        // The last one gets what the division leaves.
        const part = --stretching ? share : extra;
        axis.length += part;
        extra -= part;
      }
      content.fitAxis(direction);
      position += axis.near ?? 0;
      this.setPosition(content, direction, position);
      position += axis.length + (axis.far ?? 0);
    }
    this.contentsPlaced = true;
  }
}

export class Column extends Sequence {
  /** @internal */
  protected readonly direction = VERTICAL;
}

export class Row extends Sequence {
  /** @internal */
  protected readonly direction = HORIZONTAL;
}

const MEASURE = ["onMeasureHorizontally", "onMeasureVertically"] as const;
const FIT = ["onFitHorizontally", "onFitVertically"] as const;

/** @internal Lets a behavior change the measured size. */
export function askSize(content: Content, direction: Direction): void {
  const axis = content.axes[direction];
  const size = content.tell(MEASURE[direction], axis.measured);
  if (size !== undefined) axis.measured = int(size);
}

/** Lets its behavior decide on the layout. */
export class Layout extends Container {
  /** @internal */
  override measureAxis(direction: Direction): void {
    super.measureAxis(direction);
    askSize(this, direction);
  }

  /** @internal */
  override fitAxis(direction: Direction): void {
    this.tell(FIT[direction], this.axes[direction].length);
    super.fitAxis(direction);
  }

  /** @internal */
  override place(): void {
    super.place();
    this.tell("onAdapt");
  }
}

/** Shows a part of its first content. */
export class Scroller extends Container {
  readonly #delta: [number, number] = [0, 0];
  #looping = false;
  #tracking = false;
  #scrolled = false;

  /** @internal */
  protected override read($: unknown, it: Dictionary): void {
    super.read($, it);
    this.#looping = flag(it, "looping") ?? false;
  }

  get looping(): boolean {
    return this.#looping;
  }
  set looping(looping: boolean) {
    this.#looping = !!looping;
  }
  get tracking(): boolean {
    return this.#tracking;
  }
  set tracking(tracking: boolean) {
    this.#tracking = !!tracking;
  }
  get scroll(): { x: number; y: number } {
    return { x: this.#delta[HORIZONTAL], y: this.#delta[VERTICAL] };
  }
  set scroll({ x, y }: { x?: number; y?: number }) {
    this.scrollTo(x ?? this.scroll.x, y ?? this.scroll.y);
  }
  /** Where the scroller would be if it could not go past the ends. */
  get constraint(): { x: number; y: number } {
    return { x: this.#constrain(HORIZONTAL), y: this.#constrain(VERTICAL) };
  }

  scrollTo(x: number, y: number): void {
    this.scrollBy(int(x) - this.scroll.x, int(y) - this.scroll.y);
  }

  scrollBy(x: number, y: number): void {
    const { first } = this;
    if (!first) return;
    const [horizontal, vertical] = DIRECTIONS.map((direction) => {
      const axis = first.axes[direction];
      const distance = int(direction === HORIZONTAL ? x : y);
      if (!distance || (axis.stretches && axis.size === undefined)) return 0;
      this.#delta[direction] += distance;
      return MOVED;
    }) as [number, number];
    if (!horizontal && !vertical) return;
    this.invalidate();
    this.#scrolled = true;
    first.reflow(horizontal, vertical);
  }

  /** Scrolls as little as it takes to show an area of the content. */
  reveal(bounds: Rect, centerVertically = false, centerHorizontally = false): void {
    if ([bounds.x, bounds.y, bounds.width, bounds.height].includes(undefined as never)) return;
    const distance = (direction: Direction, at: number, size: number, center: boolean): number => {
      const start = at - this.#delta[direction];
      const past = start + size - this.axes[direction].length;
      if (past <= 0 && start >= 0) return 0;
      if (center) return Math.trunc((start + past) / 2);
      return past > 0 ? Math.min(past, start) : start;
    };
    this.scrollBy(
      distance(HORIZONTAL, int(bounds.x), int(bounds.width), !!centerHorizontally),
      distance(VERTICAL, int(bounds.y), int(bounds.height), !!centerVertically),
    );
  }

  #constrain(direction: Direction): number {
    const axis = this.first?.axes[direction];
    if (!axis) return 0;
    const space = this.axes[direction].length - axis.length;
    if (space >= 0) return 0;
    const delta = this.#delta[direction];
    if (this.#looping) {
      const position = -delta % axis.length;
      return position > 0 ? axis.length - position : -position;
    }
    const { near, far } = axis;
    const home = near !== undefined ? 0 : far !== undefined ? space : (space + 1) >> 1;
    return home - Math.min(0, Math.max(space, home - delta));
  }

  /** @internal */
  protected override noteChange(direction: Direction, changes: number, reordered: boolean): void {
    if (changes & (MOVED | RESIZED)) this.#scrolled = true;
    super.noteChange(direction, changes, reordered);
  }

  /** @internal It gets the size of its first content, not of the largest. */
  override measureAxis(direction: Direction): void {
    const { first } = this;
    if (!first) return;
    super.measureAxis(direction);
    const axis = this.axes[direction];
    axis.measured = axis.size ?? first.axes[direction].measured;
  }

  /** @internal */
  override fitAxis(direction: Direction): void {
    super.fitAxis(direction);
    this.#scrolled = true;
  }

  /** @internal */
  protected override placeContent(content: Content, direction: Direction): void {
    super.placeContent(content, direction);
    if (content !== this.first) return;
    if (!this.#tracking || this.#looping) this.#delta[direction] = this.#constrain(direction);
    content.axes[direction].position -= this.#delta[direction];
  }

  /** @internal */
  override place(): void {
    super.place();
    if (!this.#scrolled) return;
    this.#scrolled = false;
    if (!this.first) return;
    this.tell("onScrolled");
    for (const content of [...this.contents]) content.tell("onScrolled");
  }

  /** @internal */
  protected override updateContents(view: View, area: Rect): void {
    const [first, ...others] = this.contents;
    if (!first) return;
    first.update(view, area);
    if (this.#looping) {
      // What scrolls out on one side comes back on the other.
      const [x, y] = DIRECTIONS.map((direction) => {
        const { length } = first.axes[direction];
        return length > this.axes[direction].length ? length : 0;
      }) as [number, number];
      view.pushOrigin(x, y);
      first.update(view, { ...area, x: area.x - x, y: area.y - y });
      view.popOrigin();
    }
    for (const content of others) content.update(view, area);
  }

  /** @internal The others, such as a scroll bar, can stick out. */
  protected override clipsTouch(index: number): boolean {
    return index === 0;
  }
}

