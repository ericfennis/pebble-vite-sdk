const UNITS = { secondchange: 1000, minutechange: 60_000, hourchange: 3_600_000, daychange: 86_400_000 };
type TimeEvent = keyof typeof UNITS;
type Listener = (event: never) => void;

const isTimeEvent = (type: string): type is TimeEvent => Object.hasOwn(UNITS, type);

/** Which clock changes happened between two moments, in local time. */
export function changesBetween(before: Date, now: Date): TimeEvent[] {
  const local = (date: Date): number => date.getTime() - date.getTimezoneOffset() * 60_000;
  return (Object.keys(UNITS) as TimeEvent[]).filter(
    (type) => Math.floor(local(before) / UNITS[type]) !== Math.floor(local(now) / UNITS[type]),
  );
}

/** Stands in for the `watch` global: the clock runs, the phone is connected. */
export class EmulatedWatch implements AlloyWatch {
  readonly connected = { app: true, pebblekit: true };
  readonly model = undefined;
  readonly firmwareVersion = undefined;
  readonly #listeners = new Map<string, Listener[]>();
  #ticking = false;

  addEventListener<K extends keyof AlloyWatchEventMap>(
    type: K,
    listener: (event: AlloyWatchEventMap[K]) => void,
  ): void {
    const listeners = this.#listeners.get(type) ?? [];
    this.#listeners.set(type, [...listeners, listener as Listener]);
    if (!isTimeEvent(type)) return;
    // The watch reports the time once right away, then on every change.
    const time = listener as (event: AlloyTimeEvent) => void;
    setTimeout(() => time({ date: new Date() }), 0);
    if (!this.#ticking) {
      this.#ticking = true;
      this.#tick(new Date());
    }
  }

  removeEventListener<K extends keyof AlloyWatchEventMap>(
    type: K,
    listener: (event: AlloyWatchEventMap[K]) => void,
  ): void {
    const listeners = this.#listeners.get(type) ?? [];
    const index = listeners.indexOf(listener as Listener);
    if (index >= 0) this.#listeners.set(type, listeners.toSpliced(index, 1));
  }

  #tick(before: Date): void {
    // Aim just past the second, so an early timer cannot repeat the old one.
    setTimeout(() => {
      const now = new Date();
      this.#tick(now);
      for (const type of changesBetween(before, now)) {
        for (const listener of this.#listeners.get(type) ?? []) {
          (listener as (event: AlloyTimeEvent) => void)({ date: new Date(now) });
        }
      }
    }, 1050 - (Date.now() % 1000));
  }
}
