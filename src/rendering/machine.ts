import type { Layout } from "../machine/layout";
import type { Atlas } from "./atlas";

export interface MachineState {
  tier: number;
  time: number;
  pressure: number;
  /** 1 right after Blow, falling back to 0. */
  surge: number;
  /** Per nozzle, 1 as a bubble leaves, falling to 0. */
  kick: number[];
  /** 1 right after a tier is bought, falling to 0. */
  upgrade: number;
  still: boolean;
}

/** The sections as drawn (art/sprites.py): their widths, and the height they share. */
const WIDTH = [400, 260, 260, 220, 170];
const HEIGHT = 150;

/** The machine under the arena, put together from klad sprites.  Each tier bolts a new section onto the last. */
export function drawMachine(ctx: CanvasRenderingContext2D, L: Layout, s: MachineState, atlas: Atlas): void {
  if (s.tier === 0) return;
  const m = L.machine;
  const floor = L.floorY;
  const top = m.y + 28;
  const bodyH = floor - top;
  const feed = top - 14;

  // the intake: the llama blows through its wand into a brass horn, and a pipe runs to the manifold
  const hx = L.wand.x + 30;
  const hy = L.wand.y;
  const elbow = m.x + 84;
  atlas.stretch(ctx, "pipe", hx + 50, hy - 14, elbow - hx - 50, 28, 0.25);
  ctx.save();
  ctx.translate(elbow, hy);
  ctx.rotate(Math.PI / 2);
  atlas.stretch(ctx, "pipe", 0, -14, feed - hy, 28, 0.25);
  ctx.restore();
  const last = L.nozzles[L.nozzles.length - 1];
  atlas.stretch(ctx, "pipe", m.x + 24, feed - 14, last.x - m.x - 24, 28, 0.25);
  atlas.draw(ctx, "joint", elbow, hy);
  atlas.draw(ctx, "joint", elbow, feed);
  atlas.draw(ctx, "joint", m.x + 24, feed);
  const puff = s.still ? 0 : s.surge * 0.12;
  atlas.draw(ctx, "horn", hx + 30, hy, { sx: 1 + puff, sy: 1 + puff });

  // sections, oldest on the left, each at its drawn proportions (a touch wider at most) so nothing looks squashed;
  // a sprite's top quarter is room for chimneys
  const total = WIDTH.reduce((a, b) => a + b, 0);
  const k = Math.min(((bodyH * 4) / 3) / HEIGHT, m.w / total);
  const wide = Math.min(1.08, m.w / (total * k));
  let x0 = m.x;
  const ends: number[] = [];
  const built = Math.min(s.tier, WIDTH.length);
  for (let i = 1; i <= built; i++) {
    const w = WIDTH[i - 1] * k * wide;
    const fresh = i === s.tier && !s.still ? s.upgrade : 0;
    const drop = Math.sin(fresh * Math.PI) * 14; // a new section drops in with a bounce
    atlas.stretch(ctx, `section-${i}`, x0, floor - HEIGHT * k - drop, w - 4, HEIGHT * k);
    x0 += w;
    ends.push(x0);
  }
  // each machine past the fifth bolts a medal onto the row, at the seams of its last sections
  for (let i = WIDTH.length + 1; i <= s.tier; i++) {
    const fresh = i === s.tier && !s.still ? s.upgrade : 0;
    const size = 1 + Math.sin(fresh * Math.PI) * 0.6;
    const bob = s.still ? 0 : Math.sin(s.time * 2 + i) * 2;
    atlas.draw(ctx, `medal-${i - WIDTH.length - 1}`, (ends[i - 4] ?? x0) - (i - 4 === ends.length - 1 ? 30 : 6), floor - HEIGHT * k * 0.72 + bob, { sx: size * k * 1.5, sy: size * k * 1.5, rot: s.still ? 0 : Math.sin(s.time * 1.3 + i) * 0.12 });
  }

  // nozzles on the manifold, pointing where their bubbles go
  L.nozzles.forEach((n, i) => {
    const kick = s.still ? 0 : s.kick[i] ?? 0;
    ctx.save();
    ctx.translate(n.x, feed);
    ctx.rotate(Math.atan2(n.dy, n.dx) + Math.PI / 2);
    atlas.draw(ctx, "nozzle", 0, -8, { sx: 1 + kick * 0.25, sy: 1 - kick * 0.22 });
    ctx.restore();
  });
}
