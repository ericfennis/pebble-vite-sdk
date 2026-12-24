/** The browser's `embedded:network/websocket/client`. */
import type { WebSocketClientOptions, WebSocketWriteOptions } from "embedded:network/websocket/client";
import { bytesOf, joinBytes, toBytes, toText } from "./engine.js";
import { type Endpoint, link } from "./link.js";
import { NativeWebSocket } from "./web-request.js";

const FRAGMENT = 512 - 64;

interface Fragment {
  bytes: Uint8Array;
  binary: boolean;
  more: boolean;
}

class WebSocketClient {
  static readonly close = 8;
  readonly #options: WebSocketClientOptions;
  readonly #endpoint: Endpoint = { takes: () => false, receive() {}, writable() {}, suspend() {} };
  #socket: WebSocket | undefined;
  #writable = false;
  #received: Fragment[] = [];
  /** Parts of a message that the app sends with `more`. */
  #partial: { binary: boolean; parts: Uint8Array[] } | undefined;
  #closed = false;

  constructor(options: WebSocketClientOptions) {
    this.#options = options;
    link.open(this.#endpoint);
    void link.proxyReady().then(() => {
      if (!this.#closed) this.#connect();
    });
  }

  read(count?: number): ArrayBuffer | undefined {
    const first = this.#received[0];
    if (!first) return undefined;
    const taken = first.bytes.slice(0, count);
    first.bytes = first.bytes.slice(taken.byteLength);
    if (!first.bytes.byteLength) this.#received.shift();
    if (this.#received.length) setTimeout(() => this.#announce(), 0);
    return taken.buffer as ArrayBuffer;
  }

  write(buffer: ArrayBuffer | ArrayBufferView, { binary = true, more = false, opcode }: WebSocketWriteOptions = {}): number {
    if (!this.#writable || !this.#socket) throw new Error("not writable");
    const bytes = bytesOf(buffer).slice();
    if (bytes.byteLength > FRAGMENT) throw new Error("would overflow");
    if (opcode !== undefined) {
      if (opcode !== WebSocketClient.close) throw new Error("opcode unsupported");
      this.#writable = false;
      // The phone does not pass on the code and the reason.
      this.#socket.close();
      return 0;
    }
    if (this.#partial && this.#partial.binary !== binary) throw new Error("inconsistent binary");
    this.#partial ??= { binary, parts: [] };
    this.#partial.parts.push(bytes);
    if (!more) {
      const message = joinBytes(this.#partial.parts);
      this.#partial = undefined;
      this.#socket.send(binary ? message : toText(message));
    }
    this.#writable = false;
    setTimeout(() => this.#offerWrite(), 5);
    return 0;
  }

  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    this.#received = [];
    link.close(this.#endpoint);
    this.#socket?.close();
  }

  #connect(): void {
    const { host, port, path = "/", secure } = this.#options;
    const socket = new NativeWebSocket(`${secure ? "wss" : "ws"}://${host}${port ? `:${port}` : ""}${path}`);
    this.#socket = socket;
    socket.binaryType = "arraybuffer";
    socket.addEventListener("open", () => this.#offerWrite());
    socket.addEventListener("message", ({ data }: MessageEvent<string | ArrayBuffer>) => {
      if (this.#closed) return;
      const binary = typeof data !== "string";
      const bytes = binary ? new Uint8Array(data) : toBytes(data);
      const waiting = this.#received.length > 0;
      for (let at = 0; at < bytes.byteLength; at += FRAGMENT) {
        this.#received.push({ bytes: bytes.slice(at, at + FRAGMENT), binary, more: at + FRAGMENT < bytes.byteLength });
      }
      if (!waiting && this.#received.length) this.#announce();
    });
    let failed = false;
    socket.addEventListener("error", () => (failed = true));
    socket.addEventListener("close", () => {
      if (this.#closed) return;
      this.close();
      if (failed) {
        this.#options.onError?.call(this as never, new Error("disconnected"));
        return;
      }
      // Without data: the watch does not get the code and the reason.
      this.#options.onControl?.call(this as never, WebSocketClient.close, new ArrayBuffer(0));
      this.#options.onClose?.call(this as never);
    });
  }

  #offerWrite(): void {
    if (this.#closed || this.#socket?.readyState !== NativeWebSocket.OPEN) return;
    this.#writable = true;
    this.#options.onWritable?.call(this as never, FRAGMENT);
  }

  #announce(): void {
    const first = this.#received[0];
    if (!first) return;
    const { bytes, more, binary } = first;
    this.#options.onReadable?.call(this as never, bytes.byteLength, { more, binary });
  }
}

const Checked: typeof import("embedded:network/websocket/client").default = WebSocketClient;
export default Checked;
