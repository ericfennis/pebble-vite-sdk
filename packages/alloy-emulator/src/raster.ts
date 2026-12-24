/**
 * Shape drawing. Geometry (which pixels a radius or width reaches) follows
 * PebbleOS. Edges are smoothed with the same four levels, but from the distance
 * to the shape rather than the firmware's fixed-point tables, so single edge
 * pixels of thick lines and curves can differ from the watch.
 */
import { type Framebuffer, type Rect, intersect } from "./framebuffer.js";

export const TOP_LEFT = 1;
export const TOP_RIGHT = 2;
export const BOTTOM_LEFT = 4;
export const BOTTOM_RIGHT = 8;
export const ALL_CORNERS = 15;

/** Coverage (0 to 1, clamped here) to one of the four levels. */
const toLevel = (coverage: number): number =>
  Math.round(Math.min(1, Math.max(0, coverage)) * 3);

function shade(
  fb: Framebuffer,
  area: Rect,
  color: number,
  coverage: (x: number, y: number) => number,
): void {
  const { x, y, width, height } = intersect(area, fb.clip);
  for (let py = y; py < y + height; py++) {
    for (let px = x; px < x + width; px++) {
      fb.plot(px, py, color, toLevel(coverage(px, py)));
    }
  }
}

export function fillRect(fb: Framebuffer, color: number, rect: Rect): void {
  shade(fb, rect, color, () => 1);
}

function clampRadius(rect: Rect, corners: number, radius: number): number {
  if (!corners || radius <= 0) return 0;
  const shortest = Math.min(rect.width, rect.height);
  return shortest >= 2 * radius ? radius : Math.trunc(shortest / 2);
}

/**
 * Offset of a pixel from the centre of the corner arc it falls in, or
 * undefined when it lies outside the corners in `mask`.
 */
function cornerOffset(
  { x, y, width, height }: Rect,
  radius: number,
  mask: number,
  px: number,
  py: number,
): number | undefined {
  const left = px < x + radius;
  const right = px >= x + width - radius;
  const top = py < y + radius;
  const bottom = py >= y + height - radius;
  if ((!left && !right) || (!top && !bottom)) return undefined;
  const corner = top ? (left ? TOP_LEFT : TOP_RIGHT) : left ? BOTTOM_LEFT : BOTTOM_RIGHT;
  if (!(mask & corner)) return undefined;
  const cx = left ? x + radius : x + width - radius - 1;
  const cy = top ? y + radius : y + height - radius - 1;
  return Math.hypot(px - cx, py - cy);
}

export function fillRoundRect(
  fb: Framebuffer,
  color: number,
  rect: Rect,
  radius: number,
  corners: number,
): void {
  const r = clampRadius(rect, corners, radius);
  shade(fb, rect, color, (px, py) => {
    const d = cornerOffset(rect, r, corners, px, py);
    return d === undefined ? 1 : r + 1 - d;
  });
}

export function frameRoundRect(
  fb: Framebuffer,
  color: number,
  rect: Rect,
  radius: number,
): void {
  const r = clampRadius(rect, ALL_CORNERS, radius);
  const { x, y, width, height } = rect;
  shade(fb, rect, color, (px, py) => {
    const d = cornerOffset(rect, r, ALL_CORNERS, px, py);
    if (d !== undefined) return 1 - Math.abs(d - r);
    return px === x || py === y || px === x + width - 1 || py === y + height - 1 ? 1 : 0;
  });
}

/** One pixel wide: the Wu algorithm, with four levels as on the watch. */
function thinLine(
  fb: Framebuffer,
  color: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): void {
  if (y0 > y1) [x0, y0, x1, y1] = [x1, y1, x0, y0];
  const dx = Math.abs(x1 - x0);
  const dy = y1 - y0;
  const step = x1 >= x0 ? 1 : -1;
  const length = Math.max(dx, dy);

  fb.plot(x0, y0, color);
  fb.plot(x1, y1, color);
  if (dx === 0 || dy === 0 || dx === dy) {
    for (let i = 1; i < length; i++) {
      fb.plot(x0 + (dx ? i * step : 0), y0 + (dy ? i : 0), color);
    }
    return;
  }

  // Advance one pixel along the long axis; the fraction along the short one
  // splits the colour over two neighbours.
  const slope = Math.trunc((Math.min(dx, dy) * 0x10000) / length);
  for (let i = 1; i < length; i++) {
    const position = slope * i;
    const whole = position >> 16;
    const fraction = (position & 0xffff) >> 14;
    if (dy > dx) {
      fb.plot(x0 + whole * step, y0 + i, color, 3 - fraction);
      fb.plot(x0 + (whole + 1) * step, y0 + i, color, fraction);
    } else {
      fb.plot(x0 + i * step, y0 + whole, color, 3 - fraction);
      fb.plot(x0 + i * step, y0 + whole + 1, color, fraction);
    }
  }
}

export function drawLine(
  fb: Framebuffer,
  color: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
): void {
  if (thickness <= 1) {
    thinLine(fb, color, x0, y0, x1, y1);
    return;
  }
  // The watch rounds even widths up, and gives thick lines round ends.
  const half = (thickness % 2 ? thickness : thickness + 1) / 2;
  const reach = Math.ceil(half);
  const dx = x1 - x0;
  const dy = y1 - y0;
  const lengthSquared = dx * dx + dy * dy;
  const area = {
    x: Math.min(x0, x1) - reach,
    y: Math.min(y0, y1) - reach,
    width: Math.abs(dx) + 2 * reach + 1,
    height: Math.abs(dy) + 2 * reach + 1,
  };
  shade(fb, area, color, (px, py) => {
    const along = lengthSquared ? ((px - x0) * dx + (py - y0) * dy) / lengthSquared : 0;
    const t = Math.min(1, Math.max(0, along));
    return half + 0.5 - Math.hypot(px - x0 - t * dx, py - y0 - t * dy);
  });
}

/**
 * A filled circle or pie slice. Angles are in degrees, clockwise from 12 o'clock.
 * The circle is 2 * radius pixels wide, so its centre lies between pixels.
 */
export function fillRadial(
  fb: Framebuffer,
  color: number,
  cx: number,
  cy: number,
  radius: number,
  from: number,
  to: number,
): void {
  if (to < from) {
    // PebbleOS asserts here, which closes the app.
    throw new Error(`drawCircle: endAngle (${to}) is smaller than startAngle (${from})`);
  }
  const sweep = to - from;
  if (radius <= 0 || sweep === 0) return;
  const start = ((from % 360) + 360) % 360;

  const inSlice = (dx: number, dy: number): boolean => {
    const angle = (Math.atan2(dx, -dy) * 180) / Math.PI;
    return (angle - start + 720) % 360 <= sweep;
  };
  const sliceCoverage = (dx: number, dy: number): number => {
    if (sweep >= 360) return 1;
    let inside = 0;
    for (const oy of [-0.375, -0.125, 0.125, 0.375]) {
      for (const ox of [-0.375, -0.125, 0.125, 0.375]) {
        if (inSlice(dx + ox, dy + oy)) inside++;
      }
    }
    return inside / 16;
  };

  const area = { x: cx - radius, y: cy - radius, width: radius * 2, height: radius * 2 };
  shade(fb, area, color, (px, py) => {
    const dx = px - cx + 0.5;
    const dy = py - cy + 0.5;
    const edge = Math.min(1, radius + 0.5 - Math.hypot(dx, dy));
    return edge <= 0 ? 0 : edge * sliceCoverage(dx, dy);
  });
}
