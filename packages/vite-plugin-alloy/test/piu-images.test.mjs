import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readPiuImages } from "../dist/piu-images.js";

const FOLDER = "src/embeddedjs";

async function project(t, manifest) {
  const root = await mkdtemp(join(tmpdir(), "alloy-piu-"));
  t.after(() => rm(root, { recursive: true }));
  await mkdir(join(root, FOLDER, "icons"), { recursive: true });
  for (const name of ["face.png", "notes.txt", "icons/sun.png", "icons/rain day.png"]) await writeFile(join(root, FOLDER, name), "");
  if (manifest) await writeFile(join(root, FOLDER, "manifest.json"), JSON.stringify(manifest));
  return root;
}

const kind = { color: true, alpha: true, monochrome: false };

test("finds the images of the manifest", async (t) => {
  const root = await project(t, { resources: { "*": ["./face", "./notes", "./none"], "*-alpha": "./icons/*" } });
  assert.deepEqual(await readPiuImages(root, FOLDER, "emery"), [
    { ...kind, name: "face", url: "/src/embeddedjs/face.png" },
    { ...kind, name: "rain day", url: "/src/embeddedjs/icons/rain%20day.png", color: false },
    { ...kind, name: "sun", url: "/src/embeddedjs/icons/sun.png", color: false },
  ]);
});

test("adds the images of a watch", async (t) => {
  const platforms = { "pebble/gabbro": { resources: { "*-color": "./icons/sun" } }, "...": { resources: { "*": "./face" } } };
  const root = await project(t, { platforms });
  const names = async (platform) => (await readPiuImages(root, FOLDER, platform)).map(({ name, alpha }) => [name, alpha]);
  assert.deepEqual(await names("gabbro"), [["sun", false]]);
  assert.deepEqual(await names("emery"), [["face", true]]);
});

test("a project without a manifest has none", async (t) => {
  assert.deepEqual(await readPiuImages(await project(t), FOLDER, "emery"), []);
});
