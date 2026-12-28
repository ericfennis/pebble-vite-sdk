/** Text of more than one line, with blocks and spans that have their own style or link. */
import type { Rect } from "../framebuffer.js";
import type { Application } from "./application.js";
import {
  Content,
  type Dictionary,
  type Direction,
  HORIZONTAL,
  RESIZED,
  type TouchTarget,
  VERTICAL,
  readBehavior,
  tell,
} from "./content.js";
import { Style } from "./style.js";
import { given, isObject } from "./values.js";
import type { View } from "./view.js";

/** A part of a text that has its own touch events. */
export class Link implements TouchTarget {
  behavior: unknown;
  active = true;
  backgroundTouch = false;
  exclusiveTouch = true;
  multipleTouch = false;
  /** @internal */
  touches = 0;
  #state = 0;
  #text: Text | undefined;

  /** @internal */
  create($: unknown, it: Dictionary): void {
    if (given(it, "anchor") && $) ($ as Dictionary)[it.anchor as string] = this;
    this.behavior = readBehavior(it);
    tell(this, "onCreate", $, it);
  }

  get container(): Text | undefined {
    return this.#text;
  }
  /** @internal */
  putInto(text: Text): void {
    this.#text = text;
  }
  get state(): number {
    return this.#state;
  }
  set state(state: number) {
    const before = this.#state;
    this.#state = Math.fround(Number(state));
    if (this.#state !== before) this.#text?.invalidate();
  }
}

/** A block, or a span in a block. */
interface Node {
  parent: Node | undefined;
  style: Style | undefined;
  link: Link | undefined;
  combined: Style | undefined;
  parts: (string | Node)[];
}

export interface TextNode {
  style?: Style;
  link?: Link;
  spans?: string | (string | TextNode)[];
}

/** Characters that stay together on a line, or a space. */
interface Token {
  text: string;
  width: number;
  node: Node;
  isSpace: boolean;
}

interface Line {
  x: number;
  /** The font's ascent below the top of its letters. */
  base: number;
  top: number;
  bottom: number;
  /** What a space gets when the line fills the width, in 1/65536 pixel. */
  space: number | undefined;
  tokens: Token[];
}

const MAX_DEPTH = 8;
const FIXED = 0x10000;

/** Collects words until the line is full. */
class LineBreaker {
  readonly lines: Line[] = [];
  y = 0;
  #block!: Style;
  #width = 0;
  #line = { tokens: [] as Token[], width: 0, spaces: 0, spaceWidth: 0 };
  #word: Token[] = [];
  #space: Token | undefined;
  #spaceWidth = 0;
  #wasTooLong = false;

  constructor(private readonly textWidth: number) {}

  beginBlock(style: Style): void {
    const { left, right } = style.allMargins;
    this.#block = style;
    this.#width = this.textWidth - left - right;
  }

  append(text: string, node: Node): void {
    const { font } = node.combined!;
    let word = "";
    const endWord = (): void => {
      if (word) this.#word.push({ text: word, width: font.measure(word), node, isSpace: false });
      word = "";
    };
    for (const character of text) {
      if (character === "\n") {
        endWord();
        this.endLine();
      } else if (character === " " || character === "\t" || character === "\u00a0") {
        endWord();
        this.#endWord();
        this.#spaceWidth = font.measure(character);
        // The space after a word that is too long counts on the next line, but is not drawn.
        if (!this.#wasTooLong) this.#space = { text: character, width: this.#spaceWidth, node, isSpace: true };
      } else {
        // These characters are words of their own.
        const breaks = character >= "\u4e00" && character <= "\u9fff";
        if (breaks) {
          endWord();
          this.#endWord();
        }
        word += character;
        if (breaks) endWord();
      }
    }
    endWord();
  }

  endLine(): void {
    this.#endWord(true);
  }

  #endWord(endsLine = false): void {
    const line = this.#line;
    const width = this.#word.reduce((sum, token) => sum + token.width, 0);
    if (line.width + this.#spaceWidth + width > this.#width) {
      if (line.width > 0) this.#emit();
      this.#line = { tokens: this.#word, width, spaces: 0, spaceWidth: 0 };
    } else {
      if (line.width > 0) {
        line.spaces++;
        line.spaceWidth += this.#spaceWidth;
      }
      line.width += this.#spaceWidth + width;
      if (this.#space) line.tokens.push(this.#space);
      line.tokens.push(...this.#word);
    }
    this.#wasTooLong = this.#line.width > this.#width;
    if (endsLine || this.#wasTooLong) {
      // A word that does not fit gets its own line, and is not cut.
      this.#line.spaces = 0;
      this.#emit();
      this.#line = { tokens: [], width: 0, spaces: 0, spaceWidth: 0 };
    }
    this.#word = [];
    this.#space = undefined;
    this.#spaceWidth = 0;
  }

  #emit(): void {
    const { tokens, width, spaces, spaceWidth } = this.#line;
    const { horizontal = "center", leading = 0 } = this.#block.settings;
    const { left } = this.#block.allMargins;
    const fonts = tokens.filter(({ isSpace }) => !isSpace).map(({ node }) => node.combined!.font);
    const ascent = Math.max(0, ...fonts.map((font) => font.ascent));
    const height = Math.max(0, ...fonts.map((font) => font.height));
    let [newAscent, newHeight] = [ascent, height];
    if (leading < 0) {
      newAscent = Math.trunc((ascent * -leading) / 100);
      newHeight = Math.trunc((height * -leading) / 100);
    } else if (height > 0 && height < leading) {
      newAscent = Math.trunc((ascent * leading) / height);
      newHeight = leading;
    }
    const rest = this.#width - width;
    const top = this.y + newAscent - ascent;
    this.lines.push({
      x: left + (horizontal === "center" ? rest >> 1 : horizontal === "right" ? rest : 0),
      base: this.y + newAscent,
      top,
      bottom: top + height,
      space: horizontal === "justify" && spaces ? Math.trunc(((rest + spaceWidth) * FIXED) / spaces) : undefined,
      tokens,
    });
    this.y += newHeight;
  }
}

const newNode = (parent: Node | undefined, style: Style | undefined, link: Link | undefined): Node => ({
  parent,
  style,
  link,
  combined: undefined,
  parts: [],
});

const allStrings = (nodes: (string | Node)[]): string[] =>
  nodes.flatMap((part) => (typeof part === "string" ? [part] : allStrings(part.parts)));

const toTextNode = ({ style, link, parts }: Node): TextNode => ({
  ...(style && { style }),
  ...(link && { link }),
  spans: parts.map((part) => (typeof part === "string" ? part : toTextNode(part))),
});

export class Text extends Content {
  #blocks: Node[] = [];
  #current: Node | undefined;
  #link: Link | undefined;
  #styled = false;
  #lines: Line[] = [];
  #height = 0;

  /** @internal */
  protected override read($: unknown, it: Dictionary): void {
    super.read($, it);
    if (given(it, "blocks")) this.blocks = it.blocks as TextNode[];
    else if (given(it, "string")) this.string = it.string as string;
    else if (given(it, "contents")) this.blocks = it.contents as TextNode[];
  }

  // Content

  get string(): string | undefined {
    const strings = allStrings(this.#blocks);
    return strings.length ? strings.join("") : undefined;
  }
  set string(string: string) {
    this.begin();
    this.#open(undefined, undefined);
    this.concat(string);
    this.#close();
    this.#finish();
  }

  get blocks(): TextNode[] {
    return this.#blocks.map(toTextNode);
  }
  set blocks(blocks: string | (string | TextNode)[]) {
    this.begin();
    this.#build(blocks, 0);
    this.#finish();
  }

  #build(parts: unknown, depth: number): void {
    if (!parts) return;
    if (depth === MAX_DEPTH) throw new Error("too deep");
    for (const part of Array.isArray(parts) ? (parts as unknown[]) : [parts]) {
      if (isObject(part)) {
        const { style, link, spans } = part as TextNode;
        this.#open(style, link);
        this.#build(spans, depth + 1);
        this.#close();
      } else if (depth) {
        this.concat(part as string);
      } else {
        this.#open(undefined, undefined);
        this.concat(part as string);
        this.#close();
      }
    }
  }

  begin(): void {
    this.#blocks = [];
    this.#current = this.#link = undefined;
  }

  beginBlock(style?: Style, link?: Link): void {
    if (this.#current) throw new Error("block inside block");
    this.#open(style, link);
  }

  beginSpan(style?: Style, link?: Link): void {
    if (!this.#current) throw new Error("span outside block");
    this.#open(style, link);
  }

  concat(string: string): void {
    if (!this.#current) throw new Error("string outside block");
    this.#current.parts.push(String(string));
  }

  endSpan(): void {
    if (!this.#current) throw new Error("no span");
    this.#close();
    if (!this.#current) throw new Error("span outside block");
  }

  endBlock(): void {
    if (!this.#current) throw new Error("no block");
    this.#close();
    if (this.#current) throw new Error("block inside block");
  }

  end(): void {
    if (this.#current) throw new Error("mismatch");
    this.#finish();
  }

  #open(style: Style | undefined, link: Link | undefined): void {
    if (link) {
      this.#link = link;
      link.putInto(this);
    }
    const node = newNode(this.#current, style || undefined, this.#link);
    (this.#current?.parts ?? this.#blocks).push(node);
    this.#current = node;
  }

  #close(): void {
    // As on the watch, the link stays for what comes next in the same block.
    this.#link = this.#current!.link;
    this.#current = this.#current!.parent;
  }

  #finish(): void {
    if (this.application) this.#combineStyles();
    this.reflow(RESIZED, RESIZED);
  }

  // Styles

  /** @internal */
  override bind(application: Application): void {
    super.bind(application);
    this.#combineStyles();
  }

  /** @internal */
  override restyle(): void {
    this.#combineStyles();
    this.invalidate();
    this.reflow(RESIZED, RESIZED);
  }

  #combineStyles(): void {
    this.#styled = true;
    const combine = (node: Node, outer: Style[]): void => {
      const styles = node.style ? [...outer, node.style] : outer;
      node.combined = styles.length ? Style.combine(styles) : undefined;
      if (node.combined) void node.combined.font;
      else this.#styled = false;
      for (const part of node.parts) if (typeof part !== "string") combine(part, styles);
    };
    for (const block of this.#blocks) combine(block, this.styles);
  }

  // Layout

  /** @internal */
  protected override naturalSize(direction: Direction): number {
    return direction === VERTICAL ? this.#height : super.naturalSize(direction);
  }

  /** @internal The height is only known once the width is. */
  override fitAxis(direction: Direction): void {
    super.fitAxis(direction);
    if (direction === VERTICAL) return;
    this.#lines = [];
    this.#height = 0;
    const { length: width } = this.axes[HORIZONTAL];
    if (width && this.#styled) this.#breakLines(width);
    if (this.axes[VERTICAL].size === undefined) this.reflow(0, RESIZED);
  }

  #breakLines(width: number): void {
    const breaker = new LineBreaker(width);
    const append = (node: Node): void => {
      for (const part of node.parts) {
        if (typeof part === "string") breaker.append(part, node);
        else append(part);
      }
    };
    let below = 0;
    for (const block of this.#blocks) {
      const { top, bottom } = block.combined!.allMargins;
      breaker.y += Math.max(top, below);
      breaker.beginBlock(block.combined!);
      append(block);
      breaker.endLine();
      below = bottom;
    }
    this.#lines = breaker.lines;
    this.#height = breaker.y + below;
  }

  /** Goes over the pieces of a line that have one style. */
  *#pieces({ x, space, tokens }: Line): Generator<{ x: number; width: number; text: string; node: Node }> {
    let fraction = 0;
    let piece: { x: number; width: number; text: string; node: Node } | undefined;
    for (const { text, width, node, isSpace } of tokens) {
      const stretches = isSpace && space !== undefined;
      if (piece && (stretches || piece.node !== node)) {
        yield piece;
        piece = undefined;
      }
      if (stretches) {
        fraction += space;
        x += Math.floor(fraction / FIXED);
        fraction -= Math.floor(fraction / FIXED) * FIXED;
        continue;
      }
      piece ??= { x, width: 0, text: "", node };
      piece.text += text;
      piece.width += width;
      x += width;
    }
    if (piece) yield piece;
  }

  /** @internal */
  protected override draw(view: View, area: Rect): void {
    super.draw(view, area);
    for (const line of this.#lines) {
      if (line.top >= area.y + area.height || line.bottom <= area.y) continue;
      for (const { x, text, node } of this.#pieces(line)) {
        const { font } = node.combined!;
        const state = (node.link ?? this).state;
        view.drawText(node.combined!.colorAt(state), font, text, x, line.base - font.ascent);
      }
    }
  }

  /** @internal */
  override hitInside(x: number, y: number): TouchTarget | undefined {
    if (!this.active || !this.covers(x, y)) return undefined;
    for (const line of this.#lines) {
      if (y < line.top || y > line.bottom) continue;
      for (const { x: left, width, node } of this.#pieces(line)) {
        if (x >= left && x < left + width) return node.link ?? this;
      }
    }
    return this;
  }
}
