import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { build } from "vite";
import alloy from "../dist/index.js";

const manifest = {
  pebble: { uuid: "an-app", resources: { media: [{ type: "bitmap", name: "DOT", file: "my dot.png" }] } },
};

async function project(t) {
  const root = await mkdtemp(join(tmpdir(), "alloy-hosted-"));
  t.after(() => rm(root, { recursive: true }));
  await mkdir(join(root, "src/watch"), { recursive: true });
  await mkdir(join(root, "src/pkjs"));
  await mkdir(join(root, "resources"));
  await writeFile(join(root, "package.json"), JSON.stringify(manifest));
  await writeFile(join(root, "resources/my dot.png"), Buffer.alloc(9000, 1));
  await writeFile(join(root, "src/watch/main.ts"), 'import Poco from "commodetto/Poco"; console.log(new Poco(screen), "the app");');
  await writeFile(join(root, "src/pkjs/index.js"), 'console.log("the phone");');
  return root;
}

const run = (root, mode) => build({ root, mode, configFile: false, logLevel: "silent", plugins: [alloy()] });

test("builds the preview as a page for any folder of a site", async (t) => {
  const root = await project(t);
  await run(root, "preview");
  const html = await readFile(join(root, "dist/index.html"), "utf8");
  assert.match(html, /src="\.\/assets\/[^"]+\.js"/);
  const names = await readdir(join(root, "dist/assets"));
  assert.ok(names.some((name) => name.endsWith(".png")));
  const texts = await Promise.all(names.filter((name) => name.endsWith(".js")).map((name) => readFile(join(root, "dist/assets", name), "utf8")));
  const code = texts.join("\n");
  for (const part of ["the app", "the phone", "an-app", "raw.githubusercontent.com"]) assert.ok(code.includes(part), part);
  for (const part of ["commodetto/Poco", "/@alloy/"]) assert.ok(!code.includes(part), part);
  await assert.rejects(readdir(join(root, "src/embeddedjs")), "the watch bundle is a build of its own");
});

test("the page has the images of Piu", async (t) => {
  const root = await project(t);
  await mkdir(join(root, "src/embeddedjs"));
  await writeFile(join(root, "src/embeddedjs/face.png"), Buffer.alloc(9000, 2));
  await writeFile(join(root, "src/embeddedjs/manifest.json"), JSON.stringify({ resources: { "*": "./face" } }));
  await writeFile(join(root, "src/watch/main.ts"), 'import {} from "piu/MC"; import Timeline from "piu/Timeline"; console.log(Timeline);');
  await run(root, "preview");
  const names = await readdir(join(root, "dist/assets"));
  assert.ok(names.some((name) => /^face.*\.png$/.test(name)), String(names));
});

test("an error in the phone's code stops the build of the page", async (t) => {
  const root = await project(t);
  await writeFile(join(root, "src/pkjs/index.js"), "not javascript(");
  await assert.rejects(run(root, "preview"), /src\/pkjs\/index\.js/);
});

test("other builds make the watch bundle", async (t) => {
  const root = await project(t);
  await run(root, "production");
  assert.match(await readFile(join(root, "src/embeddedjs/main.js"), "utf8"), /from .commodetto\/Poco./);
  await assert.rejects(readdir(join(root, "dist")));
});
