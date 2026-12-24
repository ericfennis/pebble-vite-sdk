import assert from "node:assert/strict";
import { test } from "node:test";
import { EmulatedWatch, changesBetween } from "../dist/watch.js";

test("reports each clock unit that changed", () => {
  const at = (...time) => new Date(2026, 5, 1, ...time);
  assert.deepEqual(changesBetween(at(10, 0, 1), at(10, 0, 1, 900)), []);
  assert.deepEqual(changesBetween(at(10, 0, 1), at(10, 0, 2)), ["secondchange"]);
  assert.deepEqual(changesBetween(at(10, 0, 59), at(10, 1, 0)), ["secondchange", "minutechange"]);
  assert.deepEqual(changesBetween(at(23, 59, 59), new Date(2026, 5, 2)), [
    "secondchange",
    "minutechange",
    "hourchange",
    "daychange",
  ]);
});

test("time listeners fire at once, then on each change until removed", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: new Date(2026, 5, 1, 10, 0, 0, 500) });
  const watch = new EmulatedWatch();
  const seconds = [];
  const listener = ({ date }) => seconds.push(date.getSeconds());
  watch.addEventListener("secondchange", listener);
  t.mock.timers.tick(0);
  assert.deepEqual(seconds, [0]);
  t.mock.timers.tick(550);
  t.mock.timers.tick(1000);
  assert.deepEqual(seconds, [0, 1, 2]);
  watch.removeEventListener("secondchange", listener);
  t.mock.timers.tick(1000);
  assert.deepEqual(seconds, [0, 1, 2]);
});
