import assert from "node:assert/strict";
import { test } from "node:test";
import { device } from "../dist/device.js";
import Poco from "../dist/poco.js";
import { EmulatedScreen } from "../dist/screen.js";
import { EmulatedWatch } from "../dist/watch.js";
import { hiddenAtEnds } from "../dist/watches.js";

test("the timeline peek leaves the app the rows above it", (t) => {
  t.after(() => {
    device.platform = "emery";
    device.watchface = false;
    device.set("timelinePeek", false);
  });
  device.watchface = true;
  const heights = (platform) => {
    device.platform = platform;
    const render = new Poco(new EmulatedScreen());
    return [false, true].map((peek) => {
      device.set("timelinePeek", peek);
      return render.unobstructed.height;
    });
  };
  assert.deepEqual(heights("emery"), [228, 169]);
  assert.deepEqual(heights("gabbro"), [260, 161]);
  assert.equal(new EmulatedWatch().model, 12);
});

test("a round screen has no corners", () => {
  const rows = Array.from({ length: 260 }, (_, y) => hiddenAtEnds(260, y));
  assert.equal(rows[130], 0);
  assert.ok(rows[0] > 100 && rows[0] < 130);
  assert.deepEqual(rows, rows.toReversed());
});
