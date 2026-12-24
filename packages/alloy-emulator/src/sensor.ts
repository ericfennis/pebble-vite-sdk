/** What the watch's sensor classes have in common. */
export interface SensorOptions<T> {
  onSample?(this: T): void;
  target?: unknown;
}

/** One instance at a time per sensor; `sample()` gives each new reading once. */
export abstract class Sensor<Reading> {
  target?: unknown;
  readonly #open: Set<unknown>;
  readonly #onSample: (() => void) | undefined;
  #reading: Reading | undefined;
  #stops: (() => void)[] = [];
  #closed = false;

  constructor(open: Set<unknown>, options: SensorOptions<never> = {}) {
    if (open.size) throw new Error("only one");
    open.add(this);
    this.#open = open;
    this.#onSample = options.onSample as (() => void) | undefined;
    if ("target" in options) this.target = options.target;
  }

  /** The sensor's value right now. */
  protected abstract read(): Reading | undefined;

  protected get listens(): boolean {
    return !!this.#onSample;
  }

  protected onClose(stop: () => void): void {
    this.#stops.push(stop);
  }

  /** Keeps a reading for `sample()`, and tells the app unless `quietly`. */
  protected update(quietly = false): void {
    this.#reading = this.read();
    if (!quietly) this.#onSample?.call(this);
  }

  sample(): Reading | undefined {
    this.assertOpen();
    if (!this.#onSample) return this.read();
    const reading = this.#reading;
    this.#reading = undefined;
    return reading;
  }

  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    this.#open.delete(this);
    for (const stop of this.#stops) stop();
  }

  protected assertOpen(): void {
    if (this.#closed) throw new Error("the sensor is closed");
  }
}
