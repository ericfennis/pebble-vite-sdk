import { easings } from "./piu/easing.js";

/** What the watch's JavaScript engine has on top of the language. */
export const toBytes = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text);

export const toText = (bytes: ArrayBufferLike | ArrayBufferView): string => new TextDecoder().decode(bytes as ArrayBuffer);

/** The bytes of a buffer or a view on one, without copying them. */
export function bytesOf(data: unknown): Uint8Array {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  throw new TypeError("no buffer");
}

export function joinBytes(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const joined = new Uint8Array(parts.reduce((size, part) => size + part.byteLength, 0));
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.byteLength;
  }
  return joined;
}

/** A whole number from 0 or `min` up to `max`, without `max` itself. */
function irandom(...limits: number[]): number {
  const [min, max] = limits.length > 1 ? limits.map(Math.trunc) : [0, Math.trunc(limits[0] ?? 2 ** 31 - 1)];
  const value = min! + Math.random() * (max! - min!);
  return max! < min! ? Math.ceil(value) : Math.floor(value);
}

export function extendEngine(): void {
  const add = (target: object, name: string, value: unknown): void => {
    if (!(name in target)) Object.defineProperty(target, name, { value, configurable: true, writable: true });
  };
  add(Math, "idiv", (a: number, b: number) => Math.trunc(a / b));
  add(Math, "irandom", irandom);
  for (const [name, ease] of Object.entries(easings)) add(Math, name, ease);
  add(ArrayBuffer, "fromString", (text: string) => toBytes(String(text)).buffer);
  add(String, "fromArrayBuffer", (buffer: ArrayBuffer) => toText(buffer));
  add(ArrayBuffer.prototype, "concat", function (this: ArrayBuffer, ...parts: (ArrayBuffer | ArrayBufferView)[]) {
    return joinBytes([this, ...parts].map(bytesOf)).buffer;
  });
  add(globalThis, "setImmediate", (callback: () => void) => setTimeout(callback));
  add(globalThis, "clearImmediate", (id: number) => clearTimeout(id));
  add(globalThis, "trace", (...args: unknown[]) => console.log(args.join("").replace(/\n$/, "")));
}
