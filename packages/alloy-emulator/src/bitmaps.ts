import { OPAQUE } from "./color.js";
import { type DecodedImage, decodePng } from "./png.js";

/** An entry of `resources.media` in package.json. Its resource number is its place in the list. */
export interface Resource {
  type: string;
  name: string;
  url: string;
}

interface Image {
  width: number;
  height: number;
  /** One aarrggbb colour byte per pixel. */
  pixels: Uint8Array;
}

const IMAGE_TYPES = ["bitmap", "png", "pbi"];

let resources: Resource[] = [];
const images = new Map<number, Image | Error>();
const created = new Map<number, EmulatedBitmap>();

/** Rounds to the nearest watch colour, as the SDK does when it packs an image. */
export function toPebblePixels(rgba: Uint8ClampedArray): Uint8Array {
  const nearest = (v: number): number => Math.trunc((v + 42) / 85);
  return Uint8Array.from({ length: rgba.length / 4 }, (_, i) => {
    const [r, g, b, a] = rgba.subarray(i * 4, i * 4 + 4) as unknown as [number, number, number, number];
    const alpha = nearest(a);
    return alpha && ((alpha << 6) | (nearest(r) << 4) | (nearest(g) << 2) | nearest(b));
  });
}

export async function decodeImage(url: string): Promise<DecodedImage> {
  const response = await fetch(url);
  if (!response.ok || !response.headers.get("Content-Type")?.startsWith("image/")) {
    throw new Error(`file not found: ${decodeURI(url)}`);
  }
  const file = await response.blob();
  return (await decodePng(new Uint8Array(await file.arrayBuffer()))) ?? decodeWithCanvas(file);
}

async function decodeWithCanvas(file: Blob): Promise<DecodedImage> {
  const bitmap = await createImageBitmap(file, { colorSpaceConversion: "none" });
  const { width, height } = bitmap;
  const ctx = new OffscreenCanvas(width, height).getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0);
  return { width, height, rgba: ctx.getImageData(0, 0, width, height).data };
}

async function decode(url: string): Promise<Image> {
  const { width, height, rgba } = await decodeImage(url);
  return { width, height, pixels: toPebblePixels(rgba) };
}

/** Decodes all images up front, because the watch's constructor cannot wait. */
export async function loadBitmaps(media: Resource[]): Promise<void> {
  resources = media;
  await Promise.all(
    media.map(async ({ type, url }, index) => {
      if (!IMAGE_TYPES.includes(type)) return;
      const image = await decode(url).catch((error: unknown) => error as Error);
      images.set(index + 1, image);
    }),
  );
}

export class EmulatedBitmap {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;

  constructor(id: number) {
    const known = created.get(Number(id));
    this.width = this.height = 0;
    this.pixels = new Uint8Array();
    if (known) return known;

    const resource = resources[Number(id) - 1];
    if (!resource) {
      throw new Error(
        `bitmap ${id} not found: package.json lists ${resources.length} in pebble.resources.media`,
      );
    }
    const image = images.get(Number(id));
    if (!image) throw new Error(`resource ${id} (${resource.name}) is a ${resource.type}, not a bitmap`);
    if (image instanceof Error) {
      throw new Error(`resource ${id} (${resource.name}) could not be read: ${image.message}`);
    }
    this.width = image.width;
    this.height = image.height;
    this.pixels = image.pixels;
    created.set(Number(id), this);
  }

  /** Calls `plot` for each visible pixel of an area, with its opacity from 1 to 3. */
  render(
    sx: number,
    sy: number,
    width: number,
    height: number,
    plot: (x: number, y: number, color: number, level: number) => void,
  ): void {
    for (let y = Math.max(0, -sy); y < Math.min(height, this.height - sy); y++) {
      for (let x = Math.max(0, -sx); x < Math.min(width, this.width - sx); x++) {
        const color = this.pixels[(sy + y) * this.width + sx + x]!;
        const level = color >> 6;
        if (level) plot(x, y, color | OPAQUE, level);
      }
    }
  }
}
