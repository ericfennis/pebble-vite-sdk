/** The base of everything on a Piu screen: a box with a behavior, a clock, a skin and a place in its container. */
import { type Rect } from "../framebuffer.js";
import type { Application } from "./application.js";
import { readAsset } from "./assets.js";
import type { Container } from "./container.js";
import { type Alignment, Skin } from "./skin.js";
import { Style } from "./style.js";
import { decimal, flag, int, isObject, wholeNumber } from "./values.js";
import type { View } from "./view.js";

export type Dictionary = Record<string, unknown>;
type Handlers = Record<string, unknown>;

/** Both directions work the same way, so the layout has one set of rules for the two. */
export type Direction = 0 | 1;
export const HORIZONTAL = 0;
export const VERTICAL = 1;
export const DIRECTIONS = [HORIZONTAL, VERTICAL] as const;

/** What the layout still has to work out in one direction. */
export const MOVED = 1;
export const RESIZED = 2;
export const INSIDE = 4;

/** The box of a content in one direction. */
export class Axis {
  /** The distances to the edges of the container, and the size, as far as the app gives them. */
  near: number | undefined;
  far: number | undefined;
  size: number | undefined;
  /** The size it gets when it does not stretch. */
  measured = 0;
  /** Where it is in its container, and how long. */
  position = 0;
  length = 0;
  /** A combination of the constants above. */
  changes = 0;

  get stretches(): boolean {
    return this.near !== undefined && this.far !== undefined;
  }

  get margins(): number {
    return (this.near ?? 0) + (this.far ?? 0);
  }

  get alignment(): Alignment {
    if (this.stretches) return "center";
    return this.near !== undefined ? "near" : this.far !== undefined ? "far" : "center";
  }

  /** Nothing inside the content can change its size. */
  get settled(): boolean {
    return this.stretches || this.size !== undefined;
  }
}

/** Something that touches can go to. */
export interface TouchTarget {
  behavior: unknown;
  readonly container: TouchTarget | undefined;
  active: boolean;
  backgroundTouch: boolean;
  multipleTouch: boolean;
  /** One bit for each finger. */
  touches: number;
}

/** Calls a method of a behavior, if it has it. */
export function tell(target: { behavior: unknown }, name: string, ...args: unknown[]): unknown {
  const handlers = target.behavior as Handlers | null | undefined;
  const handler = handlers?.[name];
  return handler === undefined || handler === null
    ? undefined
    : (handler as (...args: unknown[]) => unknown).call(handlers, target, ...args);
}

export function readBehavior(it: Dictionary): unknown {
  const { Behavior } = it;
  if (Behavior !== undefined) {
    return typeof Behavior === "function" ? new (Behavior as new () => unknown)() : undefined;
  }
  return isObject(it.behavior) ? it.behavior : undefined;
}

const COORDINATES = [
  ["left", "right", "width"],
  ["top", "bottom", "height"],
] as const;

/** @internal The prototypes of the classes that an app can use. */
export const typeNames = new Map<object, string>();

export class Content implements TouchTarget {
  /** @internal */
  readonly axes: readonly [Axis, Axis] = [new Axis(), new Axis()];
  /** @internal */
  touches = 0;
  /** @internal Set from when it gets on the screen until its first place there. */
  displaying = false;
  /** @internal */
  placed = false;

  behavior: unknown;
  active = false;
  backgroundTouch = false;
  exclusiveTouch = false;
  multipleTouch = false;
  loop = false;
  name: string | undefined;

  readonly #clock = { time: 0, duration: 0, interval: 1 };
  #application: Application | undefined;
  #container: Container | undefined;
  #running = false;
  #skin: Skin | undefined;
  #style: Style | undefined;
  #state = 0;
  #variant = 0;
  #visible = true;

  /** @internal Reads the dictionary; the constructor has no arguments, for `extends`. */
  create($: unknown, it: Dictionary): void {
    this.read($, it);
    this.tell("onCreate", $, it);
  }

  /** @internal */
  protected read($: unknown, it: Dictionary): void {
    this.active = flag(it, "active") ?? this.active;
    this.backgroundTouch = flag(it, "backgroundTouch") ?? this.backgroundTouch;
    this.exclusiveTouch = flag(it, "exclusiveTouch") ?? this.exclusiveTouch;
    this.multipleTouch = flag(it, "multipleTouch") ?? this.multipleTouch;
    this.#visible = flag(it, "visible") ?? this.#visible;
    if (it.anchor !== undefined && $) ($ as Dictionary)[it.anchor as string] = this;
    this.behavior = readBehavior(it);
    if (it.name !== undefined) this.name = String(it.name);
    this.#readCoordinates(it);

    this.duration = decimal(it, "duration") ?? 0;
    const fraction = decimal(it, "fraction");
    if (fraction !== undefined) this.fraction = fraction;
    this.interval = wholeNumber(it, "interval") ?? 1;
    this.loop = flag(it, "loop") ?? this.loop;
    const time = decimal(it, "time");
    if (time !== undefined) this.time = time;

    this.#skin = readAsset(it, "Skin", Skin);
    this.#style = readAsset(it, "Style", Style);
    this.#state = Math.fround(decimal(it, "state") ?? 0);
    this.#variant = wholeNumber(it, "variant") ?? 0;
  }

  #readCoordinates(it: Dictionary): void {
    for (const direction of DIRECTIONS) {
      const [near, far, size] = COORDINATES[direction];
      const axis = this.axes[direction];
      axis.near = wholeNumber(it, near);
      axis.far = wholeNumber(it, far);
      axis.size = wholeNumber(it, size);
    }
  }

  /** @internal */
  tell(name: string, ...args: unknown[]): unknown {
    return tell(this, name, ...args);
  }

  // Place in the tree

  get application(): Application | undefined {
    return this.#application;
  }
  get container(): Container | undefined {
    return this.#container;
  }
  /** @internal */
  putInto(container: Container | undefined): void {
    this.#container = container;
  }
  /** The name of the class. */
  get type(): string {
    for (let kind = Object.getPrototypeOf(this) as object; ; kind = Object.getPrototypeOf(kind) as object) {
      const name = typeNames.get(kind);
      if (name) return name;
      if (kind === Content.prototype) return "Content";
    }
  }
  get index(): number {
    return this.#container ? this.#container.contents.indexOf(this) : -1;
  }
  get previous(): Content | undefined {
    return this.#container?.contents[this.index - 1];
  }
  get next(): Content | undefined {
    return this.#container?.contents[this.index + 1];
  }

  /** @internal The content gets on the screen, or into something that is on it. */
  bind(application: Application): void {
    this.#application = application;
    if (this.#running) application.startClock(this);
    this.displaying = true;
  }

  /** @internal */
  unbind(): void {
    const application = this.#application!;
    if (application.focused === this) application.setFocus(undefined);
    if (this.#running) application.stopClock(this);
    this.#application = undefined;
  }

  /** @internal The styles of the content and everything around it, the outer ones first. */
  get styles(): Style[] {
    const styles = this.#container?.styles ?? [];
    return this.#style ? [...styles, this.#style] : styles;
  }

  /** @internal A style around or on the content changed. */
  restyle(): void {}

  // Layout

  /** @internal */
  measureAxis(direction: Direction): void {
    const axis = this.axes[direction];
    axis.measured = axis.size ?? this.naturalSize(direction);
  }

  /** @internal The size of a content that gives none. */
  protected naturalSize(direction: Direction): number {
    return this.#skin?.naturalSize[direction] ?? 0;
  }

  /** @internal The container has set the length; the inside follows. */
  fitAxis(direction: Direction): void {
    this.axes[direction].changes &= ~(RESIZED | INSIDE);
  }

  /** @internal */
  place(): void {
    if (this.placed) {
      this.placed = false;
      this.invalidate();
    }
    if (this.displaying) {
      this.displaying = false;
      this.tell("onDisplaying");
    }
  }

  /** @internal Asks for a new layout. */
  reflow(horizontal: number, vertical: number, reordered = false): void {
    this.axes[HORIZONTAL].changes |= horizontal;
    this.axes[VERTICAL].changes |= vertical;
    if ((horizontal | vertical) & (MOVED | RESIZED)) this.placed = false;
    this.#container?.contentChanged(horizontal, vertical, reordered);
  }

  /** @internal */
  get shown(): boolean {
    return this.#visible && !!this.#container?.shown;
  }

  /** @internal Asks for a new drawing of the screen. */
  invalidate(): void {
    const [{ length: width }, { length: height }] = this.axes;
    if (width > 0 && height > 0 && this.shown) this.#application?.redraw();
  }

  /** The size and place, up to date. */
  #laidOut(): readonly [Axis, Axis] | undefined {
    if (!this.#application) return undefined;
    this.#application.layOut();
    return this.axes;
  }

  /** @internal */
  toApplication(): { x: number; y: number } {
    const outer = this.#container?.toApplication() ?? { x: 0, y: 0 };
    return { x: outer.x + this.axes[HORIZONTAL].position, y: outer.y + this.axes[VERTICAL].position };
  }

  get x(): number | undefined {
    return this.position?.x;
  }
  set x(x: number) {
    this.position = { x };
  }
  get y(): number | undefined {
    return this.position?.y;
  }
  set y(y: number) {
    this.position = { y };
  }
  get position(): { x: number; y: number } | undefined {
    return this.#laidOut() && this.toApplication();
  }
  set position(position: { x?: number; y?: number }) {
    if (!this.#laidOut()) return;
    this.#moveTo(position, this.toApplication());
  }

  get offset(): { x: number; y: number } | undefined {
    const axes = this.#laidOut();
    return axes && { x: axes[HORIZONTAL].position, y: axes[VERTICAL].position };
  }
  set offset(offset: { x?: number; y?: number }) {
    const now = this.offset;
    if (now) this.#moveTo(offset, now);
  }

  #moveTo(to: { x?: number; y?: number }, from: { x: number; y: number }): void {
    this.moveBy(to.x === undefined ? 0 : int(to.x) - from.x, to.y === undefined ? 0 : int(to.y) - from.y);
  }

  get width(): number | undefined {
    return this.#lengthOf(HORIZONTAL);
  }
  set width(width: number) {
    this.size = { width };
  }
  get height(): number | undefined {
    return this.#lengthOf(VERTICAL);
  }
  set height(height: number) {
    this.size = { height };
  }
  #lengthOf(direction: Direction): number | undefined {
    return this.axes[direction].size ?? this.#laidOut()?.[direction].length;
  }

  get size(): { width: number; height: number } | undefined {
    const axes = this.#laidOut();
    return axes && { width: axes[HORIZONTAL].length, height: axes[VERTICAL].length };
  }
  set size(size: { width?: number; height?: number }) {
    const now = this.size;
    if (!now) return;
    this.sizeBy(
      size.width === undefined ? 0 : int(size.width) - now.width,
      size.height === undefined ? 0 : int(size.height) - now.height,
    );
  }

  get bounds(): Rect | undefined {
    const { position, size } = this;
    return position && size && { ...position, ...size };
  }

  get coordinates(): Record<string, number> {
    const entries = DIRECTIONS.flatMap((direction) => {
      const [near, far, size] = COORDINATES[direction];
      const axis = this.axes[direction];
      return [[near, axis.near] as const, [far, axis.far] as const, [size, axis.size] as const];
    });
    return Object.fromEntries(entries.filter((entry): entry is [typeof entry[0], number] => entry[1] !== undefined));
  }
  set coordinates(coordinates: object) {
    const before = JSON.stringify(this.coordinates);
    this.#readCoordinates(coordinates as Dictionary);
    if (JSON.stringify(this.coordinates) !== before) this.reflow(RESIZED, RESIZED);
  }

  moveBy(x: number, y: number): void {
    const [horizontal, vertical] = [int(x), int(y)].map((distance, direction) => {
      const axis = this.axes[direction as Direction];
      const free = axis.near === undefined ? axis.far !== undefined : axis.far === undefined || axis.size !== undefined;
      if (!distance || !free) return 0;
      if (axis.near !== undefined) axis.near += distance;
      else axis.far! -= distance;
      return MOVED;
    }) as [number, number];
    if (horizontal || vertical) this.reflow(horizontal, vertical);
  }

  sizeBy(width: number, height: number): void {
    const [horizontal, vertical] = [int(width), int(height)].map((difference, direction) => {
      const axis = this.axes[direction as Direction];
      if (!difference || axis.size === undefined) return 0;
      axis.size += difference;
      return RESIZED;
    }) as [number, number];
    if (horizontal || vertical) this.reflow(horizontal, vertical);
  }

  measure(): { width: number; height: number } {
    return { width: this.axes[HORIZONTAL].measured, height: this.axes[VERTICAL].measured };
  }

  adjust(): void {
    if (this.#container) this.reflow(RESIZED, RESIZED);
  }

  render(): void {
    this.#application?.layOut();
  }

  // Looks

  get skin(): Skin | undefined {
    return this.#skin;
  }
  set skin(skin: Skin | null | undefined) {
    this.#skin = skin || undefined;
    this.lookChanged(true);
  }
  get style(): Style | undefined {
    return this.#style;
  }
  set style(style: Style | null | undefined) {
    this.#style = style || undefined;
    if (this.#application) this.restyle();
  }
  get state(): number {
    return this.#state;
  }
  set state(state: number) {
    const before = this.#state;
    this.#state = Math.fround(Number(state));
    if (this.#state !== before) this.lookChanged(false);
  }
  get variant(): number {
    return this.#variant;
  }
  set variant(variant: number) {
    const before = this.#variant;
    this.#variant = int(variant);
    if (this.#variant !== before) this.lookChanged(false);
  }
  get visible(): boolean {
    return this.#visible;
  }
  set visible(visible: boolean) {
    if (this.#visible === !!visible) return;
    this.invalidate();
    this.#visible = !!visible;
    this.invalidate();
  }

  /** @internal */
  protected lookChanged(resized: boolean): void {
    if (resized) this.reflow(RESIZED, RESIZED);
    this.invalidate();
  }

  /** @internal Draws the content and what is in it. `area` is what gets drawn, seen from the container. */
  update(view: View, area: Rect): void {
    const [{ position: x, length: width }, { position: y, length: height }] = this.axes;
    if (!this.#visible || !overlap({ x, y, width, height }, area)) return;
    view.pushOrigin(x, y);
    this.draw(view, { ...area, x: area.x - x, y: area.y - y });
    view.popOrigin();
  }

  /** @internal */
  protected draw(view: View, _area: Rect): void {
    const [horizontal, vertical] = this.axes;
    const box = { x: 0, y: 0, width: horizontal.length, height: vertical.length };
    this.#skin?.draw(view, box, this.#variant, this.#state, horizontal.alignment, vertical.alignment);
  }

  // Time

  get running(): boolean {
    return this.#running;
  }
  get time(): number {
    return this.#clock.time;
  }
  set time(time: number) {
    const clock = this.#clock;
    const limited = Math.max(0, clock.duration ? Math.min(Number(time), clock.duration) : Number(time));
    if (clock.time === limited) return;
    clock.time = limited;
    this.tell("onTimeChanged");
  }
  get duration(): number {
    return this.#clock.duration;
  }
  set duration(duration: number) {
    this.#clock.duration = Math.max(0, Number(duration));
    this.time = this.#clock.time;
  }
  get fraction(): number | undefined {
    const { time, duration } = this.#clock;
    return duration ? time / duration : undefined;
  }
  set fraction(fraction: number) {
    const { duration } = this.#clock;
    if (duration) this.time = duration * fraction;
  }
  get interval(): number {
    return this.#clock.interval;
  }
  set interval(interval: number) {
    this.#clock.interval = Math.max(1, int(interval));
  }

  start(): void {
    if (this.#running) return;
    this.#running = true;
    this.#application?.startClock(this);
  }

  stop(): void {
    if (!this.#running) return;
    this.#running = false;
    this.#application?.stopClock(this);
  }

  /** @internal */
  tick(elapsed: number): void {
    const clock = this.#clock;
    this.time = clock.time + elapsed;
    if (!clock.duration || clock.time !== clock.duration) return;
    if (this.loop) {
      clock.time = 0;
    } else {
      this.stop();
      this.tell("onFinished");
    }
  }

  // Events

  delegate(name: string, ...extras: unknown[]): unknown {
    return this.tell(name, ...extras);
  }

  /** Asks the contents inside first, until one gives an answer. */
  distribute(name: string, ...extras: unknown[]): unknown {
    return this.distributeTo(name, extras);
  }

  /** @internal Returns the content that answered. */
  distributeTo(name: string, extras: unknown[]): Content | undefined {
    return this.tell(name, ...extras) ? this : undefined;
  }

  /** Asks this content and then the ones around it, until one gives an answer. */
  bubble(name: string, ...extras: unknown[]): unknown {
    let answer: unknown;
    for (let content: Content | undefined = this; content; content = content.container) {
      answer = content.tell(name, ...extras);
      if (answer) return content;
    }
    return answer;
  }

  defer(name: string, ...extras: unknown[]): void {
    if (!this.#application) throw new Error(`defer("${name}"): the content is not on the screen`);
    this.#application.addDeferred(() => this.tell(name, ...extras));
  }

  focus(): void {
    this.#application?.setFocus(this);
  }

  captureTouch(id: number, x: number, y: number, ticks: number): void {
    this.#application?.giveTouch(this, int(id), int(x), int(y), ticks);
  }

  hit(x: number, y: number): TouchTarget | undefined {
    if (!this.#application) return undefined;
    const { x: left, y: top } = this.toApplication();
    return this.hitInside(int(x) - left, int(y) - top);
  }

  /** @internal What a touch goes to, seen from the top left corner of this content. */
  hitInside(x: number, y: number): TouchTarget | undefined {
    return this.#visible && this.active && this.covers(x, y) ? this : undefined;
  }

  /** @internal */
  protected covers(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.axes[HORIZONTAL].length && y < this.axes[VERTICAL].length;
  }
}

export const overlap = (a: Rect, b: Rect): boolean =>
  a.width > 0 &&
  a.height > 0 &&
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;
