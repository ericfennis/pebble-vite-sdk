// Fills dist/ with what a new project is made from: the repository's template,
// and the example app that replaces its watchface.
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const template = join(dist, "template");
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

const SKIP = new Set(["node_modules", "build", "dist", "package-lock.json"]);
rmSync(dist, { recursive: true, force: true });
cpSync(join(root, "template"), template, {
  recursive: true,
  filter: (path) =>
    path === join(root, "template") ||
    (!SKIP.has(basename(path)) && !basename(path).startsWith(".lock-waf") && !path.endsWith(join("embeddedjs", "main.js"))),
});
cpSync(join(root, "skills/pebble-app/examples/app.ts"), join(dist, "app.ts"));
// Two of the template's files come from pebble-tool, whose licence must travel along.
cpSync(join(root, "THIRD_PARTY_NOTICES.md"), join(dist, "THIRD_PARTY_NOTICES.md"));

// Apps in this repository get these from the root. A project of its own needs them itself.
const { typescript, vite } = readJson(join(root, "package.json")).devDependencies;
const version = (name) => `^${readJson(join(root, "packages", name, "package.json")).version}`;
const { dependencies, pebble, ...manifest } = readJson(join(template, "package.json"));
const result = {
  ...manifest,
  devDependencies: {
    "alloy-types": version("alloy-types"),
    typescript,
    vite,
    "vite-plugin-alloy": version("vite-plugin-alloy"),
  },
  pebble,
};
writeFileSync(join(template, "package.json"), `${JSON.stringify(result, null, 2)}\n`);
