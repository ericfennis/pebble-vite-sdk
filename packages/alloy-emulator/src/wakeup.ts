/** The browser's `pebble/wakeup`, and the part of PebbleOS that starts the app at that time. */
import { device } from "./device.js";
import { readRecord, writeRecord } from "./storage.js";

const NAME = "wakeups";
/** Outlives the reload that starts the app. */
const LAUNCH_KEY = "alloy-wake";

const MAX_WAKEUPS = 8;
/** Seconds that two wakeups of an app must be apart. */
const WINDOW = 60;
/** Browsers cannot wait longer than 24 days at once. */
const LONGEST_WAIT = 24 * 60 * 60 * 1000;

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
const read = (): Wakeup[] => readRecord<Wakeup[]>(NAME) ?? [];

let running = false;
let timer: ReturnType<typeof setTimeout> | undefined;

function write(wakeups: Wakeup[]): void {
  writeRecord(NAME, wakeups.sort((a, b) => a.time - b.time));
  waitForNext();
  device.emit("wakeupsChanged", undefined);
}

function waitForNext(): void {
  clearTimeout(timer);
  const [next] = read();
  if (!next) return;
  timer = setTimeout(
    () => {
      if (next.time <= seconds()) fireNextWakeup();
      else waitForNext();
    },
    Math.min(LONGEST_WAIT, Math.max(0, next.time * 1000 - Date.now())),
  );
}

/** When the next wakeup is due, if there is one. */
export function nextWakeup(): Date | undefined {
  const [next] = read();
  return next && new Date(next.time * 1000);
}

/** Tells the app about the next wakeup, or starts the app for it, without waiting for its time. */
export function fireNextWakeup(): void {
  const [next, ...rest] = read();
  if (!next) return;
  write(rest);
  const wake: Wake = { id: next.id, cookie: next.cookie };
  if (running) return device.emit("wakeup", wake);
  sessionStorage.setItem(LAUNCH_KEY, JSON.stringify(wake));
  location.reload();
}

/** Starts the clock for the wakeups. Returns the one that starts the app, if that is why it runs. */
export function startWakeups(): Wake | undefined {
  const saved = sessionStorage.getItem(LAUNCH_KEY);
  sessionStorage.removeItem(LAUNCH_KEY);
  let wake = saved ? (JSON.parse(saved) as Wake) : undefined;
  const wakeups = read();
  // The watch started the app while this page was closed.
  if (!wake && wakeups[0] && wakeups[0].time <= seconds()) {
    const { id, cookie } = wakeups.shift()!;
    wake = { id, cookie };
  }
  running = true;
  device.on("close", () => (running = false));
  write(wakeups);
  return wake;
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
    const wakeups = read();
    if (wakeups.some((other) => Math.abs(other.time - time) < WINDOW)) fail(ERRORS.close);
    if (wakeups.length >= MAX_WAKEUPS) fail(ERRORS.full);
    const id = Math.max(seconds(), (readRecord<number>("last-wakeup") ?? 0) + 1);
    writeRecord("last-wakeup", id);
    write([...wakeups, { id, time, cookie: Number(cookie) | 0 }]);
    return id;
  },

  query(id) {
    const wakeup = read().find((wakeup) => wakeup.id === id);
    return { time: wakeup ? wakeup.time * 1000 : UNKNOWN_TIME, scheduled: !!wakeup };
  },

  cancel(...ids: [number?]) {
    // Without an argument it cancels them all; with one that is undefined, none.
    write(ids.length ? read().filter(({ id }) => id !== ids[0]) : []);
  },
};

export default WakeUp;
