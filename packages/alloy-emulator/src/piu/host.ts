/** Connects Piu to the preview: its screen, buttons and touch. */
import type { ButtonName } from "../device.js";
import { device } from "../device.js";
import { type EmulatedScreen, unobstructedHeight } from "../screen.js";
import { EmulatedTouch } from "../touch.js";
import { type Application, useHost } from "./application.js";
import { View } from "./view.js";

type ButtonModule = typeof import("../button.js");

function connectTouch(application: Application): void {
  let last: { x: number; y: number } | undefined;
  new EmulatedTouch({
    onSample() {
      const points = this.sample();
      if (!points) return;
      const [point] = points;
      if (point && last) application.touchMoved(0, point.x, point.y);
      else if (point) application.touchBegan(0, point.x, point.y);
      else if (last) application.touchEnded(0, last.x, last.y);
      last = point;
    },
  });
}

export async function startPiu(screen: EmulatedScreen): Promise<void> {
  // The module refuses to load in a watchface.
  const buttons: ButtonModule | undefined = device.watchface ? undefined : await import("../button.js");
  useHost({
    view: new View(screen.framebuffer),
    size: () => [screen.width, unobstructedHeight()],
    present: () => screen.onFrame(),
    close: () => device.emit("close", undefined),
    connect(application) {
      device.on("timelinePeek", () => application.resized());
      if (!buttons) return;
      new buttons.default({
        types: ["select", "up", "down", "back"],
        onPush: (down, button) => application.button(!!down, button as ButtonName),
      });
      connectTouch(application);
    },
  });
}
