/** The browser's `embedded:sensor/Compass`. */
import type { CompassSample } from "embedded:sensor/Compass";
import { device } from "./device.js";
import { Sensor, type SensorOptions } from "./sensor.js";

const open = new Set<unknown>();

/** The angle between two headings, at most 180. */
const turn = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);

class Compass extends Sensor<CompassSample> {
  #filter = 0;
  #reported = 0;

  constructor(options?: SensorOptions<Compass>) {
    super(open, options);
    if (!this.listens) return;
    const report = (): void => {
      this.#reported = device.state.heading;
      this.update();
    };
    const first = setTimeout(report, 0);
    this.onClose(() => clearTimeout(first));
    this.onClose(
      device.on("heading", (heading) => {
        if (turn(heading, this.#reported) >= this.#filter) report();
      }),
    );
  }

  /** `filter` is the smallest turn, in degrees, that gives a new sample. */
  configure({ filter }: { filter?: number }): void {
    this.assertOpen();
    if (filter !== undefined) this.#filter = Math.trunc(filter);
  }

  /** The watch counts counterclockwise. */
  protected read(): CompassSample {
    return { heading: (360 - device.state.heading) % 360 };
  }
}

const Checked: typeof import("embedded:sensor/Compass").default = Compass;
export default Checked;
