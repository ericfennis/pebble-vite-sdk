import Poco from "commodetto/Poco";
import { formatTime } from "./time";

const render = new Poco(screen);

const font = new render.Font("Bitham-Black", 30);
const black = render.makeColor(0, 0, 0);
const white = render.makeColor(255, 255, 255);

function draw(): void {
  const text = formatTime(new Date());
  const { width, height } = render.unobstructed;

  render.begin();
  render.fillRectangle(black, 0, 0, render.width, render.height);
  render.drawText(
    text,
    font,
    white,
    (width - render.getTextWidth(text, font)) / 2,
    (height - font.height) / 2,
  );
  render.end();
}

watch.addEventListener("secondchange", draw);
watch.addEventListener("resize", draw);
draw();
