import { TIERS } from "../config/balance";
import type { Arena, Nozzle } from "../game/types";

/** The world is always this tall; its width follows the canvas. */
export const WORLD_H = 900;

/** The llama sprite's size in its own units, its feet and the middle of its wand's ring. */
export const LLAMA = { w: 520, h: 620, footX: 190, footY: 590, wandX: 414, wandY: 220 };

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layout {
  w: number;
  h: number;
  portrait: boolean;
  arena: Arena;
  nozzles: Nozzle[];
  /** Where the llama sprite is drawn. */
  llama: Rect;
  /** The wand's ring, where the llama's breath goes. */
  wand: { x: number; y: number };
  /** The strip the machine is built in. */
  machine: Rect;
  floorY: number;
  /** The spike wall down the arena's right side. */
  spikes: Rect;
}

export function computeLayout(aspect: number, tier: number): Layout {
  const w = Math.round(WORLD_H * Math.max(0.45, Math.min(2.4, aspect)));
  const h = WORLD_H;
  const portrait = w < 820;
  const floorY = h - 34;
  const lh = portrait ? 250 : 390;
  const lw = (lh * LLAMA.w) / LLAMA.h;
  const llama: Rect = { x: 4, y: floorY - (lh * LLAMA.footY) / LLAMA.h, w: lw, h: lh };
  const wand = { x: llama.x + (lw * LLAMA.wandX) / LLAMA.w, y: llama.y + (lh * LLAMA.wandY) / LLAMA.h };

  const machine: Rect = { x: wand.x + 26, y: h - 226, w: w - wand.x - 26 - 14, h: 226 - 22 };
  const arena: Arena = portrait
    ? { x: 12, y: 12, w: w - 24 - 26, h: llama.y - 4 }
    : { x: wand.x + 14, y: 12, w: w - wand.x - 14 - 44, h: machine.y - 26 };

  let nozzles: Nozzle[];
  const count = TIERS[tier].nozzles;
  if (tier === 0) {
    // the wand itself
    const dx = portrait ? 0.45 : 0.97;
    const dy = portrait ? -0.89 : -0.24;
    nozzles = [{ x: wand.x + 18, y: wand.y, dx, dy }];
  } else {
    nozzles = [];
    // the nozzles sit at the upwind end and lean with the breeze
    const x0 = machine.x + 70;
    const x1 = machine.x + Math.max(130, machine.w * (portrait ? 0.55 : 0.36));
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.3 : i / (count - 1);
      const lean = 0.25 + t * 0.5;
      const len = Math.hypot(lean, 1);
      nozzles.push({ x: x0 + (x1 - x0) * t, y: machine.y - 4, dx: lean / len, dy: -1 / len });
    }
  }
  const spikes: Rect = { x: arena.x + arena.w, y: arena.y - 12, w: w - arena.x - arena.w, h: arena.h + 24 };
  return { w, h, portrait, arena, nozzles, llama, wand, machine, floorY, spikes };
}
