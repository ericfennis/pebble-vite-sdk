/** The browser's `embedded:network/http/client`. */
import type { HTTPClientOptions, HTTPRequest, HTTPRequestOptions } from "embedded:network/http/client";
import { device } from "./device.js";
import { bytesOf, joinBytes } from "./engine.js";
import { type Endpoint, link } from "./link.js";
import { webRequest } from "./web-request.js";

/** The size of the watch's messages, unless the app opened larger ones first, and what they need for headers. */
const SIZE = 512;
const HEADERS = 32;

const turn = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

class Exchange implements HTTPRequest {
  readonly options: HTTPRequestOptions;
  readonly headers: [string, string][] = [];
  readonly #sent: Uint8Array[] = [];
  /** Bytes of the body still to come, or true when only the app knows. */
  #sending: number | true = 0;
  #writable = false;
  #wrote: (() => void) | undefined;
  #received: Uint8Array[] = [];
  #receiving = false;

  constructor(options: HTTPRequestOptions) {
    this.options = options;
    const { headers } = options;
    if (headers && typeof headers.entries !== "function") {
      throw new TypeError(
        "headers must be a Map or Headers. The watch only accepts a plain object with fetch and the methods POST and PUT.",
      );
    }
    for (const [key, value] of headers?.entries() ?? []) {
      const name = key.toLowerCase();
      if (name === "content-length") this.#sending = Number.parseInt(String(value), 10) || 0;
      else if (name === "transfer-encoding") this.#sending = String(value).toLowerCase() === "chunked" ? true : 0;
      else this.headers.push([name, String(value)]);
    }
  }

  /** Asks the app for its body, a message at a time. */
  async collectBody(): Promise<Uint8Array<ArrayBuffer> | undefined> {
    while (this.#sending) {
      const wrote = new Promise<void>((done) => (this.#wrote = done));
      this.#writable = true;
      this.options.onWritable?.call(this, this.#sending === true ? link.output - HEADERS : Math.min(link.output - HEADERS, this.#sending));
      await wrote;
      await turn();
    }
    return this.#sent.length ? joinBytes(this.#sent) : undefined;
  }

  write(buffer?: ArrayBuffer | ArrayBufferView): number {
    if (!this.#sending) throw new Error("bad state");
    if (!this.#writable) throw new Error("not writable");
    if (buffer === undefined) {
      if (this.#sending !== true) throw new Error("no buffer");
      this.#sending = 0;
    } else {
      const bytes = bytesOf(buffer);
      if (bytes.byteLength > link.output - HEADERS) throw new Error("would overflow");
      this.#sent.push(bytes.slice());
      if (this.#sending !== true) this.#sending = Math.max(0, this.#sending - bytes.byteLength);
    }
    this.#writable = false;
    this.#wrote?.();
    return 0;
  }

  receive(fragment: Uint8Array): void {
    this.#receiving = true;
    this.#received.push(fragment);
    this.options.onReadable?.call(this, joinBytes(this.#received).byteLength);
  }

  read(count?: number): ArrayBuffer | undefined {
    if (!this.#receiving) throw new Error("bad state");
    if (!this.#received.length) return undefined;
    if (count !== undefined && typeof count !== "number") throw new Error("BYOB unimplemented");
    // Without a count: everything that is there.
    const all = joinBytes(this.#received);
    const taken = all.slice(0, count);
    const rest = all.slice(taken.byteLength);
    this.#received = rest.byteLength ? [rest] : [];
    return taken.buffer;
  }
}

class HTTPClient {
  readonly #options: HTTPClientOptions;
  readonly #endpoint: Endpoint = { takes: () => false, receive() {}, writable() {}, suspend() {} };
  #queue: Exchange[] = [];
  #running = false;
  #closed = false;

  constructor(options: HTTPClientOptions) {
    this.#options = options;
    link.open(this.#endpoint, { input: SIZE, output: SIZE });
  }

  /** Requests go out one at a time, in order. */
  request(options: HTTPRequestOptions): void {
    if (this.#closed) throw new Error("the client is closed");
    this.#queue.push(new Exchange(options));
    if (!this.#running) void this.#run();
  }

  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    this.#queue = [];
    link.close(this.#endpoint);
  }

  async #run(): Promise<void> {
    this.#running = true;
    for (let next = this.#queue.shift(); next; next = this.#queue.shift()) await this.#exchange(next);
    this.#running = false;
  }

  async #exchange(exchange: Exchange): Promise<void> {
    const { host, port, protocol = "https" } = this.#options;
    const { method = "GET", path = "/", headersMask, onHeaders, onDone } = exchange.options;
    const url = `${protocol}://${host}${port ? `:${port}` : ""}/${path.replace(/^\//, "")}`;
    await turn();
    await link.proxyReady();
    if (this.#closed) return;
    const body = await exchange.collectBody();

    let response: Awaited<ReturnType<typeof webRequest>>;
    let content: Uint8Array;
    try {
      response = await webRequest({ url, method, headers: exchange.headers, body });
      content = new Uint8Array(await response.body);
    } catch (error) {
      device.emit(
        "problem",
        `${method} ${url} failed: ${(error as Error).message}. ` +
          "With SDK 4.44 the app hears nothing about a failed request: it waits forever, and so do " +
          "later ones to the same site. Use a timeout of your own.",
      );
      return new Promise(() => {});
    }

    await link.proxyReady();
    if (this.#closed) return;
    const headers = new Map<string, string>();
    for (const [name, value] of response.headers) {
      const key = name.toLowerCase();
      // SDK 4.44 loses the part of a value after a colon, such as the minutes of a date.
      if (!headersMask || headersMask.includes(key)) headers.set(key, value.split(":")[0]!);
    }
    onHeaders?.call(exchange, response.status, headers, response.statusText);
    const fragment = link.input - HEADERS;
    for (let at = 0; at < content.byteLength; at += fragment) {
      await turn();
      await link.proxyReady();
      if (this.#closed) return;
      exchange.receive(content.slice(at, at + fragment));
    }
    await turn();
    if (!this.#closed) onDone?.call(exchange);
  }
}

const Checked: typeof import("embedded:network/http/client").default = HTTPClient;
export default Checked;
