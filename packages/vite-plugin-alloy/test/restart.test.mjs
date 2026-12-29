import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createServer } from "vite";
import alloy from "../dist/index.js";

const RESTART = { type: "custom", event: "alloy:restart" };

test("a saved file starts the app again; only the page's own files reload it", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "alloy-restart-"));
  t.after(() => rm(root, { recursive: true }));
  for (const folder of ["src/watch", "src/pkjs"]) await mkdir(join(root, folder), { recursive: true });
  const files = {
    "package.json": "{}",
    "src/pkjs/index.js": "",
    "src/watch/label.ts": "export const label = 1;",
    "src/watch/main.ts": 'import { label } from "./label"; console.log(label);',
  };
  for (const [name, text] of Object.entries(files)) await writeFile(join(root, name), text);

  // Without a watcher, so that the test decides when a file changes.
  const server = await createServer({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [alloy()],
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, ws: false, watch: null },
  });
  t.after(() => server.close());
  const { client } = server.environments;
  const page = await client.transformRequest("virtual:alloy-preview");
  assert.match(page.code, /@id\/__x00__virtual:alloy-app/);
  for (const url of ["virtual:alloy-app", "/src/watch/main.ts", "/src/watch/label.ts"]) await client.transformRequest(url);

  const sent = [];
  client.hot.send = (message) => sent.push(message);
  const save = async (file) => {
    sent.length = 0;
    server.watcher.emit("change", file);
    server.watcher.emit("all", "change", file);
    await new Promise((done) => setTimeout(done, 50));
    return sent.map(({ type, event }) => (event ? { type, event } : { type }));
  };
  assert.deepEqual(await save(join(root, "src/watch/label.ts")), [RESTART]);
  assert.deepEqual(await save(join(root, "src/pkjs/index.js")), [RESTART]);
  assert.deepEqual(await save(join(root, "package.json")), [{ type: "full-reload" }]);
  const own = [...client.moduleGraph.idToModuleMap.keys()].find((id) => id.endsWith("/preview.js"));
  assert.deepEqual(await save(own), [{ type: "full-reload" }]);
});
