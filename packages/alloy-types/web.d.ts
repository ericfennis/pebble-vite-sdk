/**
 * The web's globals as far as the watch has them. Apart from core.d.ts, because
 * code that also runs in a browser has fuller ones already.
 */

interface AlloyStorage {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  /** A value is at most 2045 bytes, and everything together 8 KB. */
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  clear(): void;
}

declare const localStorage: AlloyStorage;

declare class Headers extends Map<string, string> {}

interface AlloyResponse {
  readonly url: URL;
  readonly status: number;
  readonly statusText: string;
  readonly ok: boolean;
  readonly redirected: boolean;
  readonly headers: Headers;
  readonly bodyUsed: boolean;
  /** These give undefined when the body was read before. */
  arrayBuffer(): Promise<ArrayBuffer>;
  text(): Promise<string>;
  json(): Promise<any>;
}

/**
 * Needs @moddable/pebbleproxy in src/pkjs/index.js. With SDK 4.44 the promise
 * never settles when the phone cannot reach the site.
 */
declare function fetch(url: string | URL, options?: { method?: "GET" | "HEAD" | "DELETE"; headers?: Map<string, string> }): Promise<AlloyResponse>;
declare function fetch(
  url: string | URL,
  options: {
    method: "POST" | "PUT";
    headers?: Map<string, string> | Record<string, string>;
    /** Anything but an ArrayBuffer is sent as text. */
    body: ArrayBuffer | string | URLSearchParams;
  },
): Promise<AlloyResponse>;

declare class URLSearchParams implements Iterable<[string, string]> {
  constructor(init?: string | Record<string, string | number> | Iterable<[string, string]>);
  append(name: string, value: string): void;
  delete(name: string): void;
  get(name: string): string | null;
  getAll(name: string): string[];
  has(name: string): boolean;
  set(name: string, value: string): void;
  sort(): void;
  toString(): string;
  entries(): IterableIterator<[string, string]>;
  keys(): IterableIterator<string>;
  values(): IterableIterator<string>;
  [Symbol.iterator](): IterableIterator<[string, string]>;
}

declare class URL {
  constructor(url: string | URL, base?: string | URL);
  hash: string;
  host: string;
  hostname: string;
  href: string;
  readonly origin: string;
  password: string;
  pathname: string;
  port: string;
  protocol: string;
  search: string;
  readonly searchParams: URLSearchParams;
  username: string;
  toString(): string;
  toJSON(): string;
}

interface AlloyWebSocketEvents {
  open: object;
  message: { readonly data: string | ArrayBuffer };
  /** SDK 4.44 always gives code 0 and no reason. */
  close: { readonly code: number; readonly reason: string; readonly wasClean: boolean };
  error: object;
}

declare class WebSocket {
  constructor(url: string, protocol?: string);
  static readonly CONNECTING: 0;
  static readonly OPEN: 1;
  static readonly CLOSING: 2;
  static readonly CLOSED: 3;
  binaryType: "arraybuffer";
  readonly bufferedAmount: number;
  readonly protocol: string;
  readonly readyState: number;
  readonly url: string;
  onopen?: (event: AlloyWebSocketEvents["open"]) => void;
  onmessage?: (event: AlloyWebSocketEvents["message"]) => void;
  onclose?: (event: AlloyWebSocketEvents["close"]) => void;
  onerror?: (event: AlloyWebSocketEvents["error"]) => void;
  addEventListener<K extends keyof AlloyWebSocketEvents>(type: K, listener: (event: AlloyWebSocketEvents[K]) => void): void;
  removeEventListener<K extends keyof AlloyWebSocketEvents>(type: K, listener: (event: AlloyWebSocketEvents[K]) => void): void;
  send(data: string | ArrayBuffer | ArrayBufferView): void;
  close(): void;
  close(code: number, reason: string): void;
}
