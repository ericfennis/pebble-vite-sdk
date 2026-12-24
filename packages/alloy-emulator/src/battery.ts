/** The browser's `embedded:sensor/Battery`. */
import type { BatterySample } from "embedded:sensor/Battery";
import { device } from "./device.js";
import { Sensor, type SensorOptions } from "./sensor.js";

const open = new Set<unknown>();

class Battery extends Sensor<BatterySample> {
  constructor(options?: SensorOptions<Battery>) {
    super(open, options);
    if (!this.listens) return;
    this.update(true);
    this.onClose(device.on("batteryPercent", () => this.update()));
    this.onClose(device.on("charging", () => this.update()));
  }

  configure(): void {}

  protected read(): BatterySample {
    const { batteryPercent, charging } = device.state;
    return { percent: batteryPercent, charging, plugged: charging };
  }
}

const Checked: typeof import("embedded:sensor/Battery").default = Battery;
export default Checked;
