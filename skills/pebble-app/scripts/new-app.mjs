#!/usr/bin/env node
// Copies template/ to apps/<name> and gives the copy its own name and uuid.
import { randomUUID } from "node:crypto";
import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";

const USAGE = `Usage: node new-app.mjs <name> [--title "Display name"] [--app]

  <name>   folder and package name, such as "tide-clock"
  --title  the name shown on the watch; default: made from <name>
  --app    make an app with buttons and touch instead of a watchface`;

function fail(message) {
  console.error(message);
  process.exit(1);
}

/** The nearest folder, from here up, that holds this toolkit. */
function findRoot(from) {
  for (let folder = resolve(from); ; folder = dirname(folder)) {
    if (existsSync(join(folder, "packages/vite-plugin-alloy")) && existsSync(join(folder, "template"))) return folder;
    if (folder === dirname(folder)) fail("Run this inside the pebble-vite-sdk repository.");
  }
}

let parsed;
try {
  parsed = parseArgs({
    allowPositionals: true,
    options: { title: { type: "string" }, app: { type: "boolean" }, help: { type: "boolean", short: "h" } },
  });
} catch (error) {
  fail(`${error.message}\n\n${USAGE}`);
}
const { values, positionals } = parsed;
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}
const [name] = positionals;
if (positionals.length !== 1) fail(USAGE);
if (!/^[a-z][a-z0-9-]*$/.test(name)) fail(`"${name}": use lowercase letters, digits and dashes, starting with a letter.`);

const root = findRoot(process.cwd());
const source = join(root, "template");
const target = join(root, "apps", name);
if (existsSync(target)) fail(`apps/${name} exists already.`);

// Build output and installed packages stay behind.
const SKIP = new Set(["node_modules", "build", "dist"]);
cpSync(source, target, {
  recursive: true,
  filter: (path) =>
    !SKIP.has(basename(path)) && !basename(path).startsWith(".lock-waf") && !path.endsWith(join("embeddedjs", "main.js")),
});

const file = join(target, "package.json");
const manifest = JSON.parse(readFileSync(file, "utf8"));
manifest.name = name;
manifest.pebble.displayName = values.title ?? name.replace(/(^|-)([a-z0-9])/g, (_, dash, first) => (dash && " ") + first.toUpperCase());
manifest.pebble.uuid = randomUUID();
manifest.pebble.watchapp.watchface = !values.app;
writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);

console.log(`Created apps/${name}, ${values.app ? "an app" : "a watchface"} called "${manifest.pebble.displayName}".
Next: pnpm install, then edit apps/${name}/src/watch/main.ts.`);
