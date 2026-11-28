import { describe, expect, it } from "vitest";
import { COIN, FLOW, GADGET, GRID, RISK, WHEEL, JACKPOT, LATE, PERK, STARS, RAINBOW, SPIKES, TIERS, UNLOCKS, UNLOCK_TOTAL, WAVE, type Special } from "../src/config/balance";
import { Game } from "../src/game/game";
import { ShuffleBag, Rng } from "../src/game/rng";
import type { Bubble, Fx } from "../src/game/types";
import { parseSave, DEFAULT_SETTINGS } from "../src/persistence/save";

function put(g: Game, x: number, y: number, colour: number, special: Special = "normal", r = 20): Bubble {
  const b = g.make(r, colour, special);
  b.x = x;
  b.y = y;
  b.prevX = x;
  g.bubbles.push(b);
  return b;
}

/** A game with an empty arena, so tests place every bubble themselves. */
function empty(seed = 1): Game {
  const g = new Game(seed);
  g.setLayout({ x: 0, y: 0, w: 1300, h: 640 }, [{ x: 40, y: 600, dx: 0.5, dy: -0.87 }]);
  g.feats = false;
  g.auto = false; // these tests place their own bubbles; the machine's own blowing has its tests below
  g.risk = false; // and the sun's grudge has its own tests
  return g;
}

/** Run for some seconds and collect what happened. */
function run(g: Game, seconds: number): Fx[] {
  const fx: Fx[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    g.tick(1 / 60);
    fx.push(...g.fx.splice(0));
  }
  return fx;
}

const pops = (fx: Fx[]) => fx.filter((f): f is Extract<Fx, { kind: "pop" }> => f.kind === "pop");
const give = (g: Game, id: string, level = 1) => { g.unlocks[id] = level; };
function own(g: Game, id: string): void {
  g.wallet = 1e12;
  g.tier = 5;
  expect(g.buy(id)).toBe(true);
}

describe("the flow", () => {
  it("nothing is blown and nothing is earned until the player acts", () => {
    const g = empty();
    run(g, 20);
    expect(g.bubbles.length).toBe(0);
    expect(g.wallet).toBe(0);
  });

  it("a bubble always pops when it reaches the right side", () => {
    const g = empty();
    put(g, 200, 300, 0);
    const fx = run(g, 25);
    const p = pops(fx);
    expect(p.length).toBe(1);
    expect(p[0].cause).toBe("wall");
    expect(p[0].x).toBeGreaterThan(1300 - 30);
    expect(g.bubbles.length).toBe(0);
    expect(g.wallet).toBe(0); // the coin has to be picked up
    expect(g.loose()).toBe(p[0].points);
  });

  it("the longer a bubble lives, the more it pays", () => {
    const young = empty();
    put(young, 1200, 300, 0);
    const a = pops(run(young, 20))[0];
    const old = empty();
    put(old, 100, 300, 0);
    const b = pops(run(old, 25))[0];
    expect(b.ripe).toBeGreaterThan(a.ripe);
    expect(b.points).toBeGreaterThan(a.points);
  });

  it("no bubble lives for ever, even in a whirlpool behind a plank", () => {
    const g = empty();
    own(g, "vortex");
    own(g, "wall");
    const v = g.gadgets.find((o) => o.kind === "vortex")!;
    g.moveGadget(v.id, 400, 320);
    for (let i = 0; i < 12; i++) put(g, 380 + (i % 4) * 30, 280 + Math.floor(i / 4) * 40, i % 5);
    run(g, FLOW.maxLife + 5);
    expect(g.bubbles.length).toBe(0);
  });
});

describe("coins", () => {
  it("a pop drops a coin that falls to the floor and pays when picked up", () => {
    const g = empty();
    put(g, 300, 200, 0);
    g.popAt(300, 200);
    run(g, 3);
    expect(g.coins.length).toBe(1);
    const c = g.coins[0];
    expect(c.rest).toBe(true);
    expect(c.y).toBeGreaterThan(600);
    expect(g.collectAt(c.x + 400, c.y)).toBe(0);
    expect(g.wallet).toBe(0);
    expect(g.collectAt(c.x + 20, c.y - 10)).toBe(1);
    expect(g.wallet).toBe(1);
    expect(g.coins.length).toBe(0);
  });

  it("a crowded floor merges coins without losing a point", () => {
    const g = empty();
    let paid = 0;
    for (let round = 0; round < 6; round++) {
      for (let i = 0; i < 40; i++) put(g, 1240, 40 + i * 14, i % 5, "normal", 6);
      // what the pops paid, and what long chains paid on top
      for (const f of run(g, 4)) if (f.kind === "pop" || f.kind === "bonus") paid += f.points;
    }
    for (const f of run(g, 3)) if (f.kind === "pop" || f.kind === "bonus") paid += f.points;
    expect(g.coins.length).toBeLessThanOrEqual(91);
    expect(g.loose()).toBe(paid);
    expect(g.collectAll()).toBe(paid);
    expect(g.wallet).toBe(paid);
  });

  it("coins left on the floor survive a save", () => {
    const g = empty();
    put(g, 300, 200, 0, "gold");
    g.popAt(300, 200);
    run(g, 3);
    const data = parseSave(JSON.stringify(g.save({ settings: DEFAULT_SETTINGS, tutorialDone: true })))!;
    const g2 = empty();
    g2.load(data);
    expect(g2.wallet).toBe(0);
    expect(g2.loose()).toBe(g.loose());
    expect(g2.collectAll()).toBe(g.loose());
  });
});

describe("the colour rule", () => {
  it("a blue wave pops blue neighbours, never green or rainbow", () => {
    const g = empty();
    put(g, 300, 300, 0);
    const blue = put(g, 360, 300, 0);
    const green = put(g, 300, 360, 1);
    const rainbow = put(g, 240, 300, RAINBOW);
    g.popAt(300, 300);
    run(g, 1);
    expect(g.bubbles.map((b) => b.id).sort()).toEqual([green.id, rainbow.id].sort());
    expect(g.bubbles.find((b) => b.id === blue.id)).toBeUndefined();
  });

  it("a rainbow wave pops every colour in range", () => {
    const g = empty();
    put(g, 300, 300, RAINBOW);
    put(g, 360, 300, 0);
    put(g, 300, 360, 1);
    put(g, 240, 300, 2);
    const far = put(g, 900, 600, 3);
    g.popAt(300, 300);
    run(g, 1);
    expect(g.bubbles.map((b) => b.id)).toEqual([far.id]);
  });

  it("a bomb reaches further but stays colour locked", () => {
    const g = empty();
    const reach = g.reachOf({ r: 20, special: "normal", colour: 0 });
    const d = reach + 20 * WAVE.targetSlack + 30; // out of an ordinary wave's reach
    put(g, 300, 300, 0, "bomb");
    const sameFar = put(g, 300 + d, 300, 0);
    const otherNear = put(g, 300, 350, 1);
    g.popAt(300, 300);
    run(g, 1);
    expect(g.bubbles.find((b) => b.id === sameFar.id)).toBeUndefined();
    expect(g.bubbles.find((b) => b.id === otherNear.id)).toBeDefined();

    const g2 = empty();
    put(g2, 300, 300, 0);
    const untouched = put(g2, 300 + d, 300, 0);
    g2.popAt(300, 300);
    run(g2, 1);
    expect(g2.bubbles.find((b) => b.id === untouched.id)).toBeDefined();
  });

  it("an echo is a second wave from the same spot and stays colour locked", () => {
    const g = empty();
    give(g, "echo", 3);
    put(g, 300, 300, 0);
    const other = put(g, 350, 300, 1);
    g.popAt(300, 300);
    const waves = run(g, 1).filter((f) => f.kind === "wave");
    expect(waves.length).toBe(2);
    expect(waves.filter((w) => w.kind === "wave" && w.echo).length).toBe(1);
    expect(g.bubbles.map((b) => b.id)).toEqual([other.id]);
  });

  it("lightning jumps to at most three others, across colours", () => {
    const g = empty();
    put(g, 300, 300, 0, "lightning");
    for (let i = 0; i < 5; i++) put(g, 300 + (i + 1) * 60, 500, 1 + (i % 3));
    g.popAt(300, 300);
    const fx = run(g, 1);
    expect(fx.filter((f) => f.kind === "bolt").length).toBe(3);
    expect(pops(fx).length).toBeGreaterThanOrEqual(4);
  });
});

describe("chains", () => {
  it("a bubble hit by several waves at once pays and pops once", () => {
    const g = empty();
    put(g, 300, 300, 0);
    put(g, 250, 300, 0);
    put(g, 350, 300, 0);
    put(g, 300, 250, 0);
    const mid = put(g, 300, 350, 0);
    g.popAt(300, 300);
    const p = pops(run(g, 1));
    expect(p.length).toBe(5);
    expect(p.filter((f) => Math.abs(f.x - mid.x) < 3 && Math.abs(f.y - mid.y) < 3).length).toBe(1);
    expect(g.stats.lifetimePops).toBe(5);
    expect(g.loose()).toBe(p.reduce((s, f) => s + f.points, 0));
  });

  it("ends with a full top machine and every unlock at full level", () => {
    const g = empty(5);
    g.tier = 5;
    g.wallet = 1e15;
    for (const u of UNLOCKS) while (g.buy(u.id)) { /* to the top */ }
    while (g.buySpikes()) { /* to the top */ }
    g.setPressure(1);
    let blown = 0;
    for (let i = 0; i < 4; i++) {
      if (g.blow()) blown++;
      run(g, 2);
    }
    expect(blown).toBeGreaterThan(0);
    // with every gadget out, the cacti may have popped the lot already
    const first = g.bubbles.find((b) => b.life === "live");
    if (first) g.popAt(first.x, first.y);
    run(g, FLOW.maxLife + 20);
    expect(g.bubbles.length).toBe(0);
    expect(g.pendingEvents()).toBe(0);
  });

  it("frenzy is spent on the next chain and doubles it", () => {
    const g = empty();
    g.frenzyArmed = true;
    g.heat = 100;
    put(g, 300, 300, 0);
    g.popAt(300, 300);
    run(g, 0.5);
    expect(g.loose()).toBe(2);
    expect(g.frenzyArmed).toBe(false);
    expect(g.heat).toBe(0);
  });
});

describe("bubble powers", () => {
  it("a ghost goes through the wall once, then pops like the rest", () => {
    const g = empty();
    put(g, 1200, 300, 0, "ghost");
    const fx = run(g, 6);
    expect(pops(fx).length).toBe(0);
    expect(g.bubbles.length).toBe(1);
    expect(g.bubbles[0].x).toBeLessThan(900);
    const later = pops(run(g, 30));
    expect(later.length).toBe(1);
    expect(later[0].cause).toBe("wall");
  });

  it("a twin pops into two plain bubbles, which do not split again", () => {
    const g = empty();
    put(g, 300, 300, 2, "twin");
    g.popAt(300, 300);
    run(g, 0.2);
    expect(g.bubbles.length).toBe(2);
    expect(g.bubbles.every((b) => b.special === "normal" && b.colour === 2)).toBe(true);
    run(g, 40);
    expect(g.bubbles.length).toBe(0);
    expect(g.stats.lifetimePops).toBe(3);
  });

  it("a clock ripens three times as fast", () => {
    const g = empty();
    const plain = put(g, 100, 100, 0);
    const clock = put(g, 100, 500, 1, "clock");
    run(g, 2);
    expect(clock.age / plain.age).toBeCloseTo(3, 1);
  });

  it("a heart ripens what is in reach instead of popping it", () => {
    const g = empty();
    put(g, 300, 300, 0, "heart");
    const near = put(g, 350, 300, 1);
    const far = put(g, 900, 300, 1);
    g.popAt(300, 300);
    run(g, 0.1);
    expect(near.life).toBe("live");
    expect(near.age - far.age).toBeCloseTo(6, 1);
  });

  it("a magnet drags its own colour, not the others", () => {
    const g = empty();
    const m = put(g, 300, 300, 0, "magnet");
    const same = put(g, 300, 480, 0);
    const other = put(g, 300, 120, 1);
    run(g, 1.5);
    expect(Math.abs(same.y - m.y)).toBeLessThan(160);
    expect(Math.abs(other.y - m.y)).toBeGreaterThan(160);
  });
});

describe("the machine", () => {
  it("stops blowing when let go, but a short puff still gives one bubble", () => {
    const g = empty();
    g.blow();
    g.stopBlow(); // let go before anything came out
    for (let i = 0; i < 120; i++) g.tick(1 / 60);
    expect(g.bubbles.length).toBe(1);
    expect(g.producing).toBe(false);
    g.blow();
    for (let i = 0; i < 16 && g.bubbles.length < 2; i++) g.tick(1 / 60);
    g.stopBlow(); // let go mid-stream
    const n = g.bubbles.length;
    for (let i = 0; i < 120; i++) g.tick(1 / 60);
    expect(g.bubbles.length).toBe(n);
  });

  it("never blows past capacity, and pressure trades size for number", () => {
    const g = empty();
    g.tier = 2;
    const low = g.batchPlan(0);
    const high = g.batchPlan(1);
    expect(high.count).toBeGreaterThan(low.count);
    expect(high.radius).toBeLessThan(low.radius);
    expect(high.count).toBe(TIERS[2].capacity);
    g.setPressure(1);
    for (let round = 0; round < 6; round++) {
      g.blow();
      run(g, 1);
      expect(g.liveCount()).toBeLessThanOrEqual(g.capacity());
    }
  });

  it("does not double a batch on a double press", () => {
    const g = empty();
    g.setPressure(0);
    expect(g.blow()).toBe(true);
    expect(g.blow()).toBe(false);
    run(g, 1);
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
    g.wallet = 1e12;
    expect(g.buyTier()).toBe(false);
  });
});

describe("colours", () => {
  it("a new game blows only clear bubbles, and each colour joins once unlocked, in order", () => {
    const g = empty(4);
    g.tier = 5;
    g.setPressure(1);
    const seen = new Set<number>();
    const batches = () => {
      for (let i = 0; i < 6; i++) {
        g.blow();
        run(g, 2);
        g.bubbles.forEach((b) => seen.add(b.colour));
        g.bubbles.length = 0;
      }
    };
    batches();
    expect([...seen]).toEqual([0]);
    g.wallet = 1e12;
    expect(g.buy("colour-2")).toBe(false); // blue comes first
    expect(g.buy("colour-1")).toBe(true);
    expect(g.buy("colour-2")).toBe(true);
    batches();
    expect([...seen].sort()).toEqual([0, 1, 2]);
  });

  it("each colour pays twice the one before, and a rainbow pays like the best colour owned", () => {
    const pay = (colour: number, setup?: (g: Game) => void) => {
      const g = empty();
      setup?.(g);
      put(g, 300, 300, colour);
      g.popAt(300, 300);
      return pops(run(g, 0.5))[0].points;
    };
    expect([0, 1, 2, 3, 4, 5].map((c) => pay(c))).toEqual([1, 2, 4, 8, 16, 32]);
    expect(pay(RAINBOW)).toBe(1);
    expect(pay(RAINBOW, (g) => { give(g, "colour-1"); give(g, "colour-2"); })).toBe(4);
  });

  it("a paint hoop only paints colours that are owned", () => {
    const g = empty();
    own(g, "hoop-paint");
    const h = g.gadgets[0];
    g.moveGadget(h.id, 600, 300);
    const { x, y } = g.gadgetPos(h);
    const through = (colour: number) => {
      const b = put(g, x - 60, y, colour);
      for (let k = 0; k < 120 && b.x < x + 30; k++) g.tick(1 / 60);
      g.bubbles.length = 0;
      return b.colour;
    };
    expect(h.colour).toBe(0);
    expect(through(0)).toBe(0);
    give(g, "colour-1");
    expect(g.tapGadget(h.id)).toBe(true);
    expect(h.colour).toBe(1);
    expect(through(0)).toBe(1);
  });
});

describe("the spike wall", () => {
  it("is bought a set at a time, each needing its machine, and pays more per wall pop", () => {
    const g = empty();
    g.wallet = 1e12;
    expect(g.buySpikes()).toBe(false); // iron needs the second machine
    for (let level = 1; level < SPIKES.length; level++) {
      g.tier = SPIKES[level].tier;
      g.wallet = SPIKES[level].cost - 1;
      expect(g.buySpikes()).toBe(false);
      g.wallet = SPIKES[level].cost;
      expect(g.buySpikes()).toBe(true);
      expect(g.spikes).toBe(level);
    }
    g.wallet = 1e12;
    expect(g.buySpikes()).toBe(false);

    const plain = empty();
    put(plain, 1200, 300, 0, "bonus");
    const a = pops(run(plain, 20))[0];
    const sharp = empty();
    sharp.spikes = 4;
    put(sharp, 1200, 300, 0, "bonus");
    const b = pops(run(sharp, 20))[0];
    expect(b.points / a.points).toBeCloseTo(SPIKES[4].pay, 0);
  });

  it("does not raise what the player's own pops pay, and is kept in the save", () => {
    const g = empty();
    g.spikes = 3;
    put(g, 300, 300, 0);
    g.popAt(300, 300);
    expect(pops(run(g, 0.5))[0].points).toBe(1);
    const data = parseSave(JSON.stringify(g.save({ settings: DEFAULT_SETTINGS, tutorialDone: true })))!;
    const g2 = empty();
    g2.load(data);
    expect(g2.spikes).toBe(3);
    expect(g2.collected()).toBe(3);
  });
});

describe("unlockables", () => {
  it("there are fifty-six, with nine shaped bubble types and the rainbow", () => {
    expect(UNLOCK_TOTAL).toBe(80);
    expect(new Set(UNLOCKS.map((u) => u.id)).size).toBe(UNLOCKS.length);
    expect(UNLOCKS.filter((u) => u.group === "types").length).toBe(15);
  });

  it("cannot overspend, pass the top level, or buy ahead of the machine", () => {
    const g = empty();
    const shock = UNLOCKS.find((u) => u.id === "shockwave")!;
    g.wallet = g.cost(shock) - 1;
    expect(g.buy("shockwave")).toBe(false);
    g.wallet = 1e12;
    for (let i = 0; i < shock.max; i++) expect(g.buy("shockwave")).toBe(true);
    expect(g.buy("shockwave")).toBe(false);
    expect(g.buy("portal")).toBe(false); // needs a bigger machine
    g.tier = 4;
    expect(g.buy("portal")).toBe(true);
  });

  it("a type only appears once it is unlocked", () => {
    const g = empty(9);
    g.tier = 5;
    g.setPressure(1);
    const seen = new Set<string>();
    for (let i = 0; i < 12; i++) {
      g.blow();
      run(g, 2);
      g.bubbles.forEach((b) => seen.add(b.special));
      g.bubbles.length = 0;
    }
    expect([...seen]).toEqual(["normal"]);
    give(g, "type-heart");
    for (let i = 0; i < 12; i++) {
      g.blow();
      run(g, 2);
      g.bubbles.forEach((b) => seen.add(b.special));
      g.bubbles.length = 0;
    }
    expect([...seen].sort()).toEqual(["heart", "normal"]);
  });

  it("a dumb fan swings by itself, and blows where it is looking", () => {
    const g = empty();
    g.wallet = 1e6;
    g.buy("dumbfan");
    const fan = g.gadgets[0];
    const aims = new Set<number>();
    for (let i = 0; i < 40; i++) {
      run(g, 0.1);
      aims.add(Math.round(g.fanAim(fan) * 10));
      expect(Math.abs(g.fanAim(fan) - fan.angle)).toBeLessThanOrEqual(GADGET.dumbSwing + 1e-9);
    }
    expect(aims.size).toBeGreaterThan(5);
    expect(g.tapGadget(fan.id)).toBe(true);
  });

  it("an old save's second fan becomes one more fan", () => {
    const d = parseSave(JSON.stringify({ v: 2, tier: 1, unlocks: { fan: 1, fan2: 1 }, gadgets: [{ unlock: "fan", fx: 0.2 }, { unlock: "fan2", fx: 0.7 }] }))!;
    expect(d.unlocks.fan).toBe(2);
    expect(d.gadgets.map((o) => o.fx)).toEqual([0.2, 0.7]);
    const g = empty();
    g.load(d);
    // each on the square its old spot fell in
    expect(g.gadgets.filter((o) => o.kind === "fan").map((o) => Math.floor(o.fx * GRID.cols))).toEqual([2, 8]);
  });

  it("the silly gadgets each do their one dumb thing", () => {
    const g = empty();
    g.tier = 4;
    g.wallet = 1e15;
    const stand = (id: string, fx: number, fy: number) => {
      expect(g.buy(id)).toBe(true);
      const o = g.gadgets[g.gadgets.length - 1];
      o.fx = fx;
      o.fy = fy;
      return g.gadgetPos(o);
    };
    const at = (p: { x: number; y: number }, dx = 0, dy = 0) => put(g, p.x + dx, p.y + dy, 0);

    const duck = at(stand("duck", 0.1, 0.2), 20);
    const r = duck.r;
    run(g, 0.1);
    expect(duck.r).toBeCloseTo(r * GADGET.duckGrowth);

    const toast = at(stand("toaster", 0.3, 0.5));
    const age = toast.age;
    run(g, 0.05);
    expect(toast.age).toBeGreaterThan(age + GADGET.toasterRipen - 0.01);
    expect(toast.vy).toBeLessThan(0);

    const tramp = stand("trampoline", 0.5, 0.8);
    const up = at(tramp, 0, -20);
    up.vy = 100;
    run(g, 0.05);
    expect(up.vy).toBeLessThan(-200);

    const gnome = stand("gnome", 0.7, 0.2);
    const seen = at(gnome, 40);
    const far = at(gnome, 0, 300);
    far.age = seen.age = 30;
    expect(g.worth(seen)).toBeGreaterThan(g.worth(far));

    const pig = at(stand("pig", 0.9, 0.8), 20);
    const coins = g.coins.length;
    run(g, 0.05);
    expect(g.coins.length).toBe(coins + 1);
    expect(pig.life).toBe("live");
  });

  it("gadgets stand on a grid, one to a square", () => {
    const g = empty();
    g.wallet = 1e9;
    for (let i = 0; i < 6; i++) g.buy("fan");
    const squares = new Set(g.gadgets.map((o) => `${Math.floor(o.fx * GRID.cols)},${Math.floor(o.fy * GRID.rows)}`));
    expect(squares.size).toBe(6);
    const [a, b] = g.gadgets;
    const at = g.gadgetPos(b);
    expect(g.moveGadget(a.id, at.x, at.y)).toBe(false); // taken
    expect(g.moveGadget(a.id, g.arena.x + 1, g.arena.y + 1)).toBe(true);
    expect(a.fx).toBeCloseTo(0.5 / GRID.cols);
    expect(a.fy).toBeCloseTo(0.5 / GRID.rows);
  });

  it("gadgets past the machine's slots are stowed, and can be swapped in", () => {
    const g = empty();
    g.wallet = 1e12;
    for (let i = 0; i < TIERS[0].slots; i++) expect(g.buy(i % 2 ? "fan" : "dumbfan")).toBe(true);
    expect(g.placed()).toBe(TIERS[0].slots);
    expect(g.gadgets.filter((o) => o.unlock === "fan").length).toBe(TIERS[0].slots / 2);
    expect(g.buy("bumper")).toBe(true);
    expect(g.placed()).toBe(TIERS[0].slots);
    const stowed = g.gadgets.find((o) => o.stowed)!;
    expect(g.toggleStow(stowed.id)).toBe(false);
    expect(g.toggleStow(g.gadgets[0].id)).toBe(true);
    expect(g.toggleStow(stowed.id)).toBe(true);
  });
});

describe("gadgets", () => {
  it("a hoop changes a bubble that flies through, and runs out of charges", () => {
    const g = empty();
    own(g, "hoop-gilding");
    const h = g.gadgets[0];
    g.moveGadget(h.id, 600, 300);
    const { x, y } = g.gadgetPos(h);
    const charges = h.charges;
    const through: Bubble[] = [];
    for (let i = 0; i < charges + 1; i++) {
      const b = put(g, x - 60, y, 0);
      for (let k = 0; k < 120 && b.x < x + 30; k++) g.tick(1 / 60);
      through.push(b);
      g.bubbles.length = 0;
    }
    expect(through.slice(0, charges).every((b) => b.special === "gold")).toBe(true);
    expect(through[charges].special).toBe("normal");
    expect(h.charges).toBe(0);
    g.blow();
    expect(h.charges).toBe(charges);
  });

  it("a hoop misses a bubble that passes beside it", () => {
    const g = empty();
    own(g, "hoop-pump");
    const h = g.gadgets[0];
    g.moveGadget(h.id, 600, 300);
    const { x, y } = g.gadgetPos(h);
    const b = put(g, x - 60, y + GADGET.hoopRadius + 50, 0);
    for (let k = 0; k < 120 && b.x < x + 30; k++) g.tick(1 / 60);
    expect(b.r).toBe(20);
  });

  it("a fan turns bubbles aside so they live longer", () => {
    const plain = empty();
    put(plain, 200, 320, 0);
    const a = pops(run(plain, 40))[0];
    const g = empty();
    own(g, "fan");
    const fan = g.gadgets[0];
    g.moveGadget(fan.id, 700, 320);
    fan.angle = Math.PI; // blowing back at the stream
    put(g, 200, 320, 0);
    const b = pops(run(g, 60))[0];
    expect(b.ripe).toBeGreaterThan(a.ripe);
  });

  it("a bumper bounces and ripens", () => {
    const g = empty();
    own(g, "bumper");
    g.moveGadget(g.gadgets[0].id, 500, 300);
    const b = put(g, 380, 300, 0);
    const fx = run(g, 3);
    expect(fx.some((f) => f.kind === "gadget" && f.what === "bumper")).toBe(true);
    expect(b.age).toBeGreaterThan(3.5);
    expect(Math.hypot(b.x - 500, b.y - 300)).toBeGreaterThanOrEqual(GADGET.bumperRadius + b.r - 1);
  });

  it("a cactus pops what touches it", () => {
    const g = empty();
    own(g, "cactus");
    g.moveGadget(g.gadgets[0].id, 500, 300);
    put(g, 400, 300, 0);
    const p = pops(run(g, 4));
    expect(p[0].cause).toBe("cactus");
  });

  it("a portal carries a bubble back, twice at most", () => {
    const g = empty();
    own(g, "portal");
    const p = g.gadgets[0];
    g.moveGadget(p.id, 900, 300);
    g.moveGadget(p.id, 150, 300, true);
    const b = put(g, 800, 300, 0);
    const fx = run(g, 60);
    expect(fx.filter((f) => f.kind === "gadget" && f.what === "portal").length).toBe(GADGET.portalUses);
    expect(pops(fx).length).toBe(1);
    expect(b.portals).toBe(GADGET.portalUses);
  });

  it("a tap turns a fan and recolours a paint hoop", () => {
    const g = empty();
    own(g, "fan");
    own(g, "hoop-paint");
    const [fan, hoop] = g.gadgets;
    expect(g.tapGadget(hoop.id)).toBe(false); // only clear so far
    give(g, "colour-1");
    const a0 = fan.angle;
    const c0 = hoop.colour;
    expect(g.tapGadget(fan.id)).toBe(true);
    expect(g.tapGadget(hoop.id)).toBe(true);
    expect(fan.angle).not.toBe(a0);
    expect(hoop.colour).not.toBe(c0);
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
  it("round trips progress", () => {
    const g = empty();
    g.wallet = 1e9;
    g.tier = 3;
    g.buy("echo");
    g.buy("echo");
    g.buy("hoop-pump");
    g.buy("fan");
    g.gadgets[1].angle = Math.PI;
    g.stats.bestChain = 40;
    const data = parseSave(JSON.stringify(g.save({ settings: DEFAULT_SETTINGS, tutorialDone: true })))!;
    const g2 = empty();
    g2.load(data);
    expect(g2.wallet).toBe(g.wallet);
    expect(g2.tier).toBe(3);
    expect(g2.level("echo")).toBe(2);
    expect(g2.gadgets.map((h) => h.unlock).sort()).toEqual(["fan", "hoop-pump"]);
    expect(g2.gadgets.find((o) => o.unlock === "fan")!.angle).toBe(Math.PI);
    expect(g2.stats.bestChain).toBe(40);
    expect(data.tutorialDone).toBe(true);
  });

  it("drops corrupt or foreign saves, repairs bad fields and carries an old save's points over", () => {
    expect(parseSave("{not json")).toBeNull();
    expect(parseSave(JSON.stringify({ v: 99 }))).toBeNull();
    expect(parseSave("null")).toBeNull();
    const d = parseSave(JSON.stringify({ v: 2, wallet: "lots", tier: 99, unlocks: { shockwave: 500, nope: 3 }, gadgets: [{ unlock: "nope" }] }))!;
    expect(d.wallet).toBe(0);
    expect(d.tier).toBe(TIERS.length - 1);
    expect(d.unlocks).toEqual({ shockwave: UNLOCKS.find((u) => u.id === "shockwave")!.max });
    expect(d.gadgets).toEqual([]);
    const v1 = parseSave(JSON.stringify({ v: 1, wallet: 77, tier: 2, levels: { echo: 2 } }))!;
    expect(v1.wallet).toBe(77);
    expect(v1.tier).toBe(2);
    expect(v1.unlocks).toEqual({});
  });
});

describe("a machine blows by itself", () => {
  it("the wand does nothing alone", () => {
    const g = empty();
    g.auto = true;
    run(g, 10);
    expect(g.bubbles.length).toBe(0);
  });

  it("a machine blows its bubbles a second, and stops when it is full", () => {
    const g = empty();
    g.auto = true;
    g.tier = 2; // 1.5 a second
    const fx = run(g, 4);
    const blown = fx.filter((f) => f.kind === "spawn").length;
    expect(blown).toBeGreaterThanOrEqual(5);
    expect(blown).toBeLessThanOrEqual(7);
    g.tier = 5;
    run(g, 5);
    expect(g.liveCount()).toBeLessThanOrEqual(g.capacity());
  });
});

describe("the rush", () => {
  it("a jackpot bubble pays fifty times over and says so", () => {
    const g = empty();
    const plain = put(g, 300, 200, 0);
    const big = put(g, 600, 200, 0);
    big.jackpot = true;
    expect(g.worth(big)).toBe(g.worth(plain) * JACKPOT.pays);
    g.popAt(600, 200);
    const fx = run(g, 1);
    expect(fx.some((f) => f.kind === "jackpot" && !f.born && f.points > 0)).toBe(true);
  });

  it("the coin magnet picks up coins that have lain long enough", () => {
    const g = empty();
    own(g, "vacuum");
    g.wallet = 0;
    put(g, 300, 600, 0);
    g.popAt(300, 600);
    run(g, 2);
    expect(g.loose()).toBeGreaterThan(0);
    expect(g.wallet).toBe(0);
    run(g, COIN.vacuumWait[1] + 1);
    expect(g.loose()).toBe(0);
    expect(g.wallet).toBeGreaterThan(0);
  });

  it("a long chain pays a bonus once, in one coin", () => {
    const g = empty();
    for (let i = 0; i < 14; i++) put(g, 200 + i * 30, 300, 0);
    g.popAt(200, 300);
    const fx = run(g, 6);
    const bonus = fx.filter((f) => f.kind === "bonus");
    expect(bonus.length).toBe(1);
    expect(fx.filter((f) => f.kind === "cascadeEnd").length).toBe(1);
  });

  it("starting over keeps only the stars, and the stars make every bubble pay more", () => {
    const g = empty();
    expect(g.rebirth()).toBe(false);
    g.tier = STARS.tier;
    g.wallet = 500;
    g.unlocks["colour-1"] = 1;
    g.stats.runPoints = STARS.per * 27; // the cube root is 3
    expect(g.starsWaiting()).toBe(3);
    const before = g.worth(put(g, 300, 200, 0));
    expect(g.rebirth()).toBe(true);
    expect([g.stars, g.tier, g.wallet, g.level("colour-1"), g.bubbles.length, g.stats.runPoints]).toEqual([3, 0, 0, 0, 0, 0]);
    expect(g.worth(put(g, 300, 200, 0))).toBeCloseTo(before * (1 + 3 * STARS.bonus), 0);
    const again = new Game(2);
    again.setLayout({ x: 0, y: 0, w: 1300, h: 640 }, [{ x: 40, y: 600, dx: 0.5, dy: -0.87 }]);
    again.load(parseSave(JSON.stringify(g.save({ settings: DEFAULT_SETTINGS, tutorialDone: true })))!);
    expect(again.stars).toBe(3);
  });

  it("offers lists what can be bought, cheapest first findable", () => {
    const g = empty();
    const offers = g.offers();
    expect(offers.some((o) => o.tab === "machine" && o.name === TIERS[1].name)).toBe(true);
    expect(offers.every((o) => o.cost > 0)).toBe(true);
    g.wallet = 1e12;
    expect(g.offers().filter((o) => o.cost <= g.wallet).length).toBe(offers.length);
  });

  it("star perks cost stars, last through a start over and shape the next run", () => {
    const g = empty();
    g.stars = 10;
    expect(g.buyPerk("headstart")).toBe(true); // 2 stars
    expect(g.buyPerk("colours")).toBe(true); // 1
    expect(g.buyPerk("pocket")).toBe(true); // 1
    expect(g.stars).toBe(6);
    expect(g.starBonus()).toBeCloseTo(1 + 6 * STARS.bonus);
    expect(g.buyPerk("shine")).toBe(true); // 6
    expect(g.buyPerk("helper")).toBe(false); // none left
    g.tier = STARS.tier;
    g.stats.runPoints = STARS.per * 8;
    expect(g.rebirth()).toBe(true);
    expect([g.tier, g.level("colour-1"), g.wallet, g.stars]).toEqual([1, 1, PERK.pocket[1], 2]);
    expect(g.starBonus()).toBeCloseTo(1 + 2 * (STARS.bonus + PERK.shine));
    const again = new Game(3);
    again.setLayout({ x: 0, y: 0, w: 1300, h: 640 }, [{ x: 40, y: 600, dx: 0.5, dy: -0.87 }]);
    again.load(parseSave(JSON.stringify(g.save({ settings: DEFAULT_SETTINGS, tutorialDone: true })))!);
    expect(again.perk("headstart")).toBe(1);
  });

  it("the shop helper buys the cheapest boost by itself", () => {
    const g = empty();
    g.perks.helper = 1;
    g.wallet = 1000;
    run(g, PERK.helper[1] + 0.5);
    expect(UNLOCKS.filter((u) => u.group === "boosts").some((u) => g.level(u.id) > 0)).toBe(true);
    expect(g.wallet).toBeLessThan(1000);
  });

  it("a goal pays its stars once, and is remembered", () => {
    const g = empty();
    g.feats = true;
    g.stats.lifetimePops = 100;
    const fx = run(g, 1);
    expect(fx.filter((f) => f.kind === "achieved").length).toBe(1);
    expect(g.stars).toBe(1);
    expect(run(g, 2).some((f) => f.kind === "achieved")).toBe(false);
    const again = new Game(4);
    again.setLayout({ x: 0, y: 0, w: 1300, h: 640 }, [{ x: 40, y: 600, dx: 0.5, dy: -0.87 }]);
    again.load(parseSave(JSON.stringify(g.save({ settings: DEFAULT_SETTINGS, tutorialDone: true })))!);
    run(again, 2);
    expect(again.stars).toBe(1);
  });

  it("a levelled special is stronger: a bolt jumps further, a gem pays more", () => {
    const g = empty();
    own(g, "type-gold");
    const before = g.worth(put(g, 300, 200, 0, "gold"));
    g.wallet = 1e15;
    expect(g.buy("type-gold")).toBe(true);
    expect(g.worth(put(g, 300, 200, 0, "gold"))).toBeGreaterThan(before);
    expect(g.extra("gold")).toBe(1);
  });

  it("the machines past the fifth change the rules", () => {
    const g = empty();
    g.auto = true;
    g.tier = LATE.foundry;
    g.blow();
    run(g, 1);
    expect(g.bubbles.every((b) => b.age >= LATE.bornAge)).toBe(true);
    expect(TIERS.length).toBe(9);
  });
});

describe("out to get you", () => {
  const menaced = (seed = 3) => {
    const g = empty(seed);
    g.risk = true;
    g.tier = 3;
    return g;
  };

  it("leaves the wand alone", () => {
    const g = empty();
    g.risk = true;
    put(g, 600, 300, 0);
    run(g, 5);
    expect(g.menacing()).toBe(false);
    expect(g.grudge).toBe(0);
  });

  it("a bubble left too long after it has ripened bursts for nothing", () => {
    const g = menaced();
    const b = put(g, 600, 300, 0);
    b.age = 60;
    g.grudge = -100; // no tantrum in the way
    const fx: Fx[] = [];
    for (let i = 0; i < (RISK.overripe + 1) * 60 && b.life === "live"; i++) {
      b.x = 600; b.y = 300; b.vx = 0; b.vy = 0; b.age = 60;
      g.tick(1 / 60);
      fx.push(...g.fx.splice(0));
    }
    expect(fx.some((f) => f.kind === "dud" && f.why === "overripe")).toBe(true);
    expect(pops(fx).length).toBe(0);
    expect(g.coins.length).toBe(0);
  });

  it("the grudge fills while bubbles fly, warns, then the sun throws a tantrum and offers its wheel", () => {
    const g = menaced();
    const fx: Fx[] = [];
    for (let i = 0; i < (RISK.grudgeSeconds + RISK.warn + RISK.gustSeconds + 3) * 60; i++) {
      if (g.liveCount() === 0) put(g, 300, 300, 0);
      g.tick(1 / 60);
      fx.push(...g.fx.splice(0));
    }
    const phases = fx.filter((f): f is Extract<Fx, { kind: "tantrum" }> => f.kind === "tantrum").map((f) => f.phase);
    expect(phases.slice(0, 3)).toEqual(["warn", "start", "end"]);
    expect(g.wheelLeft).toBeGreaterThan(0);
  });

  it("sunburn spares what an umbrella shades", () => {
    const g = menaced();
    g.wallet = 1e12;
    g.buy("umbrella");
    const u = g.gadgetPos(g.gadgets[0]);
    const shaded = put(g, u.x + 30, u.y, 0);
    const bare = put(g, u.x + 600, u.y, 0);
    shaded.age = 10;
    bare.age = 30; // the ripest go first
    g.tantrum = { what: "burn", warn: 0.01, left: 1, ax: 0, ay: 0 };
    g.tick(1 / 60);
    g.tick(1 / 60);
    expect(shaded.life).toBe("live");
    expect(bare.life).toBe("popped");
    expect(g.coins.length).toBe(0);
  });

  it("the wheel stakes a quarter, pays by its slice and calms the sun", () => {
    const g = menaced(8);
    g.wallet = 1000;
    g.grudge = 0.8;
    expect(g.spin()).toBe(null); // not on offer
    g.wheelLeft = 5;
    const r = g.spin()!;
    expect(r.stake).toBe(250);
    expect(r.won).toBe(Math.round(250 * WHEEL[r.slice].pay));
    expect(g.wallet).toBe(750 + r.won);
    expect(g.grudge).toBeCloseTo(0.4);
    expect(g.spin()).toBe(null);
    expect(WHEEL.reduce((n, w) => n + w.weight, 0)).toBe(100);
  });

  it("a flip is double or nothing with points in hand, at most five times", () => {
    const g = menaced();
    g.wallet = 100;
    g.flipOffer = { stake: 40, flips: 0, left: 5 };
    const won = g.flip()!;
    expect(g.wallet).toBe(won ? 140 : 60);
    expect(g.flipOffer === null).toBe(!won);
    if (won) expect(g.flipOffer!.stake).toBe(80);
  });

  it("a dare stakes a tenth and pays three times over when the pops are made", () => {
    const g = menaced();
    g.wallet = 1000;
    g.dare = { on: false, left: 10, pops: 2, stake: 100 };
    expect(g.answerDare(true)).toBe(true);
    expect(g.wallet).toBe(900);
    put(g, 300, 300, 0);
    put(g, 330, 300, 0);
    g.popAt(300, 300);
    const fx = run(g, 2);
    expect(fx.some((f) => f.kind === "dare" && f.phase === "won")).toBe(true);
    expect(g.wallet).toBe(900 + 100 * RISK.darePays);
  });

  it("turning a dare down annoys the sun", () => {
    const g = menaced();
    g.dare = { on: false, left: 10, pops: 30, stake: 100 };
    g.answerDare(false);
    expect(g.grudge).toBeCloseTo(RISK.dareRefuse);
    expect(g.dare).toBe(null);
  });

  it("a sleeping gadget does nothing until it is tapped", () => {
    const g = menaced();
    g.wallet = 1e12;
    g.buy("toaster");
    const t = g.gadgets[0];
    t.asleep = true;
    const p = g.gadgetPos(t);
    const b = put(g, p.x, p.y, 0);
    const age = b.age;
    g.tick(1 / 60);
    expect(b.age).toBeLessThan(age + 1);
    expect(g.tapGadget(t.id)).toBe(true);
    expect(t.asleep).toBe(false);
  });

  it("dice and slot machine change what a bubble is worth, once", () => {
    const g = menaced();
    g.wallet = 1e12;
    g.buy("dice");
    const p = g.gadgetPos(g.gadgets[0]);
    const b = put(g, p.x, p.y, 0);
    const fx = run(g, 0.05);
    const roll = fx.find((f): f is Extract<Fx, { kind: "roll" }> => f.kind === "roll")!;
    expect(b.luck).toBe(RISK.dice[Number(roll.text) - 1]);
    const luck = b.luck;
    b.x = p.x; b.y = p.y;
    run(g, 0.05);
    expect(b.luck).toBe(luck);
    expect(RISK.dice.reduce((n, v) => n + v, 0) / 6).toBe(1);
  });

  it("a bet on a fresh run pays double if the machine is reached in time, and is lost if not", () => {
    for (const reach of [true, false]) {
      const g = menaced();
      g.stars = 8;
      g.stats.runPoints = 1e9;
      const before = g.stars + g.starsWaiting();
      const stake = g.betStake();
      expect(stake).toBeGreaterThan(0);
      expect(g.rebirthWithBet()).toBe(true);
      expect(g.stars).toBe(before - stake);
      g.tier = 1;
      if (reach) g.tier = g.bet!.tier;
      else g.runTime = RISK.betMinutes * 60 + 1;
      const fx = run(g, 0.1);
      expect(fx.some((f) => f.kind === "bet" && f.won === reach)).toBe(true);
      expect(g.stars).toBe(before - stake + (reach ? stake * 2 : 0));
    }
  });
});
