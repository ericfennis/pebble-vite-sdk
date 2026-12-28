import assert from "node:assert/strict";
import { test } from "node:test";
import { blend, colorFromName, colorFromRGB } from "../dist/color.js";
import { Framebuffer } from "../dist/framebuffer.js";
import { drawLine, fillRadial, fillRoundRect, frameRoundRect } from "../dist/raster.js";

const WHITE = 0xff;

/** Draws the pixels as text: `.` is black, `#` white, `-` and `+` in between. */
function picture(width, height, draw) {
  const fb = new Framebuffer(width, height);
  draw(fb);
  const rows = [];
  for (let y = 0; y < height; y++) {
    rows.push([...fb.pixels.subarray(y * width, (y + 1) * width)].map((c) => ".-+#"[c & 3]).join(""));
  }
  return rows;
}

test("colours keep the top two bits of each channel", () => {
  assert.equal(colorFromRGB(255, 255, 255), 0xff);
  assert.equal(colorFromRGB(63, 64, 191), 0b11000110);
  assert.equal(colorFromName("red"), 0b11110000);
  assert.equal(colorFromName("cobalt blue"), colorFromRGB(0x00, 0x55, 0xaa));
  assert.equal(colorFromName("rajah"), colorFromRGB(0xff, 0xaa, 0x55));
  assert.throws(() => colorFromName("mauve"), /invalid color/);
});

test("blending has four levels", () => {
  const black = colorFromName("black");
  assert.deepEqual([0, 1, 2, 3].map((level) => blend(WHITE, black, level) & 3), [0, 1, 2, 3]);
  // To the nearest shade.
  assert.equal(blend(black, 0b11000010, 1), 0b11000001);
  assert.equal(blend(black, 0b11000010, 2), 0b11000001);
  assert.equal(blend(0b11000010, WHITE, 1) & 3, 3);
});

test("a circle is twice its radius wide", () => {
  const rows = picture(10, 10, (fb) => fillRadial(fb, WHITE, 5, 5, 4, 0, 360));
  assert.equal(rows[4], ".########.");
  assert.equal(rows[0], "..........");
  assert.deepEqual(rows, [...rows].reverse());
});

test("angles run clockwise from 12 o'clock", () => {
  const rows = picture(10, 10, (fb) => fillRadial(fb, WHITE, 5, 5, 4, 0, 90));
  assert.equal(rows[4], ".....####.");
  assert.equal(rows[5], "..........");
  // The same quarter, starting before zero.
  const wrapped = picture(10, 10, (fb) => fillRadial(fb, WHITE, 5, 5, 4, -90, 90));
  assert.equal(wrapped[4], ".########.");
  assert.equal(wrapped[5], "..........");
});

test("reversed angles are an error, as on the watch", () => {
  const fb = new Framebuffer(4, 4);
  assert.throws(() => fillRadial(fb, WHITE, 2, 2, 2, 90, 0), /endAngle/);
});

test("rounds only the corners in the mask", () => {
  const rect = { x: 0, y: 0, width: 8, height: 8 };
  const rows = picture(8, 8, (fb) => fillRoundRect(fb, WHITE, rect, 3, 0b0010));
  assert.equal(rows[0][0], "#");
  assert.equal(rows[0][7], ".");
  assert.equal(rows[7], "########");
});

test("a frame is one pixel wide", () => {
  const rect = { x: 0, y: 0, width: 6, height: 4 };
  assert.deepEqual(picture(6, 4, (fb) => frameRoundRect(fb, WHITE, rect, 0)), [
    "######",
    "#....#",
    "#....#",
    "######",
  ]);
});

test("lines include both ends, and even widths round up", () => {
  assert.deepEqual(picture(5, 3, (fb) => drawLine(fb, WHITE, 1, 1, 3, 1, 1)), [".....", ".###.", "....."]);
  const thick = picture(12, 7, (fb) => drawLine(fb, WHITE, 3, 3, 8, 3, 2));
  assert.deepEqual(thick.map((row) => row[5]).join(""), "..###..");
});

test("thin slanted lines split their colour over two pixels", () => {
  const rows = picture(5, 3, (fb) => drawLine(fb, WHITE, 0, 0, 4, 2, 1));
  assert.deepEqual(rows, ["#-...", ".+#-.", "...+#"]);
});

test("nothing is drawn outside the clip", () => {
  const rows = picture(6, 3, (fb) => {
    fb.clip = { x: 1, y: 1, width: 2, height: 1 };
    fillRoundRect(fb, WHITE, { x: -2, y: -2, width: 20, height: 20 }, 0, 0);
  });
  assert.deepEqual(rows, ["......", ".##...", "......"]);
});
