/**
 * Typings for Piu, the user interface framework of the watch, as SDK 4.44 has
 * it. Hand-written, like core.d.ts. Its globals are in piu-globals.d.ts.
 */

/** Not a module of the watch: only for `import type`. Most of it is also global. */
declare module "piu/MC-types" {
  /** A name ("red"), "#rgb", "#rrggbb", "#rrggbbaa", "rgb(…)", "hsl(…)", or a number from `rgb()` and its like. */
  type PiuColor = string | number;
  /** One colour, or one for each whole `state`. States in between blend two of them. */
  type PiuColors = PiuColor | PiuColor[];

  interface Size {
    width: number;
    height: number;
  }
  interface Position {
    x: number;
    y: number;
  }
  interface Bounds extends Position, Size {}
  interface Edges {
    left?: number;
    right?: number;
    top?: number;
    bottom?: number;
  }
  /** Distances to the edges of the container, and a size. Without any, a content is in the middle. */
  interface Coordinates extends Edges {
    width?: number;
    height?: number;
  }

  // ------------------------------------------------------------ appearance

  interface TextureDictionary {
    path: string;
  }
  /** An image: the name of a PNG file in the manifest's `resources`, or the number of a bitmap in package.json. */
  class Texture {
    constructor(it: string | number | TextureDictionary);
    readonly width: number;
    readonly height: number;
    static template(it: string | number | TextureDictionary): () => Texture;
  }

  interface ColorSkinDictionary extends Edges {
    fill?: PiuColors;
    /** The colour of the borders. */
    stroke?: PiuColors;
    /** The widths of the borders. Without it, `left`, `right`, `top` and `bottom` are. */
    borders?: Edges;
  }
  interface TextureSkinDictionary extends Edges {
    Texture?: () => Texture;
    texture?: Texture | TextureDictionary;
    /** The part of the texture for `variant` 0 and `state` 0. */
    x?: number;
    y?: number;
    width: number;
    height: number;
    /** The distance to the next variant, to the right. */
    variants?: number;
    /** The distance to the next state, down. */
    states?: number;
    /** The parts that stay at the edges, while the rest repeats. */
    tiles?: Edges;
    /** Colours an image that only has a shape. */
    color?: PiuColors;
  }
  type SkinDictionary = ColorSkinDictionary | TextureSkinDictionary;
  /** Fills the box of a content. */
  class Skin {
    constructor(it?: SkinDictionary);
    readonly borders: Edges | undefined;
    readonly bounds: Bounds | undefined;
    readonly color: number[] | undefined;
    readonly fill: number[] | undefined;
    readonly stroke: number[] | undefined;
    readonly texture: Texture | undefined;
    readonly tiles: Edges | undefined;
    readonly variants: number | undefined;
    readonly states: number | undefined;
    readonly x: number | undefined;
    readonly y: number | undefined;
    readonly width: number | undefined;
    readonly height: number | undefined;
    readonly left: number | undefined;
    readonly right: number | undefined;
    readonly top: number | undefined;
    readonly bottom: number | undefined;
    static template(it: SkinDictionary): () => Skin;
  }

  interface StyleDictionary extends Edges {
    /** As in CSS: "bold 24px Gothic". */
    font?: string;
    color?: PiuColors;
    horizontal?: "left" | "center" | "right" | "justify";
    vertical?: "top" | "middle" | "bottom";
    /** The height of a line in pixels, or in percent if it is negative. */
    leading?: number;
    indentation?: number;
    /** Without it, `left`, `right`, `top` and `bottom` are the margins. */
    margins?: Edges;
  }
  /** How text looks. What a style leaves out comes from the styles of the containers around it. */
  class Style {
    constructor(it?: StyleDictionary);
    measure(string: string): Size;
    readonly color: number[] | undefined;
    readonly family: string | undefined;
    readonly horizontal: "left" | "center" | "right" | "justify" | undefined;
    readonly vertical: "top" | "middle" | "bottom" | undefined;
    readonly indentation: number | undefined;
    readonly leading: number | undefined;
    readonly margins: Edges;
    readonly left: number | undefined;
    readonly right: number | undefined;
    readonly top: number | undefined;
    readonly bottom: number | undefined;
    readonly size: string | undefined;
    readonly stretch: "condensed" | "normal" | undefined;
    readonly style: "italic" | "normal" | undefined;
    readonly weight: number | string | undefined;
    static template(it: StyleDictionary): () => Style;
  }

  function rgb(r: number, g: number, b: number): number;
  function rgba(r: number, g: number, b: number, a: number): number;
  /** `h` is in degrees, `s` and `l` go from 0 to 1. */
  function hsl(h: number, s: number, l: number): number;
  function hsla(h: number, s: number, l: number, a: number): number;
  /** `a` goes from 0, for the first colour, to 1. */
  function blendColors(a: number, color1: number, color2: number): number;

  // -------------------------------------------------------------- behavior

  /** The base of an app's behaviors. */
  class Behavior {}

  /** The places of the finger since the last event. */
  interface TouchLink {
    readonly length: number;
    peek(index: number): { x: number; y: number; ticks: number } | undefined;
  }

  /** The events of Piu. A behavior can have more methods, for `delegate`, `distribute` and `bubble`. */
  interface PiuEvents<C = Content, Data = any> {
    onCreate?(content: C, $: Data, it: any): void;
    onDisplaying?(content: C): void;
    /** After `start()`, at every `interval`. */
    onTimeChanged?(content: C): void;
    onFinished?(content: C): void;
    onTouchBegan?(content: C, id: number, x: number, y: number, ticks: number, link: TouchLink): void;
    onTouchMoved?(content: C, id: number, x: number, y: number, ticks: number, link: TouchLink): void;
    onTouchEnded?(content: C, id: number, x: number, y: number, ticks: number, link: TouchLink): void;
    onTouchCancelled?(content: C, id: number, x: number, y: number, ticks: number, link: TouchLink): void;
    onFocused?(content: C): void;
    onUnfocused?(content: C): void;
    /** Buttons go to the content with the focus, then to its containers, until one returns true. */
    onPressBack?(content: C): boolean | void;
    onPressUp?(content: C): boolean | void;
    onPressSelect?(content: C): boolean | void;
    onPressDown?(content: C): boolean | void;
    onReleaseBack?(content: C): boolean | void;
    onReleaseUp?(content: C): boolean | void;
    onReleaseSelect?(content: C): boolean | void;
    onReleaseDown?(content: C): boolean | void;
    /** Containers only. */
    onTransitionBeginning?(content: C): void;
    onTransitionEnded?(content: C): void;
    /** Applications only: the timeline peek covers or uncovers part of the screen. */
    onResize?(content: C): void;
    /** Ports only: the area to draw, seen from the port. */
    onDraw?(content: C, x: number, y: number, width: number, height: number): void;
    /** Layouts and ports only: return the size to have. */
    onMeasureHorizontally?(content: C, width: number): number;
    onMeasureVertically?(content: C, height: number): number;
    /** Layouts only. */
    onFitHorizontally?(content: C, width: number): void;
    onFitVertically?(content: C, height: number): void;
    onAdapt?(content: C): void;
    /** Scrollers and their contents only. */
    onScrolled?(content: C): void;
  }

  // -------------------------------------------------------------- contents

  /** Makes contents, with or without `new`. */
  interface ContentFactory<T, D> {
    /** `$` is any data of the app; `onCreate` gets it, and an `anchor` is put in it. */
    new ($?: any, it?: D): T;
    ($?: any, it?: D): T;
    readonly prototype: T;
    /** Makes another factory. The function returns the dictionary, from the data that it gets. */
    template(fill: (this: T, $: any, it?: D) => D): ContentFactory<T, D>;
  }

  interface ContentDictionary extends Coordinates {
    /** Gets touches. */
    active?: boolean;
    /** Also gets the touches of the contents inside. */
    backgroundTouch?: boolean;
    exclusiveTouch?: boolean;
    multipleTouch?: boolean;
    visible?: boolean;
    /** The property of `$` to put the content in. */
    anchor?: string;
    name?: string;
    /** The class of the behavior. */
    Behavior?: new () => object;
    /** Or the behavior itself. */
    behavior?: PiuEvents<any> & Record<string, any>;
    duration?: number;
    fraction?: number;
    interval?: number;
    loop?: boolean;
    time?: number;
    Skin?: () => Skin;
    skin?: Skin | SkinDictionary;
    Style?: () => Style;
    style?: Style | StyleDictionary;
    state?: number;
    variant?: number;
  }

  interface Content {
    readonly application: Application | undefined;
    readonly container: Container | undefined;
    readonly next: Content | undefined;
    readonly previous: Content | undefined;
    /** -1 outside a container. */
    readonly index: number;
    readonly type: string;
    name: string | undefined;
    behavior: any;
    active: boolean;
    backgroundTouch: boolean;
    exclusiveTouch: boolean;
    multipleTouch: boolean;
    visible: boolean;
    skin: Skin | null | undefined;
    style: Style | null | undefined;
    state: number;
    variant: number;
    /** What is about places is undefined while the content is not on the screen. */
    readonly bounds: Bounds | undefined;
    get coordinates(): Coordinates;
    set coordinates(it: Coordinates);
    x: number | undefined;
    y: number | undefined;
    width: number | undefined;
    height: number | undefined;
    /** Seen from the application. */
    get position(): Position | undefined;
    set position(it: Partial<Position>);
    /** Seen from the container. */
    get offset(): Position | undefined;
    set offset(it: Partial<Position>);
    get size(): Size | undefined;
    set size(it: Partial<Size>);
    /** Milliseconds. */
    time: number;
    duration: number;
    /** The time as a part of the duration, or undefined without a duration. */
    get fraction(): number | undefined;
    set fraction(it: number);
    interval: number;
    loop: boolean;
    readonly running: boolean;
    start(): void;
    stop(): void;
    moveBy(x: number, y: number): void;
    sizeBy(width: number, height: number): void;
    measure(): Size;
    adjust(): void;
    render(): void;
    focus(): void;
    hit(x: number, y: number): Content | Link | undefined;
    captureTouch(id: number, x: number, y: number, ticks: number): void;
    /** Calls a method of the behavior. */
    delegate(name: string, ...extras: any[]): any;
    /** Calls it later. */
    defer(name: string, ...extras: any[]): void;
    /** Calls it for this content and its containers, until one returns something true. */
    bubble(name: string, ...extras: any[]): any;
    /** Calls it for the contents inside and then for this one, until one returns something true. */
    distribute(name: string, ...extras: any[]): any;
  }
  const Content: ContentFactory<Content, ContentDictionary>;

  type Contents = readonly (Content | Contents | null | undefined | false)[];
  interface ContainerDictionary extends ContentDictionary {
    /** Does not draw outside its box. */
    clip?: boolean;
    contents?: Contents | Content;
  }
  interface Container extends Content {
    clip: boolean;
    readonly first: Content | undefined;
    readonly last: Content | undefined;
    readonly length: number;
    readonly transitioning: boolean;
    add(content: Content): void;
    insert(content: Content, before: Content): void;
    remove(content: Content): void;
    replace(content: Content, by: Content): void;
    swap(content0: Content, content1: Content): void;
    empty(start?: number, stop?: number): void;
    /** By its index or its name. */
    content(at: number | string): Content | undefined;
    firstThat(name: string, ...extras: any[]): Content | undefined;
    lastThat(name: string, ...extras: any[]): Content | undefined;
    /** Without a transition, completes the ones that run. */
    run(transition?: Transition, ...extras: any[]): void;
  }
  const Container: ContentFactory<Container, ContainerDictionary>;

  /** Puts its contents below each other. */
  interface Column extends Container {}
  const Column: ContentFactory<Column, ContainerDictionary>;
  /** Puts its contents next to each other. */
  interface Row extends Container {}
  const Row: ContentFactory<Row, ContainerDictionary>;
  /** Its behavior decides on its size. */
  interface Layout extends Container {}
  const Layout: ContentFactory<Layout, ContainerDictionary>;

  interface ScrollerDictionary extends ContainerDictionary {
    looping?: boolean;
  }
  /** Scrolls its first content. */
  interface Scroller extends Container {
    looping: boolean;
    /** Can scroll past the ends while it is true. */
    tracking: boolean;
    readonly constraint: Position;
    get scroll(): Position;
    set scroll(it: Partial<Position>);
    scrollBy(x: number, y: number): void;
    scrollTo(x: number, y: number): void;
    reveal(bounds: Bounds, centerVertically?: boolean, centerHorizontally?: boolean): void;
  }
  const Scroller: ContentFactory<Scroller, ScrollerDictionary>;

  interface ApplicationDictionary extends ContainerDictionary {
    touchCount?: number;
  }
  /** The whole screen. An app makes one. */
  interface Application extends Container {
    /** Forgets the skins, styles and textures of templates. */
    purge(): void;
    postMessage(json: string): void;
  }
  const Application: ContentFactory<Application, ApplicationDictionary>;

  interface LabelDictionary extends ContentDictionary {
    string?: string;
    ellipsis?: boolean;
  }
  /** One line of text. */
  interface Label extends Content {
    string: string | undefined;
  }
  const Label: ContentFactory<Label, LabelDictionary>;

  interface LinkDictionary {
    anchor?: string;
    Behavior?: new () => object;
    behavior?: PiuEvents<any> & Record<string, any>;
  }
  /** A part of a text that gets touches. The text has to be active. */
  interface Link {
    readonly container: Text | undefined;
    behavior: any;
    state: number;
    active: boolean;
    exclusiveTouch: boolean;
  }
  const Link: ContentFactory<Link, LinkDictionary>;

  interface TextNode {
    style?: Style;
    link?: Link;
    spans?: string | (string | TextNode)[];
  }
  interface TextDictionary extends ContentDictionary {
    string?: string;
    blocks?: string | (string | TextNode)[];
  }
  /** Text that breaks into lines. It needs a width, for instance from `left` and `right`. */
  interface Text extends Content {
    get blocks(): TextNode[];
    set blocks(it: string | (string | TextNode)[]);
    string: string | undefined;
    begin(): void;
    beginBlock(style?: Style | null, link?: Link | null): void;
    beginSpan(style?: Style | null, link?: Link | null): void;
    concat(string: string): void;
    endSpan(): void;
    endBlock(): void;
    end(): void;
  }
  const Text: ContentFactory<Text, TextDictionary>;

  /** Draws itself in the `onDraw` of its behavior, the only place where its draw methods work. */
  interface Port extends Content {
    invalidate(): void;
    invalidate(x: number, y: number, width: number, height: number): void;
    drawContent(x: number, y: number, width: number, height: number): void;
    drawLabel(string: string, x: number, y: number, width: number, height: number, ellipsis?: boolean): void;
    drawSkin(
      skin: Skin,
      x: number,
      y: number,
      width: number,
      height: number,
      variant?: number,
      state?: number,
    ): void;
    drawString(string: string, style: Style, color: PiuColor, x: number, y: number, width?: number): void;
    drawStyle(
      string: string,
      style: Style,
      x: number,
      y: number,
      width: number,
      height: number,
      ellipsis?: boolean,
      state?: number,
    ): void;
    drawTexture(
      texture: Texture,
      color: PiuColor,
      x: number,
      y: number,
      sx: number,
      sy: number,
      sw: number,
      sh: number,
    ): void;
    fillColor(color: PiuColor, x: number, y: number, width: number, height: number): void;
    fillTexture(
      texture: Texture,
      color: PiuColor,
      x: number,
      y: number,
      width: number,
      height: number,
      sx: number,
      sy: number,
      sw: number,
      sh: number,
    ): void;
    measureString(string: string, style: Style): Size;
    pushClip(x: number, y: number, width: number, height: number): void;
    popClip(): void;
  }
  const Port: ContentFactory<Port, ContentDictionary>;

  interface RoundRectDictionary extends ContentDictionary {
    /** A sum of `RoundRect.topLeft` and the others. All four without it. */
    corners?: number;
    radius?: number;
  }
  /** Fills its box with the fill colour of its skin. */
  interface RoundRect extends Content {
    corners: number;
    radius: number;
  }
  const RoundRect: ContentFactory<RoundRect, RoundRectDictionary> & {
    readonly topLeft: 1;
    readonly topRight: 2;
    readonly bottomLeft: 4;
    readonly bottomRight: 8;
  };
  /** Draws nothing on the watches that run Alloy: PebbleOS cannot invert their colours. */
  interface Inverter extends Content {}
  const Inverter: ContentFactory<Inverter, ContentDictionary>;
  /** Keeps what is on the screen when it is added, for a transition. */
  interface ScreenBuffer extends Content {}
  const ScreenBuffer: ContentFactory<ScreenBuffer, ContentDictionary>;

  class Transition {
    /** Milliseconds. */
    constructor(duration: number);
    duration: number;
    onBegin(container: Container, ...extras: any[]): void;
    /** `fraction` goes from 0 to 1. */
    onStep(fraction: number): void;
    onEnd(container: Container, ...extras: any[]): void;
  }
}

/** Everything of Piu is global. This module only has what the Pebble version adds or changes. */
declare module "piu/MC" {
  export { Application, Inverter, RoundRect, ScreenBuffer, Texture } from "piu/MC-types";
}

declare module "piu/Timeline" {
  /** Such as `Math.quadEaseOut`. */
  type Easing = (this: Math, fraction: number) => number;

  class Tween {
    static from(target: object, from: object, duration: number, easing?: Easing | null, delay?: number): Tween;
    static on(target: object, on: object, duration: number, easing?: Easing | null, delay?: number): Tween;
    static to(target: object, to: object, duration: number, easing?: Easing | null, delay?: number): Tween;
    delay: number;
    duration: number;
    easing: Easing | null;
    seekTo(time: number): void;
  }

  /** Moves properties of objects along with the time, one after another or at once. */
  class Timeline {
    delay: number;
    /** The end of the last tween, in milliseconds. */
    duration: number;
    fraction: number;
    /** `when` is the time that it starts, which is the end of the others without it. */
    add(tween: Tween, when?: number): this;
    /** From these values to the ones that the target has now. */
    from(target: object, from: object, duration: number, easing?: Easing | null, delay?: number, when?: number): this;
    /** Along a list of values for each property. */
    on(
      target: object,
      on: Record<string, readonly number[]>,
      duration: number,
      easing?: Easing | null,
      delay?: number,
      when?: number,
    ): this;
    /** From the values that the target has now to these. */
    to(target: object, to: object, duration: number, easing?: Easing | null, delay?: number, when?: number): this;
    seekTo(time: number): void;
  }

  export { Easing, Tween };
  export default Timeline;
}

type AlloyEasings<Name extends string> = {
  [K in `${Name}Ease${"In" | "Out" | "InOut"}`]: (fraction: number) => number;
};

interface Math
  extends AlloyEasings<"quad" | "cubic" | "quart" | "quint" | "sine" | "circular" | "exponential" | "bounce"> {
  backEaseIn(fraction: number, overshoot?: number): number;
  backEaseOut(fraction: number, overshoot?: number): number;
  backEaseInOut(fraction: number, overshoot?: number): number;
  elasticEaseIn(fraction: number, amplitude?: number, period?: number): number;
  elasticEaseOut(fraction: number, amplitude?: number, period?: number): number;
  elasticEaseInOut(fraction: number, amplitude?: number, period?: number): number;
  /** A whole number from 0 up to, but not including, `max`. */
  irandom(max?: number): number;
  irandom(min: number, max: number): number;
}
