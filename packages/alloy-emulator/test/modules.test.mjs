import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import Accelerometer from "../dist/accelerometer.js";
import Battery from "../dist/battery.js";
import Button from "../dist/button.js";
import Compass from "../dist/compass.js";
import { device } from "../dist/device.js";
import Health from "../dist/health.js";
import { EmulatedTouch } from "../dist/touch.js";
import { EmulatedWatch } from "../dist/watch.js";

afterEach(() => {
  device.watchface = false;
});

test("buttons reach every listener, newest first", () => {
  const heard = [];
  const listen = (name, options) =>
    new Button({ ...options, onPush: (down, type, how) => heard.push(`${name} ${type} ${how} ${down}`) });
  const a = listen("a", { types: ["up", "select"] });
  const b = listen("b", { type: "up", single: true });
  device.emit("buttonDown", "up");
  device.emit("buttonUp", "up");
  device.emit("buttonDown", "down");
  assert.deepEqual(heard, ["a up raw 1", "b up single 1", "a up raw 0"]);
  b.close();
  a.close();
  device.emit("buttonDown", "up");
  assert.equal(heard.length, 3);
});

test("the back button closes the app unless it listens", () => {
  const heard = [];
  assert.equal(device.overridesBack, false);
  const button = new Button({ types: ["back"], onPush: (down, type, how) => heard.push(`${how} ${down}`) });
  assert.equal(device.overridesBack, true);
  device.emit("buttonDown", "back");
  device.emit("buttonUp", "back");
  assert.deepEqual(heard, ["raw 1", "raw 0"]);
  button.close();
  assert.equal(device.overridesBack, false);
});

test("wrong button options fail, as on the watch", () => {
  const onPush = () => {};
  assert.throws(() => new Button({ types: [], onPush }), /no buttons/);
  assert.throws(() => new Button({ types: ["home"], onPush }), /unknown button type/);
  assert.throws(() => new Button({ types: ["up"] }), /onPush required/);
  assert.throws(() => new Button({ types: ["back"], long: true, onPush }), /no long back/);
});

test("the battery gives each new sample once", () => {
  let calls = 0;
  const battery = new Battery({ onSample: () => calls++ });
  assert.equal(battery.sample().percent, device.state.batteryPercent);
  assert.equal(battery.sample(), undefined);
  assert.throws(() => new Battery(), /only one/);
  device.set("batteryPercent", 20);
  assert.equal(calls, 1);
  assert.deepEqual(battery.sample(), { percent: 20, charging: false, plugged: false });
  battery.close();
  assert.throws(() => battery.sample(), /closed/);
  const plain = new Battery();
  assert.equal(plain.sample().percent, 20);
  assert.equal(plain.sample().percent, 20);
  plain.close();
});

test("the accelerometer measures gravity, and reports taps", () => {
  const taps = [];
  const sensor = new Accelerometer({ onTap: (way) => taps.push(way), onDoubleTap: (way) => taps.push(way) });
  assert.deepEqual(sensor.sample(), { x: 0, y: 0, z: -1000 });
  device.set("tiltRight", 90);
  assert.deepEqual(sensor.sample(), { x: 1000, y: 0, z: 0 });
  device.set("tiltRight", 0);
  device.emit("shake");
  device.emit("doubleTap");
  assert.deepEqual(taps, ["x+", "z+"]);
  sensor.close();
});

test("the accelerometer samples at the configured rate", (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let calls = 0;
  const sensor = new Accelerometer({ onSample: () => calls++ });
  sensor.configure({ hz: 12 });
  t.mock.timers.tick(1000);
  assert.equal(calls, 10);
  sensor.close();
  t.mock.timers.tick(1000);
  assert.equal(calls, 10);
});

test("the compass counts counterclockwise, and skips turns smaller than the filter", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const headings = [];
  const compass = new Compass({
    onSample() {
      headings.push(this.sample().heading);
    },
  });
  compass.configure({ filter: 10 });
  t.mock.timers.tick(0);
  for (const heading of [5, 355, 350, 0]) device.set("heading", heading);
  assert.deepEqual(headings, [0, 10, 0]);
  compass.close();
});

test("touch reports the finger, then an empty list", () => {
  const samples = [];
  const touch = new EmulatedTouch({
    onSample() {
      samples.push(this.sample());
    },
  });
  device.emit("touch", { x: 3, y: 4 });
  device.emit("touch", undefined);
  assert.deepEqual(samples, [[{ x: 3, y: 4, id: 0 }], []]);
  assert.equal(touch.sample(), undefined);
  touch.close();
  // SDK 4.44 has no such property.
  assert.equal(EmulatedTouch.available, undefined);
});

test("health totals follow the time range", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 5, 10, 12) });
  device.set("steps", 6000);
  const at = (day, hour) => new Date(2026, 5, day, hour).getTime();
  const steps = (start, end, more) => Health.metric.query({ metric: "step count", start, end, ...more });
  assert.equal(Health.metric.query({ metric: "step count" }), 6000);
  assert.equal(steps(at(10, 0), at(10, 6)), 3000);
  assert.equal(steps(at(9, 0), at(10, 0)), 6000);
  assert.equal(steps(at(1, 0), at(2, 0), { aggregation: "average" }), 0);
  assert.equal(Health.metric.get("step count"), 0);
  assert.equal(Health.metric.get("heart rate"), device.state.heartRate);
  assert.equal(Health.metric.query({ metric: "heart rate" }), 0);
  assert.throws(() => Health.metric.query({ metric: "steps" }), /invalid metric/);
  assert.throws(() => Health.metric.query({ metric: "step count", start: 0 }), /start and end/);
});

test("the watch reports changes made in the preview", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const watch = new EmulatedWatch();
  const heard = [];
  // The last one is not in SDK 4.44, which ignores it.
  for (const type of ["connected", "resize", "didFocus", "health", "darkMode"]) {
    watch.addEventListener(type, (value) => heard.push(`${type} ${value}`));
  }
  t.mock.timers.tick(0);
  assert.deepEqual(heard.splice(0), ["health significant"]);

  device.set("phoneConnected", false);
  assert.deepEqual(watch.connected, { app: false, pebblekit: false });
  device.set("covered", true);
  device.set("timelinePeek", true);
  assert.deepEqual(heard.splice(0), ["connected undefined", "didFocus false"]);

  device.watchface = true;
  device.set("timelinePeek", false);
  assert.deepEqual(heard.splice(0), ["resize undefined"]);
});

test("the backlight goes out by itself unless the app holds it", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const watch = new EmulatedWatch();
  const lit = [];
  const stop = device.on("backlight", (on) => lit.push(on));
  watch.light();
  t.mock.timers.tick(3000);
  assert.deepEqual(lit.splice(0), [true, false]);
  watch.light(true);
  t.mock.timers.tick(9000);
  assert.deepEqual(lit.splice(0), [true]);
  watch.light(false);
  assert.deepEqual(lit, [false]);
  stop();
});

test("a heart rate alert fires when the threshold is crossed", () => {
  const events = [];
  const stop = device.on("healthAlert", () => events.push(device.state.heartRate));
  const alert = new Health.metric.Alert({ metric: "heart rate", threshold: 100 });
  for (const rate of [90, 110, 120, 95]) device.set("heartRate", rate);
  assert.deepEqual(events, [110, 95]);
  assert.throws(() => new Health.metric.Alert({ metric: "heart rate", threshold: 90 }), /failed/);
  alert.close();
  stop();
});
