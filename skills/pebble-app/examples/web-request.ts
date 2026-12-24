// The temperature from a web service, once an hour, with the last value kept.
// Needs the phone's proxy and the Internet permission: see references/phone.md.
import Poco from "commodetto/Poco";

const HOST = "https://api.open-meteo.com";
const PATH = "/v1/forecast?latitude=52.37&longitude=4.89&current=temperature_2m";
const KEY = "temperature";
/** A request right after the phone connects crashes the app with "output_begin failed". */
const SETTLE = 1000;
/** A request that fails on the phone never ends, so the app has to give up by itself. */
const TIMEOUT = 20_000;
const RETRY = 60_000;

const render = new Poco(screen);
const black = render.makeColor("black");
const white = render.makeColor("white");
const font = new render.Font("Gothic-Bold", 28);

let text = localStorage.getItem(KEY) ?? "--";
let timer: number | undefined;
let busy = false;

function draw(): void {
  render.begin();
  render.fillRectangle(black, 0, 0, render.width, render.height);
  render.drawText(text, font, white, (render.width - render.getTextWidth(text, font)) / 2, 90);
  render.end();
}

async function request(): Promise<string> {
  const response = await fetch(HOST + PATH);
  if (!response.ok) throw new Error(`status ${response.status}`);
  const { current } = await response.json();
  return `${Math.round(current.temperature_2m)}°C`;
}

async function load(): Promise<void> {
  if (busy || !watch.connected.pebblekit) return;
  busy = true;
  let limit: number | undefined;
  const tooLong = new Promise<never>((_, reject) => {
    limit = setTimeout(() => reject(new Error("no answer")), TIMEOUT);
  });
  try {
    text = await Promise.race([request(), tooLong]);
    localStorage.setItem(KEY, text);
    draw();
  } catch (error) {
    console.log(`request failed: ${error}`);
    schedule(RETRY);
  } finally {
    clearTimeout(limit);
    busy = false;
  }
}

function schedule(delay: number): void {
  clearTimeout(timer);
  timer = setTimeout(load, delay);
}

draw();
watch.addEventListener("connected", () => schedule(SETTLE));
// Also runs right away, which makes the first request.
watch.addEventListener("hourchange", () => schedule(SETTLE));
