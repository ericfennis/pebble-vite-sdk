/** The preview's stand-ins for the watch's buttons and touch screen, and the sensor panel. */
import { type ButtonName, type DeviceState, device } from "./device.js";
import { element } from "./dom.js";
import type { EmulatedScreen } from "./screen.js";
import { clearStorage } from "./storage.js";
import { fireNextWakeup, nextWakeup } from "./wakeup.js";

type KeysOf<T> = { [K in keyof DeviceState]: DeviceState[K] extends T ? K : never }[keyof DeviceState];

const STORAGE_KEY = "alloy-preview";

/** The panel's values outlive the reload that follows every save. */
export function restoreState(): void {
  try {
    device.restore(JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<DeviceState>);
  } catch {
    // Not ours, so start from the defaults.
  }
}

function change<K extends keyof DeviceState>(key: K, value: DeviceState[K]): void {
  try {
    device.set(key, value);
  } finally {
    // The app's own listeners have run by now, and may have thrown.
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(device.state));
  }
}

function slider(label: string, key: KeysOf<number>, min: number, max: number, unit = "", step = 1): HTMLElement {
  const output = element("output", { textContent: `${device.state[key]}${unit}` });
  const input = element("input", { type: "range", min: `${min}`, max: `${max}`, step: `${step}` });
  input.value = `${device.state[key]}`;
  input.addEventListener("input", () => {
    output.textContent = `${input.value}${unit}`;
    change(key, input.valueAsNumber);
  });
  // The input comes first, because a label belongs to its first control and <output> is one.
  return element("label", { className: "slider" }, element("span", {}, label), input, output);
}

function checkbox(label: string, key: KeysOf<boolean>): HTMLElement {
  const input = element("input", { type: "checkbox", checked: device.state[key] });
  input.addEventListener("change", () => change(key, input.checked));
  device.on(key, () => (input.checked = device.state[key]));
  return element("label", {}, input, label);
}

function action(label: string, run: () => void): HTMLButtonElement {
  const button = element("button", { type: "button", textContent: label });
  button.addEventListener("click", run);
  return button;
}

/** Shows the timeline peek over the watchface, and takes it away again. */
export function notificationButton(): HTMLElement {
  const button = action("", () => change("timelinePeek", !device.state.timelinePeek));
  const update = (): void => {
    button.textContent = device.state.timelinePeek ? "Dismiss notification" : "Trigger notification";
  };
  update();
  device.on("timelinePeek", update);
  return button;
}

function numberField(label: string, key: KeysOf<number>, min: number, max: number): HTMLElement {
  const input = element("input", { type: "number", min: `${min}`, max: `${max}`, step: "any" });
  input.value = `${device.state[key]}`;
  input.addEventListener("change", () => {
    if (input.value && input.checkValidity()) change(key, input.valueAsNumber);
  });
  device.on(key, () => (input.value = `${device.state[key]}`));
  return element("label", { className: "row" }, label, input);
}

/** Shows when the next wakeup is, with a way to skip the wait. */
function wakeupRow(): HTMLElement {
  const text = element("span", {});
  const button = action("Wake up now", fireNextWakeup);
  const update = (): void => {
    const next = nextWakeup();
    text.textContent = next ? `Wakeup ${next.toLocaleString(undefined, { dateStyle: "short", timeStyle: "medium" })}` : "No wakeups";
    button.disabled = !next;
  };
  update();
  device.on("wakeupsChanged", update);
  return element("div", { className: "row" }, text, button);
}

function ownLocation(): HTMLElement {
  const button = action("Use my location", () => {
    // A phone on the network gets this page without https, where browsers offer no location.
    if (!navigator.geolocation) {
      button.textContent = "No location here";
      return;
    }
    button.textContent = "Looking…";
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        button.textContent = "Use my location";
        change("latitude", coords.latitude);
        change("longitude", coords.longitude);
        change("accuracy", Math.round(coords.accuracy));
      },
      () => (button.textContent = "No location here"),
    );
  });
  return element("div", { className: "row" }, button);
}

function activityPicker(): HTMLElement {
  const names = { none: "None", sleep: "Sleep", restfulSleep: "Restful sleep", walk: "Walk", run: "Run", openWorkout: "Workout" };
  const select = element(
    "select",
    {},
    ...Object.entries(names).map(([value, textContent]) => element("option", { value, textContent })),
  );
  select.value = device.state.activity;
  select.addEventListener("change", () => change("activity", select.value));
  return element("label", { className: "row" }, "Activity", select);
}

const group = (title: string, open: boolean, ...content: HTMLElement[]): HTMLElement =>
  element("details", { open }, element("summary", { textContent: title }), ...content);

export function sensorPanel(): HTMLElement {
  const panel = element(
    "aside",
    {},
    group("Battery", true, slider("Charge", "batteryPercent", 0, 100, "%"), checkbox("Charging", "charging")),
    group(
      "Phone",
      true,
      checkbox("Connected", "phoneConnected"),
      checkbox("App's JavaScript running", "pebblekitConnected"),
    ),
    group(
      "Location",
      false,
      checkbox("The phone knows where it is", "locationKnown"),
      numberField("Latitude", "latitude", -90, 90),
      numberField("Longitude", "longitude", -180, 180),
      numberField("Accuracy (m)", "accuracy", 0, 100000),
      ownLocation(),
    ),
    group(
      "Motion",
      true,
      slider("Tilt right", "tiltRight", -180, 180, "°"),
      slider("Tilt forward", "tiltForward", -90, 90, "°"),
      element(
        "div",
        { className: "row" },
        action("Shake", () => device.emit("shake", undefined)),
        action("Double tap", () => device.emit("doubleTap", undefined)),
      ),
      slider("Compass", "heading", 0, 359, "°"),
    ),
    group(
      "Health",
      false,
      slider("Heart rate", "heartRate", 0, 220, " bpm"),
      slider("Steps today", "steps", 0, 30000, "", 100),
      slider("Distance", "distance", 0, 30000, " m", 100),
      slider("Active", "activeMinutes", 0, 600, " min"),
      slider("Asleep", "sleepMinutes", 0, 900, " min"),
      slider("Restful sleep", "restfulSleepMinutes", 0, 600, " min"),
      slider("Active energy", "activeCalories", 0, 3000, " kcal", 10),
      slider("Resting energy", "restingCalories", 0, 3000, " kcal", 10),
      activityPicker(),
    ),
    group(
      "System",
      false,
      checkbox("12-hour clock", "hour12"),
      checkbox("Something covers the app", "covered"),
      ...(device.watchface ? [checkbox("Timeline peek", "timelinePeek")] : []),
      wakeupRow(),
    ),
    action("Clear the app's storage", () => {
      clearStorage();
      location.reload();
    }),
    action("Reset all", () => {
      sessionStorage.removeItem(STORAGE_KEY);
      location.reload();
    }),
  );
  panel.setAttribute("aria-label", "Sensors and system state");
  return panel;
}

const KEYS: Record<string, ButtonName> = {
  ArrowLeft: "back",
  ArrowUp: "up",
  ArrowRight: "select",
  ArrowDown: "down",
};

const held = new Set<ButtonName>();

function press(name: ButtonName): void {
  if (held.has(name)) return;
  held.add(name);
  device.flashLight();
  if (name === "back" && !device.overridesBack) device.emit("close", undefined);
  else device.emit("buttonDown", name);
}

function release(name: ButtonName): void {
  if (held.delete(name)) device.emit("buttonUp", name);
}

function watchButton(name: ButtonName, key: string): HTMLElement {
  const button = element("button", { type: "button", textContent: name[0]!.toUpperCase() + name.slice(1) });
  button.title = `${button.textContent} (${key})`;
  button.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    button.setPointerCapture(event.pointerId);
    press(name);
  });
  button.addEventListener("lostpointercapture", () => release(name));
  button.addEventListener("contextmenu", (event) => event.preventDefault());
  // For keyboard users who reach the button with Tab.
  button.addEventListener("keydown", (event) => {
    if (event.key === " " || event.key === "Enter") press(name);
  });
  button.addEventListener("keyup", (event) => {
    if (event.key === " " || event.key === "Enter") release(name);
  });
  button.addEventListener("blur", () => release(name));
  return button;
}

/** The columns left and right of the screen, as on the watch. */
export function watchButtons(): { left: HTMLElement; right: HTMLElement } {
  window.addEventListener("keydown", (event) => {
    const name = KEYS[event.key];
    const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement;
    if (!name || typing || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    press(name);
  });
  window.addEventListener("keyup", (event) => {
    const name = KEYS[event.key];
    if (name) release(name);
  });
  window.addEventListener("blur", () => [...held].forEach(release));
  return {
    left: element("div", { className: "keys" }, watchButton("back", "←")),
    right: element(
      "div",
      { className: "keys" },
      watchButton("up", "↑"),
      watchButton("select", "→"),
      watchButton("down", "↓"),
    ),
  };
}

/** Sends the pointer's position on the canvas to the app, in watch pixels. */
export function listenForTouch(canvas: HTMLCanvasElement, screen: EmulatedScreen): void {
  let last = "";
  const move = (event: PointerEvent): void => {
    const box = canvas.getBoundingClientRect();
    const scale = (at: number, size: number, pixels: number): number =>
      Math.min(pixels - 1, Math.max(0, Math.floor((at / size) * pixels)));
    const x = scale(event.clientX - box.left, box.width, screen.width);
    const y = scale(event.clientY - box.top, box.height, screen.height);
    if (last === `${x},${y}`) return;
    last = `${x},${y}`;
    device.emit("touch", { x, y });
  };
  canvas.style.touchAction = "none";
  canvas.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    last = "";
    device.flashLight();
    move(event);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (canvas.hasPointerCapture(event.pointerId)) move(event);
  });
  canvas.addEventListener("lostpointercapture", () => device.emit("touch", undefined));
}
