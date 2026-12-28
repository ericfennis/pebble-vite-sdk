/** How Piu reads the values of a dictionary: undefined counts as missing. */

/** The watch cuts numbers off to whole ones. */
export const int = (value: unknown): number => Math.trunc(Number(value)) || 0;

type Dictionary = Record<string, unknown>;

const given = (dictionary: Dictionary, key: string): boolean => dictionary[key] !== undefined;

export const wholeNumber = (dictionary: Dictionary, key: string): number | undefined =>
  given(dictionary, key) ? int(dictionary[key]) : undefined;

export const decimal = (dictionary: Dictionary, key: string): number | undefined =>
  given(dictionary, key) ? Number(dictionary[key]) : undefined;

export const flag = (dictionary: Dictionary, key: string): boolean | undefined =>
  given(dictionary, key) ? !!dictionary[key] : undefined;

export const isObject = (value: unknown): value is object =>
  (typeof value === "object" && value !== null) || typeof value === "function";
