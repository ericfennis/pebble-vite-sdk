/** The browser's `pebble/message`: messages between the watch and the phone. */
import type { MessageOptions, MessageValue } from "pebble/message";
import { type Endpoint, type Packet, link, toWire } from "./link.js";

class Message {
  target?: unknown;
  readonly #keys: Map<string, number> | undefined;
  readonly #endpoint: Endpoint;
  #received: Packet | undefined;
  #closed = false;

  constructor(options: MessageOptions = {}) {
    const { keys, format = "map", input, output, onReadable, onWritable, onSuspend } = options;
    if (format !== "map") throw new RangeError("only map");
    if ("target" in options) this.target = options.target;
    // Numbered as the SDK numbers `messageKeys`, so both lists need the same order.
    this.#keys = Array.isArray(keys) ? new Map(keys.map((key, i) => [key, 10000 + i])) : keys;
    this.#endpoint = {
      takes: (key) => [...(this.#keys?.values() ?? [])].includes(key),
      receive: (packet) => {
        // One that was not read yet is lost.
        this.#received = packet;
        onReadable?.call(this as never, 1);
      },
      writable: () => onWritable?.call(this as never),
      suspend: () => onSuspend?.call(this as never),
    };
    link.open(this.#endpoint, { input, output });
  }

  get format(): "map" {
    return "map";
  }

  /** The largest message to the watch, in bytes. */
  get input(): number {
    return link.input;
  }

  get output(): number {
    return link.output;
  }

  read(): Map<string | number, string | number | ArrayBuffer> {
    this.#assertOpen();
    const packet = this.#received;
    if (!packet) throw new TypeError("there is no message to read");
    this.#received = undefined;
    const names = new Map([...(this.#keys ?? [])].map(([name, code]) => [code, name]));
    return new Map(
      [...packet].map(([code, value]) => [
        names.get(code) ?? code,
        value instanceof Uint8Array ? (value.slice().buffer as ArrayBuffer) : value,
      ]),
    );
  }

  write(message: Map<string | number, MessageValue>): void {
    this.#assertOpen();
    link.write(this.#endpoint, () => {
      const packet: Packet = new Map();
      for (const [key, value] of message) {
        const code = typeof key === "number" ? key : this.#keys?.get(key);
        if (code === undefined) throw new Error(this.#keys ? `unmapped key "${key}"` : "no key map");
        packet.set(code, toWire(value));
      }
      return packet;
    });
  }

  close(): void {
    this.#closed = true;
    link.close(this.#endpoint);
  }

  #assertOpen(): void {
    if (this.#closed) throw new Error("the message is closed");
  }
}

const Checked: typeof import("pebble/message").default = Message;
export default Checked;
