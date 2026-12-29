import { readFile } from "node:fs/promises";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Platform } from "alloy-emulator/watches";
import type { EnvironmentModuleNode, Plugin, UserConfig } from "vite";
import { FONT_SOURCE, FontStore } from "./fonts.js";
import { type Resource, readManifest, readMedia, readPlatforms } from "./media.js";
import { type PiuImageFile, readPiuImages } from "./piu-images.js";
import { bundlePhoneCode } from "./pkjs.js";
import { relay } from "./relay.js";

export interface AlloyOptions {
  /** Watch-side entry file. Default: "src/watch/main.ts". */
  entry?: string;
  /**
   * Folder the Pebble build reads the watch code from. Default: "src/embeddedjs".
   * The bundle is written there as main.js; manifest.json in it is left alone.
   */
  outDir?: string;
  /** Extra module ids to leave as imports for the watch runtime to resolve. */
  external?: (string | RegExp)[];
  /** Minify the bundle. Default: false, so xsbug shows readable code. */
  minify?: boolean;
  /** Warn when the bundle is larger than this many bytes. Default: no budget. */
  maxBundleBytes?: number;
}

/**
 * Modules that exist on the watch (Moddable SDK + Pebble OS) and must never be
 * bundled. Taken from the official Alloy examples; extend with `external`.
 */
export const ALLOY_EXTERNALS: (string | RegExp)[] = [
  /^commodetto\//,
  /^piu\//,
  /^pebble\//,
  /^embedded:/,
  "Resource",
  "qrcode",
  "timer",
];

/** Watch modules the browser preview can stand in for. */
const SHIMS: Record<string, string> = {
  "commodetto/Poco": "alloy-emulator/poco",
  "embedded:network/http/client": "alloy-emulator/http-client",
  "embedded:network/websocket/client": "alloy-emulator/websocket-client",
  "embedded:sensor/Accelerometer": "alloy-emulator/accelerometer",
  "embedded:sensor/Battery": "alloy-emulator/battery",
  "embedded:sensor/Compass": "alloy-emulator/compass",
  "embedded:sensor/Location": "alloy-emulator/location",
  "embedded:sensor/Touch/pebble": "alloy-emulator/touch",
  "embedded:storage/files": "alloy-emulator/files",
  "pebble/button": "alloy-emulator/button",
  "pebble/health": "alloy-emulator/health",
  "pebble/message": "alloy-emulator/message",
  "pebble/vibes": "alloy-emulator/vibes",
  "pebble/wakeup": "alloy-emulator/wakeup",
  "piu/MC": "alloy-emulator/piu",
  "piu/Timeline": "alloy-emulator/piu/timeline",
  timer: "alloy-emulator/timer",
};

/** The preview page, and what runs in the frame for the app. */
const PREVIEW_ID = "virtual:alloy-preview";
const APP_ID = "virtual:alloy-app";
/** Tells the page to start the app again, in a new frame. */
const RESTART_EVENT = "alloy:restart";

const FONTS_URL = "/@alloy/fonts";
const RELAY_URL = "/@alloy/http";

/** `vite build --mode preview` makes a page to host, instead of the watch bundle. */
const HOSTED_MODE = "preview";

const PREVIEW_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Watch preview</title>
  </head>
  <body>
    <script type="module">import "${PREVIEW_ID}";</script>
  </body>
</html>
`;

const emulatorFile = (id: string): string => fileURLToPath(import.meta.resolve(id));

/** Whether the page itself uses one of these modules, and not only the app in its frame. */
function reachPage(modules: Iterable<EnvironmentModuleNode>): boolean {
  const seen = new Set(modules);
  for (const module of seen) {
    if (module.id === `\0${PREVIEW_ID}`) return true;
    for (const importer of module.importers) seen.add(importer);
  }
  return false;
}

function matches(id: string, patterns: (string | RegExp)[]): boolean {
  return patterns.some((p) => (typeof p === "string" ? p === id : p.test(id)));
}

export default function alloy(options: AlloyOptions = {}): Plugin {
  const entry = options.entry ?? "src/watch/main.ts";
  const outDir = options.outDir ?? "src/embeddedjs";
  const externals = [...ALLOY_EXTERNALS, ...(options.external ?? [])];
  let root = process.cwd();
  /** The page is what Vite serves or builds; otherwise it is the watch bundle. */
  let previewing = false;
  let hosting = false;
  let page = "";
  let base = "/";

  return {
    name: "vite-plugin-alloy",

    config(user, { command, mode, isPreview }): UserConfig | undefined {
      // `vite preview` shows the hosted page, which needs nothing from here.
      if (isPreview) return;
      root = resolve(user.root ?? process.cwd());
      hosting = command === "build" && mode === HOSTED_MODE;
      previewing = command === "serve" || hosting;
      page = join(root, "index.html");
      if (hosting) {
        return {
          // Relative links, so that the page also works in a subfolder of a site.
          base: user.base ?? "./",
          build: {
            target: "esnext",
            outDir: user.build?.outDir ?? "dist",
            rollupOptions: { input: page },
          },
        };
      }
      if (previewing) {
        return {
          // The plugin serves the only page there is.
          appType: "custom",
          optimizeDeps: { entries: [entry], exclude: ["alloy-emulator"] },
        };
      }

      const entryAbs = resolve(root, entry);
      const outAbs = resolve(root, outDir);
      const rel = relative(outAbs, entryAbs);
      if (!rel.startsWith("..") && !isAbsolute(rel)) {
        throw new Error(
          `[alloy] entry "${entry}" is inside outDir "${outDir}". ` +
            `Keep sources elsewhere (e.g. src/watch/), or the Pebble build ` +
            `would compile them a second time next to the bundle.`,
        );
      }

      return {
        build: {
          // XS on the watch runs modern JavaScript, so don't down-level.
          target: "esnext",
          outDir,
          // Never wipe the folder: manifest.json lives there too.
          emptyOutDir: false,
          minify: options.minify ?? false,
          sourcemap: false,
          copyPublicDir: false,
          lib: {
            entry: entryAbs,
            formats: ["es"],
            fileName: () => "main.js",
          },
          rollupOptions: {
            external: (id) => matches(id, externals),
            // One module on the watch: every extra module costs memory.
            output: { inlineDynamicImports: true },
          },
        },
      };
    },

    configResolved(config) {
      base = config.base;
    },

    resolveId: {
      order: "pre",
      handler(id) {
        if (!previewing) return;
        // There is no such file; `load` has its contents.
        if (hosting && id === page) return page;
        if (id === PREVIEW_ID || id === APP_ID) return `\0${id}`;
        const shim = SHIMS[id];
        if (shim) return emulatorFile(shim);
        if (id === "embedded:storage/key-value") {
          this.error(`[alloy] "${id}" cannot be imported on the watch. Use device.keyValue.open().`);
        }
        if (matches(id, externals)) {
          this.error(
            `[alloy] "${id}" only exists on the watch; the browser preview does not ` +
              `support it yet. Use \`pebble build\` and the Pebble emulator for this app.`,
          );
        }
      },
    },

    async load(id) {
      if (hosting && id === page) return PREVIEW_HTML;
      if (id === `\0${PREVIEW_ID}`) {
        const manifest = await readManifest(root);
        const appUrl = hosting
          ? `import.meta.ROLLUP_FILE_URL_${this.emitFile({ type: "chunk", id: APP_ID, name: "app" })}`
          : JSON.stringify(`${base}@id/__x00__${APP_ID}`);
        return [
          `import { startPreview } from ${JSON.stringify(emulatorFile("alloy-emulator/preview"))};`,
          `const preview = startPreview({`,
          `  watchface: ${manifest.watchapp?.watchface === true},`,
          `  uuid: ${JSON.stringify(manifest.uuid ?? "")},`,
          `  platforms: ${JSON.stringify(readPlatforms(manifest))},`,
          `  appUrl: ${appUrl},`,
          `});`,
          ...(hosting
            ? []
            : [
                `import.meta.hot.on(${JSON.stringify(RESTART_EVENT)}, () => {`,
                `  document.querySelectorAll("vite-error-overlay").forEach((overlay) => overlay.close());`,
                `  preview.restart();`,
                `});`,
              ]),
        ].join("\n");
      }
      if (id !== `\0${APP_ID}`) return;
      const app = JSON.stringify(resolve(root, entry));
      const manifest = await readManifest(root);
      /** An object literal, whose address follows the page when it moves. */
      const describe = async ({ url, ...rest }: Resource | PiuImageFile): Promise<string> => {
        let address = JSON.stringify(url);
        if (hosting) {
          const file = decodeURI(url);
          const source = await readFile(join(root, file));
          const reference = this.emitFile({ type: "asset", name: basename(file), source });
          address = `import.meta.ROLLUP_FILE_URL_${reference}`;
        }
        return `{ ...${JSON.stringify(rest)}, url: ${address} }`;
      };
      const forEachPlatform = async (
        read: (platform: Platform) => Promise<(Resource | PiuImageFile)[]>,
      ): Promise<string> => {
        const lists = readPlatforms(manifest).map(
          async (platform) => `${platform}: [${await Promise.all((await read(platform)).map(describe))}]`,
        );
        return `{ ${(await Promise.all(lists)).join(", ")} }`;
      };
      const resources = await forEachPlatform((platform) => readMedia(root, manifest, platform));
      const piuImages = await forEachPlatform((platform) => readPiuImages(root, outDir, platform));
      const phone = {
        messageKeys: manifest.messageKeys ?? [],
        ...(await bundlePhoneCode(root).then(
          (code) => ({ code }),
          (error: Error) => {
            if (hosting) throw error;
            return { error: error.message };
          },
        )),
      };
      return [
        `import { startApp } from ${JSON.stringify(emulatorFile("alloy-emulator/app"))};`,
        `startApp({`,
        `  phone: ${JSON.stringify(phone)},`,
        // A hosted page has no server behind it. It takes the fonts from
        // GitHub, because not all of them may be copied to other sites.
        `  relayUrl: ${JSON.stringify(hosting ? undefined : RELAY_URL)},`,
        `  fontsUrl: ${JSON.stringify(hosting ? FONT_SOURCE : FONTS_URL)},`,
        `  resources: ${resources},`,
        `  piuImages: ${piuImages},`,
        `  load: () => import(${app}),`,
        `});`,
      ].join("\n");
    },

    // A changed file of the app starts only the app again. The page reloads for its own files.
    hotUpdate({ modules }) {
      if (this.environment.name !== "client" || !modules.length || reachPage(modules)) return;
      this.environment.hot.send({ type: "custom", event: RESTART_EVENT });
      return [];
    },

    configureServer(server) {
      // Vite does not link package.json, the images or the phone's code to a
      // module, so changes to them need a push.
      const manifest = resolve(root, "package.json");
      const folders = ["resources", "src/pkjs", outDir].map((folder) => resolve(root, folder) + sep);
      server.watcher.on("all", (_event, path) => {
        const file = resolve(path);
        // The bundle in the last folder is for the watch only.
        if (file === resolve(root, outDir, "main.js")) return;
        if (file !== manifest && !folders.some((folder) => file.startsWith(folder))) return;
        const { moduleGraph, hot } = server.environments.client;
        for (const id of [PREVIEW_ID, APP_ID]) {
          const module = moduleGraph.getModuleById(`\0${id}`);
          if (module) moduleGraph.invalidateModule(module);
        }
        // package.json also decides what the page looks like.
        hot.send(file === manifest ? { type: "full-reload" } : { type: "custom", event: RESTART_EVENT });
      });

      server.middlewares.use(RELAY_URL, (req, res) => void relay(req, res));

      const fonts = new FontStore(root);
      server.middlewares.use(FONTS_URL, async (req, res) => {
        try {
          const data = await fonts.read((req.url ?? "").split("?")[0]!.slice(1));
          res.setHeader("Content-Type", "application/octet-stream");
          res.end(data);
        } catch (error) {
          res.statusCode = 502;
          res.end(`[alloy] ${(error as Error).message}`);
        }
      });
      server.middlewares.use(async (req, res, next) => {
        const path = req.url?.split("?")[0];
        if (path !== "/" && path !== "/index.html") return next();
        try {
          const html = await server.transformIndexHtml("/", PREVIEW_HTML);
          res.setHeader("Content-Type", "text/html");
          res.end(html);
        } catch (error) {
          next(error);
        }
      });
    },

    generateBundle(_, bundle) {
      if (hosting) return;
      const chunks = Object.values(bundle).filter((f) => f.type === "chunk");
      if (chunks.length !== 1) {
        this.error(`[alloy] expected one output module, got ${chunks.length}`);
      }
      const chunk = chunks[0]!;
      const bytes = Buffer.byteLength(chunk.code, "utf8");
      const kept = chunk.imports.length ? chunk.imports.join(", ") : "none";
      this.info(`[alloy] main.js: ${bytes} bytes; runtime imports: ${kept}`);
      if (options.maxBundleBytes && bytes > options.maxBundleBytes) {
        this.warn(
          `[alloy] bundle is ${bytes} bytes, over the ${options.maxBundleBytes} byte budget`,
        );
      }
    },
  };
}
