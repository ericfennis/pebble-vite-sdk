import { device } from "./device.js";
import { Framebuffer } from "./framebuffer.js";
import { WATCHES } from "./watches.js";

/** The timeline peek only appears over watchfaces. */
export const peekVisible = (): boolean => device.watchface && device.state.timelinePeek;

/** The rows above the timeline peek, or all of them. */
export function unobstructedHeight(): number {
  const { height, peekTop } = WATCHES[device.platform];
  return peekVisible() ? peekTop : height;
}

/** Stands in for the watch's `screen` global. */
export class EmulatedScreen implements AlloyScreen {
  readonly width: number = WATCHES[device.platform].width;
  readonly height: number = WATCHES[device.platform].height;
  readonly round: boolean = WATCHES[device.platform].round;
  readonly color = true;
  readonly framebuffer = new Framebuffer(this.width, this.height);
  /** Called when the app finishes a frame. */
  onFrame: () => void = () => {};
}
