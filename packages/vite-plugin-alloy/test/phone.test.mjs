import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { bundlePhoneCode } from "../dist/pkjs.js";
import { relay } from "../dist/relay.js";

async function project(t, files) {
  const root = await mkdtemp(join(tmpdir(), "alloy-pkjs-"));
  t.after(() => rm(root, { recursive: true }));
  for (const [name, text] of Object.entries({ "package.json": "{}", ...files })) {
    await mkdir(dirname(join(root, name)), { recursive: true });
    await writeFile(join(root, name), text);
  }
  return root;
}

const run = (code, modules = {}) => new Function("require", "module", "exports", code)((id) => modules[id], { exports: {} }, {});

test("bundles the phone's code with what it requires", async (t) => {
  const root = await project(t, {
    "src/pkjs/index.js": `
      var double = require("./double"), data = require("./data.json"), keys = require("message_keys");
      undeclared = double(data.two);
      globalThis.result = [undeclared, keys.A];
    `,
    "src/pkjs/double.js": "module.exports = function (x) { return 2 * x; };",
    "src/pkjs/data.json": '{ "two": 2 }',
  });
  t.after(() => delete globalThis.undeclared);
  run(await bundlePhoneCode(root), { message_keys: { A: 1 } });
  assert.deepEqual(globalThis.result, [4, 1]);
});

test("no phone code is fine, a missing proxy is not", async (t) => {
  assert.equal(await bundlePhoneCode(await project(t, {})), undefined);
  const code = 'globalThis.result = require("@moddable/pebbleproxy").readyReceived;';
  const root = await project(t, { "src/pkjs/index.js": code });
  await assert.rejects(bundlePhoneCode(root), /pebbleproxy, which is not installed/);
  const complete = await project(t, {
    "src/pkjs/index.js": code,
    "node_modules/@moddable/pebbleproxy/package.json": '{ "main": "index.js" }',
    "node_modules/@moddable/pebbleproxy/index.js": "",
  });
  run(await bundlePhoneCode(complete), { "@moddable/pebbleproxy": { readyReceived: "ours" } });
  assert.equal(globalThis.result, "ours");
});

async function listen(t, handler) {
  const server = createServer(handler);
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}

test("relays requests for the preview page only", async (t) => {
  const site = await listen(t, async (req, res) => {
    if (req.url === "/moved") return res.writeHead(302, { location: "/end" }).end();
    let body = "";
    for await (const part of req) body += part;
    res.writeHead(404, "Nope", { "content-encoding": "gzip", "x-key": req.headers["x-key"] ?? "" });
    res.end(gzipSync(`${req.method} ${req.url} ${body}`));
  });
  const dev = await listen(t, (req, res) => void relay(req, res));
  const ask = (request, headers = { "sec-fetch-site": "same-origin" }, body = "hi") =>
    fetch(dev, { method: "POST", body, headers: { ...headers, "x-alloy-request": encodeURIComponent(JSON.stringify(request)) } });

  const answer = await ask({ url: `${site}/a`, method: "PUT", headers: [["x-key", "1"], ["host", "x"]] });
  const { status, statusText, headers } = JSON.parse(decodeURIComponent(answer.headers.get("x-alloy-response")));
  assert.deepEqual([status, statusText], [404, "Nope"]);
  assert.equal(new Map(headers).get("x-key"), "1");
  assert.equal(new Map(headers).has("content-encoding"), false);
  assert.equal(await answer.text(), "PUT /a hi");

  const moved = await ask({ url: `${site}/moved`, method: "GET", headers: [] });
  assert.equal(JSON.parse(decodeURIComponent(moved.headers.get("x-alloy-response"))).url, `${site}/end`);

  assert.equal((await ask({ url: site, method: "GET", headers: [] }, { "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await ask({ url: site, method: "GET", headers: [] }, {})).status, 403);
  assert.equal((await ask({ url: site, method: "GET", headers: [] }, { origin: "http://evil.example" })).status, 403);
  assert.equal((await ask({ url: site, method: "GET", headers: [] }, { origin: dev })).status, 200);
  assert.equal((await ask({ url: "file:///etc/passwd", method: "GET", headers: [] })).status, 400);
  const dead = await ask({ url: "http://127.0.0.1:1/", method: "GET", headers: [] });
  assert.equal(dead.status, 502);
  assert.equal(dead.headers.has("x-alloy-response"), false);
});
