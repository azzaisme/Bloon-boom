import { describe, expect, it } from "vitest";
import { HOOP, RAINBOW, TIERS, UPGRADES, WAVE } from "../src/config/balance";
import { Game } from "../src/game/game";
import { ShuffleBag, Rng } from "../src/game/rng";
import type { Bubble, Fx, Special } from "../src/game/types";
import { parseSave, DEFAULT_SETTINGS } from "../src/persistence/save";

let ids = 1000;

function put(g: Game, x: number, y: number, colour: number, special: Special = "normal", r = 20): Bubble {
  const b: Bubble = { id: ids++, x, y, vx: 0, vy: 0, r, colour, special, life: "live", phase: 0, emerge: 1, hoopMask: 0, prevY: y };
  g.bubbles.push(b);
  return b;
}

/** A game with an empty arena, so tests place every bubble themselves. */
function empty(seed = 1): Game {
  const g = new Game(seed);
  g.setLayout({ x: 0, y: 0, w: 1300, h: 680 }, [{ x: 650, y: 700, dx: 0, dy: -1 }]);
  return g;
}

function resolve(g: Game, maxSeconds = 60): Fx[] {
  const fx: Fx[] = [];
  let t = 0;
  while (g.phase !== "AIMING" && t < maxSeconds) {
    g.tick(1 / 60);
    t += 1 / 60;
    fx.push(...g.fx.splice(0));
  }
  fx.push(...g.fx.splice(0));
  expect(g.phase).toBe("AIMING");
  return fx;
}

const pops = (fx: Fx[]) => fx.filter((f) => f.kind === "pop");

describe("a new game", () => {
  it("starts with exactly six bubbles and nothing pops or refills by itself", () => {
    const g = empty();
    g.seed(6, true);
    expect(g.bubbles.length).toBe(6);
    for (let i = 0; i < 60 * 30; i++) g.tick(1 / 60);
    expect(g.bubbles.length).toBe(6);
    expect(g.wallet).toBe(0);
    expect(g.phase).toBe("AIMING");
  });

  it("gives nothing for a click on empty space", () => {
    const g = empty();
    put(g, 100, 100, 0);
    expect(g.click(600, 600)).toBe(false);
    expect(g.wallet).toBe(0);
    expect(g.phase).toBe("AIMING");
  });
});

describe("the colour rule", () => {
  it("a blue wave pops blue neighbours, never green or rainbow", () => {
    const g = empty();
    put(g, 300, 300, 0);
    const blue = put(g, 360, 300, 0);
    const green = put(g, 300, 360, 1);
    const rainbow = put(g, 240, 300, RAINBOW);
    g.click(300, 300);
    resolve(g);
    expect(g.bubbles.map((b) => b.id).sort()).toEqual([green.id, rainbow.id].sort());
    expect(g.bubbles.find((b) => b.id === blue.id)).toBeUndefined();
  });

  it("a rainbow wave pops every colour in range", () => {
    const g = empty();
    put(g, 300, 300, RAINBOW);
    put(g, 360, 300, 0);
    put(g, 300, 360, 1);
    put(g, 240, 300, 2);
    const far = put(g, 1200, 600, 3);
    g.click(300, 300);
    resolve(g);
    expect(g.bubbles.map((b) => b.id)).toEqual([far.id]);
  });

  it("a bomb reaches further but stays colour locked", () => {
    const g = empty();
    const reach = g.reachOf({ r: 20, special: "normal", colour: 0 });
    const d = reach + 20 * WAVE.targetSlack + 30; // out of an ordinary wave's reach
    put(g, 300, 300, 0, "bomb");
    const sameFar = put(g, 300 + d, 300, 0);
    const otherNear = put(g, 300, 350, 1);
    g.click(300, 300);
    resolve(g);
    expect(g.bubbles.find((b) => b.id === sameFar.id)).toBeUndefined();
    expect(g.bubbles.find((b) => b.id === otherNear.id)).toBeDefined();

    const g2 = empty();
    put(g2, 300, 300, 0);
    const untouched = put(g2, 300 + d, 300, 0);
    g2.click(300, 300);
    resolve(g2);
    expect(g2.bubbles.find((b) => b.id === untouched.id)).toBeDefined();
  });

  it("an echo is a second wave from the same spot and stays colour locked", () => {
    const g = empty();
    g.levels.echo = 3;
    put(g, 300, 300, 0);
    const other = put(g, 350, 300, 1);
    const fx = (g.click(300, 300), resolve(g));
    const waves = fx.filter((f) => f.kind === "wave");
    expect(waves.length).toBe(2);
    expect(waves.filter((w) => w.kind === "wave" && w.echo).length).toBe(1);
    expect(g.bubbles.map((b) => b.id)).toEqual([other.id]);
  });

  it("an echo catches a same-colour bubble that drifted in late, once per source", () => {
    const g = empty();
    g.levels.echo = 3;
    put(g, 300, 300, 0);
    g.click(300, 300);
    const late = put(g, 340, 300, 0); // arrives after the first wave left
    const fx = resolve(g);
    expect(g.bubbles.find((b) => b.id === late.id)).toBeUndefined();
    // two sources, each with its wave and exactly one echo
    expect(fx.filter((f) => f.kind === "wave" && f.echo).length).toBe(2);
  });

  it("lightning jumps to at most three others, across colours", () => {
    const g = empty();
    put(g, 300, 300, 0, "lightning");
    for (let i = 0; i < 5; i++) put(g, 300 + (i + 1) * 60, 500, 1 + (i % 3));
    g.click(300, 300);
    const fx = resolve(g);
    expect(fx.filter((f) => f.kind === "bolt").length).toBe(3);
    expect(pops(fx).length).toBeGreaterThanOrEqual(4);
  });
});

describe("cascades", () => {
  it("a bubble hit by several waves at once pays and pops once", () => {
    const g = empty();
    put(g, 300, 300, 0);
    put(g, 250, 300, 0);
    put(g, 350, 300, 0);
    put(g, 300, 250, 0);
    const mid = put(g, 300, 350, 0);
    g.click(300, 300);
    const fx = resolve(g);
    const p = pops(fx);
    expect(p.length).toBe(5);
    expect(p.filter((f) => f.kind === "pop" && f.x === mid.x && f.y === mid.y).length).toBe(1);
    // five ordinary pops: four at x1, the fifth at x2
    expect(g.wallet).toBe(1 + 1 + 1 + 1 + 2);
    expect(g.stats.lifetimePops).toBe(5);
  });

  it("ends with 300 bubbles and every synergy at full level", () => {
    const g = empty(5);
    g.tier = 5;
    for (const u of UPGRADES) g.levels[u.id] = u.max;
    g.seed(300);
    expect(g.bubbles.length).toBe(300);
    const first = g.bubbles[0];
    expect(g.click(first.x, first.y)).toBe(true);
    const fx = resolve(g, 120);
    expect(pops(fx).length).toBe(300 - g.bubbles.length);
    expect(g.pendingEvents()).toBe(0);
  });

  it("locks blowing, shopping and new pops while it resolves", () => {
    const g = empty();
    g.wallet = 10_000;
    put(g, 300, 300, 0);
    put(g, 350, 300, 0);
    const other = put(g, 900, 300, 1);
    g.click(300, 300);
    expect(g.phase).toBe("RESOLVING");
    expect(g.blow()).toBe(false);
    expect(g.buyUpgrade("shockwave")).toBe(false);
    expect(g.buyTier()).toBe(false);
    expect(g.buyHoop("paint")).toBe(false);
    expect(g.click(other.x, other.y)).toBe(false);
    expect(g.wallet).toBeGreaterThanOrEqual(10_000);
    resolve(g);
  });

  it("precision pays only on the bubble the player popped", () => {
    const g = empty();
    g.levels.precision = 3;
    put(g, 300, 300, 0);
    put(g, 350, 300, 0);
    g.click(300, 300);
    const p = pops(resolve(g));
    expect(p.map((f) => (f.kind === "pop" ? f.points : 0))).toEqual([4, 1]);
  });

  it("frenzy is spent on the next cascade and doubles it", () => {
    const g = empty();
    g.frenzyArmed = true;
    g.heat = 100;
    put(g, 300, 300, 0);
    g.click(300, 300);
    resolve(g);
    expect(g.wallet).toBe(2);
    expect(g.frenzyArmed).toBe(false);
    expect(g.heat).toBe(0);
  });
});

describe("the machine", () => {
  it("never blows past capacity, and pressure trades size for number", () => {
    const g = empty();
    g.tier = 2;
    const low = g.batchPlan(0);
    const high = g.batchPlan(1);
    expect(high.count).toBeGreaterThan(low.count);
    expect(high.radius).toBeLessThan(low.radius);
    expect(high.count).toBe(TIERS[2].capacity);
    g.setPressure(1);
    for (let round = 0; round < 4; round++) {
      g.blow();
      resolve(g);
      expect(g.liveCount()).toBeLessThanOrEqual(g.capacity());
    }
    expect(g.liveCount()).toBe(g.capacity());
    expect(g.blow()).toBe(false);
  });

  it("does not double a batch on a double press", () => {
    const g = empty();
    g.setPressure(0);
    expect(g.blow()).toBe(true);
    expect(g.blow()).toBe(false);
    resolve(g);
    expect(g.liveCount()).toBe(3);
  });

  it("unlocks each tier at its configured cost", () => {
    const g = empty();
    for (let t = 1; t < TIERS.length; t++) {
      g.wallet = TIERS[t].cost - 1;
      expect(g.buyTier()).toBe(false);
      g.wallet = TIERS[t].cost;
      expect(g.buyTier()).toBe(true);
      expect(g.wallet).toBe(0);
      expect(g.tier).toBe(t);
    }
    g.wallet = 1e9;
    expect(g.buyTier()).toBe(false);
  });

  it("cannot overspend or pass an upgrade's top level", () => {
    const g = empty();
    g.wallet = g.upgradeCost("shockwave") - 1;
    expect(g.buyUpgrade("shockwave")).toBe(false);
    g.wallet = 1e9;
    const max = UPGRADES.find((u) => u.id === "shockwave")!.max;
    for (let i = 0; i < max; i++) expect(g.buyUpgrade("shockwave")).toBe(true);
    expect(g.buyUpgrade("shockwave")).toBe(false);
    expect(g.levels.shockwave).toBe(max);
  });
});

describe("hoops", () => {
  function rise(g: Game, b: Bubble, frames = 90): void {
    b.vy = -400;
    for (let i = 0; i < frames; i++) g.tick(1 / 60);
  }

  it("changes a bubble that passes through, and runs out of charges", () => {
    const g = empty();
    g.wallet = 1e6;
    expect(g.buyHoop("gilding")).toBe(true);
    const h = g.hoops[0];
    g.moveHoop(h.id, 400, 300);
    const { x, y } = g.hoopPos(h);
    const charges = h.charges;
    const through: Bubble[] = [];
    for (let i = 0; i < charges + 1; i++) {
      const b = put(g, x, y + 60, 0);
      rise(g, b);
      through.push(b);
      b.x = 1000 + i * 45; // park it out of the way
      b.y = 600;
      b.vy = 0;
      b.prevY = 600;
    }
    expect(through.slice(0, charges).every((b) => b.special === "gold")).toBe(true);
    expect(through[charges].special).toBe("normal");
    expect(h.charges).toBe(0);
  });

  it("misses a bubble that passes beside it", () => {
    const g = empty();
    g.wallet = 1e6;
    g.buyHoop("pump");
    const h = g.hoops[0];
    g.moveHoop(h.id, 400, 300);
    const { x, y } = g.hoopPos(h);
    const b = put(g, x + HOOP.radius + 40, y + 60, 0);
    rise(g, b);
    expect(b.r).toBe(20);
  });

  it("recharges when a batch is blown", () => {
    const g = empty();
    g.wallet = 1e6;
    g.buyHoop("paint");
    g.hoops[0].charges = 0;
    g.blow();
    expect(g.hoops[0].charges).toBe(g.hoopCharges(g.hoops[0]));
  });

  it("is limited to the machine's slots and one of each kind", () => {
    const g = empty();
    g.wallet = 1e6;
    expect(g.buyHoop("paint")).toBe(true);
    expect(g.buyHoop("paint")).toBe(false);
    expect(g.buyHoop("pump")).toBe(false); // the wand has one slot
    g.tier = 1;
    expect(g.buyHoop("pump")).toBe(true);
  });
});

describe("audio bag", () => {
  it("never repeats a sample, also across a reshuffle", () => {
    const rng = new Rng(3);
    const bag = new ShuffleBag(6, () => rng.next());
    let last = -1;
    const seen = new Set<number>();
    for (let i = 0; i < 6000; i++) {
      const v = bag.next();
      expect(v).not.toBe(last);
      last = v;
      seen.add(v);
    }
    expect(seen.size).toBe(6);
  });
});

describe("saving", () => {
  it("round trips progress and starts again in a stable state", () => {
    const g = empty();
    g.wallet = 1234;
    g.tier = 3;
    g.levels.echo = 2;
    g.buyHoop("pump");
    g.stats.bestChain = 40;
    const data = parseSave(JSON.stringify(g.save({ settings: DEFAULT_SETTINGS, tutorial: 3 })))!;
    const g2 = empty();
    g2.load(data);
    expect(g2.wallet).toBe(g.wallet);
    expect(g2.tier).toBe(3);
    expect(g2.levels.echo).toBe(2);
    expect(g2.hoops.map((h) => h.type)).toEqual(["pump"]);
    expect(g2.stats.bestChain).toBe(40);
    expect(g2.phase).toBe("AIMING");
  });

  it("drops corrupt or foreign saves and repairs bad fields", () => {
    expect(parseSave("{not json")).toBeNull();
    expect(parseSave(JSON.stringify({ v: 99 }))).toBeNull();
    expect(parseSave("null")).toBeNull();
    const d = parseSave(JSON.stringify({ v: 1, wallet: "lots", tier: 99, levels: { shockwave: 500 }, hoops: [{ type: "nope" }] }))!;
    expect(d.wallet).toBe(0);
    expect(d.tier).toBe(5);
    expect(d.levels.shockwave).toBe(UPGRADES.find((u) => u.id === "shockwave")!.max);
    expect(d.hoops).toEqual([]);
  });
});
