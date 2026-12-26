import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const command = fileURLToPath(new URL("../index.js", import.meta.url));
const cwd = mkdtempSync(join(tmpdir(), "create-pebble-vite-"));
after(() => rmSync(cwd, { recursive: true, force: true }));

function run(args, packageManager = "pnpm") {
  return spawnSync(process.execPath, [command, ...args], {
    cwd,
    encoding: "utf8",
    input: "",
    env: { ...process.env, npm_config_user_agent: `${packageManager}/1.0.0` },
  });
}
const read = (path) => readFileSync(join(cwd, path), "utf8");

test("makes a watchface", () => {
  const { status, stdout } = run(["tide-clock", "--watchface"]);
  assert.equal(status, 0);
  assert.match(stdout, /cd tide-clock\s+pnpm install/);

  const manifest = JSON.parse(read("tide-clock/package.json"));
  assert.equal(manifest.name, "tide-clock");
  assert.equal(manifest.pebble.displayName, "Tide Clock");
  assert.equal(manifest.pebble.watchapp.watchface, true);
  assert.ok(existsSync(join(cwd, "tide-clock/src/watch/time.ts")));
  assert.ok(existsSync(join(cwd, "tide-clock/.git")));
  assert.match(read("tide-clock/pnpm-workspace.yaml"), /nodeLinker: hoisted/);
});

test("makes an app with its own uuid", () => {
  assert.equal(run(["counter", "--app"], "npm").status, 0);
  const manifest = JSON.parse(read("counter/package.json"));
  assert.equal(manifest.pebble.watchapp.watchface, false);
  assert.notEqual(manifest.pebble.uuid, JSON.parse(read("tide-clock/package.json")).pebble.uuid);
  assert.match(read("counter/src/watch/main.ts"), /pebble\/button/);
  assert.ok(!existsSync(join(cwd, "counter/src/watch/time.ts")));
  assert.ok(!existsSync(join(cwd, "counter/pnpm-workspace.yaml")));
});

test("lists packages that can be installed outside this repository", () => {
  const { devDependencies } = JSON.parse(read("tide-clock/package.json"));
  assert.deepEqual(Object.keys(devDependencies), ["alloy-types", "typescript", "vite", "vite-plugin-alloy"]);
  for (const version of Object.values(devDependencies)) assert.match(version, /^\^\d/);
});

test("leaves a folder with files alone", () => {
  mkdirSync(join(cwd, "taken"));
  writeFileSync(join(cwd, "taken/notes.txt"), "mine");
  const { status, stderr } = run(["taken", "--app"]);
  assert.equal(status, 1);
  assert.match(stderr, /taken is not empty/);
  assert.ok(!existsSync(join(cwd, "taken/package.json")));
});

test("does not wait for answers without a terminal", () => {
  assert.equal(run(["later"]).status, 1);
  assert.equal(run(["Bad Name", "--app"]).status, 1);
  assert.ok(!existsSync(join(cwd, "later")));
});
