/** The browser's `embedded:sensor/Accelerometer`. */
import type { AccelerometerSample, TapDirection } from "embedded:sensor/Accelerometer";
import { device } from "./device.js";
import { Sensor, type SensorOptions } from "./sensor.js";

const GRAVITY = 9.80665;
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

  /** Metres per second squared; 1 g on the axis that points up. */
  protected read(): AccelerometerSample {
    const right = (device.state.tiltRight * Math.PI) / 180;
    const forward = (device.state.tiltForward * Math.PI) / 180;
    return {
      x: -GRAVITY * Math.sin(right) * Math.cos(forward),
      y: -GRAVITY * Math.sin(forward),
      z: GRAVITY * Math.cos(right) * Math.cos(forward),
    };
  }
}

const Checked: typeof import("embedded:sensor/Accelerometer").default = Accelerometer;
export default Checked;
