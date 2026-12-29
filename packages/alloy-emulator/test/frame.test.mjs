import assert from "node:assert/strict";
import { test } from "node:test";
import { Device } from "../dist/device.js";
import { connectDevices } from "../dist/frame.js";

function connected() {
  const page = new Device();
  const app = new Device();
  const heard = [];
  for (const topic of ["buttonDown", "close"]) app.on(topic, (value) => heard.push([topic, value]));
  return { page, app, heard, end: connectDevices(page, app) };
}

test("the app hears from the panel, and the page from the app", () => {
  const { page, app } = connected();
  page.set("steps", 7);
  assert.equal(app.state.steps, 7);
  const vibrations = [];
  page.on("vibrate", (durations) => vibrations.push(durations));
  app.emit("vibrate", [100]);
  assert.deepEqual(vibrations, [[100]]);
});

test("back closes the app, unless it listens to the button", () => {
  const { page, app, heard } = connected();
  page.emit("buttonDown", "back");
  app.overridesBack = true;
  page.emit("buttonDown", "back");
  assert.deepEqual(heard, [["close", undefined], ["buttonDown", "back"]]);
});

test("an app that ended hears and says nothing anymore", () => {
  const { page, app, heard, end } = connected();
  end();
  page.emit("buttonDown", "up");
  page.set("steps", 7);
  page.on("vibrate", () => assert.fail("the old app shakes the watch"));
  app.emit("vibrate", [100]);
  assert.deepEqual(heard, []);
  assert.notEqual(app.state.steps, 7);
});
