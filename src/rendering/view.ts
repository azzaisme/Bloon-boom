import { COLOUR_HEX, HOOP, RAINBOW, RAINBOW_HEX } from "../config/balance";
import type { Game } from "../game/game";
import type { Bubble, Fx, Hoop } from "../game/types";
import { WORLD_H, type Layout } from "../machine/layout";
import { BubbleSprites, colourHex, INK, shade } from "./bubbleSprites";
import { drawMachine, type MachineState } from "./machine";

interface Ring { x: number; y: number; reach: number; colour: number; age: number; life: number; echo: boolean }
interface Burst { x: number; y: number; r: number; colour: number; age: number; seed: number; big: boolean }
interface Bolt { x1: number; y1: number; x2: number; y2: number; wait: number; age: number; seed: number }
interface Spark { x: number; y: number; age: number; colour: string }

const HOOP_COLOUR: Record<Hoop["type"], string> = {
  paint: "#ff6a9c", pump: "#5fd98a", gilding: "#ffd447", fuse: "#d9503f", spark: "#fff27a", rainbow: "#ffffff",
};

/** Draws the world and plays the effects the game reports. */
export class View {
  readonly sprites = new BubbleSprites();
  layout!: Layout;
  reducedMotion = false;
  hover: Bubble | undefined;
  dragHoop = -1;
  /** Pixels per world unit. */
  scale = 1;
  machine: MachineState = { tier: 0, time: 0, pressure: 0.5, surge: 0, kick: [], upgrade: 0, still: false };
  /** Seconds the llama keeps blowing, and how hard it hops for a big chain. */
  blowing = 0;
  cheer = 0;
  comboPulse = 0;

  private ctx: CanvasRenderingContext2D;
  private rings: Ring[] = [];
  private bursts: Burst[] = [];
  private bolts: Bolt[] = [];
  private sparks: Spark[] = [];
  private shake = 0;
  private grain: CanvasPattern | null = null;
  private llama: Record<"idle" | "blow", HTMLImageElement> = { idle: new Image(), blow: new Image() };
  private time = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d")!;
    this.llama.idle.src = "./sprites/llama-idle.png";
    this.llama.blow.src = "./sprites/llama-blow.png";
    const g = document.createElement("canvas");
    g.width = g.height = 128;
    const gc = g.getContext("2d")!;
    const img = gc.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 22;
    }
    gc.putImageData(img, 0, 0);
    this.grain = this.ctx.createPattern(g, "repeat");
  }

  /** Fit the canvas to its box.  Returns the box's aspect. */
  resize(): number {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.round(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.round(rect.height * dpr));
    return rect.width / Math.max(1, rect.height);
  }

  setLayout(layout: Layout): void {
    this.layout = layout;
    this.scale = Math.min(this.canvas.width / layout.w, this.canvas.height / WORLD_H);
    this.sprites.setScale(this.scale);
  }

  /** From a pointer position in CSS pixels to world units. */
  toWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const k = this.canvas.width / rect.width / this.scale;
    const offX = (this.canvas.width / this.scale - this.layout.w) / 2;
    return { x: (clientX - rect.left) * k - offX, y: (clientY - rect.top) * k };
  }

  consume(fx: Fx[]): void {
    for (const f of fx) {
      switch (f.kind) {
        case "wave":
          this.rings.push({ x: f.x, y: f.y, reach: f.reach, colour: f.colour, age: 0, life: f.reach / 520 + 0.12, echo: f.echo });
          break;
        case "pop":
          if (this.bursts.length < 260) {
            this.bursts.push({ x: f.x, y: f.y, r: f.r, colour: f.colour, age: 0, seed: Math.random() * 6.28, big: f.manual || f.special !== "normal" });
          }
          if (f.manual) this.shake = Math.max(this.shake, 3);
          break;
        case "bolt":
          this.bolts.push({ x1: f.x1, y1: f.y1, x2: f.x2, y2: f.y2, wait: Math.max(0, f.delay - 0.09), age: 0, seed: Math.random() * 100 });
          break;
        case "hoop":
          for (let i = 0; i < 5; i++) {
            this.sparks.push({ x: f.x + (Math.random() - 0.5) * 70, y: f.y + (Math.random() - 0.5) * 26, age: -i * 0.03, colour: HOOP_COLOUR[f.type] });
          }
          break;
        case "spawn":
          this.machine.kick[f.nozzle] = 1;
          break;
        case "milestone":
          this.comboPulse = 1;
          this.shake = Math.max(this.shake, Math.min(12, 3 + f.chain * 0.12));
          if (f.chain >= 20) this.cheer = 1;
          break;
        default:
          break;
      }
    }
  }

  update(dt: number): void {
    this.time += dt;
    const m = this.machine;
    m.time = this.time;
    m.still = this.reducedMotion;
    m.surge = Math.max(0, m.surge - dt * 0.9);
    m.upgrade = Math.max(0, m.upgrade - dt * 1.4);
    for (let i = 0; i < m.kick.length; i++) m.kick[i] = Math.max(0, (m.kick[i] ?? 0) - dt * 6);
    this.blowing = Math.max(0, this.blowing - dt);
    this.cheer = Math.max(0, this.cheer - dt * 1.3);
    this.comboPulse = Math.max(0, this.comboPulse - dt * 3);
    this.shake = Math.max(0, this.shake - dt * 30);
    for (const r of this.rings) r.age += dt;
    for (const b of this.bursts) b.age += dt;
    for (const s of this.sparks) s.age += dt;
    for (const b of this.bolts) (b.wait > 0 ? (b.wait -= dt) : (b.age += dt));
    this.rings = this.rings.filter((r) => r.age < r.life);
    this.bursts = this.bursts.filter((b) => b.age < 0.34);
    this.sparks = this.sparks.filter((s) => s.age < 0.5);
    this.bolts = this.bolts.filter((b) => b.age < 0.2);
  }

  draw(game: Game): void {
    const ctx = this.ctx;
    const L = this.layout;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, 0, ch);
    bg.addColorStop(0, "#22284a");
    bg.addColorStop(1, "#13142a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cw, ch);

    const s = this.scale;
    const offX = (cw / s - L.w) / 2;
    let sx = 0;
    let sy = 0;
    if (this.shake > 0 && !this.reducedMotion) {
      sx = Math.sin(this.time * 91) * this.shake;
      sy = Math.cos(this.time * 77) * this.shake;
    }
    ctx.setTransform(s, 0, 0, s, (offX + sx) * s, sy * s);

    // a soft pool of light where the bubbles live
    const a = L.arena;
    const glow = ctx.createRadialGradient(a.x + a.w * 0.5, a.y + a.h * 0.45, 0, a.x + a.w * 0.5, a.y + a.h * 0.45, Math.max(a.w, a.h) * 0.62);
    glow.addColorStop(0, "#3a447988");
    glow.addColorStop(1, "#3a447900");
    ctx.fillStyle = glow;
    ctx.fillRect(-offX, 0, L.w + offX * 2, L.h);
    // the floor
    ctx.fillStyle = "#171a35";
    ctx.beginPath();
    ctx.moveTo(-offX, L.floorY - 16);
    ctx.quadraticCurveTo(L.w / 2, L.floorY - 34, L.w + offX, L.floorY - 16);
    ctx.lineTo(L.w + offX, L.h);
    ctx.lineTo(-offX, L.h);
    ctx.closePath();
    ctx.fill();

    this.machine.tier = game.tier;
    this.machine.pressure = game.pressure;
    drawMachine(ctx, L, this.machine);

    for (const h of game.hoops) this.drawHoop(game, h, "back");
    this.drawBubbles(game);
    for (const h of game.hoops) this.drawHoop(game, h, "front");
    this.drawLlama(game);
    this.drawFx();
    this.drawHover(game);
    if (game.phase === "RESOLVING" && game.cascade.chain >= 3) this.drawCombo(game);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.grain) {
      ctx.fillStyle = this.grain;
      ctx.fillRect(0, 0, cw, ch);
    }
  }

  private drawBubbles(game: Game): void {
    const ctx = this.ctx;
    const wob = this.reducedMotion ? 0 : 1;
    for (const b of game.bubbles) {
      if (b.life === "popped") continue;
      const pending = b.life === "pending";
      const sp = this.sprites.get(b.r, b.colour, b.special, pending ? "scared" : "calm");
      const bucket = sp.half / 2.05;
      let k = (b.r / bucket) * (0.25 + 0.75 * b.emerge);
      if (pending) k *= 1.1 + (wob ? Math.sin(this.time * 40 + b.phase) * 0.03 : 0);
      const q = wob * Math.sin(this.time * 2.2 + b.phase) * 0.035;
      const w = sp.half * 2 * k * (1 + q);
      const h = sp.half * 2 * k * (1 - q);
      ctx.drawImage(sp.canvas, b.x - w / 2, b.y - h / 2, w, h);
    }
  }

  private drawHoop(game: Game, h: Hoop, half: "back" | "front"): void {
    const ctx = this.ctx;
    const { x, y } = game.hoopPos(h);
    const rx = HOOP.radius;
    const ry = HOOP.radius * 0.34;
    const colour = h.type === "paint" ? COLOUR_HEX[h.colour] : HOOP_COLOUR[h.type];
    const spent = h.charges <= 0;
    const lift = this.dragHoop === h.id ? -6 : 0;
    ctx.save();
    ctx.translate(x, y + lift);
    ctx.globalAlpha = spent ? 0.55 : 1;
    ctx.lineCap = "round";
    const arc = (from: number, to: number, width: number, style: string | CanvasGradient, dash?: number[]) => {
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, from, to);
      ctx.lineWidth = width;
      ctx.strokeStyle = style;
      ctx.setLineDash(dash ?? []);
      ctx.stroke();
      ctx.setLineDash([]);
    };
    let paint: string | CanvasGradient = colour;
    if (h.type === "rainbow") {
      const g = ctx.createLinearGradient(-rx, 0, rx, 0);
      RAINBOW_HEX.forEach((c, i) => g.addColorStop(i / (RAINBOW_HEX.length - 1), c));
      paint = g;
    }
    if (half === "back") {
      arc(Math.PI, Math.PI * 2, 15, INK);
      arc(Math.PI, Math.PI * 2, 7, h.type === "rainbow" ? paint : shade(colour, 0.72));
    } else {
      arc(0, Math.PI, 17, INK);
      arc(0, Math.PI, 9, paint);
      arc(0.12, Math.PI - 0.12, 9, "#fffdf2", [10, 24]);
      // clasps at the ends, and charge pips underneath
      ctx.lineWidth = 4;
      ctx.strokeStyle = INK;
      for (const sxn of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(sxn * rx, 0, 9, 0, Math.PI * 2);
        ctx.fillStyle = h.type === "rainbow" ? "#fffdf2" : colour;
        ctx.fill();
        ctx.stroke();
      }
      const total = game.hoopCharges(h);
      const gap = Math.min(15, (rx * 1.7) / total);
      for (let i = 0; i < total; i++) {
        ctx.beginPath();
        ctx.arc((i - (total - 1) / 2) * gap, ry + 21, 5, 0, Math.PI * 2);
        ctx.fillStyle = i < h.charges ? "#fff27a" : "#3a3560";
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawLlama(game: Game): void {
    const L = this.layout;
    const blow = this.blowing > 0 || game.phase === "PRODUCING";
    const img = blow ? this.llama.blow : this.llama.idle;
    if (!img.complete || img.naturalWidth === 0) return;
    const ctx = this.ctx;
    const r = L.llama;
    const footX = r.x + r.w * (190 / 520);
    const footY = r.y + r.h * (590 / 620);
    const still = this.reducedMotion;
    const breathe = still ? 0 : Math.sin(this.time * 2) * 0.012;
    const hop = still ? 0 : Math.abs(Math.sin(this.cheer * Math.PI * 3)) * 26 * this.cheer;
    const puff = blow && !still ? Math.sin(this.time * 30) * 0.008 : 0;
    ctx.save();
    ctx.translate(footX, footY - hop);
    ctx.scale(1 - breathe + puff, 1 + breathe - puff);
    ctx.drawImage(img, r.x - footX, r.y - footY, r.w, r.h);
    ctx.restore();
  }

  private drawFx(): void {
    const ctx = this.ctx;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // in a huge cascade the rings lose their ink underlay, which halves their cost
    const busy = this.rings.length > 70;
    for (const r of this.rings) {
      const t = r.age / r.life;
      const rad = Math.min(r.reach, r.age * 520 + 6);
      const alpha = (1 - t) * (r.echo ? 0.6 : 1);
      const colour = r.colour === RAINBOW ? RAINBOW_HEX[Math.floor(this.time * 14 + r.x) % RAINBOW_HEX.length] : COLOUR_HEX[r.colour];
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      if (!busy) {
        ctx.globalAlpha = alpha * 0.55;
        ctx.lineWidth = r.echo ? 7 : 10;
        ctx.strokeStyle = INK;
        ctx.stroke();
      }
      ctx.globalAlpha = alpha;
      ctx.lineWidth = r.echo ? 3 : 5;
      ctx.strokeStyle = colour;
      if (r.echo) ctx.setLineDash([14, 12]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const b of this.bursts) {
      const t = b.age / 0.34;
      const hex = colourHex(b.colour);
      const n = b.big ? 8 : 5;
      ctx.globalAlpha = 1 - t * t;
      for (let i = 0; i < n; i++) {
        const ang = b.seed + (i * Math.PI * 2) / n;
        const r1 = b.r * (0.5 + t * 0.9);
        const r2 = b.r * (0.9 + t * 1.2);
        const c = Math.cos(ang);
        const sn = Math.sin(ang);
        ctx.beginPath();
        ctx.moveTo(b.x + c * r1, b.y + sn * r1);
        ctx.lineTo(b.x + c * r2, b.y + sn * r2);
        ctx.lineWidth = Math.max(4, b.r * 0.2);
        ctx.strokeStyle = shade(hex, 0.3);
        ctx.stroke();
        ctx.lineWidth = Math.max(2, b.r * 0.09);
        ctx.strokeStyle = shade(hex, 1.3);
        ctx.stroke();
        if (b.big) {
          // droplets
          const a2 = ang + Math.PI / n;
          const rd = b.r * (1 + t * 1.5);
          ctx.beginPath();
          ctx.arc(b.x + Math.cos(a2) * rd, b.y + Math.sin(a2) * rd + t * t * 18, Math.max(2, b.r * 0.12 * (1 - t)), 0, Math.PI * 2);
          ctx.fillStyle = hex;
          ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;
    for (const b of this.bolts) {
      if (b.wait > 0) continue;
      const segs = 7;
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const jit = i === 0 || i === segs ? 0 : Math.sin(b.seed + i * 12.9) * 16;
        const nx = -(b.y2 - b.y1);
        const ny = b.x2 - b.x1;
        const len = Math.hypot(nx, ny) || 1;
        ctx.lineTo(b.x1 + (b.x2 - b.x1) * t + (nx / len) * jit, b.y1 + (b.y2 - b.y1) * t + (ny / len) * jit);
      }
      ctx.globalAlpha = 1 - b.age / 0.2;
      ctx.lineWidth = 11;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#fff27a";
      ctx.stroke();
    }
    for (const s of this.sparks) {
      if (s.age < 0) continue;
      const t = s.age / 0.5;
      ctx.globalAlpha = 1 - t;
      ctx.save();
      ctx.translate(s.x, s.y - t * 22);
      ctx.rotate(t * 2);
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const rr = i % 2 === 0 ? 11 : 4;
        ctx.lineTo(Math.cos((i * Math.PI) / 4) * rr, Math.sin((i * Math.PI) / 4) * rr);
      }
      ctx.closePath();
      ctx.fillStyle = s.colour;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** Shows how far the hovered bubble's first wave would reach, without popping it. */
  private drawHover(game: Game): void {
    const b = this.hover;
    if (!b || b.life !== "live" || game.phase !== "AIMING") return;
    const ctx = this.ctx;
    const reach = game.reachOf(b);
    ctx.save();
    ctx.setLineDash([12, 12]);
    ctx.lineDashOffset = this.reducedMotion ? 0 : -this.time * 30;
    ctx.beginPath();
    ctx.arc(b.x, b.y, reach, 0, Math.PI * 2);
    ctx.lineWidth = 7;
    ctx.strokeStyle = INK + "aa";
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = colourHex(b.colour);
    ctx.stroke();
    ctx.restore();
  }

  private drawCombo(game: Game): void {
    const ctx = this.ctx;
    const a = this.layout.arena;
    const chain = game.cascade.chain;
    const size = Math.min(150, 54 + chain * 0.9) * (1 + this.comboPulse * 0.35);
    ctx.save();
    ctx.translate(a.x + a.w / 2, a.y + 24 + size * 0.5);
    ctx.rotate(-0.05);
    ctx.font = `${size}px Bangers, "Arial Black", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(8, size * 0.16);
    ctx.strokeStyle = INK;
    ctx.globalAlpha = 0.92;
    const text = `${chain}`;
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = game.cascade.frenzy ? "#ff6a9c" : "#fff27a";
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
}
