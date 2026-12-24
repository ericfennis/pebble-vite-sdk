import assert from "node:assert/strict";
import { test } from "node:test";
import { ClickRecognizer } from "../dist/clicks.js";

/** Presses and releases at the given moments; returns what the app would hear. */
function clicks(t, config, ...times) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const heard = [];
  const recognizer = new ClickRecognizer((down, name, count, repeat) => {
    heard.push(`${name} ${down} ${count}${repeat ? " repeat" : ""}`);
  });
  recognizer.configure(config);
  times.forEach((ms, i) => {
    // In small steps, because a timer set during a tick counts from the tick's end.
    for (let at = times[i - 1] ?? 0; at < ms; at++) t.mock.timers.tick(1);
    if (i % 2) recognizer.release();
    else recognizer.press();
  });
  t.mock.timers.tick(5000);
  return heard;
}

const multi = (options) => ({ min: 0, max: 0, lastOnly: false, timeout: 0, ...options });

test("a single click counts when the button goes down", (t) => {
  assert.deepEqual(clicks(t, { raw: true, single: { repeat: 0 } }, 0, 1000), ["raw 1 1", "single 1 1", "raw 0 1"]);
});

test("a held button repeats after 400 ms", (t) => {
  assert.deepEqual(clicks(t, { single: { repeat: 100 } }, 0, 550), [
    "single 1 1",
    "single 1 2 repeat",
    "single 1 3 repeat",
  ]);
});

test("with long clicks, a short press is a single click on release", (t) => {
  assert.deepEqual(clicks(t, { single: { repeat: 0 }, long: { delay: 0 } }, 0, 399), ["single 1 1"]);
});

test("a long click has its own release and no single click", (t) => {
  assert.deepEqual(clicks(t, { single: { repeat: 0 }, long: { delay: 0 } }, 0, 401), ["long 1 0", "long 0 0"]);
});

test("two quick clicks are a multi click", (t) => {
  assert.deepEqual(clicks(t, { single: { repeat: 0 }, multi: multi() }, 0, 50, 200, 250), ["multi 1 2"]);
});

test("clicks that are too slow for a multi click are single clicks", (t) => {
  assert.deepEqual(clicks(t, { single: { repeat: 0 }, multi: multi() }, 0, 50, 400, 450), ["single 1 1", "single 1 1"]);
});

test("lastOnly waits for the last click", (t) => {
  const config = { multi: multi({ min: 2, max: 5, lastOnly: true }) };
  assert.deepEqual(clicks(t, config, 0, 50, 100, 150, 200, 250), ["multi 1 3"]);
});
