import { describe, expect, it } from "vitest";
import { TIERS, UNLOCKS, UNLOCK_TOTAL } from "../src/config/balance";
import { Game } from "../src/game/game";
import { computeLayout } from "../src/machine/layout";

/**
 * A plain bot: blows whenever it can, sweeps up the coins twice a second, buys the cheapest thing on offer and leaves its
 * gadgets where they land.  A player who lays out paths does better.
 */
async function play(seed: number, minutes: number) {
  const g = new Game(seed);
  const lay = () => {
    const l = computeLayout(16 / 9, g.tier);
    g.setLayout(l.arena, l.nozzles);
  };
  lay();
  const tierAt: number[] = [0];
  let doneAt = -1;
  const steps = minutes * 60 * 60;
  for (let i = 0; i < steps; i++) {
    g.tick(1 / 60);
    g.fx.length = 0;
    // let the test runner breathe once a simulated minute: a worker that never yields is reported as hung
    if (i % 3600 === 0) await new Promise((done) => setTimeout(done, 0));
    if (i % 30 !== 0) continue;
    g.blow();
    g.collectAll();
    const stuck = new Set<string>();
    for (;;) {
      const next = g.nextTierCost();
      const offers = UNLOCKS.filter((u) => g.available(u) && g.level(u.id) < u.max && !stuck.has(u.id)).sort((a, b) => g.cost(a) - g.cost(b));
      const cheap = offers[0];
      if (next !== null && g.wallet >= next && (!cheap || next <= g.cost(cheap) * 4)) {
        g.buyTier();
        lay();
        tierAt[g.tier] = g.time / 60;
      } else if (g.nextSpikeCost() !== null && (!cheap || g.nextSpikeCost()! <= g.cost(cheap) * 2) && g.buySpikes()) continue;
      else if (cheap && g.buy(cheap.id)) continue;
      else if (cheap && g.wallet >= g.cost(cheap)) stuck.add(cheap.id); // affordable but refused (no free slot): look past it
      else break;
    }
    if (doneAt < 0 && g.collected() === UNLOCK_TOTAL && UNLOCKS.every((u) => g.level(u.id) === u.max)) doneAt = g.time / 60;
  }
  return { g, tierAt, doneAt };
}

describe("pacing", () => {
  it("a plain bot reaches each machine at a sensible pace", async () => {
    // luck swings a single run a lot (one early rainbow or gem), so judge the middle of several
    const runs: Awaited<ReturnType<typeof play>>[] = [];
    for (const seed of [11, 12, 13, 14, 15]) runs.push(await play(seed, 170));
    for (const r of runs) {
      console.log("minutes to each machine:", r.tierAt.map((t) => t.toFixed(1)).join(", "), "| unlocked", r.g.collected(), "| lifetime", r.g.stats.lifetimePoints);
    }
    const median = (tier: number) => runs.map((r) => r.tierAt[tier] ?? Infinity).sort((a, b) => a - b)[2];
    expect(median(1)).toBeGreaterThan(0.4);
    expect(median(1)).toBeLessThan(4);
    expect(median(TIERS.length - 1)).toBeGreaterThan(90);
    expect(median(TIERS.length - 1)).toBeLessThan(170);
    // progress slows: each machine takes longer to reach than the one before did
    for (let t = 2; t < TIERS.length; t++) {
      expect(median(t) - median(t - 1), `machine ${t} against machine ${t - 1}`).toBeGreaterThan(median(t - 1) - median(t - 2));
    }
  }, 900_000);
});
