/** The root of all contents. It owns the screen, the clocks, the buttons and the touches. */
import type { ButtonName } from "../device.js";
import { Container } from "./container.js";
import { type Content, type Dictionary, DIRECTIONS, HORIZONTAL, INSIDE, type TouchTarget, VERTICAL, tell } from "./content.js";
import { wholeNumber } from "./values.js";
import type { View } from "./view.js";

/** @internal Something that runs with the time: a content or a transition. */
export interface Ticker {
  readonly interval: number;
  tick(elapsed: number): void;
}

/** @internal What the application needs from the preview. */
export interface Host {
  view: View;
  /** The size of the screen that nothing covers. */
  size(): [width: number, height: number];
  /** Shows what the view has drawn. */
  present(): void;
  /** Closes the app. */
  close(): void;
  /** The application is there, and wants to hear from the watch. */
  connect(application: Application): void;
}

interface Sample {
  x: number;
  y: number;
  ticks: number;
}

const MAX_SAMPLES = 64;
/** The shortest time between two steps of the clocks. */
const MIN_INTERVAL = 17;
/** The watch would go on forever. */
const MAX_LAYOUTS = 1000;

/** The places of one finger since the last time that the app heard of it. */
class TouchLink {
  /** @internal */
  content: TouchTarget | undefined;
  /** @internal */
  samples: Sample[] = [];

  get length(): number {
    return this.samples.length;
  }

  peek(index: number): Sample | undefined {
    const sample = this.samples[index];
    return sample && { ...sample };
  }

  /** @internal */
  append(sample: Sample): void {
    if (this.samples.length === MAX_SAMPLES) this.samples.shift();
    this.samples.push(sample);
  }
}

let host: Host | undefined;

/** @internal */
export function useHost(newHost: Host): void {
  host = newHost;
}

const now = (): number => Math.trunc(performance.now());

function* upwards(target: TouchTarget | undefined): Generator<TouchTarget> {
  for (; target; target = target.container) yield target;
}

const eventName = (event: "onPress" | "onRelease", button: ButtonName): string =>
  event + button.charAt(0).toUpperCase() + button.slice(1);

export class Application extends Container {
  /** @internal */
  readonly view: View;
  readonly #host: Host;
  #focused: Content = this;
  #layingOut = false;
  #redrawTimer: ReturnType<typeof setTimeout> | undefined;
  /** Newest first. */
  #clocks: { ticker: Ticker; ticks: number }[] = [];
  #deferred: (() => void)[] = [];
  #idleTimer: ReturnType<typeof setInterval> | undefined;
  #idleInterval = 0;
  #touches: TouchLink[] = [];

  constructor() {
    super();
    if (!host) throw new Error("Piu has no screen");
    this.#host = host;
    this.view = host.view;
  }

  /** @internal */
  override create($: unknown, it: Dictionary): void {
    globalThis.application = this;
    // From here on, everything that comes in it is on the screen.
    super.bind(this);
    const count = wholeNumber(it, "touchCount") ?? 1;
    this.#touches = Array.from({ length: count }, () => new TouchLink());
    super.create($, it);
    this.#fillScreen();
    this.#host.connect(this);
  }

  purge(): void {
    globalThis.assetMap = null;
  }

  postMessage(_json: string): void {}

  // Layout and drawing

  /** @internal */
  override get shown(): boolean {
    return this.visible;
  }

  /** @internal */
  protected override noteChange(direction: 0 | 1, changes: number): void {
    if (changes) this.axes[direction].changes |= INSIDE;
    this.redraw();
  }

  #fillScreen(): void {
    const size = this.#host.size();
    for (const direction of DIRECTIONS) {
      const axis = this.axes[direction];
      axis.near = axis.far = undefined;
      axis.position = 0;
      axis.size = axis.length = size[direction];
    }
    this.#layingOut = true;
    for (const direction of DIRECTIONS) {
      this.measureAxis(direction);
      this.fitAxis(direction);
    }
    this.#layingOut = false;
    this.redraw();
  }

  /** @internal Something covers a part of the screen now, or not any more. */
  resized(): void {
    this.#fillScreen();
    this.tell("onResize", undefined);
  }

  /** @internal */
  layOut(): void {
    if (this.#layingOut) return;
    this.#layingOut = true;
    try {
      const [horizontal, vertical] = this.axes;
      for (let round = 0; (horizontal.changes | vertical.changes) & INSIDE || this.contentsPlaced; round++) {
        if (round === MAX_LAYOUTS) throw new Error("The layout keeps changing. On the watch, the app hangs here");
        if (horizontal.changes & INSIDE) this.adjustAxis(HORIZONTAL);
        if (vertical.changes & INSIDE) this.adjustAxis(VERTICAL);
        if (!((horizontal.changes | vertical.changes) & INSIDE) && this.contentsPlaced) this.place();
      }
    } finally {
      this.#layingOut = false;
    }
  }

  /** @internal */
  redraw(): void {
    this.#redrawTimer ??= setTimeout(() => {
      this.layOut();
      this.#redrawTimer = undefined;
      const { view } = this;
      view.begin();
      try {
        this.update(view, view.framebuffer.bounds);
      } finally {
        view.end();
      }
      this.#host.present();
    });
  }

  // Time

  /** @internal */
  startClock(ticker: Ticker): void {
    const clock = this.#clocks.find((entry) => entry.ticker === ticker);
    if (clock) clock.ticks = now();
    else this.#clocks = [{ ticker, ticks: now() }, ...this.#clocks];
    this.#schedule();
  }

  /** @internal */
  stopClock(ticker: Ticker): void {
    this.#clocks = this.#clocks.filter((entry) => entry.ticker !== ticker);
    this.#schedule();
  }

  /** @internal */
  addDeferred(call: () => void): void {
    this.#deferred.push(call);
    this.#schedule();
  }

  /** When there is something to do again, in milliseconds, or 0 for never. */
  get #wait(): number {
    if (this.#deferred.length || this.#touches.some(({ content }) => content)) return 1;
    if (!this.#clocks.length) return 0;
    const ticks = now();
    return Math.max(1, Math.min(...this.#clocks.map((clock) => clock.ticks + clock.ticker.interval - ticks)));
  }

  #schedule(): void {
    const wait = this.#wait;
    // The timer keeps its pace as long as the app asks for the same.
    if (wait === this.#idleInterval) return;
    this.#idleInterval = wait;
    clearInterval(this.#idleTimer);
    if (wait) this.#idleTimer = setInterval(() => this.#idle(), Math.max(MIN_INTERVAL, wait));
  }

  #idle(): void {
    const deferred = this.#deferred;
    this.#deferred = [];
    for (const call of deferred) call();
    const ticks = now();
    for (const clock of this.#clocks) {
      const elapsed = ticks - clock.ticks;
      if (!this.#clocks.includes(clock) || elapsed < clock.ticker.interval) continue;
      clock.ticks = ticks;
      clock.ticker.tick(elapsed);
    }
    this.#touches.forEach((link, id) => {
      const sample = link.samples.at(-1);
      if (sample) this.#tellTouched("onTouchMoved", id, sample);
      link.samples = [];
    });
    this.layOut();
    this.#schedule();
  }

  // Buttons

  /** @internal */
  get focused(): Content {
    return this.#focused;
  }

  /** @internal */
  setFocus(content: Content | undefined): void {
    const next = content ?? this;
    if (this.#focused === next) return;
    this.#focused.tell("onUnfocused");
    this.#focused = next;
    next.tell("onFocused");
  }

  /** @internal */
  button(down: boolean, button: ButtonName): void {
    const name = eventName(down ? "onPress" : "onRelease", button);
    const answered = [...upwards(this.#focused)].some((content) => tell(content, name));
    if (!answered && name === "onPressBack") this.#host.close();
  }

  // Touch

  /** @internal */
  touchBegan(id: number, x: number, y: number): void {
    const link = this.#touches[id];
    if (!link) return;
    link.content = this.hitInside(x, y);
    for (const content of upwards(link.content)) {
      const listens = content === link.content || (content.active && content.backgroundTouch);
      if (listens && (!content.touches || content.multipleTouch)) content.touches |= 1 << id;
    }
    const sample = { x, y, ticks: now() };
    if (link.content) link.append(sample);
    this.#tellTouched("onTouchBegan", id, sample);
    this.layOut();
    this.#schedule();
  }

  /** @internal The app hears of it the next time that the clocks run. */
  touchMoved(id: number, x: number, y: number): void {
    const link = this.#touches[id];
    if (link?.content) link.append({ x, y, ticks: now() });
  }

  /** @internal */
  touchEnded(id: number, x: number, y: number): void {
    const link = this.#touches[id];
    if (!link) return;
    const sample = { x, y, ticks: now() };
    if (link.content) link.append(sample);
    this.#tellTouched("onTouchEnded", id, sample);
    link.content = undefined;
    link.samples = [];
    this.layOut();
    this.#schedule();
  }

  /** @internal The touch goes to this content only, from now on. */
  giveTouch(content: Content, id: number, x: number, y: number, ticks: number): void {
    const link = this.#touches[id];
    if (!link?.content) return;
    this.#tellTouched("onTouchCancelled", id, { x, y, ticks }, content);
    link.content = content;
  }

  #tellTouched(name: string, id: number, { x, y, ticks }: Sample, except?: Content): void {
    const link = this.#touches[id]!;
    const ends = name === "onTouchEnded" || name === "onTouchCancelled";
    for (const content of upwards(link.content)) {
      if (!(content.touches & (1 << id)) || content === except) continue;
      if (ends) content.touches &= ~(1 << id);
      tell(content, name, id, x, y, ticks, link);
    }
  }
}

declare global {
  /** The application that is on the screen. */
  var application: Application | undefined;
}
