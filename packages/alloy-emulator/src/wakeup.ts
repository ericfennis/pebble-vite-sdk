/** The browser's `pebble/wakeup`. The page starts the app at that time; see alarm.ts. */
import { device } from "./device.js";
import { readRecord, writeRecord } from "./storage.js";

const NAME = "wakeups";

const MAX_WAKEUPS = 8;
/** Seconds that two wakeups of an app must be apart. */
const WINDOW = 60;

interface Wakeup {
  id: number;
  /** Seconds since 1970. */
  time: number;
  cookie: number;
}

export type Wake = Pick<Wakeup, "id" | "cookie">;

const ERRORS = {
  past: [-4, "the time is not in the future"],
  full: [-7, `the app already has ${MAX_WAKEUPS} wakeups`],
  close: [-8, `the app has another wakeup within ${WINDOW} seconds of it`],
} as const;

/** What PebbleOS gives as the time of an unknown wakeup: error -9, in seconds. */
const UNKNOWN_TIME = -9000;

const seconds = (): number => Math.floor(Date.now() / 1000);

/** In the order of their times. */
export const readWakeups = (): Wakeup[] => readRecord<Wakeup[]>(NAME) ?? [];

export function writeWakeups(wakeups: Wakeup[]): void {
  writeRecord(NAME, wakeups.sort((a, b) => a.time - b.time));
  device.emit("wakeupsChanged", undefined);
}

function fail([code, reason]: (typeof ERRORS)[keyof typeof ERRORS]): never {
  throw new Error(`app_wakeup_schedule failed ${code}: ${reason}`);
}

const WakeUp: typeof import("pebble/wakeup").default = {
  schedule(...options) {
    if (options.length < 3) throw new Error(`xsArg(${options.length}): invalid index: schedule() needs a time, a cookie and notifyIfMissed`);
    const [when, cookie] = options;
    const time = Math.trunc(Number(when) / 1000);
    if (!(time > seconds())) fail(ERRORS.past);
    const wakeups = readWakeups();
    if (wakeups.some((other) => Math.abs(other.time - time) < WINDOW)) fail(ERRORS.close);
    if (wakeups.length >= MAX_WAKEUPS) fail(ERRORS.full);
    const id = Math.max(seconds(), (readRecord<number>("last-wakeup") ?? 0) + 1);
    writeRecord("last-wakeup", id);
    writeWakeups([...wakeups, { id, time, cookie: Number(cookie) | 0 }]);
    return id;
  },

  query(id) {
    const wakeup = readWakeups().find((wakeup) => wakeup.id === id);
    return { time: wakeup ? wakeup.time * 1000 : UNKNOWN_TIME, scheduled: !!wakeup };
  },

  cancel(...ids: [number?]) {
    // Without an argument it cancels them all; with one that is undefined, none.
    writeWakeups(ids.length ? readWakeups().filter(({ id }) => id !== ids[0]) : []);
  },
};

export default WakeUp;
