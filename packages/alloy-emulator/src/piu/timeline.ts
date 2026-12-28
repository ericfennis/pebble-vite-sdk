/** The browser's `piu/Timeline`: moves the properties of objects along with the time. */
export type Easing = (this: Math, fraction: number) => number;

/** The value of a property at a fraction of the time. */
interface Track {
  name: string;
  at(fraction: number): number;
}

type Target = Record<string, unknown>;

const between = (name: string, from: number, to: number): Track => ({
  name,
  at: (fraction) => from + fraction * (to - from),
});

const along = (name: string, values: ArrayLike<number>): Track => {
  const last = values.length - 1;
  return {
    name,
    at: (fraction) => {
      const index = last * fraction;
      const before = Math.floor(index);
      const from = Number(values[before]);
      return from + (index - before) * (Number(values[Math.min(before + 1, last)]) - from);
    },
  };
};

const limit = (time: number, duration: number): number => Math.min(duration, Math.max(0, time));

export class Tween {
  time: number | undefined;

  constructor(
    public target: object,
    public properties: Track[],
    public duration: number,
    public easing: Easing | null = null,
    public delay = 0,
  ) {}

  static from(target: object, from: object, duration: number, easing?: Easing | null, delay?: number): Tween {
    const tracks = Object.entries(from).map(([name, value]) => between(name, Number(value), Number((target as Target)[name])));
    return new Tween(target, tracks, duration, easing, delay);
  }

  static on(target: object, on: object, duration: number, easing?: Easing | null, delay?: number): Tween {
    const tracks = Object.entries(on).map(([name, values]) => along(name, values as number[]));
    return new Tween(target, tracks, duration, easing, delay);
  }

  static to(target: object, to: object, duration: number, easing?: Easing | null, delay?: number): Tween {
    const tracks = Object.entries(to).map(([name, value]) => between(name, Number((target as Target)[name]), Number(value)));
    return new Tween(target, tracks, duration, easing, delay);
  }

  seekTo(time: number): void {
    const reached = limit(time - this.delay, this.duration);
    if (this.time === reached) return;
    this.time = reached;
    const fraction = reached / this.duration;
    const eased = this.easing ? this.easing.call(Math, fraction) : fraction;
    for (const track of this.properties) (this.target as Target)[track.name] = track.at(eased);
  }
}

export default class Timeline {
  tweens: Tween[] = [];
  delay = 0;
  duration = 0;
  time: number | undefined;

  /** Adds a tween, after the ones that are there unless `when` says otherwise. */
  add(tween: Tween, when = this.duration): this {
    tween.delay += when;
    this.duration = Math.max(this.duration, tween.delay + tween.duration);
    this.tweens.push(tween);
    return this;
  }

  from(target: object, from: object, duration: number, easing?: Easing | null, delay?: number, when?: number): this {
    return this.add(Tween.from(target, from, duration, easing, delay), when);
  }

  on(target: object, on: object, duration: number, easing?: Easing | null, delay?: number, when?: number): this {
    return this.add(Tween.on(target, on, duration, easing, delay), when);
  }

  to(target: object, to: object, duration: number, easing?: Easing | null, delay?: number, when?: number): this {
    return this.add(Tween.to(target, to, duration, easing, delay), when);
  }

  seekTo(time: number): void {
    const reached = limit(time - this.delay, this.duration);
    if (this.time === reached) return;
    this.time = reached;
    for (const tween of this.tweens) tween.seekTo(reached);
  }

  get fraction(): number {
    return this.time! / this.duration;
  }
  set fraction(fraction: number) {
    this.seekTo(fraction * this.duration);
  }
}
