/** The images that Piu gets from manifest.json, next to the watch bundle. */
import { readFile, readdir } from "node:fs/promises";
import { basename, extname, join, posix } from "node:path";
import type { Platform } from "alloy-emulator/watches";

type Source = string | { source: string };

interface Part {
  resources?: Record<string, Source | Source[]>;
}

interface WatchManifest extends Part {
  platforms?: Record<string, Part>;
}

export interface PiuImageFile {
  name: string;
  /** From the project's folder. */
  url: string;
  color: boolean;
  alpha: boolean;
  monochrome: boolean;
}

/** What the end of a pattern such as "*-alpha" makes of an image. */
function readKind(suffix: string): Pick<PiuImageFile, "color" | "alpha" | "monochrome"> | undefined {
  // Other images are compressed photos and films, which are no textures.
  if (suffix.startsWith("-image")) return undefined;
  return {
    color: !/^-(alpha|mask)/.test(suffix),
    alpha: !/^-color/.test(suffix),
    monochrome: /-monochrome(aligned)?$/.test(suffix),
  };
}

// The part of `platforms` for a watch. The first name that fits counts, and "..." is for the rest.
function pickPlatform(platforms: Record<string, Part>, platform: Platform): Part | undefined {
  const names = Object.keys(platforms);
  const exact = names.find((name) => [`pebble/${platform}`, `*/${platform}`, "pebble/*"].includes(name));
  return platforms[exact ?? names.find((name) => name === "pebble") ?? "..."];
}

/** The PNG files that a path stands for. It has no extension, and can end in a "*". */
async function findFiles(folder: string, path: string): Promise<{ name: string; file: string }[]> {
  const directory = posix.dirname(path);
  const wanted = posix.basename(path, ".png");
  const files = (await readdir(join(folder, directory)).catch(() => [])).sort();
  const star = wanted.lastIndexOf("*");
  return files
    .filter((file) => extname(file) === ".png" && !file.startsWith("."))
    .map((file) => ({ stem: basename(file, ".png"), file: posix.join(directory, file) }))
    .filter(({ stem }) => (star < 0 ? stem === wanted : stem.startsWith(wanted.slice(0, star))))
    .map(({ stem, file }) => ({ name: star < 0 ? stem : stem.slice(star), file }));
}

/** `folder` is where manifest.json is, from the project's folder. */
export async function readPiuImages(root: string, folder: string, platform: Platform): Promise<PiuImageFile[]> {
  const text = await readFile(join(root, folder, "manifest.json"), "utf8").catch(() => "{}");
  const manifest = JSON.parse(text) as WatchManifest;
  const parts = [manifest, pickPlatform(manifest.platforms ?? {}, platform)];
  const images = new Map<string, PiuImageFile>();
  for (const [pattern, sources] of parts.flatMap((part) => Object.entries(part?.resources ?? {}))) {
    const [, prefix, star, suffix] = /^(.*?)(\*?)(-[^*/]*)?$/.exec(pattern) ?? [];
    const kind = readKind(star ? (suffix ?? "") : "");
    if (!kind) continue;
    for (const source of [sources].flat()) {
      const path = typeof source === "string" ? source : source.source;
      if (path.includes("$(")) continue;
      for (const { name, file } of await findFiles(join(root, folder), path)) {
        const target = star ? prefix + name : pattern;
        if (images.has(target)) continue;
        images.set(target, { name: target, url: encodeURI(`/${posix.join(folder, file)}`), ...kind });
      }
    }
  }
  return [...images.values()];
}
