import { HOOPS, UPGRADES } from "../config/balance";
import type { SaveData, Settings } from "../game/types";

export const SAVE_KEY = "popfinity.save";
export const SAVE_VERSION = 1;

export const DEFAULT_SETTINGS: Settings = { volume: 0.8, muted: false, reducedMotion: false, haptics: true };

const num = (v: unknown, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;

/**
 * Turn whatever was stored into a valid save, or null.  Unknown versions and
 * anything that is not an object are dropped; single bad fields fall back.
 */
export function parseSave(raw: string | null): SaveData | null {
  if (!raw) return null;
  let d: Record<string, unknown>;
  try {
    d = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!d || typeof d !== "object" || d.v !== SAVE_VERSION) return null;
  const levelsIn = (d.levels && typeof d.levels === "object" ? d.levels : {}) as Record<string, unknown>;
  const levels: SaveData["levels"] = {};
  for (const u of UPGRADES) levels[u.id] = Math.floor(num(levelsIn[u.id], 0, 0, u.max));
  const hoops: SaveData["hoops"] = [];
  if (Array.isArray(d.hoops)) {
    for (const h of d.hoops as Array<Record<string, unknown>>) {
      const def = HOOPS.find((o) => o.type === h?.type);
      if (!def || hoops.some((o) => o.type === def.type)) continue;
      hoops.push({
        type: def.type, fx: num(h.fx, 0.5, 0, 1), fy: num(h.fy, 0.6, 0, 1),
        level: Math.floor(num(h.level, 1, 1, def.maxLevel)), colour: Math.floor(num(h.colour, 4, 0, 4)),
      });
    }
  }
  const st = (d.stats && typeof d.stats === "object" ? d.stats : {}) as Record<string, unknown>;
  const se = (d.settings && typeof d.settings === "object" ? d.settings : {}) as Record<string, unknown>;
  return {
    v: 1,
    wallet: Math.floor(num(d.wallet, 0)),
    tier: Math.floor(num(d.tier, 0, 0, 5)),
    levels,
    hoops,
    pressure: num(d.pressure, 0.5, 0, 1),
    heat: num(d.heat, 0, 0, 100),
    frenzyArmed: d.frenzyArmed === true,
    stats: {
      lifetimePops: Math.floor(num(st.lifetimePops, 0)),
      lifetimePoints: Math.floor(num(st.lifetimePoints, 0)),
      bestChain: Math.floor(num(st.bestChain, 0)),
    },
    liveBubbles: Math.floor(num(d.liveBubbles, 6, 0, 400)),
    settings: {
      volume: num(se.volume, DEFAULT_SETTINGS.volume, 0, 1),
      muted: se.muted === true,
      reducedMotion: se.reducedMotion === true,
      haptics: se.haptics !== false,
    },
    tutorial: Math.floor(num(d.tutorial, 0, 0, 3)),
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
