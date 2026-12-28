#!/usr/bin/env node
// Opens an app in the browser preview, operates it and saves the watch screen as PNG.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const USAGE = `Usage: node preview.mjs <app folder> [steps...] [--watch gabbro] [--time 2026-01-31T10:09] [--scale 3]

Steps run in the order given:
  shot:<file.png>            save the watch screen
  press:<button>[:<ms>]      back, up, select or down; hold it for <ms>
  tap:<x>,<y>                touch the screen, in watch pixels
  drag:<x>,<y>,<x>,<y>       touch, move and let go
  set:<label>=<value>        a control of the panel, such as set:Charge=20 or set:Connected=off
  click:<label>              a button of the page, such as click:Shake
  wait:<ms>                  let the app run

  --watch   emery (Pebble Time 2) or gabbro (Pebble Round 2); default: the first in targetPlatforms
  --time    freeze the clock at this local time
  --scale   enlarge the PNGs by a whole number; default 1`;

class UsageError extends Error {}

const BUTTONS = { back: "ArrowLeft", up: "ArrowUp", select: "ArrowRight", down: "ArrowDown" };

function numbers(text, count, step) {
  const list = text.split(",").map(Number);
  if (list.length !== count || !list.every(Number.isFinite)) throw new UsageError(`"${step}" needs ${count} numbers`);
  return list;
}

/** Checks every step before the browser starts. Returns functions that run them. */
function parseStep(step, scale) {
  const colon = step.indexOf(":");
  const kind = step.slice(0, colon);
  const rest = step.slice(colon + 1);
  if (colon < 1 || !rest) throw new UsageError(`unknown step "${step}"`);
  switch (kind) {
    case "shot":
      return (page) => saveScreen(page, resolve(rest), scale);
    case "press": {
      const [button, held = "60"] = rest.split(":");
      if (!BUTTONS[button]) throw new UsageError(`"${button}" is no button; use ${Object.keys(BUTTONS).join(", ")}`);
      const [delay] = numbers(held, 1, step);
      return async (page) => {
        if (await page.evaluate(() => !document.querySelector(".keys"))) {
          throw new Error("a watchface gets no buttons; set pebble.watchapp.watchface to false for an app");
        }
        // A control of the panel would keep the arrow keys for itself.
        await page.evaluate(() => document.activeElement?.blur());
        await page.keyboard.press(BUTTONS[button], { delay });
      };
    }
    case "tap":
    case "drag": {
      const points = numbers(rest, kind === "tap" ? 2 : 4, step);
      return (page) => touch(page, points);
    }
    case "set": {
      const equals = rest.lastIndexOf("=");
      if (equals < 1) throw new UsageError(`"${step}" needs <label>=<value>`);
      return (page) => page.evaluate(setControl, [rest.slice(0, equals), rest.slice(equals + 1)]);
    }
    case "click":
      return (page) => page.evaluate(clickButton, rest);
    case "wait": {
      const [ms] = numbers(rest, 1, step);
      return (page) => page.waitForTimeout(ms);
    }
    default:
      throw new UsageError(`unknown step "${step}"`);
  }
}

async function saveScreen(page, file, scale) {
  const url = await page.evaluate(async (scale) => {
    // The preview shows a finished frame at the next repaint.
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const screen = document.querySelector(".watch canvas");
    const copy = document.createElement("canvas");
    copy.width = screen.width * scale;
    copy.height = screen.height * scale;
    const context = copy.getContext("2d");
    context.imageSmoothingEnabled = false;
    context.drawImage(screen, 0, 0, copy.width, copy.height);
    return copy.toDataURL("image/png");
  }, scale);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(url.split(",")[1], "base64"));
  console.log(`saved ${file}`);
}

async function touch(page, points) {
  const canvas = page.locator(".watch canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  const size = await canvas.evaluate(({ width, height }) => ({ width, height }));
  // The middle of a watch pixel.
  const at = (x, y) => [box.x + ((x + 0.5) * box.width) / size.width, box.y + ((y + 0.5) * box.height) / size.height];
  await page.mouse.move(...at(points[0], points[1]));
  await page.mouse.down();
  if (points.length === 4) await page.mouse.move(...at(points[2], points[3]), { steps: 12 });
  await page.waitForTimeout(60);
  await page.mouse.up();
}

/** Runs in the page. Works in closed groups of the panel too. */
function setControl([name, value]) {
  const nameOf = (label) =>
    (label.querySelector("span")?.textContent ??
      [...label.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.data).join("")).trim();
  const labels = [...document.querySelectorAll("aside label")];
  const label = labels.find((label) => nameOf(label) === name);
  if (!label) throw new Error(`no control "${name}"; there are: ${labels.map(nameOf).join(", ")}`);
  const input = label.querySelector("input, select");
  if (input.type === "checkbox") {
    if (!["on", "off"].includes(value)) throw new Error(`"${name}" is on or off`);
    input.checked = value === "on";
  } else if (input.tagName === "SELECT") {
    const option = [...input.options].find((option) => option.textContent === value || option.value === value);
    if (!option) throw new Error(`"${name}" is one of ${[...input.options].map((o) => o.textContent).join(", ")}`);
    input.value = option.value;
  } else {
    input.value = value;
    if (value.trim() === "" || Number(input.value) !== Number(value)) {
      throw new Error(`"${name}" goes from ${input.min} to ${input.max} in steps of ${input.step || 1}`);
    }
  }
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Runs in the page. */
function clickButton(name) {
  const buttons = [...document.querySelectorAll("main .bar button, aside button")];
  const button = buttons.find((button) => button.textContent === name);
  if (!button) throw new Error(`no button "${name}"; there are: ${buttons.map((b) => b.textContent).join(", ")}`);
  button.click();
}

/** From the app's own dependencies, or installed for the whole machine. */
function loadPlaywright(root) {
  for (const from of [join(root, "package.json"), import.meta.url]) {
    for (const name of ["playwright", "@playwright/test", "playwright-core"]) {
      try {
        return createRequire(from)(name);
      } catch (error) {
        if (error.code !== "MODULE_NOT_FOUND") throw error;
      }
    }
  }
  throw new Error("Playwright is missing. Run: pnpm add -wD playwright && pnpm exec playwright install chromium");
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { watch: { type: "string" }, time: { type: "string" }, scale: { type: "string" }, help: { type: "boolean", short: "h" } },
  });
  if (values.help) return console.log(USAGE);
  const [app, ...rest] = positionals;
  if (!app) throw new UsageError("which app?");
  const scale = Number(values.scale ?? 1);
  if (!Number.isInteger(scale) || scale < 1) throw new UsageError("--scale needs a whole number");
  if (values.watch && !["emery", "gabbro"].includes(values.watch)) throw new UsageError("--watch is emery or gabbro");
  if (values.time && Number.isNaN(Date.parse(values.time))) throw new UsageError("--time needs a date, such as 2026-01-31T10:09");
  const steps = rest.map((text) => ({ text, run: parseStep(text, scale) }));

  const root = resolve(app);
  const config = ["mts", "ts", "mjs", "js"].map((end) => join(root, `vite.config.${end}`)).find(existsSync);
  if (!config) throw new Error(`${root} has no vite.config.mts`);
  const { chromium } = loadPlaywright(root);
  const vite = await import(pathToFileURL(createRequire(join(root, "package.json")).resolve("vite")).href);

  const problems = [];
  const server = await vite.createServer({ root, configFile: config, logLevel: "error", server: { port: 0, host: "127.0.0.1" } });
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
    page.on("console", (message) => console.log(`[${message.type()}] ${message.text()}`));
    if (values.time) await page.clock.setFixedTime(new Date(values.time));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${values.watch ? `?watch=${values.watch}` : ""}`);
    // The first run downloads the fonts, which takes a while.
    await page.waitForFunction(
      () => document.querySelector(".watch") && !document.body.innerText.includes("Loading the Pebble fonts"),
      undefined,
      { timeout: 120_000 },
    );
    await page.waitForTimeout(300);
    const read = (selector) =>
      page.evaluate((selector) => document.querySelector(selector)?.textContent.trim() ?? "", selector);
    for (const { text, run } of steps) {
      // An app that failed to start would only give misleading pictures.
      if (await read("[role=alert]")) break;
      try {
        await run(page);
      } catch (error) {
        problems.push(`${text}: ${error.message}`);
        break;
      }
    }
    const crash = await read("[role=alert]");
    if (crash) problems.push(`The app failed:\n${crash}`);
    const notes = await read("pre.notes");
    if (notes) console.log(`The preview says:\n${notes}`);
  } finally {
    await browser?.close();
    await server.close();
  }
  if (problems.length) throw new Error(problems.join("\n"));
}

try {
  await main();
} catch (error) {
  console.error(error.message);
  if (error instanceof UsageError || error.code?.startsWith("ERR_PARSE_ARGS")) console.error(`\n${USAGE}`);
  process.exitCode = 1;
}
