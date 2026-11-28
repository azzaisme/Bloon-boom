import type { Layout } from "../machine/layout";
import { INK } from "./bubbleSprites";

export interface MachineState {
  tier: number;
  time: number;
  pressure: number;
  /** 1 right after Blow, falling back to 0: the gauge drops and recovers. */
  surge: number;
  /** Per nozzle, 1 as a bubble leaves, falling to 0. */
  kick: number[];
  /** 1 right after a tier is bought, falling to 0. */
  upgrade: number;
  still: boolean;
}

const SECTION = ["#d9503f", "#3f9bb0", "#8a6cc9", "#4fae7a", "#3a3f8f"];
const SECTION_D = ["#a8382c", "#2c7486", "#654a9e", "#368259", "#272a66"];
const SHARE = [0, 0.3, 0.5, 0.7, 0.87, 1];

function ink(ctx: CanvasRenderingContext2D, w = 5): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = w;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
}

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.stroke();
}

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.stroke();
}

function pipe(ctx: CanvasRenderingContext2D, pts: number[][], width: number, colour: string): void {
  const trace = () => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  };
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  trace();
  ctx.strokeStyle = INK;
  ctx.lineWidth = width + 9;
  ctx.stroke();
  trace();
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke();
}

/** The machine under the arena.  Each tier bolts a new section onto the last. */
export function drawMachine(ctx: CanvasRenderingContext2D, L: Layout, s: MachineState): void {
  if (s.tier === 0) return;
  const m = L.machine;
  const floor = L.floorY;
  const t = s.still ? 0 : s.time;
  const top = m.y + 46;
  const bodyH = floor - top;
  ink(ctx);

  // the intake: the llama blows through its wand into a brass horn
  const hx = L.wand.x + 30;
  const hy = L.wand.y;
  pipe(ctx, [[hx + 56, hy], [m.x + 24 + 60, hy], [m.x + 24 + 60, top - 16]], 15, "#c9a646");
  ink(ctx);
  ctx.beginPath();
  ctx.moveTo(hx, hy - 40);
  ctx.quadraticCurveTo(hx + 30, hy - 14, hx + 64, hy - 11);
  ctx.lineTo(hx + 64, hy + 11);
  ctx.quadraticCurveTo(hx + 30, hy + 14, hx, hy + 40);
  ctx.closePath();
  ctx.fillStyle = "#e8c65a";
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(hx, hy, 11, 40, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#7a5a1e";
  ctx.fill();
  ctx.stroke();

  // the manifold that feeds the nozzles
  const last = L.nozzles[L.nozzles.length - 1];
  pipe(ctx, [[m.x + 24, top - 16], [last.x, top - 16]], 13, "#c9a646");

  // sections, oldest on the left
  const xs = SHARE.map((f) => m.x + m.w * f);
  for (let i = 1; i <= s.tier; i++) {
    const x0 = xs[i - 1] + (i === 1 ? 0 : 6);
    const x1 = xs[i];
    const w = x1 - x0;
    const fresh = i === s.tier ? s.upgrade : 0;
    ctx.save();
    if (fresh > 0) {
      // a new section drops in with a bounce
      const drop = Math.sin(fresh * Math.PI) * 14 * (s.still ? 0 : 1);
      ctx.translate(0, -drop);
    }
    ink(ctx);
    panel(ctx, x0, top, w, bodyH, 16, SECTION[i - 1]);
    ctx.fillStyle = SECTION_D[i - 1];
    ctx.beginPath();
    ctx.roundRect(x0 + 3, top + bodyH * 0.62, w - 6, bodyH * 0.38 - 3, [0, 0, 13, 13]);
    ctx.fill();
    // rivets
    ctx.fillStyle = INK;
    for (const [rx, ry] of [[x0 + 12, top + 12], [x1 - 12, top + 12], [x0 + 12, floor - 12], [x1 - 12, floor - 12]]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    const cx = x0 + w / 2;
    const cy = top + bodyH * 0.5;
    ink(ctx, 4.5);
    if (i === 1) {
      // bellows that pump, and the pressure gauge
      const squeeze = 0.75 + 0.25 * Math.sin(t * 3) - s.surge * 0.3;
      const bw = Math.min(70, w * 0.3);
      const bx = x0 + 22;
      const bh = (bodyH - 30) * squeeze;
      ctx.beginPath();
      const folds = 4;
      for (let k = 0; k <= folds; k++) {
        const y = floor - 12 - (bh * k) / folds;
        ctx.lineTo(bx + (k % 2 ? 8 : 0), y);
      }
      for (let k = folds; k >= 0; k--) {
        const y = floor - 12 - (bh * k) / folds;
        ctx.lineTo(bx + bw - (k % 2 ? 8 : 0), y);
      }
      ctx.closePath();
      ctx.fillStyle = "#f4ead0";
      ctx.fill();
      ctx.stroke();
      const gx = x1 - Math.min(52, w * 0.28);
      disc(ctx, gx, cy, 26, "#fffdf2");
      const needle = -Math.PI * 0.85 + Math.PI * 0.7 * Math.max(0, s.pressure - s.surge * 0.6) + (s.still ? 0 : Math.sin(t * 9) * 0.03);
      ctx.beginPath();
      ctx.moveTo(gx, cy);
      ctx.lineTo(gx + Math.cos(needle) * 19, cy + Math.sin(needle) * 19);
      ctx.strokeStyle = "#d9503f";
      ctx.lineWidth = 5;
      ctx.stroke();
      ink(ctx, 4.5);
      disc(ctx, gx, cy, 4, INK);
    } else if (i === 2) {
      // a glass tank of soap, and a flywheel
      const tw = Math.min(90, w * 0.42);
      panel(ctx, x0 + 18, top + 14, tw, bodyH - 28, 12, "#cfeffc");
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x0 + 18, top + 14, tw, bodyH - 28, 12);
      ctx.clip();
      const level = top + 14 + (bodyH - 28) * (0.35 + 0.1 * s.surge);
      ctx.fillStyle = "#7fd6f5";
      ctx.fillRect(x0 + 18, level + Math.sin(t * 2) * 2, tw, bodyH);
      ctx.fillStyle = "#fffdf2";
      for (let k = 0; k < 5; k++) {
        const by = floor - 20 - ((t * 26 + k * 37) % (bodyH - 50));
        ctx.beginPath();
        ctx.arc(x0 + 30 + ((k * 23) % (tw - 24)), by, 3 + (k % 3), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      const wr = Math.min(34, w * 0.2);
      const wx = x1 - wr - 16;
      disc(ctx, wx, cy + 4, wr, "#f4ead0");
      for (let k = 0; k < 4; k++) {
        const a = t * 2.4 + (k * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(wx, cy + 4);
        ctx.lineTo(wx + Math.cos(a) * wr * 0.86, cy + 4 + Math.sin(a) * wr * 0.86);
        ctx.stroke();
      }
      disc(ctx, wx, cy + 4, 6, "#d9503f");
    } else if (i === 3) {
      // chimneys that puff, and lit windows
      for (const k of [0, 1]) {
        const sx = x0 + w * (0.3 + 0.4 * k);
        panel(ctx, sx - 13, top - 30, 26, 38, 5, SECTION_D[2]);
        panel(ctx, sx - 18, top - 38, 36, 12, 5, "#f4ead0");
        if (!s.still) {
          for (let p = 0; p < 2; p++) {
            const ph = (t * 0.6 + k * 0.5 + p * 0.5) % 1;
            ctx.globalAlpha = (1 - ph) * 0.7;
            disc(ctx, sx + Math.sin(ph * 6 + k) * 6, top - 44 - ph * 34, 5 + ph * 7, "#fffdf2");
            ctx.globalAlpha = 1;
          }
        }
      }
      for (let k = 0; k < 3; k++) {
        const lit = s.still || Math.sin(t * 2 + k * 2.1) > -0.3;
        panel(ctx, x0 + w * (0.16 + 0.26 * k), cy - 12, w * 0.16, 26, 5, lit ? "#ffe45c" : "#4a3b73");
      }
    } else if (i === 4) {
      // a reactor dome with a pulsing core
      const dr = Math.min(52, w * 0.34);
      ctx.beginPath();
      ctx.arc(cx, floor - 18, dr, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = "#d9fbe6";
      ctx.fill();
      ctx.stroke();
      const pulse = 0.75 + 0.25 * Math.sin(t * 4) + s.surge * 0.4;
      disc(ctx, cx, floor - 18 - dr * 0.42, dr * 0.3 * pulse, "#7dffb0");
      ctx.fillStyle = "#ffe45c";
      for (let k = 0; k < 4; k++) {
        ctx.beginPath();
        ctx.moveTo(x0 + 14 + k * 22, top + 10);
        ctx.lineTo(x0 + 24 + k * 22, top + 10);
        ctx.lineTo(x0 + 16 + k * 22, top + 24);
        ctx.lineTo(x0 + 6 + k * 22, top + 24);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else {
      // a quantum orb with orbits that should not be possible, and an antenna
      const orb = Math.min(22, w * 0.16);
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, orb * 2.3, orb * 0.8, t * 0.9 + (k * Math.PI) / 3, 0, Math.PI * 2);
        ctx.strokeStyle = ["#ff6a9c", "#3fc4ee", "#ffe45c"][k];
        ctx.lineWidth = 4;
        ctx.stroke();
      }
      ink(ctx, 4.5);
      disc(ctx, cx, cy + (s.still ? 0 : Math.sin(t * 2) * 4), orb, "#c9b8ff");
      ctx.beginPath();
      ctx.moveTo(x1 - 22, top);
      ctx.lineTo(x1 - 22, top - 44);
      ctx.stroke();
      disc(ctx, x1 - 22, top - 48, 7 + (s.still ? 0 : Math.sin(t * 7) * 2), "#fff27a");
    }
    ctx.restore();
  }

  // nozzles: a cone on the manifold, pointing where its bubbles go
  L.nozzles.forEach((n, i) => {
    const kick = s.kick[i] ?? 0;
    ctx.save();
    ctx.translate(n.x, top - 16);
    ctx.rotate(Math.atan2(n.dy, n.dx) + Math.PI / 2);
    ctx.scale(1 + kick * 0.25, 1 - kick * 0.22);
    ink(ctx, 4.5);
    ctx.beginPath();
    ctx.moveTo(-10, 6);
    ctx.lineTo(-19, -24);
    ctx.lineTo(19, -24);
    ctx.lineTo(10, 6);
    ctx.closePath();
    ctx.fillStyle = "#e8c65a";
    ctx.fill();
    ctx.stroke();
    panel(ctx, -23, -31, 46, 10, 5, "#fffdf2");
    ctx.restore();
  });
}
