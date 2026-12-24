import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { WatchStorage, clearStorage, files, keyValue, openStorage, phoneStorage } from "../dist/storage.js";

/** The browser's localStorage, whose keys are also properties. */
class BrowserStorage {
  getItem(key) {
    return Object.hasOwn(this, key) ? this[key] : null;
  }
  setItem(key, value) {
    this[key] = String(value);
  }
  removeItem(key) {
    delete this[key];
  }
}

const bytes = (...values) => Uint8Array.from(values).buffer;
let browser;

beforeEach(() => {
  browser = new BrowserStorage();
  openStorage("app", browser);
});

test("key-value stores keep text or bytes", () => {
  const text = keyValue.open({ path: "text", format: "string" });
  text.write("a", 1);
  text.write("b", "é");
  assert.equal(text.read("a"), "1");
  assert.equal(text.read("none"), undefined);
  assert.deepEqual([...text], ["b", "a"]);
  text.format = "buffer";
  assert.throws(() => text.read("a"), TypeError);
  text.delete("a");
  assert.deepEqual([...text], ["b"]);
  assert.throws(() => keyValue.open({ path: "text" }), /already open/);
  text.close();

  const again = keyValue.open({ path: "text", format: "string", mode: "r" });
  assert.equal(again.read("b"), "é");
  assert.throws(() => again.write("c", "1"), /read-only/);
  again.close();
  assert.throws(() => again.read("b"), /closed/);
});

test("key-value stores have the watch's limits", () => {
  const store = keyValue.open({ path: "limits" });
  assert.throws(() => store.write("k".repeat(64), bytes(1)), RangeError);
  assert.throws(() => store.write("k", new ArrayBuffer(2046)), /2045/);
  for (const key of ["1", "2", "3"]) store.write(key, new ArrayBuffer(2045));
  assert.throws(() => store.write("4", new ArrayBuffer(2045)), /full/);
  assert.equal(store.read("4"), undefined);
  store.close();
  assert.throws(() => keyValue.open({ path: "x".repeat(70) }), RangeError);
});

test("the watch and the phone have their own localStorage, per app", () => {
  browser.setItem("alloy:other:phone:x", "stays");
  const storage = new WatchStorage();
  storage.setItem("name", "watch");
  phoneStorage.setItem("name", "phone");
  phoneStorage.other = 5;
  assert.equal(storage.getItem("name"), "watch");
  assert.equal(storage.getItem("other"), null);
  assert.equal(phoneStorage.getItem("name"), "phone");
  assert.equal(phoneStorage.other, "5");
  assert.equal(phoneStorage.length, 2);
  assert.equal(storage.key(0), "name");
  clearStorage();
  assert.equal(storage.length, 0);
  assert.deepEqual(Object.keys(browser), ["alloy:other:phone:x"]);
});

test("files have a fixed size and parts that can be written once", () => {
  assert.throws(() => files.openFile({ path: "a/log" }), /operation failed -9/);
  assert.throws(() => files.openFile({ path: "a/log", mode: "w" }), /invalid mode/);
  assert.throws(() => files.openFile({ path: "a/log", mode: "w+" }), /operation failed -4/);
  const file = files.openFile({ path: "a/log", mode: "w+", size: 4 });
  assert.throws(() => files.openFile({ path: "a/log" }), /operation failed -11/);
  file.write(bytes(1, 2), 1);
  assert.deepEqual([...new Uint8Array(file.read(4, 0))], [255, 1, 2, 255]);
  assert.throws(() => file.read(5, 0), /operation failed -8/);
  assert.throws(() => file.write(bytes(3), 1), /NOR/);
  assert.throws(() => file.write(bytes(3, 3), 3), /operation failed -8/);
  assert.throws(() => files.delete("a/log"), /operation failed -11/);
  file.close();

  const again = files.openFile({ path: "a/log", mode: "w+", size: 99 });
  assert.equal(again.status().size, 4);
  const into = new Uint8Array(2);
  assert.equal(again.read(into, 1), 2);
  assert.deepEqual([...into], [1, 2]);
  again.close();
  const replaced = files.openFile({ path: "a/log", mode: "overwrite", size: 2 });
  assert.throws(() => replaced.write(bytes(1), 0), /operation failed -4/);
  replaced.close();
});

test("directories exist while they hold a file", () => {
  assert.equal(files.status("a").isDirectory(), false);
  files.openFile({ path: "a/b/one", mode: "w+", size: 1 }).close();
  files.openFile({ path: "a/two", mode: "w+", size: 1 }).close();
  assert.equal(files.status("a").isDirectory(), true);
  const directory = files.openDirectory({ path: "a/" });
  assert.deepEqual([...files.openDirectory({ path: "a" })], [""], "a path without a slash finds no names");
  assert.deepEqual([...directory].sort(), ["b", "two"]);
  assert.throws(() => files.delete("a"), /non-empty/);
  assert.equal(directory.delete("b/one"), true);
  assert.equal(directory.delete("b/one"), false);
  assert.throws(() => files.openFile({ path: "../x" }), /bad path/);
});
