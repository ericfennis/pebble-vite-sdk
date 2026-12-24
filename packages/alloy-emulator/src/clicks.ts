/** Turns presses of one button into clicks, with the timing rules of PebbleOS. */
export type Recognizer = "raw" | "single" | "long" | "multi";

export interface ClickConfig {
  raw?: boolean;
  /** `repeat` is the interval while the button is held; under 30 ms there is none. */
  single?: { repeat: number };
  long?: { delay: number };
  multi?: { min: number; max: number; lastOnly: boolean; timeout: number };
}

export type ClickHandler = (down: 0 | 1, recognizer: Recognizer, count: number, repeat: boolean) => void;

const REPEAT_DELAY = 400;
const LONG_DELAY = 400;
const MULTI_TIMEOUT = 300;
const MULTI_MIN = 2;

type Timer = ReturnType<typeof setTimeout>;

export class ClickRecognizer {
  readonly #emit: ClickHandler;
  #config: ClickConfig = {};
  #count = 0;
  #down = false;
  #repeating = false;
  #holdTimer: Timer | undefined;
  #multiTimer: Timer | undefined;

  constructor(emit: ClickHandler) {
    this.#emit = emit;
  }

  /** Forgets a press in progress, as the watch does. */
  configure(config: ClickConfig): void {
    this.#config = config;
    this.#reset();
  }

  press(): void {
    this.#down = true;
    clearTimeout(this.#multiTimer);
    if (this.#config.raw) this.#emit(1, "raw", 1, false);

    const { single, long, multi } = this.#config;
    if (long) {
      this.#holdTimer = setTimeout(() => {
        this.#holdTimer = undefined;
        this.#emit(1, "long", this.#count, this.#repeating);
      }, long.delay || LONG_DELAY);
      return;
    }
    const repeats = !!single && single.repeat >= 30;
    if (repeats) this.#holdTimer = setTimeout(() => this.#repeat(), REPEAT_DELAY);
    if (multi) return;
    // Nothing to wait for, so a single click counts when the button goes down.
    this.#count++;
    if (single) this.#emit(1, "single", this.#count, false);
    if (!repeats) this.#reset();
  }

  release(): void {
    if (this.#config.raw) this.#emit(0, "raw", 1, false);
    if (!this.#down) return;
    this.#down = false;

    const { long, multi } = this.#config;
    if (!long && !multi) {
      this.#reset();
      return;
    }
    this.#count++;
    if (long && this.#holdTimer === undefined) {
      this.#emit(0, "long", 0, this.#repeating);
      this.#reset();
      return;
    }
    clearTimeout(this.#holdTimer);

    if (multi && !this.#repeating) {
      const more = this.#count < this.#maximum;
      const fires = this.#countFits && !(multi.lastOnly && more);
      if (fires) this.#emit(1, "multi", this.#count, false);
      if (more) {
        this.#multiTimer = setTimeout(() => this.#multiTimedOut(), multi.timeout || MULTI_TIMEOUT);
        return;
      }
      if (fires) {
        this.#reset();
        return;
      }
    }
    this.#finish();
  }

  get #minimum(): number {
    return this.#config.multi?.min || MULTI_MIN;
  }

  get #maximum(): number {
    return this.#config.multi?.max || this.#minimum;
  }

  get #countFits(): boolean {
    return this.#count >= this.#minimum && this.#count <= this.#maximum;
  }

  #repeat(): void {
    const { single } = this.#config;
    if (!this.#down || !single) return;
    this.#count++;
    this.#repeating = true;
    this.#holdTimer = setTimeout(() => this.#repeat(), single.repeat);
    this.#emit(1, "single", this.#count, true);
  }

  #multiTimedOut(): void {
    if (this.#config.multi?.lastOnly && this.#countFits) {
      this.#emit(1, "multi", this.#count, false);
      this.#reset();
    } else {
      this.#finish();
    }
  }

  /** Clicks that did not add up to anything else are single clicks. */
  #finish(): void {
    const count = this.#count;
    if (this.#config.single && !this.#repeating) {
      for (let i = 0; i < count; i++) this.#emit(1, "single", count, false);
    }
    this.#reset();
  }

  #reset(): void {
    clearTimeout(this.#holdTimer);
    clearTimeout(this.#multiTimer);
    this.#holdTimer = this.#multiTimer = undefined;
    this.#count = 0;
    this.#down = this.#repeating = false;
  }
}
