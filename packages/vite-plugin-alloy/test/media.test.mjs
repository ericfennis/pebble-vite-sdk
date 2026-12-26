import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pickVariant, readManifest, readMedia, readPlatforms } from "../dist/media.js";

test("picks the most specific file for a watch", () => {
  const names = ["sun.png", "sun~bw.png", "sun~color.png", "sun~color~emery.png", "sun~color~round~260w.png", "moon~color.png"];
  assert.equal(pickVariant("img/sun.png", names, "emery"), "img/sun~color~emery.png");
  assert.equal(pickVariant("img/sun.png", names, "gabbro"), "img/sun~color~round~260w.png");
  assert.equal(pickVariant("img/sun.png", names.slice(0, 2), "emery"), "img/sun.png");
  assert.equal(pickVariant("sun.png", [], "emery"), "sun.png");
});

test("keeps the order of the list and drops other platforms", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "alloy-media-"));
  t.after(() => rm(root, { recursive: true }));
  await mkdir(join(root, "resources"));
  await writeFile(join(root, "resources", "b~color.png"), "");
  const media = [
    { type: "bitmap", name: "A", file: "a.png", targetPlatforms: ["gabbro"] },
    { type: "bitmap", name: "B", file: "b.png" },
    { type: "raw", name: "C", file: "c d.bin", targetPlatforms: ["emery"] },
  ];
  await writeFile(join(root, "package.json"), JSON.stringify({ pebble: { resources: { media } } }));
  const names = async (platform) => (await readMedia(root, await readManifest(root), platform)).map(({ name }) => name);
  assert.deepEqual(await names("gabbro"), ["A", "B"]);
  assert.deepEqual(await readMedia(root, await readManifest(root), "emery"), [
    { type: "bitmap", name: "B", url: "/resources/b~color.png" },
    { type: "raw", name: "C", url: "/resources/c%20d.bin" },
  ]);
});

test("a project without resources has none", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "alloy-media-"));
  t.after(() => rm(root, { recursive: true }));
  await writeFile(join(root, "package.json"), "{}");
  assert.deepEqual(await readMedia(root, await readManifest(root), "emery"), []);
});

test("shows the watches that the app is for", () => {
  assert.deepEqual(readPlatforms({ targetPlatforms: ["basalt", "gabbro"] }), ["gabbro"]);
  assert.deepEqual(readPlatforms({}), ["emery", "gabbro"]);
});
