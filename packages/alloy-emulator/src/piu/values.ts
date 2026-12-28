/** How Piu reads the values of a dictionary. On the watch, `left: undefined` is there, and is 0. */

/** The watch cuts numbers off to whole ones. */
export const int = (value: unknown): number => Math.trunc(Number(value)) || 0;

type Dictionary = Record<string, unknown>;

export const given = (dictionary: Dictionary, key: string): boolean => key in dictionary;

export const wholeNumber = (dictionary: Dictionary, key: string): number | undefined =>
  given(dictionary, key) ? int(dictionary[key]) : undefined;

export const decimal = (dictionary: Dictionary, key: string): number | undefined =>
  given(dictionary, key) ? Number(dictionary[key]) : undefined;

export const flag = (dictionary: Dictionary, key: string): boolean | undefined =>
  given(dictionary, key) ? !!dictionary[key] : undefined;

export const isObject = (value: unknown): value is object =>
  (typeof value === "object" && value !== null) || typeof value === "function";
