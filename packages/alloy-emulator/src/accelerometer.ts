/** The browser's `embedded:sensor/Accelerometer`. */
import type { AccelerometerSample, TapDirection } from "embedded:sensor/Accelerometer";
import { device } from "./device.js";
import { Sensor, type SensorOptions } from "./sensor.js";

/** What PebbleOS measures: a thousandth of gravity, negative on the axis that points up. */
const GRAVITY = -1000;
const open = new Set<unknown>();

interface Options extends SensorOptions<Accelerometer> {
  onTap?(this: Accelerometer, direction: TapDirection): void;
  onDoubleTap?(this: Accelerometer, direction: TapDirection): void;
}

/** The rates that the watch's sensor has. */
const nearestRate = (hz: number): number => (hz <= 15 ? 10 : hz <= 35 ? 25 : hz <= 75 ? 50 : 100);

class Accelerometer extends Sensor<AccelerometerSample> {
  #timer: ReturnType<typeof setInterval> | undefined;

  constructor(options: Options = {}) {
    super(open, options);
    const { onTap, onDoubleTap } = options;
    if (onTap) this.onClose(device.on("shake", () => onTap.call(this, "x+")));
    if (onDoubleTap) this.onClose(device.on("doubleTap", () => onDoubleTap.call(this, "z+")));
    this.onClose(() => clearInterval(this.#timer));
    this.#start(25);
  }

  configure({ hz }: { hz?: number }): void {
    this.assertOpen();
    if (hz !== undefined) this.#start(nearestRate(hz));
  }

  #start(hz: number): void {
    clearInterval(this.#timer);
    if (this.listens) this.#timer = setInterval(() => this.update(), 1000 / hz);
  }

  protected read(): AccelerometerSample {
    const right = (device.state.tiltRight * Math.PI) / 180;
    const forward = (device.state.tiltForward * Math.PI) / 180;
    // Adding 0 turns -0 into 0.
    return {
      x: Math.round(-GRAVITY * Math.sin(right) * Math.cos(forward)) + 0,
      y: Math.round(-GRAVITY * Math.sin(forward)) + 0,
      z: Math.round(GRAVITY * Math.cos(right) * Math.cos(forward)) + 0,
    };
  }
}

const Checked: typeof import("embedded:sensor/Accelerometer").default = Accelerometer;
export default Checked;
