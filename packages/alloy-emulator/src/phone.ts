/** Runs `src/pkjs/index.js`, the part of the app that lives on the phone. */
import { device } from "./device.js";
import { toText } from "./engine.js";
import { type Packet, READY, link, toWire } from "./link.js";
import { phoneGeolocation } from "./location.js";
import { phoneStorage } from "./storage.js";
import { NativeWebSocket, webRequest } from "./web-request.js";

export interface PhoneCode {
  /** The bundled code, or undefined when the project has none. */
  code?: string;
  /** `pebble.messageKeys` from package.json. */
  messageKeys: string[] | Record<string, number>;
  /** Why there is no code, when bundling it failed. */
  error?: string;
}

/** The numbers that the SDK gives to the message keys. */
export function numberKeys(keys: PhoneCode["messageKeys"]): Record<string, number> {
  if (!Array.isArray(keys)) return keys;
  let next = 10000;
  const numbered: Record<string, number> = {};
  for (const key of keys) {
    // "NAME[4]" reserves four numbers.
    const [, name, length] = /^(.*?)(?:\[(\d+)\])?$/.exec(key)!;
    numbered[name!] = next;
    next += Number(length ?? 1);
  }
  return numbered;
}

type Listener = (event: { type: string; payload?: unknown }) => void;
type Dictionary = Record<string, unknown>;
interface Sent {
  data: { transactionId: number };
  error?: { message: string };
}

function makePebble(codes: Record<string, number>): { pebble: object; emit: (type: string, more?: object) => void } {
  const listeners = new Map<string, Listener[]>();
  const names = new Map(Object.entries(codes).map(([name, code]) => [code, name]));
  let transactionId = 0;

  const emit = (type: string, more: object = {}): void => {
    for (const listener of listeners.get(type) ?? []) listener({ type, ...more });
  };
  const addEventListener = (type: string, listener: Listener): void => {
    listeners.set(type, [...(listeners.get(type) ?? []), listener]);
  };
  const removeEventListener = (type: string, listener: Listener): void => {
    listeners.set(type, (listeners.get(type) ?? []).filter((each) => each !== listener));
  };

  const pack = (message: Dictionary): Packet => {
    const packet: Packet = new Map();
    for (const [key, value] of Object.entries(message)) {
      const code = codes[key] ?? Number(key);
      if (!Number.isInteger(code)) throw new Error(`"${key}" is not in pebble.messageKeys in package.json`);
      packet.set(code, Array.isArray(value) ? Uint8Array.from(value as number[]) : toWire(value));
    }
    return packet;
  };

  link.onPacket = (packet) => {
    const entries = [...packet].map(([code, value]) => [names.get(code) ?? code, value instanceof Uint8Array ? [...value] : value]);
    emit("appmessage", { payload: Object.fromEntries(entries) });
  };

  const pebble = {
    addEventListener,
    removeEventListener,
    on: addEventListener,
    off: removeEventListener,
    sendAppMessage(message: Dictionary, success?: (sent: Sent) => void, failure?: (sent: Sent) => void): number {
      const data = { transactionId: ++transactionId };
      void link.toWatch(pack(message)).then((taken) => {
        if (taken) success?.({ data });
        else failure?.({ data, error: { message: "the watch did not take the message" } });
      });
      return data.transactionId;
    },
    getActiveWatchInfo: () => ({
      platform: device.platform,
      model: "preview",
      language: "en_US",
      firmware: { major: 4, minor: 9, patch: 0, suffix: "" },
    }),
    getAccountToken: () => "0".repeat(32),
    getWatchToken: () => "0".repeat(32),
    showSimpleNotificationOnPebble: (title: string, body: string) => console.log(`[phone] notification: ${title}: ${body}`),
    openURL: (url: string) => void window.open(url, "_blank", "noopener"),
  };
  return { pebble, emit };
}

/** The preview's own `@moddable/pebbleproxy`: the requests themselves skip the messages. */
const proxy = {
  log: false,
  readyReceived(): void {
    link.proxyAnswers();
    proxy.sendAppMessage({ [READY]: 1 });
  },
  appMessageReceived({ payload }: { payload: Dictionary }): boolean {
    if (payload[READY] === undefined) return false;
    proxy.readyReceived();
    return true;
  },
  sendAppMessage: (_message: Dictionary, _success?: () => void, _failure?: () => void): void => {},
};

/** One message at a time, in order. */
function queueMessages(send: (message: Dictionary, success: () => void, failure: () => void) => void): typeof proxy.sendAppMessage {
  let last = Promise.resolve();
  return (message, success, failure) => {
    last = last.then(
      () =>
        new Promise((done) => {
          send(
            message,
            () => (done(), success?.()),
            () => (done(), failure?.()),
          );
        }),
    );
  };
}

/** XMLHttpRequest without the browser's limits on other sites. */
class PhoneRequest extends EventTarget {
  static readonly UNSENT = 0;
  static readonly OPENED = 1;
  static readonly HEADERS_RECEIVED = 2;
  static readonly LOADING = 3;
  static readonly DONE = 4;

  readyState = 0;
  status = 0;
  statusText = "";
  responseURL = "";
  responseType = "";
  timeout = 0;
  withCredentials = false;
  onload: ((event: Event) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onabort: ((event: Event) => void) | null = null;
  ontimeout: ((event: Event) => void) | null = null;
  onloadend: ((event: Event) => void) | null = null;
  onreadystatechange: ((event: Event) => void) | null = null;
  #method = "GET";
  #url = "";
  #headers: [string, string][] = [];
  #received: [string, string][] = [];
  #body = new ArrayBuffer(0);
  #abort: AbortController | undefined;

  open(method: string, url: string): void {
    this.#abort?.abort();
    this.#method = method.toUpperCase();
    this.#url = url;
    this.#headers = [];
    this.#state(1);
  }

  setRequestHeader(name: string, value: string): void {
    this.#headers.push([name, String(value)]);
  }

  overrideMimeType(): void {}

  async send(body?: string | ArrayBuffer | ArrayBufferView | null): Promise<void> {
    const abort = (this.#abort = new AbortController());
    const timer = this.timeout ? setTimeout(() => abort.abort("timeout"), this.timeout) : undefined;
    try {
      const response = await webRequest({ url: this.#url, method: this.#method, headers: this.#headers, body, signal: abort.signal });
      this.#body = await response.body;
      if (abort.signal.aborted) throw abort.signal.reason;
      this.status = response.status;
      this.statusText = response.statusText;
      this.responseURL = response.url;
      this.#received = response.headers;
      for (const state of [2, 3, 4]) this.#state(state);
      this.#fire("load");
    } catch {
      this.status = 0;
      this.#state(4);
      this.#fire(!abort.signal.aborted ? "error" : abort.signal.reason === "timeout" ? "timeout" : "abort");
    } finally {
      clearTimeout(timer);
      this.#fire("loadend");
    }
  }

  abort(): void {
    this.#abort?.abort("abort");
  }

  getResponseHeader(name: string): string | null {
    const found = this.#received.filter(([key]) => key.toLowerCase() === name.toLowerCase());
    return found.length ? found.map(([, value]) => value).join(", ") : null;
  }

  getAllResponseHeaders(): string {
    return this.#received.map(([name, value]) => `${name}: ${value}\r\n`).join("");
  }

  get responseText(): string {
    return toText(this.#body);
  }

  get response(): unknown {
    if (this.responseType === "arraybuffer") return this.#body;
    if (this.responseType === "blob") return new Blob([this.#body]);
    if (this.responseType !== "json") return this.responseText;
    try {
      return JSON.parse(this.responseText);
    } catch {
      return null;
    }
  }

  #state(state: number): void {
    this.readyState = state;
    this.#fire("readystatechange");
  }

  #fire(type: "load" | "error" | "abort" | "timeout" | "loadend" | "readystatechange"): void {
    const event = new Event(type);
    this[`on${type}`]?.(event);
    this.dispatchEvent(event);
  }
}

/** `fetch` on the phone, which is an ordinary one. */
async function phoneFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const request = new Request(input, init);
  const body = await request.arrayBuffer();
  const { status, statusText, headers, body: received } = await webRequest({
    url: request.url,
    method: request.method,
    headers: [...request.headers],
    body: body.byteLength ? body : undefined,
    signal: request.signal,
  });
  const empty = [204, 205, 304].includes(status);
  return new Response(empty ? null : await received, { status, statusText, headers });
}

export function startPhone({ code, messageKeys, error }: PhoneCode): void {
  if (error !== undefined) device.emit("problem", `The phone's JavaScript does not run. ${error}`);
  link.explainSilence = () =>
    error !== undefined
      ? `The phone's JavaScript does not run. ${error}`
      : code === undefined
      ? "This app waits for its JavaScript on the phone, and the project has no src/pkjs/index.js. On the watch it waits forever."
      : "This app waits for its JavaScript on the phone, and src/pkjs/index.js never sent a message. " +
        "On the watch it waits forever. Answer the watch's first message, or let @moddable/pebbleproxy do that.";
  if (code === undefined) return;

  const codes = numberKeys(messageKeys);
  const { pebble, emit } = makePebble(codes);
  proxy.sendAppMessage = queueMessages((pebble as { sendAppMessage: Parameters<typeof queueMessages>[0] }).sendAppMessage);
  const modules: Record<string, unknown> = { "@moddable/pebbleproxy": proxy, message_keys: codes };
  const require = (id: string): unknown => {
    if (id in modules) return modules[id];
    throw new Error(`src/pkjs/index.js: cannot find "${id}"`);
  };
  const phoneNavigator = { geolocation: phoneGeolocation, language: navigator.language, userAgent: navigator.userAgent };
  const globals = {
    Pebble: pebble,
    require,
    module: { exports: {} },
    exports: {},
    navigator: phoneNavigator,
    localStorage: phoneStorage,
    XMLHttpRequest: PhoneRequest,
    WebSocket: NativeWebSocket,
    fetch: phoneFetch,
  };

  const run = (): void => {
    // Not a module, because code for the phone is not strict.
    new Function(...Object.keys(globals), `${code}\n//# sourceURL=src/pkjs/index.js`)(...Object.values(globals));
    setTimeout(() => emit("ready"), 0);
  };
  if (link.connected) return run();
  // The phone starts it when it finds the watch.
  let started = false;
  for (const key of ["phoneConnected", "pebblekitConnected"] as const) {
    device.on(key, () => {
      if (started || !link.connected) return;
      started = true;
      run();
    });
  }
}
