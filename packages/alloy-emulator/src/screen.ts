import { Framebuffer } from "./framebuffer.js";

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
