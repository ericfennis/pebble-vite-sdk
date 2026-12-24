import { access } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { build } from "vite";

/** The app's JavaScript for the phone, where the Pebble build looks for it. */
const ENTRY = "src/pkjs/index.js";
const PROXY = "@moddable/pebbleproxy";

function isInstalled(root: string, name: string): boolean {
  try {
    createRequire(join(root, "package.json")).resolve(name);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "MODULE_NOT_FOUND";
  }
}

/** One script for the preview, or undefined when the project has no phone side. */
export async function bundlePhoneCode(root: string): Promise<string | undefined> {
  const input = join(root, ENTRY);
  try {
    await access(input);
  } catch {
    return undefined;
  }
  const result = await build({
    root,
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      minify: false,
      target: "esnext",
      modulePreload: false,
      commonjsOptions: { include: [/\.js$/] },
      rollupOptions: {
        input,
        // The SDK makes message_keys; the preview has its own proxy.
        external: [PROXY, "message_keys"],
        output: { format: "cjs", strict: false, inlineDynamicImports: true },
      },
    },
  });
  const [output] = [result].flat();
  if (!output || !("output" in output)) throw new Error(`could not bundle ${ENTRY}`);
  const chunk = output.output[0];
  if (chunk.imports.includes(PROXY) && !isInstalled(root, PROXY)) {
    throw new Error(`${ENTRY} uses ${PROXY}, which is not installed. Run \`npm install ${PROXY}\` in the app's folder.`);
  }
  return chunk.code;
}
