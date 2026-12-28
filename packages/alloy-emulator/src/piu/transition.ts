/** An animation of a container, such as from one screen to the next. */
import type { Application } from "./application.js";
import type { Container } from "./container.js";

export class Transition {
  #duration: number;
  /** Undefined until the first step. */
  #time: number | undefined;
  #container: Container | undefined;
  #parameters: unknown[] = [];

  constructor(duration: number) {
    this.#duration = Number(duration);
  }

  get duration(): number {
    return this.#duration;
  }
  set duration(duration: number) {
    this.#duration = Math.max(0, Number(duration));
  }

  onBegin(_container: Container, ..._parameters: unknown[]): void {}
  onEnd(_container: Container, ..._parameters: unknown[]): void {}
  onStep(_fraction: number): void {}

  /** @internal */
  readonly interval = 1;

  /** @internal */
  runIn(container: Container, parameters: unknown[]): void {
    if (this.#container) throw new Error("the transition is already running");
    this.#container = container;
    this.#parameters = parameters;
    container.transitions.push(this);
    if (container.transitions.length > 1) return;
    container.tell("onTransitionBeginning");
    this.#begin();
    this.#application?.startClock(this);
  }

  get #application(): Application | undefined {
    return this.#container?.application;
  }

  #begin(): void {
    this.onBegin(this.#container!, ...this.#parameters);
    this.onStep(0);
  }

  #end(): void {
    this.onEnd(this.#container!, ...this.#parameters);
    this.#container = this.#time = undefined;
    this.#parameters = [];
  }

  /** @internal */
  tick(elapsed: number): void {
    const container = this.#container!;
    const application = this.#application!;
    this.#time = this.#time === undefined ? 0 : Math.min(this.#time + elapsed, this.#duration);
    const done = this.#time === this.#duration;
    this.onStep(this.#time / this.#duration);
    // The step can have completed the transition.
    if (!done || container.transitions[0] !== this) return;
    container.transitions.shift();
    application.stopClock(this);
    this.#end();
    const [next] = container.transitions;
    if (next) {
      next.#begin();
      application.startClock(next);
    } else {
      container.tell("onTransitionEnded");
    }
  }

  /** @internal Goes to the end at once, and so do the ones that wait. */
  complete(): void {
    const container = this.#container!;
    this.#application?.stopClock(this);
    container.transitions.forEach((transition, index) => {
      if (index) transition.#begin();
      transition.onStep(1);
      transition.#end();
    });
    container.transitions = [];
    container.tell("onTransitionEnded");
  }
}
