import assert from "node:assert/strict";
import { test } from "node:test";
import { toPebblePixels } from "../dist/bitmaps.js";
import { EmulatedFont } from "../dist/fonts.js";
import { PebbleFontFile } from "../dist/pbf.js";

/** Builds a small font file: two hash buckets, 2-byte code points. */
function fontFile(glyphs, { offset16 = false, rle = false } = {}) {
  const table = [];
  const data = [0, 0, 0, 0];
  for (const [character, header, bytes] of glyphs) {
    const offset = data.length;
    const codepoint = character.codePointAt(0);
    table.push(codepoint & 255, codepoint >> 8, offset & 255, offset >> 8);
    if (!offset16) table.push(0, 0);
    data.push(...header.map((v) => v & 255), ...bytes);
  }
  const features = (offset16 ? 1 : 0) | (rle ? 2 : 0);
  const header = [3, 14, glyphs.length, 0, 0xaf, 0x25, 2, 2, 10, features];
  return Uint8Array.from([...header, ...new Array(8).fill(0), ...table, ...data]).buffer;
}

test("reads glyphs with their offsets", () => {
  // Three by two pixels: #.# / .#.
  const font = new PebbleFontFile(fontFile([["j", [3, 2, -2, 5, 4], [0b010101]]]));
  assert.equal(font.height, 14);
  assert.equal(font.wildcard, 0x25af);
  const glyph = font.glyph(106);
  assert.deepEqual([...glyph.bits], [1, 0, 1, 0, 1, 0]);
  assert.deepEqual([glyph.width, glyph.height, glyph.left, glyph.top, glyph.advance], [3, 2, -2, 5, 4]);
  assert.equal(font.glyph(107), undefined);
});

test("reads compressed glyphs and short offsets", () => {
  // Runs, low half first: five inked, one blank.
  const file = fontFile([["a", [3, 2, 0, 0, 4], [0b0000_1100]]], { offset16: true, rle: true });
  const glyph = new PebbleFontFile(file).glyph(97);
  assert.deepEqual([...glyph.bits], [1, 1, 1, 1, 1, 0]);
  assert.equal(glyph.height, 2);
});

test("rejects other files", () => {
  assert.throws(() => new PebbleFontFile(new ArrayBuffer(20)), /not a version 3/);
});

test("unknown fonts and sizes fail, as on the watch", () => {
  assert.throws(() => new EmulatedFont("Gothic", 18), /font not found: "Gothic"\. Built-in/);
  assert.throws(() => new EmulatedFont("Gothic-Bold", 20), /no size 20, only 14, 18, 24/);
});

test("images are reduced to the nearest watch colour", () => {
  const rgba = Uint8ClampedArray.from([255, 0, 0, 255, 42, 43, 128, 255, 9, 9, 9, 42, 0, 255, 0, 128]);
  assert.deepEqual([...toPebblePixels(rgba)], [0b11110000, 0b11000110, 0, 0b10001100]);
});
