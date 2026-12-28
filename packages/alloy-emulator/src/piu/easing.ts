/** The easing functions that Piu adds to Math, after the equations of Robert Penner. */
type Ease = (fraction: number, ...options: number[]) => number;

const half = Math.PI / 2;

/** How each of them starts. The others mirror this. */
const POWERS: Record<string, number> = { quad: 2, cubic: 3, quart: 4, quint: 5 };

const OVERSHOOT = 1.70158;

function bounceOut(fraction: number): number {
  const steps: [end: number, middle: number, height: number][] = [
    [1, 0, 0],
    [2, 1.5, 0.75],
    [2.5, 2.25, 0.9375],
    [Infinity, 2.625, 0.984375],
  ];
  const [, middle, height] = steps.find(([end]) => fraction < end / 2.75)!;
  return 7.5625 * (fraction - middle / 2.75) ** 2 + height;
}

/** The amplitude, and the part of the period that the wave is shifted. */
function wave(a: number | undefined, period: number): [amplitude: number, shift: number] {
  return !a || a < 1 ? [1, period / 4] : [a, (period / (2 * Math.PI)) * Math.asin(1 / a)];
}

const mirror =
  (ease: Ease): Ease =>
  (fraction, ...options) =>
    1 - ease(1 - fraction, ...options);

const twice =
  (ease: Ease): Ease =>
  (fraction, ...options) =>
    fraction < 0.5 ? ease(2 * fraction, ...options) / 2 : 1 - ease(2 - 2 * fraction, ...options) / 2;

const edges =
  (ease: Ease): Ease =>
  (fraction, ...options) =>
    fraction === 0 || fraction === 1 ? fraction : ease(fraction, ...options);

const starts: Record<string, Ease> = {
  ...Object.fromEntries(
    Object.entries(POWERS).map(([name, power]): [string, Ease] => [name, (fraction) => fraction ** power]),
  ),
  circular: (fraction) => 1 - Math.sqrt(1 - fraction * fraction),
  exponential: (fraction) => (fraction === 0 ? 0 : 2 ** (10 * (fraction - 1))),
  sine: (fraction) => (fraction === 1 ? 1 : 1 - Math.cos(fraction * half)),
  bounce: mirror(bounceOut),
  back: (fraction, s = OVERSHOOT) => fraction * fraction * ((s + 1) * fraction - s),
  elastic: edges((fraction, a, p = 0.3) => {
    const [amplitude, shift] = wave(a, p);
    return -amplitude * 2 ** (10 * (fraction - 1)) * Math.sin(((fraction - 1 - shift) * 2 * Math.PI) / p);
  }),
};

export const easings: Record<string, Ease> = {};
for (const [name, ease] of Object.entries(starts)) {
  easings[`${name}EaseIn`] = ease;
  easings[`${name}EaseOut`] = mirror(ease);
  easings[`${name}EaseInOut`] = twice(ease);
}

easings.backEaseInOut = (fraction, overshoot = OVERSHOOT) => {
  const s = overshoot * 1.525;
  const f = 2 * fraction;
  // The first half is not the usual equation, but this is what the watch does.
  if (f < 1) return (f * f * (s + 1) * f - s) / 2;
  const g = f - 2;
  return (g * g * ((s + 1) * g + s) + 2) / 2;
};

easings.elasticEaseInOut = edges((fraction, a, p = 0.45) => {
  const [amplitude, shift] = wave(a, p);
  const f = 2 * fraction - 1;
  const swing = amplitude * Math.sin(((f - shift) * 2 * Math.PI) / p);
  return f < 0 ? -0.5 * swing * 2 ** (10 * f) : 0.5 * swing * 2 ** (-10 * f) + 1;
});
