/** Piu's textures: bitmaps from package.json, and PNG files from the watch code's manifest.json. */
import type { TextureDictionary } from "piu/MC-types";
import { EmulatedBitmap, decodeImage } from "../bitmaps.js";
import { OPAQUE } from "../color.js";
import { assetTemplate } from "./assets.js";
import { isObject } from "./values.js";

/** An image in the `resources` of manifest.json, with the parts that the watch gets of it. */
export interface PiuImage {
  /** Without its extension, which is ".png". */
  name: string;
  url: string;
  color: boolean;
  alpha: boolean;
  /** Two colours, without shades. */
  monochrome: boolean;
}

interface Pixels {
  width: number;
  height: number;
  /** One aarrggbb byte per pixel. */
  pixels: Uint8Array;
  /** The pixels only have an opacity. Their colour is that of the skin. */
  tinted: boolean;
}

const images = new Map<string, Pixels | Error>();

/** The watch packs pixels in bytes or words, and fills up the last one of a row with black. */
const packedWidth = (width: number, { alpha, monochrome }: PiuImage): number => {
  const unit = monochrome ? 32 : alpha ? 4 : 1;
  return Math.ceil(width / unit) * unit;
};

/** Converts an image as the Moddable tools do. Opacity and colours are cut off, not rounded. */
export function packImage(rgba: Uint8ClampedArray, width: number, height: number, image: PiuImage): Pixels {
  const packed = packedWidth(width, image);
  const pixels = new Uint8Array(packed * height).fill(OPAQUE);
  const convert = (r: number, g: number, b: number, a: number): number => {
    if (image.monochrome) {
      const bright = (3 * r + 4 * g + b) >> 3 >= 128;
      const covered = a >= 128;
      if (!image.color) return covered ? OPAQUE : 0;
      if (!image.alpha) return bright ? 0xff : OPAQUE;
      // The colours go over the shape, and only their black shows.
      return bright ? (covered ? 0xff : 0) : OPAQUE;
    }
    const opacity = (a >> 6) << 6;
    return image.color ? opacity | ((r >> 6) << 4) | ((g >> 6) << 2) | (b >> 6) : opacity;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      pixels[y * packed + x] = convert(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!, rgba[i + 3]!);
    }
  }
  return { width: packed, height, pixels, tinted: !image.color };
}

/** Reads all images up front, because the watch's constructor cannot wait. */
export async function loadPiuImages(list: PiuImage[]): Promise<void> {
  await Promise.all(
    list.map(async (image) => {
      const pixels = await decodeImage(image.url).then(
        ({ rgba, width, height }) => packImage(rgba, width, height, image),
        (error: Error) => error,
      );
      images.set(image.name, pixels);
    }),
  );
}

function findImage(path: string): Pixels {
  const image = path.endsWith(".png") ? images.get(path.slice(0, -4)) : undefined;
  if (image instanceof Error) throw image;
  if (image) return image;
  const names = [...images.keys()].map((name) => `${name}.png`).join(", ");
  throw new URIError(
    `Texture ${path} not found! The \`resources\` in manifest.json ${names ? `have ${names}` : "have no images"}`,
  );
}

export class Texture {
  readonly #image: Pixels;

  constructor(it: string | number | TextureDictionary) {
    if (typeof it === "number") {
      const { width, height, pixels } = new EmulatedBitmap(it);
      this.#image = { width, height, pixels, tinted: false };
    } else {
      this.#image = findImage(String(isObject(it) ? it.path : it));
    }
  }

  get width(): number {
    return this.#image.width;
  }

  get height(): number {
    return this.#image.height;
  }

  /** @internal */
  get tinted(): boolean {
    return this.#image.tinted;
  }

  /** @internal The aarrggbb byte of a pixel inside the texture. */
  pixelAt(x: number, y: number): number {
    return this.#image.pixels[y * this.#image.width + x]!;
  }

  static template = assetTemplate(() => Texture);
}
