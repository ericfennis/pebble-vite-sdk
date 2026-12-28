/**
 * Draws the timeline peek: the bar in which the watch announces an event over
 * the bottom of a watchface. The app never sees it in its own screen memory.
 */
import { OPAQUE, colorFromRGB } from "./color.js";
import { EmulatedFont } from "./fonts.js";
import type { Framebuffer } from "./framebuffer.js";
import { fillRect } from "./raster.js";
import { PEEK_HEIGHT, type Platform, WATCHES } from "./watches.js";

const TITLE = "Phone Alarm";
const SUBTITLE = "In 1 minute";

const BLACK = OPAQUE;
const WHITE = 0xff;
const BLUE = colorFromRGB(0x00, 0xaa, 0xff);

const MARGIN = 5;

/** An alarm clock: "#" is black and "." is white. */
const ICON = [
  "   ###               ###   ",
  "  #   ##           ##   #  ",
  " #   #               #   # ",
  " #  #    #########    #  # ",
  " # #   ##.........##   # # ",
  "  #   #.............#   #  ",
  "     #...............#     ",
  "    #.................#    ",
  "   #..........#........#   ",
  "   #..........#........#   ",
  "  #...........#.........#  ",
  "  #...........#.........#  ",
  "  #...........#.........#  ",
  "  #...........#.........#  ",
  "  #..........#..........#  ",
  "  #.........#...........#  ",
  "  #........#............#  ",
  "   #......#............#   ",
  "   #...................#   ",
  "    #.................#    ",
  "     #...............#     ",
  "      #.............#      ",
  "     # ##.........## #     ",
  "    #    #########    #    ",
  "   #                   #   ",
];

function drawIcon(fb: Framebuffer, left: number, top: number): void {
  ICON.forEach((row, y) =>
    [...row].forEach((pixel, x) => {
      if (pixel !== " ") fb.plot(left + x, top + y, pixel === "#" ? BLACK : WHITE);
    }),
  );
}

export function drawPeek(fb: Framebuffer, platform: Platform): void {
  const { round, peekTop } = WATCHES[platform];
  const { width } = fb;
  const iconBox = round ? 51 : 34;
  const border = round ? 1 : 2;
  const fill = (color: number, x: number, y: number, w: number, h: number): void =>
    fillRect(fb, color, { x, y: peekTop + y, width: w, height: h });

  fill(WHITE, 0, 0, width, PEEK_HEIGHT);
  fill(BLUE, width - iconBox, 0, iconBox, PEEK_HEIGHT);
  fill(BLACK, 0, 0, width, border);
  // The round watch shows the app again below the bar.
  if (round) fill(BLACK, 0, PEEK_HEIGHT - border, width, border);

  const text = (string: string, font: EmulatedFont, y: number): void => {
    const x = round ? width - iconBox - MARGIN - font.measure(string) : MARGIN;
    font.render(string, (px, py) => fb.plot(x + px, peekTop + y + py, BLACK));
  };
  text(TITLE, new EmulatedFont("Gothic-Bold", 28), 3);
  text(SUBTITLE, new EmulatedFont("Gothic-Regular", 24), 27);
  const iconLeft = width - iconBox + (round ? MARGIN : (iconBox - ICON[0]!.length) >> 1);
  drawIcon(fb, iconLeft, peekTop + ((PEEK_HEIGHT - ICON.length) >> 1));
}
