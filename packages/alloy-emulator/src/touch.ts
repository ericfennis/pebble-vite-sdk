/** The browser's `device.sensor.Touch`. */
import { type TouchPoint, device } from "./device.js";

interface Options {
  onSample?(this: EmulatedTouch): void;
  target?: unknown;
}

/** Only the newest instance hears from the screen, as on the watch. */
let current: EmulatedTouch | undefined;
let stop: (() => void) | undefined;

export class EmulatedTouch {
  target?: unknown;
  readonly #onSample: Options["onSample"];
  #points: AlloyTouchPoint[] | undefined;
  #closed = false;

  constructor(options: Options = {}) {
    if (!EmulatedTouch.available) throw new Error("touch unavailable");
    this.#onSample = options.onSample;
    if ("target" in options) this.target = options.target;
    current = this;
    stop?.();
    stop = device.on("touch", (point) => this.#update(point));
  }

  static get available(): boolean {
    return !device.watchface;
  }

  configure(): void {}

  /** The finger's position, an empty list once it lifts, or undefined when nothing changed. */
  sample(): AlloyTouchPoint[] | undefined {
    if (this.#closed) throw new Error("the sensor is closed");
    const points = this.#points;
    this.#points = undefined;
    return points;
  }

  close(): void {
    this.#closed = true;
    if (current !== this) return;
    stop?.();
    current = stop = undefined;
  }

  #update(point: TouchPoint | undefined): void {
    this.#points = point ? [{ ...point, id: 0 }] : [];
    this.#onSample?.call(this);
  }
}

export default EmulatedTouch;
