/** The watch's key-value stores, files and `localStorage`, kept in the browser between runs. */
import { bytesOf, toBytes, toText } from "./engine.js";

const native = (): Storage => nativeStorage;
let nativeStorage: Storage;
let app = "";

/** Before the app's own `localStorage` takes the place of the browser's. */
export function openStorage(uuid: string, storage: Storage): void {
  app = uuid;
  nativeStorage = storage;
}

const prefix = (): string => `alloy:${app}:`;

/** Forgets everything the app and its phone side stored. */
export function clearStorage(): void {
  for (const key of Object.keys(native())) {
    if (key.startsWith(prefix())) native().removeItem(key);
  }
}

/** What the preview itself remembers for the app. */
export function readRecord<T>(name: string): T | undefined {
  const text = native().getItem(prefix() + name);
  return text === null ? undefined : (JSON.parse(text) as T);
}

export function writeRecord(name: string, value: unknown): void {
  native().setItem(prefix() + name, JSON.stringify(value));
}

const encode = (bytes: Uint8Array): string => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
const decode = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

// ------------------------------------------------------------- key-value

type Format = "buffer" | "string";
/** The format, and the value in base64. */
type Entry = [format: Format, value: string];

/** Limits of PebbleOS, in bytes. */
const MAX_NAME = 63;
const MAX_VALUE = 2045;
const MAX_STORE = 8192;
const RECORD_HEADER = 8;

function shortText(value: unknown): string {
  const text = String(value);
  if (toBytes(text).byteLength > MAX_NAME) throw new RangeError(`"${text}" is longer than ${MAX_NAME} bytes`);
  return text;
}

function checkFormat(format: unknown): Format {
  if (format !== "buffer" && format !== "string") throw new RangeError("unsupported");
  return format;
}

export interface KeyValueOptions {
  path: string;
  format?: string;
  mode?: string;
}

export class KeyValueStore {
  static readonly #open = new Set<string>();
  readonly #name: string;
  readonly #readOnly: boolean;
  #format: Format;
  #closed = false;

  constructor({ path, format = "buffer", mode = "r+" }: KeyValueOptions) {
    if (mode !== "r" && mode !== "r+") throw new Error("invalid mode");
    this.#name = `${prefix()}key-value:${shortText(path)}`;
    this.#readOnly = mode === "r";
    this.#format = checkFormat(format);
    if (KeyValueStore.#open.has(this.#name)) {
      throw new Error(`the store "${path}" is already open; on the watch, opening it twice crashes the app`);
    }
    KeyValueStore.#open.add(this.#name);
  }

  get format(): Format {
    return this.#format;
  }

  set format(format: string) {
    this.#format = checkFormat(format);
  }

  read(key: string): string | ArrayBuffer | undefined {
    const entry = this.#entries().get(shortText(key));
    if (!entry) return undefined;
    if (entry[0] !== this.#format) throw new TypeError("mismatch");
    const bytes = decode(entry[1]);
    return this.#format === "string" ? toText(bytes) : bytes.buffer;
  }

  write(key: string, value: unknown): void {
    const name = shortText(key);
    const bytes = this.#format === "string" ? toBytes(String(value)) : bytesOf(value);
    if (bytes.byteLength > MAX_VALUE) {
      throw new Error(`key-value error: a value can be ${MAX_VALUE} bytes at most, this one is ${bytes.byteLength}`);
    }
    this.#change((entries) => {
      // Last in the file, as the watch adds a new record for each change.
      entries.delete(name);
      entries.set(name, [this.#format, encode(bytes)]);
      const used = [...entries].reduce(
        (size, [key, [, data]]) => size + RECORD_HEADER + toBytes(key).byteLength + 1 + decode(data).byteLength,
        0,
      );
      if (used > MAX_STORE) throw new Error(`key-value error: the store is full (${MAX_STORE} bytes)`);
    });
  }

  delete(key: string): void {
    const name = shortText(key);
    this.#change((entries) => entries.delete(name));
  }

  /** The keys, newest first. */
  [Symbol.iterator](): IterableIterator<string> {
    return [...this.#entries().keys()].reverse().values();
  }

  close(): void {
    if (!this.#closed) KeyValueStore.#open.delete(this.#name);
    this.#closed = true;
  }

  #entries(): Map<string, Entry> {
    if (this.#closed) throw new Error("the store is closed");
    return new Map(JSON.parse(native().getItem(this.#name) ?? "[]") as [string, Entry][]);
  }

  #change(change: (entries: Map<string, Entry>) => void): void {
    const entries = this.#entries();
    if (this.#readOnly) throw new Error("read-only");
    change(entries);
    native().setItem(this.#name, JSON.stringify([...entries]));
  }
}

export const keyValue = {
  open(options: KeyValueOptions): KeyValueStore {
    if (options.path === undefined) throw new Error("path required");
    return new KeyValueStore({ ...options, path: `${app}-${options.path}` });
  },
};

/** The watch's `localStorage`: methods only, without `localStorage.name`. */
export class WatchStorage {
  readonly #store = new KeyValueStore({ path: `local-${app}`, format: "string" });

  get length(): number {
    return [...this.#store].length;
  }

  key(index: number): string | null {
    return [...this.#store][Math.trunc(index)] ?? null;
  }

  getItem(key: string): string | null {
    return (this.#store.read(key) as string | undefined) ?? null;
  }

  setItem(key: string, value: string): void {
    this.#store.write(key, value);
  }

  removeItem(key: string): void {
    this.#store.delete(key);
  }

  clear(): void {
    for (const key of this.#store) this.#store.delete(key);
  }
}

// ----------------------------------------------------------------- files

const failed = (code: number, why: string): Error => new Error(`operation failed ${code} (${why})`);

const fileKey = (path: string): string => `${prefix()}file:${path}`;
const openFiles = new Set<string>();

function checkPath(path: unknown): string {
  const text = String(path);
  const parts = text.split("/");
  // A slash at the end is fine, one at the start or two in a row are not.
  if (parts.some((part, i) => part === "." || part === ".." || (!part && i < parts.length - 1))) {
    throw new Error("bad path");
  }
  return text;
}

function filePaths(): string[] {
  const start = fileKey("");
  return Object.keys(native())
    .filter((key) => key.startsWith(start))
    .map((key) => key.slice(start.length));
}

const isDirectory = (path: string): boolean => filePaths().some((name) => name.startsWith(`${path}/`));

class Status {
  constructor(
    readonly mode: number,
    readonly size?: number,
  ) {}
  isFile(): boolean {
    return (this.mode & 1) !== 0;
  }
  isDirectory(): boolean {
    return (this.mode & 2) !== 0;
  }
  isSymbolicLink(): boolean {
    return false;
  }
}

/** A file has a fixed size. Its memory can turn ones into zeros, but not back. */
class WatchFile {
  readonly #path: string;
  readonly #bytes: Uint8Array;
  readonly #overwriting: boolean;
  #open = true;

  constructor(path: string, bytes: Uint8Array, overwriting = false) {
    this.#overwriting = overwriting;
    this.#path = path;
    this.#bytes = bytes;
    openFiles.add(path);
  }

  read(target: number | ArrayBuffer | ArrayBufferView, position = 0): ArrayBuffer | number {
    this.#check();
    if (typeof target === "number") return this.#part(position, target).slice().buffer as ArrayBuffer;
    const into = bytesOf(target);
    into.set(this.#part(position, into.byteLength));
    return into.byteLength;
  }

  write(data: ArrayBuffer | ArrayBufferView, position = 0): void {
    this.#check();
    const bytes = bytesOf(data);
    // The watch reads first, to see whether the write can succeed.
    const before = this.#part(position, bytes.byteLength);
    if (bytes.some((byte, i) => byte !== (byte & before[i]!))) {
      throw new Error("NOR write would fail: this part of the file was written before; delete the file to start over");
    }
    this.#bytes.set(bytes, position);
    native().setItem(fileKey(this.#path), encode(this.#bytes));
  }

  status(): Status {
    this.#check();
    return new Status(1, this.#bytes.byteLength);
  }

  flush(): void {}

  setSize(): never {
    throw new Error("unsupported by PebbleOS");
  }

  close(): void {
    if (this.#open) openFiles.delete(this.#path);
    this.#open = false;
  }

  #part(position: number, length: number): Uint8Array {
    if (this.#overwriting) {
      throw failed(-4, 'SDK 4.44 cannot read or write a file opened with "overwrite"; delete it and open it with "w+"');
    }
    const { byteLength } = this.#bytes;
    if (position < 0 || position + length > byteLength) throw failed(-8, `the file is only ${byteLength} bytes`);
    return this.#bytes.subarray(position, position + length);
  }

  #check(): void {
    if (!this.#open) throw new Error("the file is closed");
  }
}

export interface OpenFileOptions {
  path: string;
  /** Default "r". */
  mode?: string;
  size?: number;
}

/** The path of a directory goes in front of names as it is, so it needs a slash at the end. */
export class Directory {
  readonly #root: string;

  constructor(root = "") {
    this.#root = root;
  }

  openFile({ path, mode = "r", size = 0 }: OpenFileOptions): WatchFile {
    if (!["r", "r+", "w+", "overwrite"].includes(mode)) throw new Error("invalid mode");
    if (size < 0) throw new Error("invalid size");
    const full = this.#root + checkPath(path);
    if (!full || full.endsWith("/")) throw new Error("not a file");
    if (openFiles.has(full)) throw failed(-11, `"${full}" is already open`);

    const saved = native().getItem(fileKey(full));
    // A file that exists keeps its size and contents, also with "w+".
    if (saved !== null && mode !== "overwrite") return new WatchFile(full, decode(saved));
    if (mode === "r") throw failed(-9, `there is no file "${full}"`);
    if (!size) throw failed(-4, "a new file needs a size");
    const bytes = new Uint8Array(size).fill(0xff);
    native().setItem(fileKey(full), encode(bytes));
    return new WatchFile(full, bytes, mode === "overwrite");
  }

  openDirectory({ path }: { path: string }): Directory {
    const full = this.#root + checkPath(path);
    if (native().getItem(fileKey(full)) !== null) throw new Error("not a directory");
    return new Directory(full);
  }

  /** Always succeeds: a directory only exists while it holds a file. */
  createDirectory(path: string): boolean {
    const full = this.#root + checkPath(path);
    if (native().getItem(fileKey(full)) !== null) throw new Error("file exists");
    return !isDirectory(full);
  }

  /** False when there is no such file. */
  delete(path: string): boolean {
    const full = this.#root + checkPath(path);
    if (openFiles.has(full)) throw failed(-11, `"${full}" is open`);
    if (native().getItem(fileKey(full)) === null) {
      if (isDirectory(full)) throw new Error("non-empty directory");
      return false;
    }
    native().removeItem(fileKey(full));
    return true;
  }

  status(path: string): Status {
    if (path === undefined) throw new Error("path required");
    const full = this.#root + checkPath(path);
    if (!path) return new Status(2);
    const saved = native().getItem(fileKey(full));
    if (saved !== null) return new Status(1, openFiles.has(full) ? undefined : decode(saved).byteLength);
    return new Status(isDirectory(full) ? 2 : 0);
  }

  /** The names in a directory, without those in its own directories. */
  scan(path = ""): IterableIterator<string> {
    const full = this.#root + checkPath(path);
    const inside = filePaths().filter((name) => name.startsWith(full));
    return new Set(inside.map((name) => name.slice(full.length).split("/")[0]!)).values();
  }

  [Symbol.iterator](): IterableIterator<string> {
    return this.scan();
  }

  move(): never {
    throw new Error("unsupported by PebbleOS");
  }

  close(): void {}
}

export const files = new Directory();
export default files;

/** The phone side's `localStorage`, apart from the watch's. */
export const phoneStorage: Storage = new Proxy({} as Storage, {
  get(_target, name) {
    const start = `${prefix()}phone:`;
    const keys = (): string[] => Object.keys(native()).filter((key) => key.startsWith(start));
    const methods: Record<string, unknown> = {
      getItem: (key: string) => native().getItem(start + key),
      setItem: (key: string, value: string) => native().setItem(start + key, value),
      removeItem: (key: string) => native().removeItem(start + key),
      clear: () => keys().forEach((key) => native().removeItem(key)),
      key: (index: number) => keys()[index]?.slice(start.length) ?? null,
      length: keys().length,
    };
    if (typeof name === "symbol") return undefined;
    return Object.hasOwn(methods, name) ? methods[name] : (native().getItem(start + name) ?? undefined);
  },
  set(_target, name, value) {
    native().setItem(`${prefix()}phone:${String(name)}`, String(value));
    return true;
  },
  deleteProperty(_target, name) {
    native().removeItem(`${prefix()}phone:${String(name)}`);
    return true;
  },
});
