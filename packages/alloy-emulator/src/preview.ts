/** Builds the preview page and installs the watch's globals on it. */
import { type Resource, loadBitmaps } from "./bitmaps.js";
import { loadFonts } from "./fonts.js";
import { EmulatedScreen } from "./screen.js";
import { EmulatedWatch } from "./watch.js";

const STYLE = `
  :root { color-scheme: dark; }
  body {
    margin: 0; min-height: 100dvh; box-sizing: border-box; padding: 24px 16px;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px;
    background: #17181a; color: #d8dade; font: 14px/1.5 system-ui, sans-serif;
  }
  .watch { padding: 14px; border-radius: 26px; background: #000; box-shadow: 0 0 0 2px #3a3d42; }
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

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/** The largest whole scale that fits, so that every watch pixel stays square. */
function fittingScale(screen: EmulatedScreen): number {
  const fits = Math.min(
    (window.innerWidth - 60) / screen.width,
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

export interface PreviewOptions {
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

export async function startPreview({ fontsUrl, resources, load }: PreviewOptions): Promise<void> {
  const screen = new EmulatedScreen();
  const canvas = element("canvas", { width: screen.width, height: screen.height });
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Watch screen");
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(screen.width, screen.height);
  const present = (): void => {
    screen.framebuffer.toRGBA(image.data);
    ctx.putImageData(image, 0, 0);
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
  document.body.append(
    element("div", { className: "watch" }, canvas),
    element(
      "div",
      { className: "bar" },
      element("span", { textContent: `Pebble Time 2, ${screen.width}×${screen.height}` }),
      ...scales,
      save,
    ),
    status,
    errors,
  );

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

  install({ screen, watch: new EmulatedWatch() });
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
