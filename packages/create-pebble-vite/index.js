#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { cancel, intro, isCancel, outro, select, text } from "@clack/prompts";

const USAGE = `Usage: create-pebble-vite [folder] [--watchface | --app]

Asks for what you leave out.`;

const DIST = fileURLToPath(new URL("./dist/", import.meta.url));

function fail(message) {
  console.error(message);
  process.exit(1);
}

/** Says what is wrong with a folder for the new project, or nothing. */
function checkFolder(folder) {
  const target = resolve(folder || "");
  if (!folder || !/^[a-z][a-z0-9-]*$/.test(basename(target))) {
    return "Use lowercase letters, digits and dashes, starting with a letter.";
  }
  // A fresh clone of an empty repository is fine.
  if (existsSync(target) && readdirSync(target).some((file) => file !== ".git")) return `${folder} is not empty.`;
}

async function ask(question) {
  const answer = await question;
  if (isCancel(answer)) {
    cancel("Nothing was created.");
    process.exit(1);
  }
  return answer;
}

function git(args, cwd) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

function create(target, isApp, packageManager) {
  const name = basename(target);
  cpSync(join(DIST, "template"), target, { recursive: true });
  if (isApp) {
    cpSync(join(DIST, "app.ts"), join(target, "src/watch/main.ts"));
    rmSync(join(target, "src/watch/time.ts"));
  }

  const file = join(target, "package.json");
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  manifest.name = name;
  manifest.author = git(["config", "user.name"], target) || "Unknown";
  manifest.pebble.displayName = name.replace(/(^|-)([a-z0-9])/g, (_, dash, first) => (dash && " ") + first.toUpperCase());
  manifest.pebble.uuid = randomUUID();
  manifest.pebble.watchapp.watchface = !isApp;
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);

  // Written here because npm leaves .gitignore files out of packages.
  const ignored = ["node_modules/", "build/", "dist/", ".lock-waf*", "*.pbw", "src/embeddedjs/main.js"];
  // pebble build runs npm, whatever installed the packages.
  if (packageManager !== "npm") ignored.push("package-lock.json");
  writeFileSync(join(target, ".gitignore"), `${ignored.join("\n")}\n`);
  if (packageManager === "pnpm") {
    writeFileSync(
      join(target, "pnpm-workspace.yaml"),
      `# pebble build runs npm install, which fails on pnpm's own folder layout.
nodeLinker: hoisted
# esbuild works without its install script.
allowBuilds:
  esbuild: false
`,
    );
  }

  if (!git(["rev-parse", "--git-dir"], target)) git(["init"], target);
}

let parsed;
try {
  parsed = parseArgs({
    allowPositionals: true,
    options: {
      watchface: { type: "boolean" },
      app: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
} catch (error) {
  fail(`${error.message}\n\n${USAGE}`);
}
const { values, positionals } = parsed;
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}
if (positionals.length > 1 || (values.watchface && values.app)) fail(USAGE);

let [folder] = positionals;
let kind = values.app ? "app" : values.watchface ? "watchface" : undefined;
const problem = folder !== undefined && checkFolder(folder);
if (problem) fail(problem);
if ((!folder || !kind) && !process.stdin.isTTY) fail(USAGE);

intro("Create a Pebble project");
folder ??= await ask(text({ message: "What is it called?", placeholder: "my-watchface", validate: checkFolder }));
kind ??= await ask(
  select({
    message: "What do you want to make?",
    options: [
      { value: "watchface", label: "Watchface", hint: "shows the time" },
      { value: "app", label: "App", hint: "has buttons and touch" },
    ],
  }),
);

const target = resolve(folder);
const packageManager = process.env.npm_config_user_agent?.split("/")[0] || "npm";
create(target, kind === "app", packageManager);

const path = relative(process.cwd(), target);
const steps = [path && `cd ${path}`, `${packageManager} install`, `${packageManager} run dev`].filter(Boolean);
outro(`Your ${kind} is ready. Next:\n\n${steps.map((step) => `   ${step}`).join("\n")}`);
