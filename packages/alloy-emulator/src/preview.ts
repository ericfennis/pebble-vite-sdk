/** Builds the preview page and installs the watch's globals on it. */
import { type Resource, loadBitmaps } from "./bitmaps.js";
import { listenForTouch, restoreState, sensorPanel, watchButtons } from "./controls.js";
import { device } from "./device.js";
import { element } from "./dom.js";
import { loadFonts } from "./fonts.js";
import { EmulatedScreen, peekHeight } from "./screen.js";
import { EmulatedTouch } from "./touch.js";
import { EmulatedWatch } from "./watch.js";

const STYLE = `
  :root { color-scheme: dark; }
  body {
    margin: 0; min-height: 100dvh; box-sizing: border-box; padding: 24px 16px;
    display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 24px 40px;
    background: #17181a; color: #d8dade; font: 14px/1.5 system-ui, sans-serif;
  }
  main { display: flex; flex-direction: column; align-items: center; gap: 16px; min-width: 0; }
  @media (min-width: 861px) { main { position: sticky; top: 24px; align-self: flex-start; } }
  .device { display: flex; align-items: center; gap: 10px; }
  .keys { display: flex; flex-direction: column; gap: 28px; }
  .keys button { width: 64px; padding: 10px 0; touch-action: none; user-select: none; -webkit-user-select: none; }
  .keys button:active { background: #55aaff; color: #17181a; }
  .watch {
    padding: 14px; border-radius: 26px; background: #000;
    box-shadow: 0 0 0 2px #3a3d42; transition: box-shadow .2s;
  }
  .watch.lit { box-shadow: 0 0 0 2px #3a3d42, 0 0 40px 4px color-mix(in srgb, var(--light) 45%, transparent); }
  .watch.vibrating { animation: vibrate 60ms linear infinite; }
  @keyframes vibrate { 25% { transform: translateX(-2px); } 75% { transform: translateX(2px); } }
  @media (prefers-reduced-motion: reduce) { .watch.vibrating { animation: none; outline: 3px solid #ffaa55; } }
  @media (max-width: 480px) {
    .device { display: grid; grid-template-columns: auto auto; justify-content: center; }
    .device .watch { order: -1; grid-column: 1 / -1; justify-self: center; }
    .keys { flex-direction: row; gap: 8px; }
  }
  aside { width: min(100%, 280px); display: flex; flex-direction: column; gap: 8px; }
  details { border: 1px solid #3a3d42; border-radius: 8px; padding: 8px 12px; }
  summary { cursor: pointer; font-weight: 600; }
  details label { display: block; margin-top: 8px; }
  details input[type="checkbox"] { margin: 0 8px 0 0; accent-color: #55aaff; }
  .slider { display: grid !important; grid-template-columns: 1fr auto; }
  .slider input { grid-area: 2 / 1 / 3 / 3; width: 100%; margin: 4px 0 0; accent-color: #55aaff; }
  output { grid-area: 1 / 2; color: #9a9fa8; font-variant-numeric: tabular-nums; }
  .row { display: flex !important; justify-content: space-between; align-items: center; gap: 8px; margin-top: 8px; }
  .row button { flex: 1; }
  select { font: inherit; color: inherit; background: #26282c; border: 1px solid #3a3d42; border-radius: 6px; padding: 4px 8px; }
  canvas { display: block; image-rendering: pixelated; }
  .bar { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 8px 16px; }
  .bar span { color: #9a9fa8; }
  button {
    font: inherit; color: inherit; cursor: pointer; padding: 6px 12px;
    background: #26282c; border: 1px solid #3a3d42; border-radius: 6px;
  }
  button:hover { background: #303338; }
  button[aria-pressed="true"] { background: #d8dade; border-color: #d8dade; color: #17181a; }
  button:focus-visible { outline: 2px solid #55aaff; outline-offset: 2px; }
  pre {
    margin: 0; max-width: min(100%, 640px); box-sizing: border-box; padding: 12px; overflow: auto;
    white-space: pre-wrap; background: #3b1518; color: #ffc9cd; border-radius: 6px;
  }
  pre:empty { display: none; }
`;

/** The largest whole scale that fits, so that every watch pixel stays square. */
function fittingScale(screen: EmulatedScreen): number {
  const fits = Math.min(
    // Next to the panel on a wide window, above it on a narrow one.
    (window.innerWidth - (window.innerWidth > 860 ? 560 : window.innerWidth > 480 ? 210 : 60)) / screen.width,
    (window.innerHeight - 140) / screen.height,
  );
  return Math.min(4, Math.max(1, Math.floor(fits)));
}

function saveImage(canvas: HTMLCanvasElement): void {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    element("a", { href: url, download: "watchface.png" }).click();
    URL.revokeObjectURL(url);
  });
}

function install(globals: Record<string, unknown>): void {
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  // An extension of the watch's JavaScript engine.
  Math.idiv ??= (a, b) => Math.trunc(a / b);
}

/** Says what is wrong, where `undefined` would only give a puzzling error later. */
function missing(name: string): never {
  throw new Error(`device.${name} is not in the browser preview yet`);
}

const deviceGlobal: AlloyDevice = {
  sensor: { Touch: EmulatedTouch },
  info: { serialNumber: "PREVIEW", language: "en_US" },
};
for (const name of ["network", "files", "keyValue"]) {
  Object.defineProperty(deviceGlobal, name, { get: () => missing(name) });
}

/** Shakes the watch for as long as its motor runs. */
function showVibration(watch: HTMLElement): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  device.on("vibrate", (durations) => {
    clearTimeout(timer);
    const step = (index: number): void => {
      watch.classList.toggle("vibrating", index < durations.length && index % 2 === 0);
      if (index < durations.length) timer = setTimeout(() => step(index + 1), durations[index]);
    };
    step(0);
  });
}

function showBacklight(watch: HTMLElement): void {
  device.on("backlight", (on) => {
    watch.classList.toggle("lit", on);
    watch.style.setProperty("--light", device.lightColor);
  });
}

export interface PreviewOptions {
  /** Watchfaces get no buttons or touch. */
  watchface: boolean;
  /** Where the dev server offers the PebbleOS font files. */
  fontsUrl: string;
  resources: Resource[];
  /** Imports the app, after everything it relies on is in place. */
  load: () => Promise<unknown>;
}

async function readFont(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(await response.text());
  return response.arrayBuffer();
}

export async function startPreview({ watchface, fontsUrl, resources, load }: PreviewOptions): Promise<void> {
  device.watchface = watchface;
  restoreState();
  const screen = new EmulatedScreen();
  const canvas = element("canvas", { width: screen.width, height: screen.height });
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Watch screen");
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(screen.width, screen.height);
  let closed = false;
  const present = (): void => {
    if (closed) {
      ctx.fillRect(0, 0, screen.width, screen.height);
      return;
    }
    screen.framebuffer.toRGBA(image.data);
    ctx.putImageData(image, 0, 0);
    const peek = peekHeight();
    if (!peek) return;
    const top = screen.height - peek;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, top, screen.width, peek);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, top, screen.width, 2);
    ctx.font = "14px system-ui, sans-serif";
    ctx.fillText("Timeline peek", 12, top + peek / 2 + 6);
  };

  const errors = element("pre");
  errors.setAttribute("role", "alert");
  const showError = (error: unknown): void => {
    errors.textContent = error instanceof Error ? (error.stack ?? error.message) : String(error);
  };
  window.addEventListener("error", (event) => showError(event.error ?? event.message));
  window.addEventListener("unhandledrejection", (event) => showError(event.reason));

  const scales = [1, 2, 3, 4].map((scale) => {
    const button = element("button", { type: "button", textContent: `${scale}×` });
    button.addEventListener("click", () => setScale(scale));
    return button;
  });
  const setScale = (scale: number): void => {
    canvas.style.width = `${screen.width * scale}px`;
    canvas.style.height = `${screen.height * scale}px`;
    scales.forEach((button, i) => button.setAttribute("aria-pressed", String(i + 1 === scale)));
  };
  setScale(fittingScale(screen));

  const save = element("button", { type: "button", textContent: "Save image" });
  save.addEventListener("click", () => saveImage(canvas));

  document.head.append(element("style", { textContent: STYLE }));
  const status = element("div", { textContent: "Loading the Pebble fonts…" });
  status.setAttribute("role", "status");
  const watch = element("div", { className: "watch" }, canvas);
  showVibration(watch);
  showBacklight(watch);
  const body = element("div", { className: "device" }, watch);
  if (!watchface) {
    const { left, right } = watchButtons();
    body.prepend(left);
    body.append(right);
    listenForTouch(canvas, screen);
  }
  const kind = watchface
    ? "Runs as a watchface, which gets no buttons or touch"
    : "Runs as an app; the arrow keys press the buttons";
  const main = element(
    "main",
    {},
    body,
    element(
      "div",
      { className: "bar" },
      element("span", { textContent: `Pebble Time 2, ${screen.width}×${screen.height}` }),
      ...scales,
      save,
    ),
    element("div", { className: "bar" }, element("span", { textContent: kind })),
    status,
    errors,
  );
  document.body.append(main, sensorPanel());

  present();
  // Several frames can finish between two repaints; only the last one shows.
  let queued = false;
  screen.onFrame = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      present();
    });
  };
  device.on("timelinePeek", present);
  device.on("close", () => {
    if (closed) return;
    closed = true;
    ctx.fillStyle = "#000";
    present();
    const again = element("button", { type: "button", textContent: "Start it again" });
    again.addEventListener("click", () => location.reload());
    status.replaceChildren("The app closed. ", again);
    main.append(status);
  });

  install({ screen, watch: new EmulatedWatch(), device: deviceGlobal });
  try {
    await Promise.all([loadFonts((file) => readFont(`${fontsUrl}/${file}`)), loadBitmaps(resources)]);
    status.remove();
    await load();
  } catch (error) {
    status.remove();
    showError(error);
    throw error;
  }
}
