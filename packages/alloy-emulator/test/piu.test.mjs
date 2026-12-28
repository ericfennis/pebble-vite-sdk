import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { loadFonts } from "../dist/fonts.js";
import { Framebuffer } from "../dist/framebuffer.js";
import { useHost } from "../dist/piu/application.js";
import { easings } from "../dist/piu/easing.js";
import { piu } from "../dist/piu/index.js";
import { parseFont } from "../dist/piu/style.js";
import { packImage } from "../dist/piu/texture.js";
import Timeline from "../dist/piu/timeline.js";
import { View } from "../dist/piu/view.js";

const { Application, Behavior, Column, Container, Content, Label, Row, Scroller, Skin, Style, Text, Transition } = piu;

const COLORS = { 0xff: ".", 0xf0: "R", 0xc3: "B", 0xc0: "#", 0xcf: "C" };

let screen;
let app;
let link;
let closed;

/** A font of 14 pixels high, in which every character is a dot and 5 pixels wide. */
function dotFont() {
  const characters = Array.from({ length: 95 }, (_, i) => 32 + i);
  const data = [0, 0, 0, 0];
  const table = characters.flatMap((codepoint, i) => {
    data.push(1, 1, 0, 0, 5, codepoint === 32 ? 0 : 1);
    const offset = 4 + i * 6;
    return [codepoint, 0, offset & 255, offset >> 8, 0, 0];
  });
  const header = [3, 14, characters.length, 0, 0xaf, 0x25, 2, 2, 10, 0];
  return Uint8Array.from([...header, ...new Array(8).fill(0), ...table, ...data]).buffer;
}

beforeEach(async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  t.mock.method(performance, "now", () => Date.now());
  // Two fonts are outline fonts, which only a browser can read.
  globalThis.document = { createElement: () => ({ getContext() {} }), fonts: { add() {} } };
  globalThis.FontFace = class {
    load() {}
  };
  await loadFonts(async () => dotFont());
  start(20, 12);
});

function start(width, height) {
  screen = new Framebuffer(width, height);
  closed = false;
  useHost({
    view: new View(screen),
    size: () => [width, height],
    present() {},
    close: () => (closed = true),
    connect: (application) => (link = application),
  });
}

const fill = (color) => new Skin({ fill: color });
const box = (it, color = "red") => new Content(null, { ...it, skin: fill(color) });
const boxes = ({ x, y, width, height }) => [x, y, width, height];

function show(contents, it) {
  app = new Application(null, { skin: fill("white"), ...it, contents });
  return app;
}

/** Runs the clocks, a step at a time because timers start other timers. */
function wait(t, time = 1) {
  for (let i = 0; i < time; i++) t.mock.timers.tick(1);
}

function draw(t) {
  wait(t, 2);
  const rows = Array.from({ length: screen.height }, (_, y) => screen.pixels.subarray(y * screen.width, (y + 1) * screen.width));
  return rows.map((row) => Array.from(row, (pixel) => COLORS[pixel] ?? "?").join(""));
}

test("places contents by their sides and size", () => {
  const contents = [
    box({ left: 1, top: 2, width: 3, height: 4 }),
    box({ right: 1, bottom: 2, width: 3, height: 4 }),
    box({ left: 1, right: 2, top: 3, bottom: 4 }),
    box({ width: 5, height: 4 }),
  ];
  show(contents);
  assert.deepEqual(contents.map((content) => boxes(content.bounds)), [
    [1, 2, 3, 4],
    [16, 6, 3, 4],
    [1, 3, 17, 5],
    [8, 4, 5, 4],
  ]);
});

test("containers grow around their contents and keep up with changes", (t) => {
  const inner = box({ left: 2, top: 1, width: 3, height: 3 });
  const outer = new Container(null, { left: 1, top: 1, contents: [inner] });
  show([outer]);
  assert.deepEqual(boxes(outer.bounds), [1, 1, 5, 4]);
  inner.width = 6;
  draw(t);
  assert.deepEqual(boxes(outer.bounds), [1, 1, 8, 4]);
  outer.remove(inner);
  draw(t);
  assert.deepEqual([outer.width, outer.length, inner.container], [0, 0, undefined]);
});

test("columns and rows divide the space that is left", () => {
  const column = [box({ height: 2 }), box({ top: 0, bottom: 0 }), box({ top: 0, bottom: 0 })];
  const row = [box({ width: 4 }), box({ left: 0, right: 0 })];
  show([
    new Column(null, { left: 0, width: 5, top: 0, bottom: 0, contents: column }),
    new Row(null, { left: 5, right: 0, top: 0, height: 3, contents: row }),
  ]);
  assert.deepEqual(column.map(({ y, height }) => [y, height]), [[0, 2], [2, 5], [7, 5]]);
  assert.deepEqual(row.map(({ x, width }) => [x, width]), [[5, 4], [9, 11]]);
});

test("draws from back to front and inside clips", (t) => {
  start(8, 4);
  const clipped = new Container(null, { left: 1, top: 1, width: 3, height: 2, clip: true, contents: [box({ left: 1, top: 0, width: 6, height: 9 })] });
  show([box({ left: 0, top: 0, width: 2, height: 2 }, "blue"), clipped]);
  assert.deepEqual(draw(t), ["BB......", "BBRR....", "..RR....", "........"]);
  app.remove(app.first);
  assert.deepEqual(draw(t), ["........", "..RR....", "..RR....", "........"]);
});

test("a scroller stays inside its contents, or goes round", (t) => {
  const make = (looping) => new Scroller(null, { left: 0, top: 0, width: 5, height: 10, looping, contents: [box({ left: 0, top: 0, width: 5, height: 25 })] });
  const [stops, loops] = [make(false), make(true)];
  show([stops, loops]);
  stops.scrollBy(0, 40);
  loops.scrollBy(0, 30);
  draw(t);
  assert.deepEqual(stops.scroll, { x: 0, y: 15 });
  stops.reveal({ x: 0, y: 3, width: 1, height: 4 });
  assert.equal(stops.scroll.y, 3);
  assert.equal(loops.scroll.y, 5);
  draw(t);
  assert.equal(stops.first.y, -3);
});

test("templates add their contents to those of the app", () => {
  const Card = Container.template(($) => ({ left: 0, top: 0, name: "card", contents: [box({ width: $, height: 1 })] }));
  const card = new Card(4, { name: "own", contents: [box({ width: 9, height: 1 })] });
  show([card]);
  assert.deepEqual([card.name, card.length, card.width], ["own", 2, 9]);
  assert.ok(card instanceof Container);
});

test("behaviors hear of events, with bubble, distribute and defer", (t) => {
  const heard = [];
  class Listener extends Behavior {
    onCreate(content, $) {
      this.name = $;
    }
    onCall(content, ...extras) {
      heard.push([this.name, ...extras]);
      return this.name === "outer";
    }
  }
  const inner = new Content("inner", { Behavior: Listener });
  const outer = new Container("outer", { Behavior: Listener, contents: [inner] });
  show([outer]);
  inner.bubble("onCall", 1);
  outer.distribute("onCall", 2);
  inner.defer("onCall", 3);
  assert.deepEqual(heard.splice(0), [["inner", 1], ["outer", 1], ["inner", 2], ["outer", 2]]);
  wait(t, 20);
  assert.deepEqual(heard, [["inner", 3]]);
});

test("buttons go up from the focus, and back closes the app", () => {
  const heard = [];
  class Buttons extends Behavior {
    onPressSelect() {
      heard.push("select");
      return true;
    }
    onReleaseUp() {
      heard.push("up");
    }
  }
  const content = new Content(null, { Behavior: Buttons });
  show([content]);
  link.button(true, "select");
  assert.deepEqual(heard, []);
  content.focus();
  link.button(true, "select");
  link.button(false, "up");
  assert.deepEqual(heard, ["select", "up"]);
  assert.equal(closed, false);
  link.button(true, "back");
  assert.equal(closed, true);
});

test("touches go to the active content under the finger", (t) => {
  const heard = [];
  class Finger extends Behavior {
    onTouchBegan(content, id, x, y) {
      heard.push(["began", x, y]);
    }
    onTouchMoved(content, id, x, y) {
      heard.push(["moved", x, y]);
    }
    onTouchEnded(content, id, x, y) {
      heard.push(["ended", x, y]);
    }
  }
  show([
    new Content(null, { left: 0, top: 0, width: 10, height: 10, active: true, Behavior: Finger }),
    new Content(null, { left: 0, top: 0, width: 10, height: 10 }),
  ]);
  link.touchBegan(0, 15, 5);
  link.touchEnded(0, 15, 5);
  assert.deepEqual(heard, []);
  link.touchBegan(0, 5, 5);
  link.touchMoved(0, 6, 5);
  link.touchMoved(0, 7, 5);
  wait(t, 20);
  link.touchEnded(0, 8, 5);
  assert.deepEqual(heard, [["began", 5, 5], ["moved", 7, 5], ["ended", 8, 5]]);
});

test("a content's clock runs until its duration", (t) => {
  const heard = [];
  class Clock extends Behavior {
    onTimeChanged(content) {
      heard.push(content.fraction);
    }
    onFinished(content) {
      heard.push(content.running);
    }
  }
  const content = new Content(null, { Behavior: Clock });
  show([content]);
  content.interval = 20;
  content.duration = 60;
  content.start();
  wait(t, 100);
  assert.ok(heard.length >= 3 && heard.at(-2) === 1, String(heard));
  assert.equal(heard.at(-1), false);
});

test("a transition runs once, from 0 to 1", (t) => {
  const steps = [];
  class Swap extends Transition {
    onBegin(container, by) {
      steps.push("begin");
      this.container = container;
      this.by = by;
    }
    onEnd(container) {
      steps.push("end");
      container.replace(container.first, this.by);
    }
    onStep(fraction) {
      steps.push(fraction);
    }
  }
  const by = box({ width: 3, height: 3 });
  const container = new Container(null, { left: 0, top: 0, contents: [box({ width: 5, height: 5 })] });
  show([container]);
  container.run(new Swap(100), by);
  assert.equal(container.transitioning, true);
  wait(t, 200);
  assert.deepEqual([steps[0], steps[1], steps.at(-2), steps.at(-1)], ["begin", 0, 1, "end"]);
  assert.deepEqual(steps.slice(1, -1), steps.slice(1, -1).sort());
  assert.equal(container.transitioning, false);
  assert.equal(container.first, by);
});

test("reads fonts as CSS writes them", () => {
  assert.deepEqual(parseFont("bold 18px Gothic"), { weight: 7, size: { px: 18 }, family: "Gothic" });
  assert.throws(() => new Style({ font: "19px Gothic" }).measure("a"), /font not found: Gothic-Regular-19\.fnt/);
  assert.throws(() => new Style({ horizontal: "middle" }), /invalid horizontal alignment/);
  const style = new Style({ font: "bold 14px Gothic", left: 2, bottom: 3 });
  assert.deepEqual([style.weight, style.size, style.family, style.margins], [700, "14px", "Gothic", { left: 2, bottom: 3 }]);
  assert.deepEqual(style.measure("abc"), { width: 17, height: 17 });
});

test("values that are undefined count, as on the watch", () => {
  assert.throws(() => new Skin({ fill: undefined }), /invalid color/);
  const content = box({ left: undefined, width: 3, height: 3 });
  show([content]);
  assert.equal(content.x, 0);
});

test("fills are whole colours, white below half, or nothing", (t) => {
  start(3, 1);
  const pixel = (left, color) => box({ left, top: 0, width: 1, height: 1 }, color);
  show([pixel(0, "#ff000080"), pixel(1, "#ff00007f"), pixel(2, "#ff00003f")], { skin: fill("blue") });
  assert.deepEqual(draw(t), ["R.B"]);
});

test("contents take over the style of what is around them", () => {
  const label = new Label(null, { string: "abc", style: new Style({ left: 4 }) });
  show([label], { style: new Style({ font: "14px Gothic", right: 1 }) });
  assert.deepEqual([label.width, label.height], [20, 14]);
});

test("text breaks at spaces and new lines", () => {
  const text = (string, it) => new Text(null, { left: 0, width: 50, top: 0, string, ...it });
  const style = new Style({ font: "14px Gothic", horizontal: "left" });
  const [one, two, forced, long] = [text("abc def"), text("abcd efgh ijk"), text("a\nb\nc"), text("abcdefghijklmnop")];
  show([one, two, forced, long], { style });
  assert.deepEqual([one, two, forced, long].map(({ height }) => height / 14), [1, 2, 3, 1]);
  one.string = "abc def ghi jkl";
  assert.equal(one.string, "abc def ghi jkl");
});

test("textures keep the parts that the manifest asks for", () => {
  const rgba = Uint8ClampedArray.from([255, 0, 0, 255, 255, 255, 255, 100]);
  const pack = (it) => [...packImage(rgba, 2, 1, { name: "a", url: "", color: true, alpha: true, monochrome: false, ...it }).pixels];
  assert.deepEqual(pack(), [0xf0, 0x7f, 0xc0, 0xc0]);
  assert.deepEqual(pack({ alpha: false }).length, 2);
  assert.deepEqual(pack({ color: false }), [0xc0, 0x40, 0xc0, 0xc0]);
  assert.equal(pack({ monochrome: true, alpha: false }).length, 32);
  assert.throws(() => new piu.Texture("none.png"), /Texture none\.png not found/);
});

test("says which parts are missing", () => {
  assert.throws(() => new piu.SVGImage(null, {}), /SVGImage is not in the preview yet/);
});

test("a timeline moves properties one after another", () => {
  const target = { a: 0, b: 10 };
  const timeline = new Timeline().to(target, { a: 100 }, 200).on(target, { b: [0, 10, 40] }, 100);
  assert.equal(timeline.duration, 300);
  timeline.seekTo(50);
  assert.equal(target.a, 25);
  timeline.seekTo(275);
  assert.deepEqual(target, { a: 100, b: 25 });
  timeline.fraction = 0;
  assert.deepEqual(target, { a: 0, b: 0 });
});

test("easings begin at 0 and end at 1", () => {
  for (const [name, ease] of Object.entries(easings)) {
    // Moddable's own slip: this one begins below 0.
    if (name !== "backEaseInOut") assert.ok(Math.abs(ease(0)) < 1e-9, name);
    assert.ok(Math.abs(ease(1) - 1) < 1e-9, name);
  }
});
