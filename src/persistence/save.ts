import { ACHIEVEMENTS, PERKS, TIERS, UNLOCKS } from "../config/balance";
import type { SaveData, Settings } from "../game/types";

export const SAVE_KEY = "popfinity.save";
export const SAVE_VERSION = 2;

export const DEFAULT_SETTINGS: Settings = { volume: 0.8, muted: false, reducedMotion: false, haptics: true };

const num = (v: unknown, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

/**
 * Turn whatever was stored into a valid save, or null.  Anything that is not
 * an object, or is from an unknown version, is dropped; single bad fields
 * fall back.  A version 1 save keeps its points, machine and statistics: its
 * upgrades and hoops belong to rules that no longer exist.
 */
export function parseSave(raw: string | null): SaveData | null {
  if (!raw) return null;
  let d: Record<string, unknown>;
  try {
    d = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!d || typeof d !== "object" || (d.v !== 1 && d.v !== SAVE_VERSION)) return null;
  const old = d.v === 1;
  const unlocksIn = old ? {} : obj(d.unlocks);
  const unlocks: Record<string, number> = {};
  for (const u of UNLOCKS) {
    // a second fan, bumper or plank used to be an unlock of its own; now it is one more of the first
    const more = u.id === "fan" || u.id === "bumper" || u.id === "wall" ? num(unlocksIn[`${u.id}2`], 0, 0, 1) : 0;
    const l = Math.floor(Math.min(u.max, num(unlocksIn[u.id], 0, 0, u.max) + more));
    if (l > 0) unlocks[u.id] = l;
  }
  const gadgets: SaveData["gadgets"] = [];
  if (!old && Array.isArray(d.gadgets)) {
    for (const raw of d.gadgets as unknown[]) {
      const g = obj(raw);
      const from = typeof g.unlock === "string" ? g.unlock.replace(/^(fan|bumper|wall)2$/, "$1") : g.unlock;
      const u = UNLOCKS.find((o) => o.id === from && o.gadget);
      if (!u || !unlocks[u.id] || gadgets.filter((o) => o.unlock === u.id).length >= (u.hoop ? 1 : unlocks[u.id])) continue;
      gadgets.push({
        unlock: u.id, fx: num(g.fx, 0.5, 0, 1), fy: num(g.fy, 0.5, 0, 1), fx2: num(g.fx2, 0.12, 0, 1), fy2: num(g.fy2, 0.5, 0, 1),
        angle: num(g.angle, 0, -7, 7), colour: Math.floor(num(g.colour, 0, 0, 5)), stowed: g.stowed === true,
      });
    }
  }
  const st = obj(d.stats);
  const se = obj(d.settings);
  return {
    v: 2,
    wallet: Math.floor(num(d.wallet, 0)),
    loose: old ? 0 : Math.floor(num(d.loose, 0)),
    tier: Math.floor(num(d.tier, 0, 0, TIERS.length - 1)),
    spikes: old ? 0 : Math.floor(num(d.spikes, 0, 0, 4)),
    unlocks,
    gadgets,
    pressure: num(d.pressure, 0.5, 0, 1),
    heat: num(d.heat, 0, 0, 100),
    frenzyArmed: d.frenzyArmed === true,
    stats: {
      lifetimePops: Math.floor(num(st.lifetimePops, 0)),
      lifetimePoints: Math.floor(num(st.lifetimePoints, 0)),
      bestChain: Math.floor(num(st.bestChain, 0)),
      bestBubble: Math.floor(num(st.bestBubble, 0)),
      runPoints: Math.floor(num(st.runPoints, num(st.lifetimePoints, 0))),
      rebirths: Math.floor(num(st.rebirths, 0)),
      jackpots: Math.floor(num(st.jackpots, 0)),
    },
    stars: Math.floor(num(d.stars, 0)),
    bet: obj(d.bet).stars ? { stars: Math.floor(num(obj(d.bet).stars, 0, 0, 5)), tier: Math.floor(num(obj(d.bet).tier, 2, 1, TIERS.length - 1)), by: num(obj(d.bet).by, 0, 0, 86400) } : null,
    runTime: num(d.runTime, 0, 0),
    achieved: Array.isArray(d.achieved) ? ACHIEVEMENTS.map((a) => a.id).filter((id) => (d.achieved as unknown[]).includes(id)) : [],
    perks: Object.fromEntries(PERKS.map((p) => [p.id, Math.floor(num(obj(d.perks)[p.id], 0, 0, p.costs.length))]).filter(([, l]) => (l as number) > 0)),
    settings: {
      volume: num(se.volume, DEFAULT_SETTINGS.volume, 0, 1),
      muted: se.muted === true,
      reducedMotion: se.reducedMotion === true,
      haptics: se.haptics !== false,
    },
    tutorialDone: old ? false : d.tutorialDone === true,
  };
}

export function readSave(): SaveData | null {
  try {
    return parseSave(localStorage.getItem(SAVE_KEY));
  } catch {
    return null;
  }
}

export function writeSave(d: SaveData): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(d));
  } catch {
    // storage full or blocked: the game goes on without saving
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // nothing to clear
  }
}
