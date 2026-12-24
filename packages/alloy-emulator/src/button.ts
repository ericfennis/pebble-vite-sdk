/** The browser's `pebble/button`. */
import type { ButtonOptions } from "pebble/button";
import { type ClickConfig, ClickRecognizer, type Recognizer } from "./clicks.js";
import { type ButtonName, device } from "./device.js";

if (device.watchface) {
  throw new Error(
    "pebble/button blocked in watchface. For an app with buttons, set " +
      "pebble.watchapp.watchface to false in package.json",
  );
}

const NAMES: ButtonName[] = ["back", "up", "select", "down"];

type Emit = (down: 0 | 1, type: ButtonName, recognizer: Recognizer, count: number, repeat: boolean) => void;

interface Subscription {
  types: ButtonName[];
  config: ClickConfig;
  emit: Emit;
}

/** Newest first; the newest one also decides the timing of a shared button. */
let subscriptions: Subscription[] = [];

function dispatch(down: 0 | 1, type: ButtonName, recognizer: Recognizer, count: number, repeat: boolean): void {
  for (const { types, config, emit } of subscriptions) {
    if (types.includes(type) && config[recognizer]) emit(down, type, recognizer, count, repeat);
  }
}

const recognizers = new Map(
  NAMES.map((type) => [
    type,
    new ClickRecognizer((down, recognizer, count, repeat) => {
      dispatch(down, type, recognizer, count, repeat);
      // The system keeps the back button's raw events to itself. The watch
      // makes them up from its clicks.
      if (type === "back" && recognizer === "single") {
        dispatch(1, type, "raw", 1, false);
        dispatch(0, type, "raw", 1, false);
      }
    }),
  ]),
);

function reconfigure(): void {
  device.overridesBack = subscriptions.some(({ types }) => types.includes("back"));
  for (const [type, recognizer] of recognizers) {
    const configs = subscriptions.filter(({ types }) => types.includes(type)).map(({ config }) => config);
    const find = <K extends Recognizer>(key: K): ClickConfig[K] => configs.find((config) => config[key])?.[key];
    recognizer.configure(
      type === "back"
        ? { single: find("single") || find("raw") ? { repeat: 0 } : undefined, multi: find("multi") }
        : { raw: find("raw"), single: find("single"), long: find("long"), multi: find("multi") },
    );
  }
}

device.on("buttonDown", (type) => recognizers.get(type)!.press());
device.on("buttonUp", (type) => recognizers.get(type)!.release());

const settings = <T extends object>(option: boolean | T | undefined): Partial<T> | undefined =>
  option ? (option === true ? {} : option) : undefined;

class Button {
  readonly #subscription: Subscription;

  constructor(options: ButtonOptions) {
    const types = options.type ? [options.type] : [...(options.types ?? [])];
    if (!types.length) throw new Error("no buttons");
    if (!types.every((type) => NAMES.includes(type))) throw new Error("unknown button type");
    const { onPush } = options;
    if (!onPush) throw new Error("onPush required");
    if (options.long && types.includes("back")) throw new Error("no long back");

    const single = settings(options.single);
    const long = settings(options.long);
    const multi = settings(options.multi);
    this.#subscription = {
      types,
      config: {
        raw: !!options.raw || !(single || long || multi),
        single: single && { repeat: single.repeat ?? 0 },
        long: long && { delay: long.delay ?? 0 },
        multi: multi && {
          min: multi.min ?? 0,
          max: multi.max ?? 0,
          lastOnly: !!multi.lastOnly,
          timeout: multi.timeout ?? 0,
        },
      },
      emit: (...args) => onPush.apply(this, args),
    };
    subscriptions = [this.#subscription, ...subscriptions];
    reconfigure();
  }

  close(): void {
    subscriptions = subscriptions.filter((subscription) => subscription !== this.#subscription);
    reconfigure();
  }
}

const Checked: typeof import("pebble/button").default = Button;
export default Checked;
