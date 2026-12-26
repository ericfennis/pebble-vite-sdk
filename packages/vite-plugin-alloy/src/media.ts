import { readFile, readdir } from "node:fs/promises";
import { basename, dirname, extname, join, posix } from "node:path";
import { type Platform, WATCHES, isPlatform } from "alloy-emulator/watches";

interface MediaEntry {
  type: string;
  name: string;
  file: string;
  targetPlatforms?: string[];
}

export interface Resource {
  type: string;
  name: string;
  url: string;
}

// What a file name can say after a "~" to be picked for a watch.
const SHARED_TAGS = ["color", "mic", "compass", "health", "touch"];
const TAGS: Record<Platform, Set<string>> = {
  emery: new Set([...SHARED_TAGS, "emery", "rect", "200w", "228h", "strap", "strappower", "speaker"]),
  gabbro: new Set([...SHARED_TAGS, "gabbro", "round", "260w", "260h"]),
};

/** Of `sun.png`, `sun~color.png` and so on, the one with the most matching tags. */
export function pickVariant(file: string, names: string[], platform: Platform): string {
  const extension = extname(file);
  const stem = basename(file, extension);
  let best = file;
  let most = -1;
  for (const name of names) {
    if (extname(name) !== extension) continue;
    const [base, ...tags] = basename(name, extension).split("~");
    if (base !== stem || !tags.every((tag) => TAGS[platform].has(tag))) continue;
    if (tags.length > most) {
      most = tags.length;
      best = posix.join(posix.dirname(file), name);
    }
  }
  return best;
}

export interface PebbleManifest {
  uuid?: string;
  targetPlatforms?: string[];
  messageKeys?: string[] | Record<string, number>;
  watchapp?: { watchface?: boolean };
  resources?: { media?: MediaEntry[] };
}

/** The `pebble` part of the project's package.json. */
export async function readManifest(root: string): Promise<PebbleManifest> {
  const { pebble } = JSON.parse(await readFile(join(root, "package.json"), "utf8")) as {
    pebble?: PebbleManifest;
  };
  return pebble ?? {};
}

/** The watches with Alloy that the app is for. */
export function readPlatforms({ targetPlatforms = [] }: PebbleManifest): Platform[] {
  const platforms = targetPlatforms.filter(isPlatform);
  return platforms.length ? platforms : Object.keys(WATCHES).filter(isPlatform);
}

/** The images in `resources.media`, in the order that numbers them on the watch. */
export async function readMedia(root: string, pebble: PebbleManifest, platform: Platform): Promise<Resource[]> {
  const media = (pebble.resources?.media ?? []).filter(
    ({ targetPlatforms }) => !targetPlatforms || targetPlatforms.includes(platform),
  );
  return Promise.all(
    media.map(async ({ type, name, file }) => {
      const folder = join(root, "resources", dirname(file));
      const picked = pickVariant(file, await readdir(folder).catch(() => []), platform);
      return { type, name, url: encodeURI(`/resources/${picked}`) };
    }),
  );
}
