import { GRID, RISK, BUBBLE, COLOUR_HEX, GADGET, RAINBOW, RAINBOW_HEX, type HoopType, type Special } from "../config/balance";
import type { Game } from "../game/game";
import type { Fx, Gadget } from "../game/types";
import { WORLD_H, type Layout } from "../machine/layout";
import { Atlas, BUBBLE_CELL, shrunk } from "./atlas";
import { colourHex, INK, shade } from "./bubbleSprites";
import { drawMachine, type MachineState } from "./machine";

interface Ring { x: number; y: number; reach: number; colour: number; age: number; life: number; echo: boolean }
interface Burst { x: number; y: number; r: number; colour: number; age: number; seed: number; big: boolean }
interface Bolt { x1: number; y1: number; x2: number; y2: number; wait: number; age: number; seed: number }
interface Spark { x: number; y: number; age: number; colour: string }

interface Score { x: number; y: number; text: string; age: number; big: boolean }
/** A little "x3" that jumps off a bubble when its value steps up. */
interface Tag { x: number; y: number; text: string; age: number; big: boolean }
/** What the view remembers of a bubble, to notice its value stepping up. */
interface Seen { step: number; rank: number; pulse: number; frame: number }

const HOOP_GIVES: Partial<Record<HoopType, Special>> = {
  star: "bonus", gilding: "gold", fuse: "bomb", spark: "lightning", heart: "heart", twin: "twin", clock: "clock",
  magnet: "magnet", ghost: "ghost", rainbow: "normal",
};
const fmt = (n: number) => {
  if (n < 10000) return `${Math.round(n)}`;
  const units = ["k", "M", "B", "T"];
  let u = -1;
  while (n >= 1000 && u < units.length - 1) { n /= 1000; u++; }
  return `${n.toFixed(n >= 100 ? 0 : 1)}${units[u]}`;
};
/** The size numbers are drawn at before they are scaled onto bubbles. */
const LABEL_PX = 40;

/** Draws the world and plays the effects the game reports. */
export class View {
  readonly atlas = new Atlas();
  layout!: Layout;
  reducedMotion = false;
  dragGadget = -1;
  /** Pixels per world unit. */
  scale = 1;
  machine: MachineState = { tier: 0, time: 0, pressure: 0.5, surge: 0, kick: [], upgrade: 0, still: false };
  /** Seconds the llama keeps blowing, and how hard it hops for a big chain. */
  blowing = 0;
  cheer = 0;
  /** Seconds the sun spends cackling over points it just took, or sulking over points it just lost. */
  gloat = 0;
  sulk = 0;
  private sunAt = { x: 0, y: 0 };
  comboPulse = 0;

  private ctx: CanvasRenderingContext2D;
  private rings: Ring[] = [];
  private bursts: Burst[] = [];
  private bolts: Bolt[] = [];
  private sparks: Spark[] = [];
  private scores: Score[] = [];
  private tags: Tag[] = [];
  private seen = new Map<number, Seen>();
  private frame = 0;
  /** Numbers drawn once and kept, so two hundred bubbles do not each lay out text every frame. */
  private labels = new Map<string, HTMLCanvasElement>();
  private bumps = new Map<number, number>();
  private shake = 0;
  private grain: CanvasPattern | null = null;
  private llama: Record<"idle" | "blow", HTMLImageElement> = { idle: new Image(), blow: new Image() };
  private time = 0;
  /** The sunburn's flash, the crow's trip across the floor (0 to 1, -1 when it is away), and how the sun feels. */
  private flash = 0;
  private crow = -1;
  private mood: { grudge: number; tantrum: Game["tantrum"] } = { grudge: 0, tantrum: null };
  /** How far the clouds have drifted, in world units. */
  private drift = 0;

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
      img.data[i + 3] = 13;
    }
    gc.putImageData(img, 0, 0);
    this.grain = this.ctx.createPattern(g, "repeat");
  }

  /** True while the page is turned on its side to give an upright phone a landscape game. */
  rotated = false;
  private boxW = 0;
  private boxH = 0;

  /** Fit the canvas to its box.  Returns the box's aspect, or 0 when nothing changed. */
  resize(): number {
    // the box as laid out, which a rotation of the page does not change
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w === this.boxW && h === this.boxH) return 0;
    this.boxW = w;
    this.boxH = h;
    // sharp, but never more pixels than a full HD screen: past that the eye gains little and every frame pays
    const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2_100_000 / Math.max(1, w * h))));
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    return w / Math.max(1, h);
  }

  setLayout(layout: Layout): void {
    this.layout = layout;
    this.scale = Math.min(this.canvas.width / layout.w, this.canvas.height / WORLD_H);
  }

  /** Where the sun is on the page, in CSS pixels. */
  sunPage(): { x: number; y: number } {
    return this.toPage(this.sunAt.x, this.sunAt.y);
  }

  /** From world units to a place on the page, in CSS pixels. */
  toPage(x: number, y: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const k = this.canvas.width / Math.max(1, this.boxW) / this.scale;
    const offX = (this.canvas.width / this.scale - this.layout.w) / 2;
    const px = (x + offX) / k;
    const py = y / k;
    return this.rotated ? { x: rect.right - py, y: rect.top + px } : { x: rect.left + px, y: rect.top + py };
  }

  /** From a pointer position in CSS pixels to world units. */
  toWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    // on a page turned a quarter clockwise, the canvas's x runs down the screen and its y runs right to left
    const px = this.rotated ? clientY - rect.top : clientX - rect.left;
    const py = this.rotated ? rect.right - clientX : clientY - rect.top;
    const k = this.canvas.width / Math.max(1, this.boxW) / this.scale;
    const offX = (this.canvas.width / this.scale - this.layout.w) / 2;
    return { x: px * k - offX, y: py * k };
  }

  consume(fx: Fx[]): void {
    for (const f of fx) {
      switch (f.kind) {
        case "wave":
          this.rings.push({ x: f.x, y: f.y, reach: f.reach, colour: f.colour, age: 0, life: f.reach / 520 + 0.12, echo: f.echo });
          break;
        case "pop":
          if (this.bursts.length < 260) {
            this.bursts.push({ x: f.x, y: f.y, r: f.r, colour: f.colour, age: 0, seed: Math.random() * 6.28, big: f.special !== "normal" });
          }
          if (this.scores.length < 60 && f.points >= 3) {
            this.scores.push({ x: Math.min(f.x, this.layout.arena.x + this.layout.arena.w - 40), y: f.y, text: `${fmt(f.points)}`, age: 0, big: false });
          }
          break;
        case "bolt":
          this.bolts.push({ x1: f.x1, y1: f.y1, x2: f.x2, y2: f.y2, wait: Math.max(0, f.delay - 0.09), age: 0, seed: Math.random() * 100 });
          break;
        case "gadget":
          if (f.what !== "portal" && f.what !== "hoop") this.bumps.set(f.gadget, 1);
          if (this.sparks.length < 80) {
            const colour = f.what === "portal" ? "#ffab3d" : f.what === "bumper" ? "#fff27a" : "#fffdf2";
            for (let i = 0; i < (f.what === "bumper" ? 2 : 5); i++) {
              this.sparks.push({ x: f.x + (Math.random() - 0.5) * 30, y: f.y + (Math.random() - 0.5) * 60, age: -i * 0.03, colour });
            }
          }
          break;
        case "coin":
          // with motion on, the number flies to the points instead (the page does that)
          if (this.reducedMotion && this.scores.length < 80) this.scores.push({ x: f.x, y: f.y - 10, text: `+${fmt(f.value)}`, age: 0, big: true });
          break;
        case "jackpot":
          for (let i = 0; i < (f.born ? 8 : 26); i++) {
            this.sparks.push({ x: f.x + (Math.random() - 0.5) * (f.born ? 60 : 220), y: f.y + (Math.random() - 0.5) * (f.born ? 60 : 220), age: -i * 0.02, colour: "#ffe45c" });
          }
          if (!f.born) this.shake = Math.max(this.shake, 16);
          break;
        case "bonus":
          this.scores.push({ x: f.x, y: f.y, text: `+${fmt(f.points)}`, age: -0.3, big: true });
          if (f.chain >= 35) this.shake = Math.max(this.shake, 8);
          break;
        case "spawn":
          this.machine.kick[f.nozzle] = 1;
          break;
        case "dud":
          // a sad grey puff, and nothing to show for it
          for (let i = 0; i < 4 && this.sparks.length < 80; i++) this.sparks.push({ x: f.x + (Math.random() - 0.5) * f.r * 2, y: f.y + (Math.random() - 0.5) * f.r * 2, age: -i * 0.03, colour: "#8d93a8" });
          if (this.tags.length < 60) this.tags.push({ x: f.x, y: f.y, text: f.why === "overripe" ? "too late" : f.why === "burn" ? "burnt" : "pfft", age: 0, big: false });
          break;
        case "roll":
          if (this.tags.length < 90) this.tags.push({ x: f.x, y: f.y, text: f.text, age: 0, big: f.good });
          break;
        case "mystery":
          if (this.tags.length < 90) this.tags.push({ x: f.x, y: f.y - 20, text: f.won ? `x${RISK.mysteryPays}!` : "nothing!", age: 0, big: f.won });
          if (f.won) this.shake = Math.max(this.shake, 8);
          break;
        case "tantrum":
          if (f.phase === "start" && f.what === "burn") this.flash = 1;
          if (f.phase === "start" && f.what === "crow") this.crow = 0;
          if (f.phase === "start") this.shake = Math.max(this.shake, 6);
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
    this.flash = Math.max(0, this.flash - dt * 2.2);
    if (this.crow >= 0 && (this.crow += dt / 2.6) >= 1) this.crow = -1;
    this.drift += dt * (GUST.drift + GUST.push * this.gust());
    const m = this.machine;
    m.time = this.time;
    m.still = this.reducedMotion;
    m.surge = Math.max(0, m.surge - dt * 0.9);
    m.upgrade = Math.max(0, m.upgrade - dt * 1.4);
    for (let i = 0; i < m.kick.length; i++) m.kick[i] = Math.max(0, (m.kick[i] ?? 0) - dt * 6);
    this.blowing = Math.max(0, this.blowing - dt);
    this.cheer = Math.max(0, this.cheer - dt * 1.3);
    this.gloat = Math.max(0, this.gloat - dt);
    this.sulk = Math.max(0, this.sulk - dt);
    this.comboPulse = Math.max(0, this.comboPulse - dt * 3);
    this.shake = Math.max(0, this.shake - dt * 30);
    for (const r of this.rings) r.age += dt;
    for (const b of this.bursts) b.age += dt;
    for (const s of this.sparks) s.age += dt;
    for (const s of this.scores) s.age += dt;
    this.scores = this.scores.filter((s) => s.age < 0.9);
    for (const t of this.tags) t.age += dt;
    this.tags = this.tags.filter((t) => t.age < 0.7);
    for (const v of this.seen.values()) v.pulse = Math.max(0, v.pulse - dt * 3.2);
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
    const s = this.scale;
    const offX = (cw / s - L.w) / 2;
    // the backdrop never changes between layouts: painted once, copied each frame
    this.atlas.fit(s, BUBBLE.maxRadius * 1.4);
    const key = `${this.atlas.ready()}|${cw}|${ch}|${s}|${L.w}|${L.h}|${L.floorY}|${L.ground}|${L.arena.x}|${L.arena.y}|${L.arena.w}|${L.arena.h}`;
    if (key !== this.backKey) {
      this.backKey = key;
      this.back.width = cw;
      this.back.height = ch;
      this.paintBackdrop(this.back.getContext("2d")!, cw, ch, offX);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.back, 0, 0);
    let sx = 0;
    let sy = 0;
    if (this.shake > 0 && !this.reducedMotion) {
      sx = Math.sin(this.time * 91) * this.shake;
      sy = Math.cos(this.time * 77) * this.shake;
    }
    ctx.setTransform(s, 0, 0, s, (offX + sx) * s, sy * s);

    this.machine.tier = game.tier;
    this.machine.pressure = game.pressure;
    if (!this.atlas.ready()) return; // the sheets are still loading
    this.mood = { grudge: game.menacing() ? game.grudge : 0, tantrum: game.tantrum };
    this.drawWeather(offX);
    drawMachine(ctx, L, this.machine, this.atlas);

    this.drawSpikes(game.spikes);
    if (this.dragGadget !== -1) this.drawGrid(game);
    for (const g of game.gadgets) this.drawGadget(game, g, "under");
    this.drawBubbles(game);
    for (const g of game.gadgets) this.drawGadget(game, g, "over");
    this.drawCoins(game);
    this.drawLlama(game);
    this.drawFx();
    this.drawTags();
    this.drawScores();
    if (this.crow >= 0 && this.crow < 1) {
      // the crow crosses the floor, helping itself
      const a = L.arena;
      this.atlas.draw(ctx, "crow", a.x + a.w * (1.05 - 1.2 * this.crow), L.ground - 26 - Math.abs(Math.sin(this.crow * 14)) * 14, { sx: -1 });
    }
    if (this.flash > 0.01) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = `rgba(255, 236, 150, ${Math.min(0.75, this.flash)})`;
      ctx.fillRect(0, 0, cw, ch);
    }
    if (game.combo.chain >= 3) this.drawCombo(game);
  }

  private back = document.createElement("canvas");
  private backKey = "";

  /** A bright day: sky, hills, the grassy bank with its suds, and the film grain.  What moves is drawn by drawWeather. */
  private paintBackdrop(ctx: CanvasRenderingContext2D, cw: number, ch: number, offX: number): void {
    const L = this.layout;
    const s = this.scale;
    const A = this.atlas;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, 0, L.ground * s);
    bg.addColorStop(0, "#3d9be6");
    bg.addColorStop(0.7, "#8fd0f6");
    bg.addColorStop(1, "#c6ebfb");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cw, ch);
    ctx.setTransform(s, 0, 0, s, offX * s, 0);
    const left = -offX;
    const wide = L.w + offX * 2;
    if (A.ready()) {
      // two rows of hills, the far one paler
      for (let row = 0; row < 2; row++) {
        const n = Math.max(2, Math.round(wide / (row ? 420 : 340)));
        for (let i = 0; i <= n; i++) {
          const k = (row ? 0.95 : 0.7) * (0.8 + 0.5 * hash(i * 11 + row * 31));
          const x = left + (wide * (i + (row ? 0.1 : 0.55) + 0.3 * hash(i * 13 + row * 17))) / n;
          A.draw(ctx, `sky-hill-${row}`, x, L.ground - 75 * k + 2, { sx: k * 1.25, sy: k });
        }
      }
    }
    // the bank everything stands on: its top edge is the ground
    const bank = ctx.createLinearGradient(0, L.ground, 0, L.h);
    bank.addColorStop(0, "#4fae5c");
    bank.addColorStop(1, "#2f7d4c");
    ctx.fillStyle = bank;
    ctx.fillRect(left, L.ground, wide, L.h - L.ground);
    ctx.fillStyle = "#236b3c";
    ctx.fillRect(left, L.ground - 1.5, wide, 3);
    if (A.ready()) {
      // suds heaped along the bank's edge
      const heaps = Math.max(3, Math.round(wide / 330));
      for (let i = 0; i < heaps; i++) {
        const k = 0.75 + 0.45 * hash(i * 7 + 3);
        const x = left + (wide * (i + 0.25 + 0.5 * hash(i * 5 + 1))) / heaps;
        A.draw(ctx, "sky-suds", x, L.ground - 6 * k, { sx: (i % 2 ? -1 : 1) * k, sy: k * 0.8 });
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.grain) {
      ctx.fillStyle = this.grain;
      ctx.fillRect(0, 0, cw, ch);
    }
  }

  /** How hard the wind is blowing just now, 0 to 1: a gust every so often, and calm between. */
  private gust(): number {
    if (this.reducedMotion) return 0;
    const turn = Math.floor(this.time / GUST.every);
    const at = this.time - turn * GUST.every - GUST.every * 0.5 * hash(turn * 9 + 4);
    return at > 0 && at < GUST.lasts ? Math.sin((Math.PI * at) / GUST.lasts) ** 2 : 0;
  }

  /** The sun, the clouds, the grass and the wind: the parts of the backdrop that move. */
  private drawWeather(offX: number): void {
    const ctx = this.ctx;
    const L = this.layout;
    const A = this.atlas;
    const left = -offX;
    const wide = L.w + offX * 2;
    const sky = L.ground;
    const g = this.gust();
    const t = this.reducedMotion ? 0 : this.time;
    const m = Math.min(1.25, Math.max(0.7, sky / 520));
    // The sun is the villain: sugar-sweet while calm, then it heats up, grows teeth and leans in over the bubbles.
    const fit = this.mood.tantrum;
    const gloat = this.gloat > 0;
    const mad = fit ? 1 : Math.max(gloat ? 0.9 : 0, (this.mood.grudge - 0.6) / 0.4);
    const lunge = fit ? (fit.warn > 0 ? 1 : 0.7) : gloat ? 0.6 : mad * mad * 0.35;
    const sx0 = left + wide * 0.82 - 46 * m * lunge;
    const sy0 = sky * 0.2 + 30 * m * lunge;
    const size = m * (1 + 0.38 * lunge);
    this.sunAt = { x: sx0, y: sy0 };
    ctx.save();
    ctx.translate(sx0 + Math.sin(t * 47) * 2.2 * mad, sy0 + Math.sin(t * (1.1 + mad * 5)) * 2);
    ctx.scale(size, size);
    ctx.save();
    ctx.rotate(t * (0.12 + mad * 0.5));
    // the flames grow out from behind the rays (a fade would turn them grey against the sky)
    if (mad > 0) A.draw(ctx, "sky-rays-mad", 0, 0, { sx: 0.5 + 0.5 * mad, sy: 0.5 + 0.5 * mad });
    if (mad < 0.7) A.draw(ctx, "sky-rays", 0, 0);
    ctx.restore();
    // calm, it sways like a dancer; angry, it tips forward
    ctx.rotate(Math.sin(t * 0.7) * 0.1 * (1 - mad) - 0.18 * lunge);
    A.draw(ctx, "sky-sun", 0, 0);
    if (mad > 0) {
      ctx.globalAlpha = mad;
      A.draw(ctx, "sky-sun-mad", 0, 0);
      ctx.globalAlpha = 1;
    }
    let face = "sun-sweet";
    if (gloat || (fit && fit.warn <= 0)) face = Math.floor(this.time * 7) % 2 ? "sun-laugh" : "sun-snarl"; // cackling
    else if (fit || mad > 0.55) face = "sun-snarl";
    else if (this.sulk > 0) face = "sun-sulk";
    else if (mad > 0) face = "sun-smirk";
    else if ((t * 0.31 + 0.2) % 1 < 0.035) face = "sun-shut";
    A.draw(ctx, face, 0, face === "sun-laugh" ? 6 : 0);
    ctx.restore();
    const gale = this.mood.tantrum;
    if (gale && gale.what === "gust" && gale.warn <= 0 && !this.reducedMotion) {
      // the sun's own wind, the way it is shoving
      const dir = Math.atan2(gale.ay, gale.ax);
      for (let i = 0; i < 7; i++) {
        const u = (t * 0.9 + i / 7) % 1;
        const cx = left + wide * (0.5 + Math.cos(dir) * (u - 0.5) * 1.3 + 0.35 * Math.sin(i * 2.4));
        const cy = sky * (0.5 + Math.sin(dir) * (u - 0.5) * 1.3 + 0.3 * Math.cos(i * 1.7));
        A.draw(ctx, "sky-gust", cx, cy, { rot: dir, sx: 1.2, sy: 1.2, alpha: 0.9 * Math.sin(Math.PI * u) });
      }
    }
    // clouds drift across and come back round; a gust hurries them
    const clouds: [number, number, number, number, number][] = [[0.1, 0.13, 1.1, 0, 1], [0.45, 0.3, 0.8, 1, 0.7], [0.72, 0.4, 0.95, 0, 0.85], [0.3, 0.5, 0.65, 1, 0.55]];
    const span = wide + 320;
    for (const [x, y, k, kind, pace] of clouds) {
      const at = (((wide * x + this.drift * pace) % span) + span) % span;
      A.draw(ctx, `sky-cloud-${kind}`, left - 160 + at, sky * y, { sx: k * m, sy: k * m, alpha: 0.95 });
    }
    // grass and flowers along the bank lean with the wind
    const tufts = Math.max(6, Math.round(wide / 95));
    for (let i = 0; i < tufts; i++) {
      const x = left + (wide * (i + 0.15 + 0.7 * hash(i * 17 + 5))) / tufts;
      const lean = Math.sin(t * 1.4 + i * 1.7) * 0.07 + g * (0.5 + 0.12 * Math.sin(t * 9 + i));
      const pick = hash(i * 23 + 9);
      const k = 0.75 + 0.4 * hash(i * 29 + 2);
      A.draw(ctx, pick < 0.2 ? "sky-flower-0" : pick < 0.36 ? "sky-flower-1" : "sky-tuft", x, sky + 1, { sx: k, sy: k, rot: lean });
    }
    if (g > 0) {
      // puffs of wind crossing the sky
      const turn = Math.floor(this.time / GUST.every);
      const at = this.time - turn * GUST.every - GUST.every * 0.5 * hash(turn * 9 + 4);
      const u = at / GUST.lasts;
      for (let i = 0; i < 3; i++) {
        const x = left + wide * (u * 1.5 - 0.35 + i * 0.22 + 0.1 * hash(turn + i * 3));
        const y = sky * (0.2 + 0.25 * i + 0.1 * hash(turn * 5 + i));
        const k = 0.8 + 0.3 * hash(turn * 7 + i);
        A.draw(ctx, "sky-gust", x, y, { sx: k, sy: k, alpha: 0.75 * Math.sqrt(g) });
      }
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
      if (ripe < 3) continue;
      const k = Math.min(1, (ripe - 1) / 9);
      ctx.globalAlpha = 0.12 + 0.55 * k;
      ctx.lineWidth = 2 + 6 * k;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 1.16 + 3 + (wob ? Math.sin(this.time * 5 + b.phase) * 1.5 : 0), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // the rare giant: a turning crown of gold rays
    for (const b of game.bubbles) {
      if (!b.jackpot || b.life === "popped") continue;
      const turn = wob ? this.time * 1.4 : 0;
      ctx.fillStyle = "#ffe45c";
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const a0 = turn + (i * Math.PI) / 6;
        ctx.moveTo(b.x + Math.cos(a0 - 0.09) * b.r * 1.02, b.y + Math.sin(a0 - 0.09) * b.r * 1.02);
        ctx.lineTo(b.x + Math.cos(a0) * b.r * (1.5 + (wob ? Math.sin(this.time * 6 + i) * 0.12 : 0)), b.y + Math.sin(a0) * b.r * 1.5);
        ctx.lineTo(b.x + Math.cos(a0 + 0.09) * b.r * 1.02, b.y + Math.sin(a0 + 0.09) * b.r * 1.02);
      }
      ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = "#ffe45c";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 1.06, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const b of game.bubbles) {
      if (b.life === "popped") continue;
      const pending = b.life === "pending";
      let k = b.r * BUBBLE_CELL * (0.25 + 0.75 * b.emerge);
      if (pending) k *= 1.1 + (wob ? Math.sin(this.time * 40 + b.phase) * 0.03 : 0);
      // the film never holds still: two slow waves, plus a stretch along the way it is moving
      const speed = Math.min(1, Math.hypot(b.vx, b.vy) / 260);
      const q = wob * (Math.sin(this.time * 2.6 + b.phase) * 0.05 + Math.sin(this.time * 4.3 + b.phase * 2.3) * 0.025
        + speed * 0.07 * (Math.abs(b.vx) > Math.abs(b.vy) ? 1 : -1));
      if (b.special === "ghost") ctx.globalAlpha = 0.72;
      this.atlas.bubble(ctx, b.colour, b.special, pending, b.x, b.y, k * (1 + q), k * (1 - q));
      if (b.special === "ghost") ctx.globalAlpha = 1;
    }
    this.drawWorths(game);
  }

  /** A number, drawn once in the game's lettering and kept. */
  private label(text: string, fill: string): HTMLCanvasElement {
    const key = fill + text;
    let c = this.labels.get(key);
    if (c) return c;
    if (this.labels.size > 600) this.labels.clear();
    c = document.createElement("canvas");
    const g = c.getContext("2d")!;
    const font = `${LABEL_PX}px Bangers, "Arial Black", sans-serif`;
    g.font = font;
    c.width = Math.ceil(g.measureText(text).width + LABEL_PX * 0.5);
    c.height = Math.ceil(LABEL_PX * 1.3);
    g.font = font;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    g.lineWidth = LABEL_PX * 0.24;
    g.strokeStyle = INK;
    g.strokeText(text, c.width / 2, c.height / 2);
    g.fillStyle = fill;
    g.fillText(text, c.width / 2, c.height / 2);
    this.labels.set(key, c);
    return c;
  }

  /** Every bubble wears what it is worth right now.  The number climbs as the bubble ripens, and jumps, with a
   *  little "x3" flying off, each time its value steps up: a whole step of ripeness, or a hoop making it more. */
  private drawWorths(game: Game): void {
    const ctx = this.ctx;
    this.frame++;
    for (const b of game.bubbles) {
      if (b.life !== "live" || b.emerge < 1) continue;
      const ripe = game.ripeness(b.age);
      const step = Math.floor(ripe);
      const rank = game.rank(b);
      let v = this.seen.get(b.id);
      if (!v) this.seen.set(b.id, (v = { step, rank, pulse: 0, frame: this.frame }));
      v.frame = this.frame;
      if (rank > v.rank) {
        if (rank / v.rank >= 1.5) v.pulse = 1.6;
        // a small nudge (a new star's few per cent) is not worth a tag
        if (rank / v.rank >= 1.5 && this.tags.length < 90) this.tags.push({ x: b.x, y: b.y - b.r, text: `x${fmt(rank / v.rank)}`, age: 0, big: true });
      } else if (step > v.step) {
        v.pulse = 1;
        // "x1" says nothing: the tag starts at x2
        if (step >= 2 && this.tags.length < 60) this.tags.push({ x: b.x + b.r * 0.5, y: b.y - b.r * 0.8, text: `x${step}`, age: 0, big: false });
      }
      v.step = step;
      v.rank = rank;
      const hot = v.pulse > 0.05;
      // about to burst for nothing: a red ring closing in
      const late = (b.over ?? 0) - (RISK.overripe - RISK.overripeWarn);
      if (late > 0) {
        const k = late / RISK.overripeWarn;
        ctx.strokeStyle = "#d9503f";
        ctx.lineWidth = 2 + 3 * k;
        ctx.globalAlpha = 0.5 + 0.5 * Math.abs(Math.sin(this.time * (6 + 14 * k)));
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * (1.35 - 0.3 * k), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      const img = b.mystery ? this.label("?", "#e3b8ff") : this.label(fmt(game.worth(b)), late > 0 ? "#ff9d8f" : hot || b.jackpot ? "#fff27a" : "#fffdf2");
      // sized to its bubble, and it jumps when the value steps up
      const bounce = this.reducedMotion ? 0 : Math.sin(Math.min(1, v.pulse) * Math.PI) * 0.55 * Math.min(1.6, v.pulse + 0.4);
      const h = Math.min(b.r * 1.05, b.jackpot ? 46 : 30) * (1 + bounce);
      const w = Math.min((img.width / img.height) * h, b.r * 2.3 * (1 + bounce));
      const hh = (w * img.height) / img.width;
      ctx.drawImage(img, b.x - w / 2, b.y + b.r * 0.42 - hh / 2, w, hh);
    }
    if (this.frame % 120 === 0) for (const [id, v] of this.seen) if (v.frame !== this.frame) this.seen.delete(id);
  }

  private drawTags(): void {
    const ctx = this.ctx;
    for (const t of this.tags) {
      const k = t.age / 0.7;
      const img = this.label(t.text, t.big ? "#ff8fb5" : "#fff27a");
      // pops out big, settles, drifts up and fades
      const grow = this.reducedMotion ? 1 : 1 + Math.max(0, 1 - k * 5) * 0.8;
      const h = (t.big ? 36 : 24) * grow;
      const w = (img.width / img.height) * h;
      ctx.globalAlpha = 1 - k * k * k;
      ctx.drawImage(img, t.x - w / 2, t.y - k * (t.big ? 44 : 28) - h / 2, w, h);
    }
    ctx.globalAlpha = 1;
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
    for (const c of game.coins) {
      const r = Math.min(24, 9 + 2.6 * Math.log10(c.value + 1));
      const squash = c.rest || this.reducedMotion ? 1 : Math.max(0.14, Math.abs(Math.cos(this.time * 9 + c.phase)));
      const y = c.y - r + 4 + (c.rest && !this.reducedMotion ? Math.sin(this.time * 3 + c.phase) * 1.5 : 0);
      this.atlas.draw(ctx, c.value >= 1000 ? "coin-2" : c.value >= 20 ? "coin-1" : "coin-0", c.x, y, { sx: (r / 20) * squash, sy: r / 20 });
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

  /** The spike wall: whatever reaches it pops.  Its look follows the set of spikes bought. */
  private drawSpikes(level: number): void {
    const ctx = this.ctx;
    const r = this.layout.spikes;
    const panels = Math.max(1, Math.round(r.h / 126));
    for (let i = 0; i < panels; i++) this.atlas.stretch(ctx, `wall-${level}`, r.x + 14, r.y + (i * r.h) / panels, 38, r.h / panels);
    const n = Math.max(4, Math.round(r.h / 42));
    const step = r.h / n;
    for (let i = 0; i < n; i++) {
      const jab = this.reducedMotion ? 0 : Math.sin(this.time * 3 + i * 1.7) * 2;
      this.atlas.draw(ctx, `spike-${level}-${i % 2}`, r.x + 14 + jab, r.y + (i + 0.5) * step, { sy: step / 44 });
    }
  }

  /** While a gadget is carried: every square it could stand on, and the ones that are taken. */
  private drawGrid(game: Game): void {
    const ctx = this.ctx;
    const a = this.layout.arena;
    const cw = a.w / GRID.cols;
    const chh = a.h / GRID.rows;
    const held = game.gadgets.find((g) => g.id === this.dragGadget);
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    for (let c = 0; c < GRID.cols; c++) {
      for (let r = 0; r < GRID.rows; r++) {
        const x = a.x + (c + 0.5) * cw;
        const y = a.y + (r + 0.5) * chh;
        const mine = held && ((Math.floor(held.fx * GRID.cols) === c && Math.floor(held.fy * GRID.rows) === r)
          || (held.kind === "portal" && Math.floor(held.fx2 * GRID.cols) === c && Math.floor(held.fy2 * GRID.rows) === r));
        if (mine) {
          ctx.fillStyle = "#ffffff38";
          ctx.strokeStyle = "#ffffffcc";
          ctx.beginPath();
          ctx.roundRect(x - cw / 2 + 3, y - chh / 2 + 3, cw - 6, chh - 6, 10);
          ctx.fill();
          ctx.stroke();
        } else if (!game.squareTaken(c, r)) {
          // a small cross marks a free square
          ctx.strokeStyle = "#17122b55";
          ctx.beginPath();
          ctx.moveTo(x - 5, y);
          ctx.lineTo(x + 5, y);
          ctx.moveTo(x, y - 5);
          ctx.lineTo(x, y + 5);
          ctx.stroke();
        }
      }
    }
  }

  /** The one face everything wears, laid over a drawing at the current transform.  It blinks, each on its own beat. */
  private drawFace(f: Face, id: number, t: number, asleep = false): void {
    const A = this.atlas;
    const every = 2.6 + 2.8 * hash(id * 3 + 1);
    const at = (t + 9 * hash(id * 7 + 2)) % every;
    // now and then a double blink
    const shut = asleep || !this.reducedMotion && (at < 0.13 || (hash(id + Math.floor(t / every) * 13) < 0.3 && at > 0.26 && at < 0.38));
    A.draw(this.ctx, shut ? "face-shut" : "face-eyes", f.x, f.y, { sx: f.s, sy: f.s });
    if (f.mouth) A.draw(this.ctx, "face-mouth", f.x, f.y + 12 * f.s, { sx: f.s, sy: f.s });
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
    if (g.kind === "hoop") {
      this.drawHoop(game, g, layer);
      ctx.restore();
      return;
    }
    if (layer === "over") {
      ctx.restore();
      return;
    }
    const A = this.atlas;
    if (g.asleep) A.draw(ctx, "zzz", 26, -34 + Math.sin(t * 2) * 3);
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
          ctx.moveTo(64 + o, i * 20);
          ctx.lineTo(94 + o, i * 20);
          ctx.stroke();
        }
        A.draw(ctx, "fan-arrow", 50, 0);
        ctx.restore();
        A.draw(ctx, "fan-body", 0, 0);
        A.draw(ctx, "fan-blades", 0, 0, { rot: t * 9 });
        break;
      }
      case "dumbfan": {
        const aim = game.fanAim(g);
        ctx.save();
        ctx.rotate(aim);
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#ffffffaa";
        for (let i = -1; i <= 1; i++) {
          const o = ((t * 160 + i * 40) % 120 + 120) % 120;
          ctx.beginPath();
          ctx.moveTo(64 + o, i * 20);
          ctx.lineTo(94 + o, i * 20);
          ctx.stroke();
        }
        A.draw(ctx, "fan-arrow", 50, 0);
        ctx.restore();
        // its head lolls the way it swings
        const loll = Math.sin(aim - g.angle) * 0.35;
        // a table fan: its foot stays put, the blades turn, and the face on the hub lolls the way it swings
        A.draw(ctx, "dumb-stand", 0, 0);
        A.draw(ctx, "dumb-blades", 0, 0, { rot: t * 7 });
        A.draw(ctx, "dumb-hub", 0, 0, { rot: loll });
        ctx.save();
        ctx.rotate(loll);
        this.drawFace(FACE.dumbfan, g.id, t);
        ctx.restore();
        break;
      }
      case "wall":
        A.draw(ctx, "plank", 0, 0, { rot: g.angle });
        ctx.save();
        ctx.rotate(g.angle);
        this.drawFace(FACE.wall, g.id, t);
        ctx.restore();
        break;
      case "dryer": {
        // hot air the way it points
        ctx.save();
        ctx.rotate(g.angle);
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#ffb83daa";
        for (let i = -1; i <= 1; i++) {
          const o = ((t * 160 + i * 40) % 120 + 120) % 120;
          ctx.beginPath();
          ctx.moveTo(64 + o, i * 20);
          ctx.lineTo(94 + o, i * 20);
          ctx.stroke();
        }
        // kept the right way up when it points left, and it shivers with its own motor
        if (Math.cos(g.angle) < -0.01) ctx.scale(1, -1);
        ctx.translate(Math.sin(t * 43) * 0.9, Math.cos(t * 37) * 0.6);
        A.draw(ctx, "dryer", 0, 0, { sx: 1 + bump * 0.15 });
        this.drawFace(FACE.dryer, g.id, t);
        ctx.restore();
        break;
      }
      default: {
        // everything else is one drawing with a face: its patch of light or water first, then the thing itself, doing its own
        // small silly move, squashed by whatever just hit it
        if (g.kind === "vortex") {
          A.draw(ctx, "zone-vortex", 0, 0);
          A.draw(ctx, "vortex-swirl", 0, 0, { rot: t * 1.6 });
        } else if (g.kind === "lamp" || g.kind === "freezer" || g.kind === "disco" || g.kind === "gnome" || g.kind === "umbrella") {
          A.draw(ctx, `zone-${g.kind}`, 0, 0, { rot: g.kind === "disco" ? t * 0.5 : 0 });
        }
        const m = idle(g.kind, g.asleep ? 0 : t, g.asleep ? 0 : g.id);
        ctx.save();
        ctx.translate(m.dx, m.dy);
        ctx.rotate(m.rot);
        const sx = m.sx * (1 + bump * 0.22);
        let sy = m.sy * (1 - bump * 0.18);
        // a whoopee cushion lies flat right after it has let rip, then fills again
        if (g.kind === "cushion" && (g.wait ?? 0) > 0) sy *= 0.55 + 0.45 * (1 - (g.wait ?? 0) / GADGET.cushionWait);
        ctx.scale(sx, sy);
        const name = g.kind === "bumper" ? (bump > 0 ? "bumper-lit" : "bumper") : g.kind === "vortex" ? "vortex-core"
          : g.kind === "lamp" ? "lamp-sun" : g.kind === "freezer" ? "flake" : g.kind;
        A.draw(ctx, name, 0, 0);
        const f = FACE[g.kind];
        if (f) this.drawFace(f, g.id, t, g.asleep);
        ctx.restore();
        break;
      }
      case "portal": {
        A.draw(ctx, "portal-in", 0, 0);
        const q = game.gadgetPos(g, true);
        A.draw(ctx, "portal-out", q.x - x, q.y - y);
        break;
      }
    }
    ctx.restore();
  }

  /** A hoop stands upright across the breeze; ctx is already at its middle. */
  private drawHoop(game: Game, h: Gadget, half: "under" | "over"): void {
    const ctx = this.ctx;
    const A = this.atlas;
    const key = h.hoop === "paint" ? `paint-${h.colour}` : h.hoop ?? "pump";
    const alpha = h.charges <= 0 ? 0.5 : 1;
    if (half === "under") {
      A.draw(ctx, `hoop-${key}-back`, 0, 0, { alpha }); // the far side of the ring
      return;
    }
    A.draw(ctx, `hoop-${key}-front`, 0, 0, { alpha });
    const ry = GADGET.hoopRadius;
    const total = game.hoopCharges(h);
    const gap = Math.min(14, 90 / total);
    for (let i = 0; i < total; i++) A.draw(ctx, i < h.charges ? "pip-on" : "pip-off", (i - (total - 1) / 2) * gap, ry + 22);
    // what it turns bubbles into
    const to = HOOP_GIVES[h.hoop ?? "paint"];
    if (to) A.bubble(ctx, h.hoop === "rainbow" ? RAINBOW : 4, to, false, 0, -ry - 22, 13 * BUBBLE_CELL, 13 * BUBBLE_CELL);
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
    ctx.drawImage(this.llamaAt(blow ? "blow" : "idle", img, r.w * this.scale, r.h * this.scale), r.x - footX, r.y - footY, r.w, r.h);
    ctx.restore();
  }

  private llamaSmall: Record<string, { w: number; img: HTMLCanvasElement }> = {};

  /** The llama at the size it is shown, so the big drawing is shrunk once and not every frame. */
  private llamaAt(pose: string, img: HTMLImageElement, w: number, h: number): CanvasImageSource {
    if (!img.complete || !img.naturalWidth || w >= img.naturalWidth * 0.9) return img;
    const have = this.llamaSmall[pose];
    if (have && Math.abs(have.w - w) < w * 0.04) return have.img;
    const made = shrunk(img, w * 1.1, h * 1.1);
    this.llamaSmall[pose] = { w, img: made };
    return made;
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
    // a soap bubble does not burst like a balloon: its film snaps back into a ring of mist and a few drops
    for (const b of this.bursts) {
      const t = b.age / 0.34;
      const hex = colourHex(b.colour);
      const n = b.big ? 9 : 6;
      const fade = 1 - t * t;
      ctx.globalAlpha = fade * 0.8;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * (1 + t * 0.45), 0, Math.PI * 2);
      ctx.lineWidth = Math.max(1, b.r * 0.1 * (1 - t));
      ctx.strokeStyle = shade(hex, 1.35);
      ctx.stroke();
      ctx.fillStyle = shade(hex, 1.2);
      // all the drops of one pop go down in a single fill
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const ang = b.seed + (i * Math.PI * 2) / n + (i % 2) * 0.3;
        const rd = b.r * (0.85 + t * (0.9 + (i % 3) * 0.35));
        const dx = b.x + Math.cos(ang) * rd;
        const dy = b.y + Math.sin(ang) * rd + t * t * 22;
        const dr = Math.max(1.2, b.r * (0.07 + (i % 2) * 0.05) * (1 - t * 0.7));
        ctx.moveTo(dx + dr, dy);
        ctx.arc(dx, dy, dr, 0, Math.PI * 2);
      }
      ctx.fill();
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


  private drawCombo(game: Game): void {
    const ctx = this.ctx;
    const a = this.layout.arena;
    const chain = game.combo.chain;
    const size = Math.min(150, 54 + chain * 0.9) * (1 + this.comboPulse * 0.35);
    ctx.save();
    ctx.translate(a.x + a.w / 2, a.y + 112 + size * 0.5);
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

/** Where the shared face sits on a drawing, how big, and whether it has room for the mouth. */
interface Face { x: number; y: number; s: number; mouth: boolean }
const FACE: Record<string, Face> = {
  cactus: { x: 0, y: -5, s: 1, mouth: true },
  lamp: { x: 0, y: -4, s: 0.95, mouth: true },
  dumbfan: { x: 0, y: -4, s: 0.85, mouth: true },
  dryer: { x: -6, y: -6, s: 1.15, mouth: true },
  bumper: { x: 0, y: -3, s: 0.72, mouth: true },
  wall: { x: 0, y: 0, s: 0.85, mouth: false },
  vortex: { x: 0, y: -3, s: 0.78, mouth: true },
  duck: { x: -9, y: -17, s: 1, mouth: false },
  trampoline: { x: 0, y: -9, s: 0.8, mouth: false },
  banana: { x: 0, y: -8, s: 0.6, mouth: true },
  cat: { x: 0, y: -6, s: 1.3, mouth: true },
  toaster: { x: -3, y: 0, s: 1.3, mouth: true },
  cushion: { x: -5, y: -2, s: 1.3, mouth: true },
  pig: { x: -2, y: -8, s: 1.25, mouth: false },
  disco: { x: 0, y: -3, s: 1.1, mouth: true },
  gnome: { x: 0, y: -8, s: 0.85, mouth: false },
  slot: { x: -3, y: 6, s: 1.05, mouth: true },
  dice: { x: 0, y: -5, s: 1.1, mouth: true },
  umbrella: { x: 0, y: -18, s: 0.85, mouth: false },
  scarecrow: { x: 0, y: -17, s: 0.85, mouth: true },
};

/** Each gadget's own small silly move while nothing is happening to it. */
function idle(kind: string, t: number, id: number): { dx: number; dy: number; rot: number; sx: number; sy: number } {
  const p = t + id * 1.7;
  const m = { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1 };
  /** A quick hop every so many seconds. */
  const hop = (every: number, high: number) => {
    const u = p % every;
    return u < 0.36 ? -high * Math.sin((Math.PI * u) / 0.36) : 0;
  };
  switch (kind) {
    case "bumper": m.sx = m.sy = 1 + 0.05 * Math.sin(p * 3.2); break; // breathes
    case "cactus": m.rot = 0.12 * Math.sin(p * 1.7); break; // sways like a dashboard toy
    case "duck": m.dy = 3 * Math.sin(p * 2.2); m.rot = 0.14 * Math.sin(p * 1.1); break; // bobs on water that is not there
    case "trampoline": m.sy = 1 + 0.08 * Math.sin(p * 6); break; // twangs
    case "banana": m.rot = 0.22 * Math.sin(p * 2.6); break; // wags
    case "cat": m.rot = 0.07 * Math.sin(p * 1.3) + (p % 5 < 0.5 ? 0.3 * Math.sin((Math.PI * (p % 5)) / 0.5) : 0); break; // tilts its head
    case "toaster": m.dy = hop(2.8, 9); m.sy = 1 + (m.dy ? 0.08 : 0); break; // pops
    case "cushion": m.sx = 1 + 0.07 * Math.sin(p * 2); m.sy = 1 - 0.07 * Math.sin(p * 2); break; // wheezes
    case "pig": m.rot = 0.1 * Math.sin(p * 2.1); m.dy = hop(3.6, 5); break; // trots on the spot
    case "gnome": m.rot = 0.13 * Math.sin(p * 1.5); break; // rocks from foot to foot
    case "disco": m.rot = 0.14 * Math.sin(p * 2); m.dy = 2 * Math.sin(p * 4); break; // swings on its string
    case "lamp": m.rot = 0.18 * Math.sin(p * 1.4); m.sx = m.sy = 1 + 0.04 * Math.sin(p * 2.3); break; // beams
    case "freezer": m.dx = 1.2 * Math.sin(p * 31); m.rot = 0.1 * Math.sin(p * 0.9); break; // shivers
    case "vortex": m.dy = 2 * Math.sin(p * 2.4); m.rot = 0.15 * Math.sin(p * 3); break; // dizzy
    case "slot": m.rot = 0.05 * Math.sin(p * 9) * (p % 3 < 0.8 ? 1 : 0); m.dy = hop(3, 4); break; // rattles
    case "dice": m.rot = (p % 4 < 0.5 ? Math.PI * 2 * ((p % 4) / 0.5) : 0) + 0.08 * Math.sin(p * 2); m.dy = hop(4, 12); break; // rolls itself
    case "umbrella": m.rot = 0.16 * Math.sin(p * 1.2); break; // twirls
    case "scarecrow": m.rot = 0.1 * Math.sin(p * 2.8); m.sx = 1 + 0.04 * Math.sin(p * 5.6); break; // flaps
    default: break;
  }
  return m;
}

/** The weather: a gust every so many seconds, how long it lasts, and how fast clouds drift without and with one. */
const GUST = { every: 13, lasts: 3.4, drift: 7, push: 70 };

/** The same number between 0 and 1 for the same whole number, every time. */
function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
