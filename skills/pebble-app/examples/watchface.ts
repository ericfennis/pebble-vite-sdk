// A watchface: time, date and battery. Redraws once a minute.
import Poco from "commodetto/Poco";
import Battery from "embedded:sensor/Battery";

const render = new Poco(screen);
const black = render.makeColor("black");
const white = render.makeColor("white");
const gray = render.makeColor("light gray");
const green = render.makeColor("islamic green");
const red = render.makeColor("red");
const timeFont = new render.Font("Roboto-Bold", 49);
const dateFont = new render.Font("Gothic-Bold", 24);

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const GAP = 6;
const BAR = { width: 80, height: 6 };

let now = new Date();
let percent = 0;

function centered(text: string, font: InstanceType<typeof render.Font>, color: typeof white, y: number): void {
  render.drawText(text, font, color, (render.width - render.getTextWidth(text, font)) / 2, y);
}

function draw(): void {
  const hours = watch.hour12 ? now.getHours() % 12 || 12 : String(now.getHours()).padStart(2, "0");
  const time = `${hours}:${String(now.getMinutes()).padStart(2, "0")}`;
  const date = `${DAYS[now.getDay()]} ${now.getDate()} ${MONTHS[now.getMonth()]}`;

  // The block is centred in the part that the timeline peek leaves free.
  const block = timeFont.height + GAP + dateFont.height + 2 * GAP + BAR.height;
  let y = (render.unobstructed.height - block) / 2;

  render.begin();
  render.fillRectangle(black, 0, 0, render.width, render.height);
  centered(time, timeFont, white, y);
  y += timeFont.height + GAP;
  centered(date, dateFont, gray, y);
  y += dateFont.height + 2 * GAP;
  const x = (render.width - BAR.width) / 2;
  render.fillRectangle(gray, x, y, BAR.width, BAR.height);
  render.fillRectangle(percent > 20 ? green : red, x, y, (BAR.width * percent) / 100, BAR.height);
  render.end();
}

// Keep the sensor open: it reports every change.
const battery = new Battery({
  onSample() {
    percent = this.sample()?.percent ?? percent;
    draw();
  },
});
percent = battery.sample()?.percent ?? 0;

watch.addEventListener("resize", draw);
// Also runs right away, so this is the first draw too.
watch.addEventListener("minutechange", ({ date }) => {
  now = date;
  draw();
});
