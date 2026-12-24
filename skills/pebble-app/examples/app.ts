// An app: a counter with buttons and touch that remembers its value.
import Poco from "commodetto/Poco";
import Button from "pebble/button";
import Vibes from "pebble/vibes";

const render = new Poco(screen);
const black = render.makeColor("black");
const white = render.makeColor("white");
const blue = render.makeColor("cobalt blue");
const countFont = new render.Font("Bitham-Bold", 42);
const labelFont = new render.Font("Gothic-Bold", 18);

const KEY = "count";
const RESET = { width: 100, height: 40 };

// localStorage only holds text.
let count = Number(localStorage.getItem(KEY) ?? 0);

const resetArea = {
  x: (render.width - RESET.width) / 2,
  y: render.height - RESET.height - 30,
};

function centered(text: string, font: InstanceType<typeof render.Font>, color: typeof white, y: number): void {
  render.drawText(text, font, color, (render.width - render.getTextWidth(text, font)) / 2, y);
}

function draw(): void {
  render.begin();
  render.fillRectangle(white, 0, 0, render.width, render.height);
  centered(String(count), countFont, black, 60);
  render.drawRoundRect(resetArea.x, resetArea.y, RESET.width, RESET.height, blue, 8);
  centered("Reset", labelFont, white, resetArea.y + (RESET.height - labelFont.height) / 2);
  render.end();
}

function setCount(value: number): void {
  count = value;
  localStorage.setItem(KEY, String(count));
  draw();
}

function reset(): void {
  Vibes.shortPulse();
  setCount(0);
}

// Without "back" in the list, Back closes the app as people expect.
new Button({
  types: ["up", "down", "select"],
  single: { repeat: 150 },
  onPush(_down, type) {
    if (type === "select") reset();
    else setCount(count + (type === "up" ? 1 : -1));
  },
});

let touching = false;
new device.sensor.Touch({
  onSample() {
    const points = this.sample();
    if (!points) return;
    const point = points[0];
    // Only the first sample of a touch counts; an empty list is the finger lifting.
    const began = point && !touching;
    touching = Boolean(point);
    if (!began) return;
    const { x, y } = resetArea;
    if (point.x >= x && point.x < x + RESET.width && point.y >= y && point.y < y + RESET.height) reset();
  },
});

draw();
