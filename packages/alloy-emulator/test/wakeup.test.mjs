import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { device } from "../dist/device.js";
import { openStorage } from "../dist/storage.js";
import Timer from "../dist/timer.js";
import WakeUp, { startWakeups } from "../dist/wakeup.js";
import { EmulatedWatch } from "../dist/watch.js";

/** The browser's storage: its keys are the properties. */
class MemoryStorage {
  getItem(key) {
    return Object.hasOwn(this, key) ? this[key] : null;
  }
  setItem(key, value) {
    this[key] = String(value);
  }
  removeItem(key) {
    delete this[key];
  }
}

const NOW = Date.UTC(2026, 5, 1, 10);
const MINUTE = 60_000;

beforeEach((t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: NOW });
  openStorage("app", new MemoryStorage());
  globalThis.sessionStorage = new MemoryStorage();
});

test("refuses the wakeups that PebbleOS refuses", () => {
  assert.throws(() => WakeUp.schedule(NOW + MINUTE, 0), /invalid index/);
  assert.throws(() => WakeUp.schedule(NOW + 999, 0, false), /failed -4/);
  WakeUp.schedule(NOW + 5 * MINUTE, 0, false);
  assert.throws(() => WakeUp.schedule(NOW + 6 * MINUTE - 1000, 0, false), /failed -8/);
  for (let i = 6; i < 13; i++) WakeUp.schedule(NOW + i * MINUTE, 0, false);
  assert.throws(() => WakeUp.schedule(NOW + 20 * MINUTE, 0, false), /failed -7/);
});

test("finds and cancels wakeups", () => {
  const first = WakeUp.schedule(NOW + MINUTE + 700, 1, false);
  const second = WakeUp.schedule(NOW + 3 * MINUTE, 2, false);
  assert.notEqual(first, second);
  assert.deepEqual(WakeUp.query(first), { time: NOW + MINUTE, scheduled: true });
  WakeUp.cancel(first);
  assert.equal(WakeUp.query(first).scheduled, false);
  assert.equal(WakeUp.query(second).scheduled, true);
  WakeUp.cancel();
  assert.equal(WakeUp.query(second).scheduled, false);
});

test("tells an app that runs, and reloads the page for one that closed", (t) => {
  assert.equal(startWakeups(), undefined);
  const watch = new EmulatedWatch();
  const wakes = [];
  watch.addEventListener("wakeup", (wake) => wakes.push(wake));
  const id = WakeUp.schedule(NOW + MINUTE, -7, false);
  t.mock.timers.tick(MINUTE - 1);
  assert.deepEqual(wakes, []);
  t.mock.timers.tick(1);
  assert.deepEqual(wakes, [{ id, cookie: -7 }]);
  assert.equal(WakeUp.query(id).scheduled, false);

  const next = WakeUp.schedule(NOW + 3 * MINUTE, 5, false);
  device.emit("close");
  globalThis.location = { reload: t.mock.fn() };
  t.mock.timers.tick(2 * MINUTE);
  assert.equal(location.reload.mock.callCount(), 1);
  assert.equal(wakes.length, 1);
  assert.deepEqual(startWakeups(), { id: next, cookie: 5 });
  assert.equal(startWakeups(), undefined);
});

test("a wakeup that passed while the page was closed starts the app", (t) => {
  const id = WakeUp.schedule(NOW + MINUTE, 3, false);
  t.mock.timers.setTime(NOW + 10 * MINUTE);
  const watch = new EmulatedWatch(startWakeups());
  assert.deepEqual(watch.wake, { id, cookie: 3 });
  assert.equal(watch.launch.reason, 3);
});

test("a timer repeats, pauses and ends", (t) => {
  let count = 0;
  const timer = Timer.set(() => count++, 10, 100);
  for (const wait of [10, 100, 100]) t.mock.timers.tick(wait);
  assert.equal(count, 3);
  Timer.schedule(timer);
  t.mock.timers.tick(1000);
  assert.equal(count, 3);
  Timer.schedule(timer, 50);
  t.mock.timers.tick(1000);
  assert.equal(count, 4);
  assert.throws(() => Timer.schedule(timer, 50), /gone/);
  Timer.clear(timer);
  Timer.clear(undefined);
});
