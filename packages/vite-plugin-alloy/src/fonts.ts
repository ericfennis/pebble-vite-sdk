import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

// A fixed revision, so that every project gets the same fonts.
const REVISION = "3f314b77edf02cae0e137239755768fbc44ad6f1";
/** Browsers can read from here too, as GitHub allows every page. */
export const FONT_SOURCE =
  `https://raw.githubusercontent.com/coredevices/PebbleOS/${REVISION}` +
  "/pebble/apps/normal/resources/base";

/**
 * The watch's built-in fonts. They are downloaded from PebbleOS when first
 * needed and kept in node_modules, because not all of them come with a licence
 * that would let this package include them.
 */
export class FontStore {
  readonly #folder: string;
  readonly #pending = new Map<string, Promise<Buffer>>();

  constructor(root: string) {
    this.#folder = resolve(root, "node_modules/.cache/vite-plugin-alloy", REVISION);
  }

  /** `file` is a path in the PebbleOS font resources, such as "pbf/GOTHIC_18.pbf". */
  read(file: string): Promise<Buffer> {
    if (!/^(pbf|ttf)\/[\w-]+\.\1$/.test(file)) {
      return Promise.reject(new Error(`not a Pebble font: ${file}`));
    }
    let data = this.#pending.get(file);
    if (!data) {
      data = this.#load(file).finally(() => this.#pending.delete(file));
      this.#pending.set(file, data);
    }
    return data;
  }

  async #load(file: string): Promise<Buffer> {
    const path = resolve(this.#folder, file);
    try {
      return await readFile(path);
    } catch {
      // Not downloaded yet.
    }
    const data = await this.#download(file);
    await mkdir(dirname(path), { recursive: true });
    // Renaming last keeps a half-written file from being used later.
    const partial = `${path}.${process.pid}.tmp`;
    await writeFile(partial, data);
    await rename(partial, path);
    return data;
  }

  async #download(file: string): Promise<Buffer> {
    try {
      const response = await fetch(`${FONT_SOURCE}/${file}`, { signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      const { message, cause } = error as Error;
      const reason = cause instanceof Error ? cause.message : message;
      throw new Error(
        `Could not download the Pebble font ${file} (${reason}). The first run needs ` +
          "internet access to raw.githubusercontent.com. Reload the page to try again.",
      );
    }
  }
}
