/** The connection between the app on the watch and its JavaScript on the phone. */
import { bytesOf, toBytes } from "./engine.js";
import { device } from "./device.js";

/** Greets the other side. The watch sends nothing until the phone answered it, or sent anything else. */
export const READY = 15025;
/** What PebbleOS allows for one message, in bytes. */
const LARGEST = 8200;
/** Roughly what a message takes, in milliseconds. */
const DELAY = 5;
/** An app that waits this long for its phone side needs to hear why. */
const PATIENCE = 4000;

/** What fits in a message. The phone sees bytes as an array of numbers. */
export type Wire = string | number | Uint8Array;
export type Packet = Map<number, Wire>;

/** An open `Message` on the watch. */
export interface Endpoint {
  /** Whether a message with this key is for it. */
  takes(key: number): boolean;
  receive(packet: Packet): void;
  writable(): void;
  suspend(): void;
}

interface Opened {
  endpoint: Endpoint;
  writable: boolean;
}

const valueSize = (value: Wire): number => {
  if (typeof value === "string") return toBytes(value).byteLength + 1;
  if (typeof value !== "number") return value.byteLength;
  return value >= -128 && value <= 127 ? 1 : value >= -32768 && value <= 32767 ? 2 : 4;
};

const packetSize = (packet: Packet): number => [...packet.values()].reduce<number>((size, value) => size + 7 + valueSize(value), 1);

/** Turns a value from the app into one that fits in a message. */
export function toWire(value: unknown): Wire {
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return Number(value);
  // The watch keeps whole numbers of 32 bits.
  if (typeof value === "number") return value >= 2 ** 31 ? value >>> 0 : value | 0;
  if (value && typeof value === "object") return bytesOf(value).slice();
  throw new Error("unexpected value");
}

export class Link {
  /** Largest message to and from the watch. The first `Message` decides. */
  input = LARGEST;
  output = LARGEST;
  /** Takes messages from the watch, once the phone's JavaScript runs. */
  onPacket: ((packet: Packet) => void) | undefined;
  /** Says why the phone side is silent. */
  explainSilence = (): string => "The phone's JavaScript did not answer.";
  /** Resolves when the app first uses the connection. */
  readonly used: Promise<void>;
  #use!: () => void;
  /** Newest first, the order in which the watch asks them. */
  #opened: Opened[] = [];
  #writable = false;
  #sending = false;
  #phoneReady = false;
  #proxyReady = false;
  #stuck = false;
  #patience: ReturnType<typeof setTimeout> | undefined;
  #waiting: (() => void)[] = [];

  constructor() {
    this.used = new Promise((done) => (this.#use = done));
    for (const key of ["phoneConnected", "pebblekitConnected"] as const) device.on(key, () => this.#connectionChanged());
  }

  get connected(): boolean {
    return device.state.phoneConnected && device.state.pebblekitConnected;
  }

  open(endpoint: Endpoint, sizes: { input?: number; output?: number } = {}): void {
    if (!this.#opened.length) {
      this.input = Math.min(LARGEST, sizes.input ?? LARGEST);
      this.output = Math.min(LARGEST, sizes.output ?? LARGEST);
      this.#writable = this.connected;
    }
    const opened = { endpoint, writable: false };
    this.#opened.unshift(opened);
    this.#use();
    if (!this.#phoneReady) {
      this.#toPhone(new Map([[READY, 1]]));
      this.#patience ??= setTimeout(() => {
        if (!this.#phoneReady && this.connected) device.emit("problem", this.explainSilence());
      }, PATIENCE);
    } else if (this.#writable) {
      opened.writable = true;
      setTimeout(() => {
        if (opened.writable && this.#opened.includes(opened)) endpoint.writable();
      }, 1);
    }
  }

  close(endpoint: Endpoint): void {
    this.#opened = this.#opened.filter((opened) => opened.endpoint !== endpoint);
  }

  /** `pack` makes the message. When it throws, nothing can be sent anymore. */
  write(endpoint: Endpoint, pack: () => Packet): void {
    const writer = this.#opened.find((opened) => opened.endpoint === endpoint);
    if (!writer) throw new Error("the message is closed");
    if (!writer.writable || !this.#writable) throw new Error("not writable");
    if (this.#stuck) throw new Error("output_begin failed (an earlier message failed halfway, which blocks all later ones)");
    let packet: Packet;
    try {
      packet = pack();
      if (packetSize(packet) > this.output) throw new Error("overflow");
    } catch (error) {
      // The watch had started the message, and never finishes it.
      this.#stuck = true;
      device.emit(
        "problem",
        `A message could not be made: ${(error as Error).message}. ` +
          "With SDK 4.44 the app can send nothing after that, and requests crash it.",
      );
      throw error;
    }
    this.#writable = writer.writable = false;
    this.#toPhone(packet);
    this.#suspendOthers(writer);
  }

  /** From the phone. False when the watch did not take the message. */
  async toWatch(packet: Packet): Promise<boolean> {
    await new Promise((done) => setTimeout(done, DELAY));
    if (!this.connected || !this.#opened.length || packetSize(packet) > this.input) return false;
    if (!this.#phoneReady) {
      this.#phoneReady = true;
      setTimeout(() => this.#activate(), 1);
      this.#wake();
    }
    if (packet.has(READY)) return true;
    const receiver = this.#opened.find(({ endpoint }) => [...packet.keys()].some((key) => endpoint.takes(key)));
    if (receiver) setTimeout(() => this.#opened.includes(receiver) && receiver.endpoint.receive(packet), 1);
    return true;
  }

  /** The phone side runs the proxy that `fetch`, WebSocket and location need. */
  proxyAnswers(): void {
    this.#proxyReady = true;
    this.#wake();
  }

  /** Resolves when a request can go out, which can be never. */
  async proxyReady(): Promise<void> {
    if (!this.#proxyReady) {
      setTimeout(() => {
        if (this.#phoneReady && !this.#proxyReady) {
          device.emit(
            "problem",
            "fetch, WebSocket and location need @moddable/pebbleproxy on the phone, and src/pkjs/index.js does not use it. " +
              "On the watch these requests wait forever.",
          );
        }
      }, PATIENCE);
    }
    while (!this.connected || !this.#phoneReady || !this.#proxyReady || this.#stuck) {
      await new Promise<void>((done) => this.#waiting.push(done));
    }
  }

  #wake(): void {
    for (const done of this.#waiting.splice(0)) done();
  }

  #toPhone(packet: Packet): void {
    this.#sending = true;
    setTimeout(() => {
      this.#sending = false;
      if (this.connected) this.onPacket?.(packet);
      if (this.#phoneReady) this.#activate();
    }, DELAY);
  }

  #connectionChanged(): void {
    if (this.connected) {
      if (this.#phoneReady) this.#activate();
      this.#wake();
      return;
    }
    this.#writable = false;
    this.#suspendOthers();
  }

  /** The next message can go out: offer that to each endpoint, until one writes. */
  #activate(): void {
    if (!this.connected || this.#sending) return;
    this.#writable = true;
    for (const opened of [...this.#opened]) {
      if (opened.writable || !this.#opened.includes(opened)) continue;
      opened.writable = true;
      opened.endpoint.writable();
      if (this.#writable) continue;
      this.#suspendOthers(opened);
      break;
    }
  }

  #suspendOthers(writer?: Opened): void {
    for (const opened of [...this.#opened]) {
      if (opened === writer || !opened.writable) continue;
      opened.writable = false;
      opened.endpoint.suspend();
    }
  }
}

export const link = new Link();
