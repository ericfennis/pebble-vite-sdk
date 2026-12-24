/**
 * The browser's `pebble/health`. Today's totals come from the preview's
 * controls. They are spread evenly over the day so far, and every earlier day
 * in the watch's history gets the same totals.
 */
import type {
  HealthActivityQuery,
  HealthMetric,
  HealthMetricQuery,
  HealthMinute,
  HealthRange,
} from "pebble/health";
import { type DeviceState, device } from "./device.js";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const HISTORY_DAYS = 30;
/** How far back heart rates are kept. */
const HEART_RATE_HISTORY = 2 * HOUR;

const TOTALS: Partial<Record<HealthMetric, (state: Readonly<DeviceState>) => number>> = {
  "step count": (state) => state.steps,
  "active seconds": (state) => state.activeMinutes * 60,
  "walked distance": (state) => state.distance,
  "sleep seconds": (state) => state.sleepMinutes * 60,
  "sleep restful seconds": (state) => state.restfulSleepMinutes * 60,
  "resting calories": (state) => state.restingCalories,
  "active calories": (state) => state.activeCalories,
};

const ACCESSIBLE = 0b1111;
const NOT_SUPPORTED = 0b1010;
const NO_DATA = 0b0110;

const midnight = (time: number): number => new Date(time).setHours(0, 0, 0, 0);

function checkMetric(metric: HealthMetric): void {
  if (!(metric in TOTALS) && metric !== "heart rate" && metric !== "heart rate raw") {
    throw new Error("invalid metric");
  }
}

function oneOf(value: string | undefined, values: string[], name: string): void {
  if (value !== undefined && !values.includes(value)) throw new Error(`invalid ${name}`);
}

/** Totals can only be added up; heart rates can only be averaged or compared. */
function supported({ metric, start = 0, end = 0, aggregation = "sum", scope = "once" }: HealthMetricQuery): boolean {
  if (metric in TOTALS) return aggregation === "sum";
  const now = Date.now();
  if (metric === "heart rate raw") {
    return aggregation === "average" && start >= now - 60_000 && end >= now - 60_000;
  }
  return aggregation !== "sum" && scope === "once" && start >= now - HEART_RATE_HISTORY;
}

function total(metric: HealthMetric, start: number, end: number, averaged: boolean): number {
  const now = Date.now();
  const today = midnight(now);
  const perDay = TOTALS[metric]!(device.state);
  const overlap = (from: number, to: number): number =>
    Math.max(0, Math.min(end, to) - Math.max(start, from));
  if (averaged) return (perDay * overlap(start, end)) / DAY;
  const sinceMidnight = Math.max(1, now - today);
  return (
    (perDay * overlap(today, now)) / sinceMidnight +
    (perDay * overlap(today - (HISTORY_DAYS - 1) * DAY, today)) / DAY
  );
}

function checkQuery({ metric, aggregation, scope }: HealthMetricQuery): void {
  checkMetric(metric);
  oneOf(aggregation, ["sum", "average", "min", "max"], "aggregation");
  oneOf(scope, ["once", "weekly", "weekday or weekend", "daily"], "scope");
}

class Alert {
  static #active: Alert | undefined;
  readonly #stop: () => void;

  constructor({ metric, threshold }: { metric: HealthMetric; threshold: number }) {
    checkMetric(metric);
    if (threshold === undefined) throw new Error("threshold required");
    if (Alert.#active || metric !== "heart rate") throw new Error("register_metric_alert failed");
    Alert.#active = this;
    let above = device.state.heartRate > threshold;
    this.#stop = device.on("heartRate", (rate) => {
      if (rate > threshold === above) return;
      above = !above;
      device.emit("healthAlert", undefined);
    });
  }

  close(): void {
    if (Alert.#active !== this) return;
    Alert.#active = undefined;
    this.#stop();
  }
}

const Health = {
  metric: {
    /** The value of this moment, which only heart rates have. The watch gives 0 for the others. */
    get(metric: HealthMetric): number {
      checkMetric(metric);
      return metric in TOTALS ? 0 : device.state.heartRate;
    },
    query(options: HealthMetricQuery): number {
      checkMetric(options.metric);
      const { metric, start, end, scope = "once" } = options;
      if (start === undefined && end === undefined) {
        return metric in TOTALS ? Math.round(TOTALS[metric]!(device.state)) : 0;
      }
      if (start === undefined || end === undefined) throw new Error("start and end required");
      checkQuery(options);
      if (!supported(options)) return 0;
      return metric in TOTALS
        ? Math.round(total(metric, Number(start), Number(end), scope !== "once"))
        : device.state.heartRate;
    },
    accessible(options: HealthMetricQuery): number {
      checkQuery(options);
      if (!supported(options)) return NOT_SUPPORTED;
      return Number(options.end) < midnight(Date.now()) - (HISTORY_DAYS - 1) * DAY ? NO_DATA : ACCESSIBLE;
    },
    Alert,
  },

  activity: {
    get(): number {
      const { activity } = device.state;
      return (Health.activity as unknown as Record<string, number>)[activity] || 0;
    },
    /** The preview keeps no past activities. */
    iterate({ direction }: HealthActivityQuery): void {
      oneOf(direction, ["past", "future"], "direction");
    },
    accessible: (_options: HealthActivityQuery): number => ACCESSIBLE,
    sleep: 1,
    restfulSleep: 2,
    walk: 4,
    run: 8,
    openWorkout: 16,
  },

  heartRate: {
    set samplePeriod(_milliseconds: number) {},
    get samplePeriodExpiration(): number {
      return 0;
    },
    set variabilitySamplePeriod(_milliseconds: number) {},
    get variability(): number | undefined {
      return undefined;
    },
  },

  history: {
    /** The preview keeps no history by the minute. */
    byMinute({ length, start, end }: HealthRange & { length: number }) {
      if (!(length > 0)) throw new Error("invalid length");
      return Object.assign([] as (HealthMinute | undefined)[], { start: Number(start), end: Number(end) });
    },
  },

  access: { available: 1, permission: 2, supported: 4, data: 8 },

  displayMeasurementSystem(metric: HealthMetric): "metric" | "imperial" | undefined {
    checkMetric(metric);
    return "metric";
  },
};

const Checked: typeof import("pebble/health").default = Health;
export default Checked;
