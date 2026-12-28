/** Functions that make contents, with or without `new`, as on the watch. */
import type { Dictionary } from "./content.js";
import { isObject } from "./values.js";

interface Creatable {
  create($: unknown, it: Dictionary): void;
}

type Create = (self: Creatable, $: unknown, it: Dictionary | undefined) => void;
type Fill = (this: Creatable, $: unknown, it: Dictionary | undefined) => Dictionary;

export interface Factory<T = unknown> {
  new ($?: unknown, it?: object): T;
  ($?: unknown, it?: object): T;
  prototype: T;
  template(fill: Fill): Factory<T>;
}

/** The app's own values go over those of the template, but it adds to the contents. */
function merge(base: Dictionary, own: Dictionary | undefined): Dictionary {
  if (!own) return base;
  const merged = Object.assign(base, { ...own, contents: base.contents });
  if (own.contents !== undefined) {
    merged.contents = base.contents ? (base.contents as unknown[]).concat(own.contents) : own.contents;
  }
  if (merged.contents === undefined) delete merged.contents;
  return merged;
}

function makeFactory<T>(kind: new () => Creatable, prototype: object, create: Create): Factory<T> {
  const factory = function ($: unknown, it?: Dictionary) {
    const self = Reflect.construct(kind, [], new.target ?? factory) as Creatable;
    create(self, $, it);
    return self;
  } as unknown as Factory<T>;
  factory.prototype = prototype as T;
  factory.template = (fill) =>
    makeFactory(kind, prototype, (self, $, own) => {
      const base = fill.call(self, $, own);
      if (!isObject(base)) throw new TypeError("the function of a template has to return an object");
      create(self, $, merge(base, own));
    });
  return factory;
}

export const contentFactory = <T extends Creatable>(kind: new () => T): Factory<T> =>
  makeFactory(kind, kind.prototype as object, (self, $, it = {}) => self.create($, it));

/** Makes a factory from an object with more methods. */
export const Template = (prototype: object): Factory =>
  makeFactory(prototype.constructor as new () => Creatable, prototype, (self, $, it = {}) => self.create($, it));

/** The function that the factories share on the watch. */
export function template(this: Factory, fill: Fill): Factory {
  return this.template(fill);
}
