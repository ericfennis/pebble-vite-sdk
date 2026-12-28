/** Skins, styles and textures that are made once from a dictionary, and then shared. */
import { given, isObject } from "./values.js";

type Asset = new (dictionary: never) => object;

declare global {
  /** Where the watch keeps them too. `application.purge()` empties it. */
  var assetMap: Map<unknown, unknown> | null | undefined;
}

export function shared<T>(kind: new (dictionary: never) => T, dictionary: unknown): T {
  const assets = (globalThis.assetMap ??= new Map());
  let asset = assets.get(dictionary) as T | undefined;
  if (!asset) assets.set(dictionary, (asset = new kind(dictionary as never)));
  return asset;
}

/** Reads `Skin: template` or `skin: a skin or a dictionary for one`. */
export function readAsset<T extends object>(
  dictionary: Record<string, unknown>,
  name: "Skin" | "Style" | "Texture",
  kind: new (dictionary: never) => T,
): T | undefined {
  const lower = name.toLowerCase();
  if (given(dictionary, name)) {
    const template = dictionary[name];
    if (typeof template !== "function") throw new Error(`${name} is no function`);
    const asset: unknown = template.call(null);
    if (!(asset instanceof kind)) throw new Error(`${name} is no ${lower} template`);
    return asset;
  }
  if (!given(dictionary, lower)) return undefined;
  const value = dictionary[lower];
  if (!isObject(value)) throw new Error(`${lower} is no object`);
  return value instanceof kind ? value : shared(kind, value);
}

/** The static `template` of these classes. */
export const assetTemplate =
  <A extends Asset>(kind: () => A) =>
  (dictionary: ConstructorParameters<A>[0]) =>
  (): InstanceType<A> =>
    shared(kind(), dictionary) as InstanceType<A>;
