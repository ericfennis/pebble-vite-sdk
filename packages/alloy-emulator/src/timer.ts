/** The browser's `timer`. */
import type { TimerCallback } from "timer";

const int = (value: unknown): number => Math.trunc(Number(value)) || 0;

class EmulatedTimer {
  readonly #callback: TimerCallback;
  #handle: ReturnType<typeof setTimeout> | undefined;
  #repeat = 0;
  #gone = false;

  private constructor(callback: TimerCallback) {
    this.#callback = callback;
  }

  static set(callback: TimerCallback, interval = 0, repeat = 0): EmulatedTimer {
    const timer = new EmulatedTimer(callback);
    timer.#start(int(interval), int(repeat));
    return timer;
  }

  static repeat(callback: TimerCallback, interval: number): EmulatedTimer {
    return EmulatedTimer.set(callback, interval, interval);
  }

  /** Without an interval the timer pauses. */
  static schedule(timer: EmulatedTimer, interval?: number, repeat = 0): void {
    if (timer.#gone) throw new Error("the timer is gone: it was cleared, or it fired without repeating");
    clearTimeout(timer.#handle);
    // Pausing keeps the timer when it happens in its own callback, also if it does not repeat.
    if (interval === undefined) timer.#repeat = -1;
    else timer.#start(int(interval), int(repeat));
  }

  static clear(timer?: unknown): void {
    if (!(timer instanceof EmulatedTimer)) return;
    timer.#gone = true;
    clearTimeout(timer.#handle);
  }

  /** Stops everything for a while, as it does on the watch. */
  static delay(milliseconds: number): void {
    const end = performance.now() + int(milliseconds);
    while (performance.now() < end);
  }

  #start(interval: number, repeat: number): void {
    this.#repeat = repeat;
    this.#handle = setTimeout(() => this.#fire(), interval);
  }

  #fire(): void {
    // Set first, so that the callback can change it.
    if (this.#repeat > 0) this.#start(this.#repeat, this.#repeat);
    try {
      this.#callback(this as never);
    } finally {
      if (this.#repeat === 0) EmulatedTimer.clear(this);
    }
  }
}

const Timer = EmulatedTimer as unknown as typeof import("timer").default;
export default Timer;
