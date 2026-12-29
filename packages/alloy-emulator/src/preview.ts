/** The preview page: the watch around the app, and the panel. The app runs in a frame of its own; see app.ts. */
import { launchWith, nextWakeup, startWakeups } from "./alarm.js";
import { listenForTouch, notificationButton, restoreState, sensorPanel, watchButtons } from "./controls.js";
import { device } from "./device.js";
import { element } from "./dom.js";
import { type RunningApp, openFrame } from "./frame.js";
import { openStorage } from "./storage.js";
import type { Wake } from "./wakeup.js";
import { type Platform, WATCHES, hiddenAtEnds, isPlatform } from "./watches.js";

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
  .watch.round, .watch.round canvas { border-radius: 50%; }
  .watch.lit { box-shadow: 0 0 0 2px #3a3d42, 0 0 40px 4px #ffffff73; }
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
  .row button { flex: 1; white-space: nowrap; }
  select { font: inherit; color: inherit; background: #26282c; border: 1px solid #3a3d42; border-radius: 6px; padding: 4px 8px; }
  canvas { display: block; image-rendering: pixelated; }
  /* Not display: none, because browsers do not draw text for such a frame. */
  iframe { position: fixed; width: 0; height: 0; border: 0; visibility: hidden; }
  .bar { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 8px 16px; }
  .bar span { color: #9a9fa8; }
  button {
    font: inherit; color: inherit; cursor: pointer; padding: 6px 12px;
    background: #26282c; border: 1px solid #3a3d42; border-radius: 6px;
  }
  button:disabled { opacity: .5; cursor: default; }
  button:hover:enabled { background: #303338; }
  button[aria-pressed="true"] { background: #d8dade; border-color: #d8dade; color: #17181a; }
  button:focus-visible { outline: 2px solid #55aaff; outline-offset: 2px; }
  pre {
    margin: 0; max-width: min(100%, 640px); box-sizing: border-box; padding: 12px; overflow: auto;
    white-space: pre-wrap; background: #3b1518; color: #ffc9cd; border-radius: 6px;
  }
  pre.notes { background: #3a2f12; color: #ffe2a8; font: inherit; }
  pre:empty { display: none; }
  details input[type="number"] { font: inherit; color: inherit; width: 110px; box-sizing: border-box; background: #26282c; border: 1px solid #3a3d42; border-radius: 6px; padding: 4px 8px; }
`;

type Screen = (typeof WATCHES)[Platform];

/** Makes the pixels that a round screen does not have transparent. */
function cutCorners(ctx: CanvasRenderingContext2D, { width, height }: Screen): void {
  for (let y = 0; y < height; y++) {
    const hidden = hiddenAtEnds(width, y);
    ctx.clearRect(0, y, hidden, 1);
    ctx.clearRect(width - hidden, y, hidden, 1);
  }
}

/** Takes the watch in the page's address, or the first one that the app is for, and says why. */
function chooseWatch(platforms: Platform[]): string | undefined {
  const asked = new URLSearchParams(location.search).get("watch");
  device.platform = platforms.find((platform) => platform === asked) ?? platforms[0]!;
  if (asked === null || asked === device.platform) return undefined;
  const reason = isPlatform(asked) ? "is not in pebble.targetPlatforms in package.json" : "does not run Alloy apps";
  return `"${asked}" ${reason}, so this is the ${WATCHES[device.platform].name}.`;
}

function watchPicker(platforms: Platform[]): HTMLElement {
  const label = (platform: Platform): string => {
    const { name, width, height } = WATCHES[platform];
    return `${name}, ${width}×${height}`;
  };
  if (platforms.length === 1) return element("span", { textContent: label(platforms[0]!) });
  const options = platforms.map((value) => element("option", { value, textContent: label(value) }));
  const select = element("select", {}, ...options);
  select.setAttribute("aria-label", "Watch");
  select.value = device.platform;
  // An app cannot change watches while it runs, so it starts again.
  select.addEventListener("change", () => {
    const url = new URL(location.href);
    url.searchParams.set("watch", select.value);
    location.assign(url);
  });
  return select;
}

/** The largest whole scale that fits, so that every watch pixel stays square. */
function fittingScale(screen: Screen): number {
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
  });
}

/** Shows what goes wrong on the watch without an error. */
function problemNotes(): { notes: HTMLElement; clear: () => void } {
  const notes = element("pre", { className: "notes" });
  notes.setAttribute("role", "status");
  const told = new Set<string>();
  device.on("problem", (problem) => {
    if (told.has(problem)) return;
    told.add(problem);
    console.warn(problem);
    notes.textContent = [...told].join("\n\n");
  });
  const clear = (): void => {
    told.clear();
    notes.textContent = "";
  };
  return { notes, clear };
}

/** Errors come from the app's frame too, where `Error` is another class. */
function describe(error: unknown): string {
  const { stack, message } = (error ?? {}) as Partial<Error>;
  return stack || message || String(error);
}

export interface PreviewOptions {
  /** Watchfaces get no buttons or touch. */
  watchface: boolean;
  /** Keeps the storage of apps apart. */
  uuid: string;
  /** The watches that the app is for. */
  platforms: Platform[];
  /** The module that calls `startApp`. */
  appUrl: string;
}

export interface Preview {
  /** Starts the app from the beginning, with its newest code. The page stays as it is. */
  restart(): void;
}

export function startPreview({ watchface, uuid, platforms, appUrl }: PreviewOptions): Preview {
  device.watchface = watchface;
  restoreState();
  const wrongWatch = chooseWatch(platforms);
  const { notes, clear: clearNotes } = problemNotes();
  openStorage(uuid, window.localStorage);
  const screen = WATCHES[device.platform];
  const canvas = element("canvas", { width: screen.width, height: screen.height });
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Watch screen");
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(screen.width, screen.height);
  let app: RunningApp | undefined;
  /** Black without an app. */
  const present = (): void => {
    if (app) {
      app.paint(image.data);
      ctx.putImageData(image, 0, 0);
    } else {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, screen.width, screen.height);
    }
    if (screen.round) cutCorners(ctx, screen);
  };
  // Several frames can finish between two repaints; only the last one shows.
  let queued = false;
  const presentSoon = (): void => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      // While a new app starts, the last picture stays.
      if (app) present();
    });
  };

  const errors = element("pre");
  errors.setAttribute("role", "alert");
  const showError = (error: unknown): void => {
    errors.textContent = describe(error);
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
  const watch = element("div", { className: screen.round ? "watch round" : "watch" }, canvas);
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

  let closeFrame = (): void => {};
  const stop = (): void => {
    closeFrame();
    app = undefined;
    // The motor and the light do not wait for the app that used them.
    device.emit("vibrate", []);
    device.emit("backlight", false);
  };
  const start = (wake?: Wake): void => {
    stop();
    launchWith();
    errors.textContent = "";
    clearNotes();
    if (wrongWatch) device.emit("problem", wrongWatch);
    closeFrame = openFrame(appUrl, {
      platform: device.platform,
      watchface,
      uuid,
      state: device.state,
      wake,
      connect(running) {
        app = running;
        status.remove();
      },
      changed: presentSoon,
      showError(error) {
        status.remove();
        showError(error);
      },
    });
  };
  device.on("close", () => {
    if (!app) return;
    stop();
    present();
    launchWith(start);
    const again = element("button", { type: "button", textContent: "Start it again" });
    again.addEventListener("click", () => start());
    const next = nextWakeup();
    status.replaceChildren(next ? "The app closed. A wakeup will start it again. " : "The app closed. ", again);
    main.append(status);
  });

  const main = element(
    "main",
    {},
    body,
    element(
      "div",
      { className: "bar" },
      watchPicker(platforms),
      ...scales,
      save,
      ...(watchface ? [notificationButton()] : []),
    ),
    element("div", { className: "bar" }, element("span", { textContent: kind })),
    status,
    errors,
    notes,
  );
  document.body.append(main, sensorPanel(() => start()));
  present();
  start(startWakeups());
  return { restart: () => start() };
}
