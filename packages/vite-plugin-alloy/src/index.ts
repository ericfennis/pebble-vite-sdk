import { isAbsolute, relative, resolve } from "node:path";
import type { Plugin, UserConfig } from "vite";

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

function matches(id: string, patterns: (string | RegExp)[]): boolean {
  return patterns.some((p) => (typeof p === "string" ? p === id : p.test(id)));
}

export default function alloy(options: AlloyOptions = {}): Plugin {
  const entry = options.entry ?? "src/watch/main.ts";
  const outDir = options.outDir ?? "src/embeddedjs";
  const externals = [...ALLOY_EXTERNALS, ...(options.external ?? [])];
  let root = process.cwd();

  return {
    name: "vite-plugin-alloy",

    config(user, { command }): UserConfig | undefined {
      root = resolve(user.root ?? process.cwd());
      if (command !== "build") return;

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

    configureServer(server) {
      server.config.logger.warn(
        "[alloy] The browser preview is not built yet (phase 2). " +
          "Use `vite build` followed by `pebble build` for now.",
      );
    },

    generateBundle(_, bundle) {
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
