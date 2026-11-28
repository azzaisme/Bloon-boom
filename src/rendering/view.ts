import { COLOUR_HEX, GADGET, RAINBOW, RAINBOW_HEX, type HoopType, type Special } from "../config/balance";
import type { Game } from "../game/game";
import type { Bubble, Fx, Gadget } from "../game/types";
import { WORLD_H, type Layout } from "../machine/layout";
import { BubbleSprites, colourHex, INK, shade } from "./bubbleSprites";
import { drawMachine, type MachineState } from "./machine";

interface Ring { x: number; y: number; reach: number; colour: number; age: number; life: number; echo: boolean }
interface Burst { x: number; y: number; r: number; colour: number; age: number; seed: number; big: boolean }
interface Bolt { x1: number; y1: number; x2: number; y2: number; wait: number; age: number; seed: number }
interface Spark { x: number; y: number; age: number; colour: string }

interface Score { x: number; y: number; text: string; age: number; big: boolean }

const HOOP_COLOUR: Record<HoopType, string> = {
  paint: "#ff6a9c", pump: "#5fd98a", star: "#fff27a", gilding: "#ffd447", fuse: "#d9503f", spark: "#fff27a",
  heart: "#ff6a9c", twin: "#3fc4ee", clock: "#ffab3d", magnet: "#d9503f", ghost: "#e8f8ff", rainbow: "#ffffff",
};
const HOOP_GIVES: Partial<Record<HoopType, Special>> = {
  star: "bonus", gilding: "gold", fuse: "bomb", spark: "lightning", heart: "heart", twin: "twin", clock: "clock",
  magnet: "magnet", ghost: "ghost", rainbow: "normal",
};
const fmt = (n: number) => (n >= 10000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : `${Math.round(n)}`);

/** Draws the world and plays the effects the game reports. */
export class View {
  readonly sprites = new BubbleSprites();
  layout!: Layout;
  reducedMotion = false;
  hover: Bubble | undefined;
  dragGadget = -1;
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
  private scores: Score[] = [];
  private bumps = new Map<number, number>();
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
            this.bursts.push({ x: f.x, y: f.y, r: f.r, colour: f.colour, age: 0, seed: Math.random() * 6.28, big: f.cause === "manual" || f.special !== "normal" });
          }
          if (f.cause === "manual") this.shake = Math.max(this.shake, 3);
          if (this.scores.length < 60 && (f.points >= 3 || f.cause === "manual")) {
            this.scores.push({ x: Math.min(f.x, this.layout.arena.x + this.layout.arena.w - 40), y: f.y, text: `${fmt(f.points)}`, age: 0, big: false });
          }
          break;
        case "bolt":
          this.bolts.push({ x1: f.x1, y1: f.y1, x2: f.x2, y2: f.y2, wait: Math.max(0, f.delay - 0.09), age: 0, seed: Math.random() * 100 });
          break;
        case "gadget":
          if (f.what === "bumper") this.bumps.set(f.gadget, 1);
          if (this.sparks.length < 80) {
            const colour = f.what === "portal" ? "#ffab3d" : f.what === "bumper" ? "#fff27a" : "#fffdf2";
            for (let i = 0; i < (f.what === "bumper" ? 2 : 5); i++) {
              this.sparks.push({ x: f.x + (Math.random() - 0.5) * 30, y: f.y + (Math.random() - 0.5) * 60, age: -i * 0.03, colour });
            }
          }
          break;
        case "coin":
          if (this.scores.length < 80) this.scores.push({ x: f.x, y: f.y - 10, text: `+${fmt(f.value)}`, age: 0, big: true });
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
    for (const s of this.scores) s.age += dt;
    this.scores = this.scores.filter((s) => s.age < 0.9);
    for (const [id, v] of this.bumps) v <= 0 ? this.bumps.delete(id) : this.bumps.set(id, v - dt * 5);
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

    this.drawSpikes();
    for (const g of game.gadgets) this.drawGadget(game, g, "under");
    this.drawBubbles(game);
    for (const g of game.gadgets) this.drawGadget(game, g, "over");
    this.drawCoins(game);
    this.drawLlama(game);
    this.drawFx();
    this.drawScores();
    this.drawHover(game);
    if (game.combo.chain >= 3) this.drawCombo(game);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.grain) {
      ctx.fillStyle = this.grain;
      ctx.fillRect(0, 0, cw, ch);
    }
  }

  private drawBubbles(game: Game): void {
    const ctx = this.ctx;
    const wob = this.reducedMotion ? 0 : 1;
    // a ripening bubble glows: the brighter the halo, the more it pays
    ctx.strokeStyle = "#fff27a";
    for (const b of game.bubbles) {
      if (b.life !== "live" || b.emerge < 1) continue;
      const ripe = game.ripeness(b.age);
      if (ripe < 2) continue;
      const k = Math.min(1, (ripe - 1) / 9);
      ctx.globalAlpha = 0.25 + 0.5 * k;
      ctx.lineWidth = 3 + 7 * k;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 1.16 + 3 + (wob ? Math.sin(this.time * 5 + b.phase) * 1.5 : 0), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const b of game.bubbles) {
      if (b.life === "popped") continue;
      const pending = b.life === "pending";
      const sp = this.sprites.get(b.r, b.colour, b.special, pending ? "scared" : "calm");
      if (b.special === "ghost") ctx.globalAlpha = 0.72;
      const bucket = sp.half / 2.05;
      let k = (b.r / bucket) * (0.25 + 0.75 * b.emerge);
      if (pending) k *= 1.1 + (wob ? Math.sin(this.time * 40 + b.phase) * 0.03 : 0);
      const q = wob * Math.sin(this.time * 2.2 + b.phase) * 0.035;
      const w = sp.half * 2 * k * (1 + q);
      const h = sp.half * 2 * k * (1 - q);
      ctx.drawImage(sp.canvas, b.x - w / 2, b.y - h / 2, w, h);
      if (b.special === "ghost") ctx.globalAlpha = 1;
    }
  }

  /** Coins on their way down and lying on the floor: bigger and brighter the more they hold. */
  private drawCoins(game: Game): void {
    const ctx = this.ctx;
    const a = this.layout.arena;
    // the floor they land on
    ctx.fillStyle = "#0d0d1f55";
    ctx.beginPath();
    ctx.roundRect(a.x, a.y + a.h - 6, a.w, 10, 5);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    for (const c of game.coins) {
      const r = Math.min(24, 9 + 2.6 * Math.log10(c.value + 1));
      const metal = c.value >= 1000 ? "#ffd447" : c.value >= 20 ? "#e6e2d3" : "#d99a5b";
      const squash = c.rest || this.reducedMotion ? 1 : Math.abs(Math.cos(this.time * 9 + c.phase));
      const y = c.y - r + 4 + (c.rest && !this.reducedMotion ? Math.sin(this.time * 3 + c.phase) * 1.5 : 0);
      ctx.beginPath();
      ctx.ellipse(c.x, y, Math.max(2.5, r * squash), r, 0, 0, Math.PI * 2);
      ctx.fillStyle = metal;
      ctx.fill();
      ctx.stroke();
      if (squash > 0.5) {
        ctx.beginPath();
        ctx.ellipse(c.x, y, r * squash * 0.58, r * 0.58, 0, 0, Math.PI * 2);
        ctx.strokeStyle = shade(metal, 0.62);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = "#fffdf2cc";
        ctx.beginPath();
        ctx.ellipse(c.x - r * 0.3 * squash, y - r * 0.32, r * 0.16, r * 0.1, -0.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
      }
    }
  }

  private drawScores(): void {
    const ctx = this.ctx;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    for (const s of this.scores) {
      const t = s.age / 0.9;
      const size = s.big ? 34 : 22;
      ctx.globalAlpha = 1 - t * t;
      ctx.font = `${size}px Bangers, "Arial Black", sans-serif`;
      ctx.lineWidth = size * 0.22;
      ctx.strokeStyle = INK;
      ctx.strokeText(s.text, s.x, s.y - t * 46);
      ctx.fillStyle = s.big ? "#fff27a" : "#fffdf2aa";
      ctx.fillText(s.text, s.x, s.y - t * 46);
    }
    ctx.globalAlpha = 1;
  }

  /** The spike wall: whatever reaches it pops. */
  private drawSpikes(): void {
    const ctx = this.ctx;
    const r = this.layout.spikes;
    ctx.save();
    ctx.lineJoin = "round";
    ctx.fillStyle = "#3a2440";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(r.x + 16, r.y, Math.max(20, r.w), r.h, 8);
    ctx.fill();
    ctx.stroke();
    const n = Math.max(4, Math.round(r.h / 40));
    const step = r.h / n;
    for (let i = 0; i < n; i++) {
      const y = r.y + i * step;
      const jab = this.reducedMotion ? 0 : Math.sin(this.time * 3 + i * 1.7) * 2;
      ctx.beginPath();
      ctx.moveTo(r.x + 22, y + 2);
      ctx.lineTo(r.x - 3 + jab, y + step / 2);
      ctx.lineTo(r.x + 22, y + step - 2);
      ctx.closePath();
      ctx.fillStyle = i % 2 ? "#f4ead0" : "#d9503f";
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawGadget(game: Game, g: Gadget, layer: "under" | "over"): void {
    if (g.stowed) return;
    const ctx = this.ctx;
    const { x, y } = game.gadgetPos(g);
    const t = this.reducedMotion ? 0 : this.time;
    const lift = this.dragGadget === g.id ? -6 : 0;
    const bump = this.bumps.get(g.id) ?? 0;
    ctx.save();
    ctx.translate(x, y + lift);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    const disc = (r: number, fill: string, cx = 0, cy = 0) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.stroke();
    };
    const zone = (r: number, fill: string, edge: string) => {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.setLineDash([10, 14]);
      ctx.lineWidth = 3;
      ctx.strokeStyle = edge;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
    };
    if (g.kind === "hoop") {
      this.drawHoop(game, g, layer);
      ctx.restore();
      return;
    }
    if (layer === "over") {
      ctx.restore();
      return;
    }
    switch (g.kind) {
      case "fan": {
        // wind lines the way it blows
        ctx.save();
        ctx.rotate(g.angle);
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#bfe9ff88";
        for (let i = -1; i <= 1; i++) {
          const o = ((t * 160 + i * 40) % 120 + 120) % 120;
          ctx.beginPath();
          ctx.moveTo(44 + o, i * 20);
          ctx.lineTo(74 + o, i * 20);
          ctx.stroke();
        }
        ctx.strokeStyle = INK;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(40, -12);
        ctx.lineTo(56, 0);
        ctx.lineTo(40, 12);
        ctx.closePath();
        ctx.fillStyle = "#fff27a";
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        disc(32, "#3f9bb0");
        ctx.save();
        ctx.rotate(t * 9);
        ctx.fillStyle = "#f4ead0";
        for (let i = 0; i < 3; i++) {
          ctx.rotate((Math.PI * 2) / 3);
          ctx.beginPath();
          ctx.ellipse(13, 0, 13, 7, 0.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.stroke();
        }
        ctx.restore();
        ctx.lineWidth = 4;
        disc(6, "#d9503f");
        break;
      }
      case "bumper": {
        const k = 1 + bump * 0.25;
        ctx.scale(k, k);
        disc(GADGET.bumperRadius, "#d9503f");
        ctx.lineWidth = 4;
        disc(GADGET.bumperRadius * 0.66, "#f4ead0");
        disc(GADGET.bumperRadius * 0.34, bump > 0 ? "#fff27a" : "#d9503f");
        break;
      }
      case "wall": {
        ctx.rotate(g.angle);
        const half = GADGET.wallLength / 2;
        ctx.beginPath();
        ctx.roundRect(-half, -8, half * 2, 16, 6);
        ctx.fillStyle = "#b9824a";
        ctx.fill();
        ctx.stroke();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = "#7a4f28";
        ctx.beginPath();
        ctx.moveTo(-half + 14, -2);
        ctx.lineTo(half - 30, -2);
        ctx.moveTo(-half + 40, 3);
        ctx.lineTo(half - 12, 3);
        ctx.stroke();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        for (const s of [-1, 1]) disc(3.5, "#f4ead0", s * (half - 9), 0);
        break;
      }
      case "vortex": {
        zone(GADGET.vortexRadius, "#8a6cc91c", "#a877f288");
        ctx.lineWidth = 5;
        ctx.strokeStyle = "#c9b8ffaa";
        for (let arm = 0; arm < 3; arm++) {
          ctx.beginPath();
          for (let i = 0; i <= 26; i++) {
            const f = i / 26;
            const a = arm * 2.094 + f * 4.2 + t * 1.6;
            const rr = 10 + f * (GADGET.vortexRadius - 26);
            ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
          }
          ctx.stroke();
        }
        ctx.strokeStyle = INK;
        disc(13, "#a877f2");
        break;
      }
      case "lamp": {
        zone(GADGET.lampRadius, "#ffe45c22", "#ffe45c99");
        // a little sun
        ctx.save();
        ctx.rotate(t * 0.6);
        for (let i = 0; i < 8; i++) {
          ctx.rotate(Math.PI / 4);
          ctx.beginPath();
          ctx.moveTo(24, 0);
          ctx.lineTo(34, 0);
          ctx.lineWidth = 7;
          ctx.strokeStyle = INK;
          ctx.stroke();
          ctx.lineWidth = 3;
          ctx.strokeStyle = "#ffe45c";
          ctx.stroke();
        }
        ctx.restore();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 5;
        disc(18, "#ffe45c");
        break;
      }
      case "freezer": {
        zone(GADGET.freezerRadius, "#bfe9ff22", "#bfe9ffaa");
        ctx.lineWidth = 8;
        for (const pass of [INK, "#e8f8ff"]) {
          ctx.strokeStyle = pass;
          ctx.lineWidth = pass === INK ? 9 : 4;
          for (let i = 0; i < 3; i++) {
            const a = (i * Math.PI) / 3;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * -24, Math.sin(a) * -24);
            ctx.lineTo(Math.cos(a) * 24, Math.sin(a) * 24);
            ctx.stroke();
          }
        }
        break;
      }
      case "cactus": {
        const R = GADGET.cactusRadius;
        ctx.lineWidth = 3;
        for (let i = 0; i < 10; i++) {
          const a = (i * Math.PI) / 5 + 0.2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * (R - 6), Math.sin(a) * (R - 6));
          ctx.lineTo(Math.cos(a) * (R + 9), Math.sin(a) * (R + 9));
          ctx.stroke();
        }
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.roundRect(-R * 0.62, -R, R * 1.24, R * 2, R * 0.6);
        ctx.fillStyle = "#4fae7a";
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = INK;
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(s * 6, -5, 2.6, 4, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-6, 6);
        ctx.lineTo(6, 6);
        ctx.stroke();
        ctx.lineWidth = 4;
        disc(5, "#ff6a9c", 3, -R - 1);
        break;
      }
      case "portal": {
        const ring = (colour: string, label: string) => {
          ctx.beginPath();
          ctx.ellipse(0, 0, GADGET.portalRadius * 0.62, GADGET.portalRadius, 0, 0, Math.PI * 2);
          ctx.fillStyle = "#0d0d1f";
          ctx.fill();
          ctx.lineWidth = 13;
          ctx.strokeStyle = INK;
          ctx.stroke();
          ctx.lineWidth = 6;
          ctx.strokeStyle = colour;
          ctx.stroke();
          ctx.save();
          ctx.rotate(t * 2.2);
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = colour + "aa";
          ctx.beginPath();
          ctx.ellipse(0, 0, 9, 17, 0, 0, Math.PI * 1.3);
          ctx.stroke();
          ctx.restore();
          ctx.font = '15px Bangers, "Arial Black", sans-serif';
          ctx.textAlign = "center";
          ctx.fillStyle = colour;
          ctx.fillText(label, 0, GADGET.portalRadius + 22);
        };
        ring("#3fc4ee", "IN");
        const q = game.gadgetPos(g, true);
        ctx.translate(q.x - x, q.y - y);
        ring("#ffab3d", "OUT");
        break;
      }
      default:
        break;
    }
    ctx.restore();
  }

  /** A hoop stands upright across the breeze; ctx is already at its middle. */
  private drawHoop(game: Game, h: Gadget, half: "under" | "over"): void {
    const ctx = this.ctx;
    const ry = GADGET.hoopRadius;
    const rx = ry * 0.3;
    const colour = h.hoop === "paint" ? COLOUR_HEX[h.colour] : HOOP_COLOUR[h.hoop ?? "paint"];
    ctx.globalAlpha = h.charges <= 0 ? 0.5 : 1;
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
    if (h.hoop === "rainbow") {
      const g = ctx.createLinearGradient(0, -ry, 0, ry);
      RAINBOW_HEX.forEach((c, i) => g.addColorStop(i / (RAINBOW_HEX.length - 1), c));
      paint = g;
    }
    if (half === "under") {
      // the far side of the ring
      arc(-Math.PI / 2, Math.PI / 2, 14, INK);
      arc(-Math.PI / 2, Math.PI / 2, 7, h.hoop === "rainbow" ? paint : shade(colour, 0.72));
      return;
    }
    arc(Math.PI / 2, Math.PI * 1.5, 16, INK);
    arc(Math.PI / 2, Math.PI * 1.5, 9, paint);
    arc(Math.PI / 2 + 0.12, Math.PI * 1.5 - 0.12, 9, "#fffdf2", [10, 24]);
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(0, s * ry, 8, 0, Math.PI * 2);
      ctx.fillStyle = h.hoop === "rainbow" ? "#fffdf2" : colour;
      ctx.fill();
      ctx.stroke();
    }
    const total = game.hoopCharges(h);
    const gap = Math.min(14, 90 / total);
    for (let i = 0; i < total; i++) {
      ctx.beginPath();
      ctx.arc((i - (total - 1) / 2) * gap, ry + 22, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = i < h.charges ? "#fff27a" : "#3a3560";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    // what it turns bubbles into
    const to = HOOP_GIVES[h.hoop ?? "paint"];
    if (to) {
      const sp = this.sprites.get(13, h.hoop === "rainbow" ? RAINBOW : 3, to, "calm");
      const size = sp.half * 2 * (13 / (sp.half / 2.05));
      ctx.drawImage(sp.canvas, -size / 2, -ry - 20 - size / 2, size, size);
    }
  }

  private drawLlama(game: Game): void {
    const L = this.layout;
    const blow = this.blowing > 0 || game.producing;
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
    if (!b || b.life !== "live") return;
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
    const chain = game.combo.chain;
    const size = Math.min(150, 54 + chain * 0.9) * (1 + this.comboPulse * 0.35);
    ctx.save();
    ctx.translate(a.x + a.w / 2, a.y + 78 + size * 0.5);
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
    ctx.fillStyle = game.combo.frenzy ? "#ff6a9c" : "#fff27a";
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
}
