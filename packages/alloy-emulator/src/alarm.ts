/** The part of PebbleOS that wakes apps. It runs in the preview page, so it goes on when the app closed. */
import { device } from "./device.js";
import { type Wake, readWakeups, writeWakeups } from "./wakeup.js";

/** Browsers cannot wait longer than 24 days at once. */
const LONGEST_WAIT = 24 * 60 * 60 * 1000;

let timer: ReturnType<typeof setTimeout> | undefined;
/** Starts an app that is closed. */
let launch: ((wake: Wake) => void) | undefined;

function waitForNext(): void {
  clearTimeout(timer);
  const next = nextWakeup();
  if (!next) return;
  timer = setTimeout(
    () => {
      if (next.getTime() <= Date.now()) fireNextWakeup();
      else waitForNext();
    },
    Math.min(LONGEST_WAIT, Math.max(0, next.getTime() - Date.now())),
  );
}

/** When the next wakeup is due, if there is one. */
export function nextWakeup(): Date | undefined {
  const [next] = readWakeups();
  return next && new Date(next.time * 1000);
}

/** Tells the app about the next wakeup, or starts the app for it, without waiting for its time. */
export function fireNextWakeup(): void {
  const [next, ...rest] = readWakeups();
  if (!next) return;
  writeWakeups(rest);
  const wake: Wake = { id: next.id, cookie: next.cookie };
  if (launch) launch(wake);
  else device.emit("wakeup", wake);
}

/** While the app is closed, a wakeup starts it. Without an argument, the app runs. */
export function launchWith(start?: (wake: Wake) => void): void {
  launch = start;
}

/** Starts the clock for the wakeups. Returns the one that starts the app, if that is why it runs. */
export function startWakeups(): Wake | undefined {
  device.on("wakeupsChanged", waitForNext);
  const [first, ...rest] = readWakeups();
  // The watch started the app while this page was closed.
  if (!first || first.time * 1000 > Date.now()) {
    waitForNext();
    return undefined;
  }
  writeWakeups(rest);
  return { id: first.id, cookie: first.cookie };
}
