import { it } from "vitest";
import { TIERS, UPGRADES } from "../src/config/balance";
import { Game } from "../src/game/game";

/**
 * Not a pass/fail test: a simple bot plays and prints how many actions each
 * machine tier takes, so pacing is measured rather than guessed.  The bot
 * pops the bubble with the most same-colour neighbours in reach, blows when
 * nothing chains, and buys the next tier first, then the cheapest upgrade.
 */
it("prints the pacing of a greedy bot", () => {
  const g = new Game(11);
  g.setLayout({ x: 0, y: 0, w: 1300, h: 640 }, [{ x: 0, y: 600, dx: 0.97, dy: -0.24 }]);
  g.seed(6, true);
  let actions = 0;
  let seconds = 0;
  const settle = () => {
    let n = 0;
    do { g.tick(1 / 60); n++; } while (g.phase !== "AIMING" && n < 60 * 120);
    seconds += n / 60;
    g.fx.length = 0;
  };
  const log: string[] = [];
  let tier = 0;
  while (g.tier < TIERS.length - 1 && actions < 4000) {
    let bought = true;
    while (bought) {
      bought = g.buyTier();
      if (!bought && g.nextTierCost() !== null && g.wallet < g.nextTierCost()! * 0.5) {
        const cheap = UPGRADES.filter((u) => g.levels[u.id] < u.max).sort((a, b) => g.upgradeCost(a.id) - g.upgradeCost(b.id))[0];
        if (cheap && g.upgradeCost(cheap.id) < g.wallet * 0.6) bought = g.buyUpgrade(cheap.id);
      }
      if (g.tier !== tier) {
        tier = g.tier;
        const nozzles = Array.from({ length: TIERS[tier].nozzles }, (_, i) => ({ x: 100 + (1100 * i) / Math.max(1, TIERS[tier].nozzles - 1), y: 660, dx: 0, dy: -1 }));
        g.setLayout(g.arena, nozzles);
        log.push(`tier ${tier + 1} (${TIERS[tier].name}) after ${actions} actions, ~${Math.round(seconds + actions * 1.5)} s, best chain ${g.stats.bestChain}`);
      }
    }
    let best = null as null | { x: number; y: number; n: number };
    for (const b of g.bubbles) {
      const reach = g.reachOf(b);
      const n = g.bubbles.filter((o) => o !== b && (b.colour === 5 || o.colour === b.colour) && Math.hypot(o.x - b.x, o.y - b.y) - o.r * 0.6 <= reach).length;
      if (!best || n > best.n) best = { x: b.x, y: b.y, n };
    }
    const room = g.batchPlan().count;
    if (room > 0 && (!best || best.n === 0 || g.liveCount() < g.capacity() * 0.4)) g.blow();
    else if (best) g.click(best.x, best.y);
    else break;
    actions++;
    settle();
    seconds += 3; // a little wander between actions
    for (let i = 0; i < 180; i++) g.tick(1 / 60);
  }
  console.log(log.join("\n") + `\nfinished with ${g.wallet} points, ${g.stats.lifetimePops} pops, best chain ${g.stats.bestChain}`);
}, 120_000);
