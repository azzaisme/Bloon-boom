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

/** What a special wears on top, drawn outside the bubble. */
function accessory(ctx: CanvasRenderingContext2D, r: number, special: Special): void {
  ctx.strokeStyle = INK;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(1.6, r * 0.09);
  const pts = (list: number[][]) => {
    ctx.beginPath();
    list.forEach(([x, y], i) => (i ? ctx.lineTo(x * r, y * r) : ctx.moveTo(x * r, y * r)));
    ctx.closePath();
  };
  if (special === "gold") {
    pts([[-0.54, -0.86], [-0.64, -1.5], [-0.29, -1.18], [0, -1.64], [0.29, -1.18], [0.64, -1.5], [0.54, -0.86]]);
    ctx.fillStyle = "#ffd447";
    ctx.fill();
    ctx.stroke();
  } else if (special === "bomb") {
    ctx.beginPath();
    ctx.moveTo(0.07 * r, -0.96 * r);
    ctx.quadraticCurveTo(0.14 * r, -1.46 * r, 0.54 * r, -1.5 * r);
    ctx.stroke();
    star(ctx, 0.64 * r, -1.54 * r, 0.24 * r);
    ctx.fillStyle = "#ffd447";
    ctx.fill();
    ctx.lineWidth *= 0.7;
    ctx.stroke();
  } else if (special === "lightning") {
    pts([[0.14, -1.86], [-0.32, -1.18], [-0.04, -1.18], [-0.18, -0.82], [0.36, -1.4], [0.07, -1.4]]);
    ctx.fillStyle = "#fff27a";
    ctx.fill();
    ctx.stroke();
  }
}

/** One bubble around 0,0, in the hand-drawn style of art/style_test.py. */
export function drawBubble(ctx: CanvasRenderingContext2D, r: number, colour: number, special: Special, mood: Mood): void {
  const rainbow = colour === RAINBOW;
  const lw = Math.max(2, r * 0.1);
  ctx.save();
  if (rainbow) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.rotate(0.5);
    const n = RAINBOW_HEX.length;
    ctx.globalAlpha = 0.92;
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = RAINBOW_HEX[i];
      ctx.fillRect(-r + (2 * r * i) / n - (i === 0 ? r : 0), -1.6 * r, (2 * r) / n + 1 + (i === 0 || i === n - 1 ? r : 0), 3.2 * r);
    }
    ctx.restore();
  } else {
    const hex = COLOUR_HEX[colour];
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.globalAlpha = 0.93;
    ctx.fillStyle = shade(hex, 1.12);
    ctx.fill();
    // the darker crescent away from the light
    ctx.save();
    ctx.clip();
    ctx.globalAlpha = 0.56;
    ctx.fillStyle = shade(hex, 0.74);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.arc(-0.2 * r, -0.2 * r, r * 0.98, 0, Math.PI * 2, true);
    ctx.fill("evenodd");
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  // an old cartoon window-pane highlight, top left
  ctx.save();
  ctx.translate(-0.42 * r, -0.44 * r);
  ctx.rotate(-0.66);
  ctx.fillStyle = "#fffdf2ee";
  ctx.beginPath();
  ctx.roundRect(-0.22 * r, -0.15 * r, 0.45 * r, 0.3 * r, 0.1 * r);
  ctx.fill();
  if (r > 14) {
    ctx.strokeStyle = rainbow ? "#ffe45c" : shade(COLOUR_HEX[colour], 1.1);
    ctx.lineWidth = Math.max(1.2, r * 0.045);
    ctx.beginPath();
    ctx.moveTo(0, -0.15 * r);
    ctx.lineTo(0, 0.15 * r);
    ctx.moveTo(-0.22 * r, 0);
    ctx.lineTo(0.23 * r, 0);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = "#fffdf2b0";
  ctx.beginPath();
  ctx.arc(0.55 * r, 0.5 * r, 0.07 * r, 0, Math.PI * 2);
  ctx.fill();

  face(ctx, r, mood, special, rainbow);

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.lineWidth = lw;
  ctx.strokeStyle = rainbow ? INK : shade(COLOUR_HEX[colour], 0.3);
  ctx.stroke();
  accessory(ctx, r, special);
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
