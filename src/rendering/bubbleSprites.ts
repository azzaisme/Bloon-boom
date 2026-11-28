import { COLOUR_HEX, RAINBOW, RAINBOW_HEX } from "../config/balance";
import type { Special } from "../game/types";

export const INK = "#17122b";
export type Mood = "calm" | "scared";

/** k < 1 darkens towards a cool navy, k > 1 lightens towards cream. */
export function shade(hex: string, k: number): string {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const target = k <= 1 ? [36, 24, 66] : [255, 248, 226];
  const f = Math.abs(1 - k);
  return "#" + c.map((v, i) => Math.round(v + (target[i] - v) * f).toString(16).padStart(2, "0")).join("");
}

export function colourHex(colour: number): string {
  return colour === RAINBOW ? "#ffe45c" : COLOUR_HEX[colour];
}

function star(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : r * 0.45;
    ctx.lineTo(cx + rr * Math.cos(a), cy + rr * Math.sin(a));
  }
  ctx.closePath();
}

function pieEye(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number): void {
  const look = -0.6;
  const cut = 0.9;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.ellipse(cx, cy, rx, ry, 0, look + cut / 2, look - cut / 2 + Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = INK;
  ctx.fill();
}

function face(ctx: CanvasRenderingContext2D, r: number, mood: Mood, special: Special, rainbow: boolean): void {
  const ex = 0.27 * r;
  const ey = -0.02 * r;
  const lw = Math.max(1.6, r * 0.075);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  if (mood === "scared") {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(s * ex + 0.04 * r, ey, 0.2 * r, 0.25 * r, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(s * ex + 0.06 * r, ey + 0.04 * r, 0.06 * r, 0.08 * r, 0, 0, Math.PI * 2);
      ctx.fillStyle = INK;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(0.04 * r, 0.42 * r, 0.1 * r, 0.14 * r, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#7a2438";
    ctx.fill();
    ctx.stroke();
    return;
  }
  if (rainbow) {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * ex - 0.14 * r, ey + 0.04 * r);
      ctx.quadraticCurveTo(s * ex, ey - 0.2 * r, s * ex + 0.14 * r, ey + 0.04 * r);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-0.16 * r, 0.26 * r);
    ctx.quadraticCurveTo(0, 0.5 * r, 0.16 * r, 0.26 * r);
    ctx.stroke();
    return;
  }
  if (special === "bonus") {
    for (const s of [-1, 1]) {
      star(ctx, s * ex + 0.03 * r, ey, 0.2 * r);
      ctx.fillStyle = "#fff3a8";
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-0.15 * r, 0.3 * r);
    ctx.quadraticCurveTo(0.03 * r, 0.24 * r, 0.2 * r, 0.3 * r);
    ctx.quadraticCurveTo(0.03 * r, 0.62 * r, -0.15 * r, 0.3 * r);
    ctx.fillStyle = "#7a2438";
    ctx.fill();
    ctx.stroke();
    return;
  }
  const angry = special === "bomb";
  for (const s of [-1, 1]) {
    pieEye(ctx, s * ex + 0.03 * r, ey, 0.105 * r, 0.17 * r);
    if (angry) {
      ctx.lineWidth = lw * 1.25;
      ctx.beginPath();
      ctx.moveTo(s * ex - s * 0.2 * r + 0.03 * r, ey - 0.34 * r);
      ctx.lineTo(s * ex + s * 0.12 * r + 0.03 * r, ey - 0.16 * r);
      ctx.stroke();
      ctx.lineWidth = lw;
    }
  }
  ctx.beginPath();
  if (angry) {
    ctx.moveTo(-0.14 * r, 0.42 * r);
    ctx.quadraticCurveTo(0.03 * r, 0.24 * r, 0.2 * r, 0.42 * r);
  } else {
    ctx.moveTo(-0.13 * r, 0.28 * r);
    ctx.quadraticCurveTo(0.03 * r, 0.46 * r, 0.2 * r, 0.26 * r);
  }
  ctx.stroke();
}

type Ctx = CanvasRenderingContext2D;

/** Where the face sits on each shape, and how big, in units of r. */
const FACE: Record<Special, { x: number; y: number; k: number }> = {
  normal: { x: 0, y: 0, k: 1 }, gold: { x: 0, y: -0.2, k: 0.82 }, bonus: { x: 0, y: 0.05, k: 0.72 },
  bomb: { x: 0, y: 0.08, k: 0.95 }, lightning: { x: 0.02, y: -0.08, k: 0.5 }, heart: { x: 0, y: -0.12, k: 0.85 },
  ghost: { x: 0, y: -0.2, k: 0.9 }, clock: { x: 0, y: 0.1, k: 0.8 }, magnet: { x: 0, y: -0.62, k: 0.52 },
  twin: { x: -0.5, y: 0, k: 0.6 },
};

/** The outline of a bubble: a power bubble has the shape of its power. */
function trace(ctx: Ctx, r: number, special: Special): void {
  const poly = (pts: number[][]) => {
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * r, y * r) : ctx.moveTo(x * r, y * r)));
    ctx.closePath();
  };
  ctx.beginPath();
  switch (special) {
    case "gold": // a cut gem
      poly([[-0.62, -1.0], [0.62, -1.0], [1.12, -0.38], [0, 1.14], [-1.12, -0.38]]);
      break;
    case "bonus": { // a fat star
      const pts: number[][] = [];
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 === 0 ? 1.34 : 0.74;
        pts.push([rr * Math.cos(a), rr * Math.sin(a) + 0.08]);
      }
      poly(pts);
      break;
    }
    case "bomb": // a round bomb with a cap for the fuse
      ctx.arc(0, 0.08 * r, r, -Math.PI / 2 + 0.3, -Math.PI / 2 - 0.3 + Math.PI * 2);
      ctx.lineTo(-0.3 * r, -1.14 * r);
      ctx.lineTo(0.3 * r, -1.14 * r);
      ctx.closePath();
      break;
    case "lightning":
      poly([[0.28, -1.4], [-0.86, 0.14], [-0.2, 0.14], [-0.5, 1.4], [0.9, -0.34], [0.22, -0.34], [0.78, -1.4]]);
      break;
    case "heart":
      ctx.moveTo(0, 1.12 * r);
      ctx.bezierCurveTo(-0.5 * r, 0.7 * r, -1.25 * r, 0.2 * r, -1.2 * r, -0.4 * r);
      ctx.bezierCurveTo(-1.16 * r, -1.02 * r, -0.36 * r, -1.2 * r, 0, -0.56 * r);
      ctx.bezierCurveTo(0.36 * r, -1.2 * r, 1.16 * r, -1.02 * r, 1.2 * r, -0.4 * r);
      ctx.bezierCurveTo(1.25 * r, 0.2 * r, 0.5 * r, 0.7 * r, 0, 1.12 * r);
      ctx.closePath();
      break;
    case "ghost":
      ctx.moveTo(-0.95 * r, 1.0 * r);
      ctx.lineTo(-0.95 * r, -0.2 * r);
      ctx.bezierCurveTo(-0.95 * r, -1.45 * r, 0.95 * r, -1.45 * r, 0.95 * r, -0.2 * r);
      ctx.lineTo(0.95 * r, 1.0 * r);
      ctx.quadraticCurveTo(0.72 * r, 0.6 * r, 0.48 * r, 1.0 * r);
      ctx.quadraticCurveTo(0.24 * r, 1.4 * r, 0, 1.0 * r);
      ctx.quadraticCurveTo(-0.24 * r, 0.6 * r, -0.48 * r, 1.0 * r);
      ctx.quadraticCurveTo(-0.72 * r, 1.4 * r, -0.95 * r, 1.0 * r);
      ctx.closePath();
      break;
    case "magnet": { // a horseshoe, open at the bottom
      const o = 1.12 * r;
      const i = 0.42 * r;
      ctx.moveTo(-o, 1.1 * r);
      ctx.lineTo(-o, -0.1 * r);
      ctx.arc(0, -0.1 * r, o, Math.PI, 0);
      ctx.lineTo(o, 1.1 * r);
      ctx.lineTo(i, 1.1 * r);
      ctx.lineTo(i, -0.1 * r);
      ctx.arc(0, -0.1 * r, i, 0, Math.PI, true);
      ctx.lineTo(-i, 1.1 * r);
      ctx.closePath();
      break;
    }
    case "twin": // two bubbles stuck together
      ctx.arc(-0.5 * r, 0, 0.74 * r, 0.62, Math.PI * 2 - 0.62);
      ctx.arc(0.5 * r, 0, 0.74 * r, Math.PI + 0.62, Math.PI * 3 - 0.62);
      ctx.closePath();
      break;
    default: // plain bubbles and the clock's dial are round
      ctx.arc(0, special === "clock" ? 0.1 * r : 0, r * (special === "clock" ? 0.96 : 1), 0, Math.PI * 2);
  }
}

/** Parts of a shape that are not soap: fuse, bells, facets, pole tips.  Drawn over the outline. */
function trimmings(ctx: Ctx, r: number, special: Special, hex: string, behind: boolean): void {
  ctx.strokeStyle = INK;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const lw = Math.max(1.6, r * 0.09);
  ctx.lineWidth = lw;
  if (behind) {
    if (special === "clock") {
      // two bells and two feet, behind the dial
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(s * 0.62 * r, -0.86 * r, 0.36 * r, 0.26 * r, s * 0.7, 0, Math.PI * 2);
        ctx.fillStyle = "#ffd447";
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(s * 0.5 * r, 0.9 * r);
        ctx.lineTo(s * 0.78 * r, 1.26 * r);
        ctx.lineWidth = lw * 2.2;
        ctx.stroke();
        ctx.lineWidth = lw;
      }
      ctx.beginPath();
      ctx.arc(0, -1.12 * r, 0.14 * r, 0, Math.PI * 2);
      ctx.fillStyle = "#d9503f";
      ctx.fill();
      ctx.stroke();
    }
    return;
  }
  switch (special) {
    case "gold": // facets
      ctx.lineWidth = lw * 0.6;
      ctx.strokeStyle = shade(hex, 0.45);
      ctx.beginPath();
      ctx.moveTo(-1.12 * r, -0.38 * r);
      ctx.lineTo(1.12 * r, -0.38 * r);
      ctx.moveTo(-0.62 * r, -1.0 * r);
      ctx.lineTo(-0.4 * r, -0.38 * r);
      ctx.lineTo(0, 1.14 * r);
      ctx.lineTo(0.4 * r, -0.38 * r);
      ctx.lineTo(0.62 * r, -1.0 * r);
      ctx.stroke();
      break;
    case "bomb": {
      ctx.beginPath();
      ctx.roundRect(-0.3 * r, -1.2 * r, 0.6 * r, 0.3 * r, 0.06 * r);
      ctx.fillStyle = "#4a4468";
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0.04 * r, -1.2 * r);
      ctx.quadraticCurveTo(0.1 * r, -1.62 * r, 0.52 * r, -1.6 * r);
      ctx.stroke();
      star(ctx, 0.62 * r, -1.62 * r, 0.26 * r);
      ctx.fillStyle = "#ffd447";
      ctx.fill();
      ctx.lineWidth = lw * 0.7;
      ctx.stroke();
      break;
    }
    case "clock": {
      // hour marks and hands
      ctx.lineWidth = lw * 0.7;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 0.74 * r, 0.1 * r + Math.sin(a) * 0.74 * r);
        ctx.lineTo(Math.cos(a) * 0.86 * r, 0.1 * r + Math.sin(a) * 0.86 * r);
        ctx.stroke();
      }
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(0, 0.56 * r);
      ctx.lineTo(0, 0.78 * r);
      ctx.moveTo(0, 0.56 * r);
      ctx.lineTo(0.2 * r, 0.62 * r);
      ctx.stroke();
      break;
    }
    case "magnet":
      // steel pole tips
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.rect(s > 0 ? 0.42 * r : -1.12 * r, 0.72 * r, 0.7 * r, 0.38 * r);
        ctx.fillStyle = "#f4ead0";
        ctx.fill();
        ctx.stroke();
      }
      break;
    default:
      break;
  }
}

/** One bubble around 0,0, in the hand-drawn style of art/style_test.py. */
export function drawBubble(ctx: Ctx, r: number, colour: number, special: Special, mood: Mood): void {
  const rainbow = colour === RAINBOW;
  const hex = rainbow ? "#ffe45c" : COLOUR_HEX[colour];
  const lw = Math.max(2, r * 0.1);
  ctx.save();
  trimmings(ctx, r, special, hex, true);
  trace(ctx, r, special);
  ctx.save();
  ctx.clip();
  if (rainbow) {
    ctx.rotate(0.5);
    const n = RAINBOW_HEX.length;
    ctx.globalAlpha = 0.92;
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = RAINBOW_HEX[i];
      ctx.fillRect(-r + (2 * r * i) / n - (i === 0 ? r : 0), -2 * r, (2 * r) / n + 1 + (i === 0 || i === n - 1 ? r : 0), 4 * r);
    }
  } else {
    ctx.globalAlpha = 0.93;
    ctx.fillStyle = shade(hex, 1.12);
    ctx.fillRect(-2 * r, -2 * r, 4 * r, 4 * r);
    // the darker side away from the light
    ctx.globalAlpha = 0.56;
    ctx.fillStyle = shade(hex, 0.74);
    ctx.beginPath();
    ctx.rect(-2 * r, -2 * r, 4 * r, 4 * r);
    ctx.arc(-0.28 * r, -0.3 * r, r * 1.08, 0, Math.PI * 2, true);
    ctx.fill("evenodd");
  }
  ctx.restore();
  ctx.globalAlpha = 1;
  // an old cartoon window-pane highlight, top left
  const f = FACE[special];
  const hl = special === "magnet" ? { x: -0.7, y: -0.74, k: 0.55 } : special === "lightning" ? { x: 0.3, y: -0.95, k: 0.5 }
    : special === "twin" ? { x: -0.82, y: -0.36, k: 0.6 } : special === "bonus" ? { x: -0.2, y: -0.62, k: 0.6 }
    : special === "gold" ? { x: -0.5, y: -0.68, k: 0.6 } : { x: -0.42, y: -0.44, k: 1 };
  ctx.save();
  ctx.translate(hl.x * r, hl.y * r);
  ctx.rotate(-0.66);
  ctx.scale(hl.k, hl.k);
  ctx.fillStyle = "#fffdf2ee";
  ctx.beginPath();
  ctx.roundRect(-0.22 * r, -0.15 * r, 0.45 * r, 0.3 * r, 0.1 * r);
  ctx.fill();
  if (r > 14) {
    ctx.strokeStyle = shade(hex, 1.1);
    ctx.lineWidth = Math.max(1.2, r * 0.045);
    ctx.beginPath();
    ctx.moveTo(0, -0.15 * r);
    ctx.lineTo(0, 0.15 * r);
    ctx.moveTo(-0.22 * r, 0);
    ctx.lineTo(0.23 * r, 0);
    ctx.stroke();
  }
  ctx.restore();

  const faces = special === "twin" ? [f, { x: 0.5, y: 0, k: f.k }] : [f];
  for (const p of faces) {
    ctx.save();
    ctx.translate(p.x * r, p.y * r);
    face(ctx, r * p.k, mood, special, rainbow);
    ctx.restore();
  }

  trace(ctx, r, special);
  ctx.lineWidth = lw;
  ctx.strokeStyle = rainbow ? INK : shade(hex, 0.3);
  ctx.stroke();
  trimmings(ctx, r, special, hex, false);
  ctx.restore();
}

interface Sprite {
  canvas: HTMLCanvasElement;
  /** Half the sprite's side, in world units. */
  half: number;
}

/**
 * Bubbles are drawn once per colour, special, mood and size bucket, then
 * blitted: nothing is rebuilt per frame.
 */
export class BubbleSprites {
  private cache = new Map<string, Sprite>();
  private scale = 1;

  /** Pixels per world unit.  A change throws the cache away. */
  setScale(scale: number): void {
    if (Math.abs(scale - this.scale) < 0.01) return;
    this.scale = scale;
    this.cache.clear();
  }

  get(r: number, colour: number, special: Special, mood: Mood): Sprite {
    const bucket = Math.max(6, Math.round(r / 2) * 2);
    const key = `${colour}|${special}|${mood}|${bucket}`;
    let s = this.cache.get(key);
    if (!s) {
      const half = bucket * 2.05;
      const canvas = document.createElement("canvas");
      const px = Math.ceil(half * 2 * this.scale);
      canvas.width = px;
      canvas.height = px;
      const ctx = canvas.getContext("2d")!;
      ctx.translate(px / 2, px / 2);
      ctx.scale(this.scale, this.scale);
      drawBubble(ctx, bucket, colour, special, mood);
      s = { canvas, half };
      this.cache.set(key, s);
    }
    return s;
  }

  size(): number {
    return this.cache.size;
  }
}
