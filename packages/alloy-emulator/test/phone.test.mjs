import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

/** Plays the dev server: tells what was asked, and answers with it. */
const relay = createServer(async (req, res) => {
  const { url, method, headers } = JSON.parse(decodeURIComponent(req.headers["x-alloy-request"]));
  let body = "";
  for await (const part of req) body += part;
  if (url.endsWith("/fail")) {
    res.statusCode = 502;
    return res.end("no such site");
  }
  const answer = { url, status: 200, statusText: "OK", headers: [["content-type", "text/plain"], ["date", "12:34"]] };
  res.setHeader("x-alloy-response", encodeURIComponent(JSON.stringify(answer)));
  res.end(url.endsWith("/long") ? "x".repeat(1000) : JSON.stringify({ url, method, headers, body }));
});
await new Promise((done) => relay.listen(0, "127.0.0.1", done));
after(() => relay.close());

// The preview page's own address.
globalThis.location = { origin: "http://preview" };
const { device } = await import("../dist/device.js");
const { default: HTTPClient } = await import("../dist/http-client.js");
const { default: Location } = await import("../dist/location.js");
const { default: Message } = await import("../dist/message.js");
const { numberKeys, startPhone } = await import("../dist/phone.js");
const { openStorage } = await import("../dist/storage.js");
const { useRelay } = await import("../dist/web-request.js");
const { watchFetch } = await import("../dist/web.js");
useRelay(`http://127.0.0.1:${relay.address().port}/`);
openStorage("app", {});

const problems = [];
device.on("problem", (problem) => problems.push(problem));

test("numbers the message keys as the SDK does", () => {
  assert.deepEqual(numberKeys(["A", "B[3]", "C"]), { A: 10000, B: 10001, C: 10004 });
  assert.deepEqual(numberKeys({ A: 7 }), { A: 7 });
});

test("nothing can be sent before the phone answers", async () => {
  let writable = false;
  const message = new Message({ keys: ["PING"], onWritable: () => (writable = true) });
  await sleep(30);
  assert.equal(writable, false);
  assert.throws(() => message.write(new Map([["PING", 1]])), /not writable/);
  message.close();
});

test("messages go both ways, and the last unread one stays", async () => {
  // In one test, because a page starts one phone side.
  startPhone({
    messageKeys: ["PING", "TEXT", "BYTES"],
    code: `
      const proxy = require("@moddable/pebbleproxy");
      Pebble.addEventListener("ready", proxy.readyReceived);
      Pebble.addEventListener("appmessage", (e) => {
        if (proxy.appMessageReceived(e)) return;
        const { PING, BYTES } = e.payload;
        Pebble.sendAppMessage({ PING: PING + 1, BYTES: BYTES.reverse() });
        Pebble.sendAppMessage({ TEXT: "second " + require("message_keys").TEXT });
      });
    `,
  });
  const received = [];
  await new Promise((done) => {
    const message = new Message({
      keys: ["PING", "TEXT", "BYTES"],
      onReadable() {
        received.push(this.read());
        if (received.length < 2) return;
        // The next one to open decides the size of messages.
        this.close();
        done();
      },
      onWritable() {
        if (received.length) return;
        this.write(new Map([["PING", 1], ["BYTES", Uint8Array.of(1, 2)]]));
        assert.throws(() => this.write(new Map([["PING", 1]])), /not writable/);
      },
    });
    assert.throws(() => message.read(), TypeError);
  });
  assert.equal(received[0].get("PING"), 2);
  assert.deepEqual([...new Uint8Array(received[0].get("BYTES"))], [2, 1]);
  assert.equal(received[1].get("TEXT"), "second 10001");
});

test("fetch reads a response once, and has the watch's limits", async () => {
  const response = await watchFetch("https://example.com/a?b=1");
  assert.equal(response.status, 200);
  assert.equal(response.ok, true);
  assert.equal(response.headers.get("Content-Type"), "text/plain");
  assert.equal(response.headers.get("date"), "12", "SDK 4.44 cuts values at a colon");
  const { url, method } = await response.json();
  assert.deepEqual([url, method], ["https://example.com/a?b=1", "GET"]);
  assert.equal(response.bodyUsed, true);
  assert.equal(await response.text(), undefined);

  const posted = await watchFetch("https://example.com/", { method: "POST", headers: { "X-Key": "1" }, body: "é".repeat(400) });
  const echo = await posted.json();
  assert.equal(echo.body, "é".repeat(400));
  assert.deepEqual(echo.headers, [["x-key", "1"]]);

  await assert.rejects(watchFetch("https://example.com/", { method: "POST" }), URIError);
  await assert.rejects(watchFetch("ftp://example.com/"), /only http or https/);
  await assert.rejects(watchFetch("https://example.com/", { headers: { a: "1" } }), /must be a Map/);
});

test("the HTTP client hands over a body in parts", async () => {
  const counts = [];
  const client = new HTTPClient({ host: "example.com" });
  await new Promise((onDone) =>
    client.request({
      path: "/long",
      headersMask: ["date"],
      onHeaders: (_status, headers) => assert.deepEqual([...headers.keys()], ["date"]),
      onReadable(count) {
        counts.push(count);
        assert.equal(this.read().byteLength, count);
      },
      onDone,
    }),
  );
  assert.deepEqual(counts, [480, 480, 40]);
  client.close();
});

test("a failed request hangs, and the preview says so", async () => {
  let settled = false;
  watchFetch("https://broken.example/fail").finally(() => (settled = true));
  await sleep(200);
  assert.equal(settled, false);
  assert.match(problems.at(-1), /broken\.example\/fail failed: no such site/);
});

test("the location follows the panel, and can fail", async () => {
  const samples = [];
  const place = new Location({ onSample: () => samples.push(place.sample()), onError: ({ message }) => samples.push(message) });
  assert.throws(() => new Location({}), /single instance/);
  await sleep(10);
  device.set("latitude", 52);
  device.set("longitude", 5);
  await sleep(0);
  device.set("locationKnown", false);
  await sleep(0);
  const seen = samples.map((s) => s.latitude ?? s);
  assert.deepEqual(seen, [37.4419, 52, "get location failed"]);
  assert.equal(place.sample(), undefined);
  place.close();
  device.set("locationKnown", true);
});

test("requests wait while the phone is away", async () => {
  device.set("phoneConnected", false);
  let done = false;
  const request = watchFetch("https://example.com/").then(() => (done = true));
  await sleep(50);
  assert.equal(done, false);
  device.set("phoneConnected", true);
  await request;
});

test("a message that fails halfway blocks all later ones", async () => {
  const message = new Message({ keys: ["PING"] });
  await sleep(20);
  assert.throws(() => message.write(new Map([["NOPE", 1]])), /unmapped key/);
  assert.throws(() => message.write(new Map([["PING", 1]])), /output_begin failed/);
  assert.match(problems.at(-1), /unmapped key/);
  message.close();
});
