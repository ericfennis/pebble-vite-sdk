/** The watch's `fetch`, `Headers` and `WebSocket`, which do less than the browser's. */
import HTTPClient from "./http-client.js";
import { bytesOf, joinBytes, toBytes, toText } from "./engine.js";
import { NativeWebSocket } from "./web-request.js";
import WebSocketClient from "./websocket-client.js";

const nativeFetch = globalThis.fetch?.bind(globalThis);

export class WatchHeaders extends Map<string, string> {
  override delete(key: string): boolean {
    return super.delete(String(key).toLowerCase());
  }
  override get(key: string): string | undefined {
    return super.get(String(key).toLowerCase());
  }
  override has(key: string): boolean {
    return super.has(String(key).toLowerCase());
  }
  override set(key: string, value: unknown): this {
    return super.set(String(key).toLowerCase(), String(value));
  }
}

class WatchResponse {
  #body: Promise<ArrayBuffer> | undefined;

  constructor(
    readonly url: URL,
    readonly status: number,
    readonly statusText: string,
    readonly headers: WatchHeaders,
    body: Promise<ArrayBuffer>,
  ) {
    this.#body = body;
  }

  /** The phone follows redirects by itself. */
  readonly redirected = false;

  get ok(): boolean {
    return this.status >= 200 && this.status <= 299;
  }

  get bodyUsed(): boolean {
    return !this.#body;
  }

  /** The second time there is nothing left. */
  async arrayBuffer(): Promise<ArrayBuffer | undefined> {
    const body = this.#body;
    this.#body = undefined;
    return body;
  }

  async text(): Promise<string | undefined> {
    const body = await this.arrayBuffer();
    return body && toText(body);
  }

  async json(): Promise<unknown> {
    const text = await this.text();
    return text === undefined ? undefined : JSON.parse(text);
  }
}

interface FetchOptions {
  method?: string;
  headers?: Map<string, string> | Record<string, string>;
  body?: unknown;
}

const clients = new Map<string, InstanceType<typeof HTTPClient>>();

function clientFor({ origin, protocol, hostname, port }: URL): InstanceType<typeof HTTPClient> {
  let client = clients.get(origin);
  if (!client) {
    client = new HTTPClient({ host: hostname, port: Number(port) || undefined, protocol: protocol.slice(0, -1) as "http" | "https" });
    clients.set(origin, client);
  }
  return client;
}

/** One request at a time per site. */
export function watchFetch(href: string | URL, { method, headers, body }: FetchOptions = {}): Promise<unknown> {
  // Vite's own requests from this page are not the app's.
  if (typeof href === "string" && !URL.canParse(href)) return nativeFetch(href, { method });
  const url = new URL(href);
  if (url.origin === location.origin) return nativeFetch(url, { method });

  return new Promise((resolve, reject) => {
    if (url.protocol !== "http:" && url.protocol !== "https:") return reject(new URIError("only http or https"));
    let content = new Uint8Array(0);
    if (method === "POST" || method === "PUT") {
      if (body === undefined || body === null) return reject(new URIError(`${method} no body`));
      // Like the watch, which turns anything but an ArrayBuffer into text.
      content = new Uint8Array(body instanceof ArrayBuffer ? body : toBytes(String(body)));
      const own = new WatchHeaders();
      for (const [name, value] of headers instanceof Map ? headers : Object.entries(headers ?? {})) own.set(name, value);
      if (!own.has("content-length") && own.get("transfer-encoding")?.toLowerCase() !== "chunked") {
        own.set("content-length", content.byteLength);
      }
      headers = own;
    }
    let offset = 0;
    const received: Uint8Array[] = [];
    let finish!: (body: ArrayBuffer) => void;
    const whole = new Promise<ArrayBuffer>((done) => (finish = done));
    const { pathname, search } = url;
    // The watch never settles the promise for headers it cannot read, so this throws where the preview shows it.
    clientFor(url).request({
      method,
      headers: headers as Map<string, string>,
      path: pathname + search,
      onWritable(count) {
        const part = content.subarray(offset, offset + count);
        offset += part.byteLength;
        if (part.byteLength) this.write(part);
        else this.write();
      },
      onHeaders(status, answer, statusText) {
        resolve(new WatchResponse(url, status, statusText, new WatchHeaders(answer), whole));
      },
      onReadable(count) {
        received.push(new Uint8Array(this.read(count)!));
      },
      onDone: () => finish(joinBytes(received).buffer),
    });
  });
}

type SocketEvent = { data?: string | ArrayBuffer; code?: number; reason?: string; wasClean?: boolean };
type SocketListener = (event: SocketEvent) => void;
type SocketEventName = "open" | "message" | "close" | "error";

class AppWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  readonly url: string;
  readonly protocol: string;
  readonly extensions = "";
  readyState = 0;
  onopen: SocketListener | undefined;
  onmessage: SocketListener | undefined;
  onclose: SocketListener | undefined;
  onerror: SocketListener | undefined;
  readonly #client: InstanceType<typeof WebSocketClient>;
  readonly #listeners: Record<SocketEventName, SocketListener[]> = { open: [], message: [], close: [], error: [] };
  #queue: { bytes: Uint8Array; binary?: boolean; opcode?: number }[] = [];
  /** How much can be written right now. */
  #room = 0;
  #parts: Uint8Array[] = [];

  constructor(href: string, protocol = "") {
    const { protocol: scheme, hostname, port, pathname, search } = new URL(href);
    if (scheme !== "ws:" && scheme !== "wss:") throw new URIError("only ws or wss");
    this.url = href;
    this.protocol = protocol;
    const socket = this;
    this.#client = new WebSocketClient({
      host: hostname,
      port: Number(port) || undefined,
      path: pathname + search,
      protocol,
      secure: scheme === "wss:",
      onWritable(count) {
        socket.#room = count;
        if (socket.readyState === 0) {
          socket.readyState = 1;
          socket.#emit("open", {});
        }
        socket.#flush();
      },
      onReadable(count, { binary, more }) {
        socket.#parts.push(new Uint8Array(this.read(count)!));
        if (more) return;
        const message = joinBytes(socket.#parts).buffer;
        socket.#parts = [];
        socket.#emit("message", { data: binary ? message : toText(message) });
      },
      onControl() {
        socket.readyState = 3;
        // SDK 4.44 always reports 0, whatever the server sent.
        socket.#emit("close", { code: 0, reason: "", wasClean: true });
      },
      onError() {
        socket.readyState = 3;
        socket.#emit("error", {});
      },
    });
  }

  get binaryType(): "arraybuffer" {
    return "arraybuffer";
  }

  set binaryType(type: string) {
    if (type !== "arraybuffer") throw new Error(`unsupported binaryType: ${type}`);
  }

  get bufferedAmount(): number {
    return this.#queue.reduce((sum, { bytes }) => sum + bytes.byteLength, 0);
  }

  addEventListener(type: SocketEventName, listener: SocketListener): void {
    this.#listenersFor(type).push(listener);
  }

  removeEventListener(type: SocketEventName, listener: SocketListener): void {
    const listeners = this.#listenersFor(type);
    const index = listeners.indexOf(listener);
    if (index >= 0) listeners.splice(index, 1);
  }

  send(data: string | ArrayBuffer | ArrayBufferView): void {
    if (this.readyState === 0) throw new Error("InvalidStateError");
    if (this.readyState !== 1) return;
    const binary = typeof data !== "string";
    this.#queue.push({ bytes: binary ? bytesOf(data).slice() : toBytes(data), binary });
    this.#flush();
  }

  close(code?: number, reason?: string): void {
    if (code !== undefined) {
      if (code !== 1000 && (code < 3000 || code > 4999)) throw new Error(`invalid code: ${code}`);
      if (reason === undefined) throw new Error("code but no reason");
      if (toBytes(reason).byteLength > 123) throw new Error("too long reason");
    }
    if (this.readyState !== 1) return;
    this.readyState = 2;
    this.#queue.push({ bytes: new Uint8Array(0), opcode: WebSocketClient.close });
    this.#flush();
  }

  #flush(): void {
    const next = this.#queue[0];
    if (!next || !this.#room) return;
    const { binary, opcode } = next;
    const part = next.bytes.subarray(0, this.#room);
    const more = part.byteLength < next.bytes.byteLength;
    if (more) next.bytes = next.bytes.subarray(part.byteLength);
    else this.#queue.shift();
    this.#room = 0;
    this.#client.write(part, opcode === undefined ? { binary, more } : { opcode });
  }

  #listenersFor(type: SocketEventName): SocketListener[] {
    if (!Object.hasOwn(this.#listeners, type)) throw new Error("no such event");
    return this.#listeners[type];
  }

  #emit(type: SocketEventName, event: SocketEvent): void {
    this[`on${type}`]?.(event);
    for (const listener of [...this.#listeners[type]]) listener.call(null as never, event);
  }
}

/** The app's WebSocket. Vite's connection from this page stays the browser's. */
export const WatchWebSocket = new Proxy(AppWebSocket, {
  construct(target, args: [string, (string | string[])?]) {
    if (String(args[1] ?? "").startsWith("vite-")) return new NativeWebSocket(...args);
    return new target(args[0], args[1] as string | undefined);
  },
});
