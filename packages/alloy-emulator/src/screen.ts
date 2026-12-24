import { device } from "./device.js";
import { Framebuffer } from "./framebuffer.js";

/** Rows that the timeline peek covers at the bottom; it only appears over watchfaces. */
export const peekHeight = (): number => (device.watchface && device.state.timelinePeek ? 59 : 0);

/** Stands in for the watch's `screen` global. Pebble Time 2 (emery). */
export class EmulatedScreen implements AlloyScreen {
  readonly width = 200;
  readonly height = 228;
  readonly round = false;
  readonly color = true;
  readonly framebuffer = new Framebuffer(this.width, this.height);
  /** Called when the app finishes a frame. */
  onFrame: () => void = () => {};
}
