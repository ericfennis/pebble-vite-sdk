import assert from "node:assert/strict";
import { test } from "node:test";
import { Framebuffer } from "../dist/framebuffer.js";
import { drawPeek } from "../dist/peek.js";
import { loadDotFonts } from "../test-support/dot-font.mjs";

const WHITE = 0xff;
const BLACK = 0xc0;
const BLUE = 0xcb;
const RED = 0xf0;

test("the timeline peek covers the bottom, with a box for the icon", async () => {
  await loadDotFonts();
  const app = new Framebuffer(200, 228);
  app.pixels.fill(RED);
  const shown = app.copy();
  drawPeek(shown, "emery");
  const at = (x, y) => shown.pixels[y * 200 + x];
  assert.deepEqual([168, 169, 170, 171, 227].map((y) => at(0, y)), [RED, BLACK, BLACK, WHITE, WHITE]);
  assert.deepEqual([165, 166, 199].map((x) => at(x, 227)), [WHITE, BLUE, BLUE]);
  assert.ok(app.pixels.every((pixel) => pixel === RED), "the app's own screen stays as it is");
});

test("on a round watch, the app shows again below the peek", async () => {
  await loadDotFonts();
  const screen = new Framebuffer(260, 260);
  screen.pixels.fill(RED);
  drawPeek(screen, "gabbro");
  assert.deepEqual([160, 161, 162, 218, 219, 220].map((y) => screen.pixels[y * 260 + 100]), [RED, BLACK, WHITE, WHITE, BLACK, RED]);
});
