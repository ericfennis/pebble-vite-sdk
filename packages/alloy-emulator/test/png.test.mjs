import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateSync } from "node:zlib";
import { decodePng } from "../dist/png.js";

function chunk(type, data) {
  const out = Buffer.alloc(data.length + 12);
  out.writeUInt32BE(data.length);
  out.write(type, 4, "latin1");
  Buffer.from(data).copy(out, 8);
  return out; // The checksum stays 0, because nothing looks at it.
}

function png(width, height, depth, type, rows, more = []) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header.set([depth, type], 8);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]);
  return Buffer.concat([signature, chunk("IHDR", header), ...more, chunk("IDAT", deflateSync(Buffer.from(rows))), chunk("IEND", [])]);
}

test("keeps the colour of transparent pixels", async () => {
  const image = await decodePng(png(2, 1, 8, 6, [0, 255, 255, 255, 0, 1, 2, 3, 4]));
  assert.deepEqual([image.width, image.height, ...image.rgba], [2, 1, 255, 255, 255, 0, 1, 2, 3, 4]);
});

test("undoes the filter of each row", async () => {
  const rows = [
    [1, 10, 5, 5],
    [2, 1, 1, 1],
    [3, 10, 0, 0],
    [4, 1, 1, 1],
  ];
  const { rgba } = await decodePng(png(3, 4, 8, 0, rows.flat()));
  const grey = [...rgba].filter((_, i) => i % 4 === 0);
  assert.deepEqual(grey, [10, 15, 20, 11, 16, 21, 15, 15, 18, 16, 17, 19]);
});

test("reads palettes and pixels smaller than a byte", async () => {
  const more = [chunk("PLTE", [1, 2, 3, 4, 5, 6]), chunk("tRNS", [7])];
  const { rgba } = await decodePng(png(3, 1, 1, 3, [0, 0b01000000], more));
  assert.deepEqual([...rgba], [1, 2, 3, 7, 4, 5, 6, 255, 1, 2, 3, 7]);
});

test("leaves other files to the browser", async () => {
  assert.equal(await decodePng(Buffer.from("GIF89a, and more")), undefined);
});
