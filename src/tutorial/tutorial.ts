import { UNLOCKS } from "../config/balance";
import { Game } from "../game/game";
import type { Fx } from "../game/types";

/** What a thing costs right now, so the tutorial can hand over exactly enough. */
function priceOf(g: Game, id: string): number {
  const u = UNLOCKS.find((o) => o.id === id);
  return u ? g.cost(u) : 0;
}

/** Things the tutorial waits for that the rules do not record. */
interface Seen {
  wall: boolean;
  manual: boolean;
  moved: boolean;
  hoop: boolean;
}

export interface TutorStep {
  text: string;
  /** Which control to point at. */
  nudge?: "blow" | "shop";
  setup?(g: Game): void;
  done(g: Game, seen: Seen): boolean;
}

export const TUTOR_STEPS: TutorStep[] = [
  {
    text: "Hold the Blow button. The llama blows bubbles in from the left for as long as you hold it.",
    nudge: "blow",
    done: (g) => g.bubbles.length > 0,
  },
  {
    text: "A breeze carries every bubble to the spike wall on the right, and the wall always pops it. Watch one get there.",
    done: (_g, s) => s.wall,
  },
  {
    text: "A popped bubble drops a coin. Coins are what you spend: sweep along the floor to pick them up (or press C).",
    done: (g) => g.wallet > 0,
  },
  {
    text: "The longer a bubble lives, the more it pays: it glows as it ripens. Blow again, then pop one yourself. Its wave pops neighbours of the same colour. Each pop of yours costs a pin, and pins grow back.",
    nudge: "blow",
    setup: (g) => { g.pins = g.maxPins(); },
    done: (_g, s) => s.manual,
  },
  {
    text: "So keep them alive longer. Open the Shop, go to Gadgets and buy the Fan.",
    nudge: "shop",
    setup: (g) => { g.wallet = Math.max(g.wallet, priceOf(g, "fan")); },
    done: (g) => g.level("fan") > 0,
  },
  {
    text: "Drag the fan into the stream. Tap it to turn it: point it against the breeze and bubbles hang about, ripening.",
    done: (_g, s) => s.moved,
  },
  {
    text: "Bubbles start clear. Colours are worth more: blue pays double. Hoops change bubbles that fly through them, so buy the Paint hoop from the Hoops tab.",
    nudge: "shop",
    setup: (g) => { g.wallet = Math.max(g.wallet, priceOf(g, "hoop-paint")); g.unlocks["colour-1"] = 1; },
    done: (g) => g.level("hoop-paint") > 0,
  },
  {
    text: "Drag the hoop into the stream and blow. A clear bubble that flies through comes out blue, worth twice as much.",
    nudge: "blow",
    done: (_g, s) => s.hoop,
  },
  {
    text: "That is all of it. Power bubbles are shaped like what they do, the older the bubble the bigger its coin, and there are 58 things to unlock: each new colour pays double the last. Fans, planks, whirlpools and portals make the paths; long lives make the points.",
    done: () => false,
  },
];

/** A practice round in a sandbox game: nothing in it touches the player's save. */
export class Tutorial {
  readonly game: Game;
  index = 0;
  private seen: Seen = { wall: false, manual: false, moved: false, hoop: false };

  constructor(seed = 7) {
    this.game = new Game(seed);
    this.enter();
  }

  get step(): TutorStep {
    return TUTOR_STEPS[this.index];
  }

  get last(): boolean {
    return this.index === TUTOR_STEPS.length - 1;
  }

  private enter(): void {
    this.seen = { wall: false, manual: false, moved: false, hoop: false };
    this.step.setup?.(this.game);
  }

  /** The player dragged or turned a gadget. */
  moved(): void {
    this.seen.moved = true;
  }

  observe(fx: Fx[]): void {
    for (const f of fx) {
      if (f.kind === "pop" && f.cause === "wall") this.seen.wall = true;
      else if (f.kind === "pop" && f.cause === "manual") this.seen.manual = true;
      else if (f.kind === "gadget" && f.what === "hoop") this.seen.hoop = true;
    }
  }

  /** Move on when the step is done.  True when the step changed. */
  update(): boolean {
    if (this.last || !this.step.done(this.game, this.seen)) return false;
    this.next();
    return true;
  }

  /** Skip the step, whether it is done or not. */
  next(): void {
    if (this.last) return;
    this.index++;
    this.enter();
  }
}
