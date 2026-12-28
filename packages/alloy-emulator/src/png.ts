/**
 * Reads PNG files. A canvas cannot, because it forgets the colour of transparent
 * pixels, and the watch shows that colour in some images.
 */
export interface DecodedImage {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
}

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Values per pixel for each colour type. */
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

function* readChunks(file: Uint8Array): Generator<{ type: string; data: Uint8Array }> {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  for (let offset = SIGNATURE.length; offset + 12 <= file.length; ) {
    const size = view.getUint32(offset);
    const type = String.fromCharCode(...file.subarray(offset + 4, offset + 8));
    yield { type, data: file.subarray(offset + 8, offset + 8 + size) };
    offset += size + 12;
  }
}

async function inflate(parts: Uint8Array<ArrayBuffer>[]): Promise<Uint8Array> {
  const stream = new Blob(parts).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The neighbour that is the best guess for a byte, by the rules of PNG. */
function paeth(left: number, up: number, corner: number): number {
  const guess = left + up - corner;
  const [a, b, c] = [left, up, corner].map((value) => Math.abs(guess - value)) as [number, number, number];
  if (a <= b && a <= c) return left;
  return b <= c ? up : corner;
}

/** Turns differences between neighbours back into values. */
function unfilter(data: Uint8Array, stride: number, height: number, step: number): Uint8Array {
  const out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = data[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const at = y * stride + x;
      const left = x >= step ? out[at - step]! : 0;
      const up = y ? out[at - stride]! : 0;
      const corner = y && x >= step ? out[at - stride - step]! : 0;
      const guess = [0, left, up, (left + up) >> 1, paeth(left, up, corner)][filter!]!;
      out[at] = data[y * (stride + 1) + 1 + x]! + guess;
    }
  }
  return out;
}

/** Undefined for a file that is no PNG, or an interlaced one. */
export async function decodePng(file: Uint8Array): Promise<DecodedImage | undefined> {
  if (SIGNATURE.some((byte, i) => file[i] !== byte)) return undefined;
  const chunks = [...readChunks(file)];
  const find = (type: string): Uint8Array | undefined => chunks.find((chunk) => chunk.type === type)?.data;
  const header = find("IHDR")!;
  const size = new DataView(header.buffer, header.byteOffset);
  const [width, height] = [size.getUint32(0), size.getUint32(4)];
  const [depth, type, , , interlaced] = header.subarray(8) as unknown as number[];
  const channels = CHANNELS[type!];
  if (interlaced || !channels || !depth) return undefined;

  const parts = chunks.filter((chunk) => chunk.type === "IDAT").map(({ data }) => data.slice());
  const stride = Math.ceil((width * channels * depth) / 8);
  const bytes = unfilter(await inflate(parts), stride, height, Math.max(1, (channels * depth) >> 3));
  const palette = find("PLTE");
  const transparent = find("tRNS");
  const most = 2 ** depth - 1;

  /** A value from the file, not yet stretched to a whole byte. */
  const valueAt = (y: number, index: number): number => {
    const row = y * stride;
    if (depth === 16) return bytes[row + index * 2]! * 256 + bytes[row + index * 2 + 1]!;
    const bit = index * depth;
    return (bytes[row + (bit >> 3)]! >> (8 - depth - (bit & 7))) & most;
  };
  const toByte = (value: number): number => (depth === 16 ? value >> 8 : (value * 255) / most);
  /** The one colour that is transparent, in images without opacity of their own. */
  const key = transparent && type !== 3 ? new DataView(transparent.buffer, transparent.byteOffset) : undefined;

  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const values = Array.from({ length: channels }, (_, i) => valueAt(y, x * channels + i));
      let pixel: number[];
      if (type === 3) {
        const index = values[0]!;
        pixel = [...palette!.subarray(index * 3, index * 3 + 3), transparent?.[index] ?? 255];
      } else {
        const colors = type === 0 || type === 4 ? [values[0]!, values[0]!, values[0]!] : values.slice(0, 3);
        const own = channels % 2 === 0 ? toByte(values.at(-1)!) : 255;
        const hidden = key && values.every((value, i) => value === key.getUint16(i * 2));
        pixel = [...colors.map(toByte), hidden ? 0 : own];
      }
      rgba.set(pixel, (y * width + x) * 4);
    }
  }
  return { width, height, rgba };
}
