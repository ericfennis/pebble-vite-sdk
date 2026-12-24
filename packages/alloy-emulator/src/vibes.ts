/** The browser's `pebble/vibes`. */
import { device } from "./device.js";

class Vibes {
  static cancel(): void {
    device.emit("vibrate", []);
  }
  static shortPulse(): void {
    device.emit("vibrate", [250]);
  }
  static longPulse(): void {
    device.emit("vibrate", [500]);
  }
  static doublePulse(): void {
    device.emit("vibrate", [100, 100, 100]);
  }
  static pattern(durations: number[]): void {
    device.emit("vibrate", Array.from(durations, (ms) => Math.trunc(ms)));
  }
}

const Checked: typeof import("pebble/vibes").default = Vibes;
export default Checked;
