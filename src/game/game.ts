import {
  BUBBLE, COIN, COLOURS, FLOW, GADGET, GRID, RISK, WHEEL, MAGNET, PHYSICS, POWER, PRESSURE, PRICE, PRODUCTION, RAINBOW, JACKPOT, UPGRADE, PERK, PERKS, TYPE, ACHIEVEMENTS, LATE, type Achievement, CHAIN_BONUS, STARS, REWARD, SPIKES, TANK_PER_LEVEL, TIERS,
  UNLOCKS, WAVE, colourValue, type HoopType, type Special, type Unlock,
} from "../config/balance";
import { Rng } from "./rng";
import type { Tantrum, Arena, Bubble, Coin, CascadeEvent, CascadeResult, Cause, Fx, Gadget, Nozzle, SaveData, Stats } from "./types";

export const MILESTONES = [5, 10, 20, 35, 50, 75, 100];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const HOOP_SPECIAL: Partial<Record<HoopType, Special>> = {
  star: "bonus", gilding: "gold", fuse: "bomb", spark: "lightning", heart: "heart", twin: "twin", clock: "clock",
  magnet: "magnet", ghost: "ghost",
};

/** The once-only gadgets: a bubble carries one bit for each that has had its turn with it. */
const MET = { duck: 1, toaster: 2, disco: 4, pig: 8, slot: 16, dice: 32 };
/** A bit for each kind of hoop, so a bubble remembers which it has been through however many gadgets there are. */
const HOOP_BIT: Record<string, number> = Object.fromEntries(UNLOCKS.filter((u) => u.hoop).map((u, i) => [u.hoop!, i]));

/**
 * The whole game without a screen.  Bubbles are blown in on the left and a
 * breeze carries them to the spike wall on the right, where they always pop.
 * The longer a bubble lives the more it pays, so the player routes them the
 * long way with gadgets.
 * The renderer and the audio read `bubbles`, `gadgets` and drain `fx`.
 */
export class Game {
  bubbles: Bubble[] = [];
  gadgets: Gadget[] = [];
  /** Dropped by pops; worth nothing until picked up. */
  coins: Coin[] = [];
  wallet = 0;
  tier = 0;
  /** Which set of spikes the wall has. */
  spikes = 0;
  /** Level of every unlock bought, by id. */
  unlocks: Record<string, number> = {};
  pressure = PRESSURE.default;
  heat = 0;
  frenzyArmed = false;
  stats: Stats = { lifetimePops: 0, lifetimePoints: 0, bestChain: 0, bestBubble: 0, runPoints: 0, rebirths: 0, jackpots: 0 };
  /** Achievements done. */
  achieved = new Set<string>();
  /** Off, no achievement is paid: for tests that compare what bubbles pay. */
  feats = true;
  private featTimer = 0;
  /** Soap stars: kept through every start over, each adds to every bubble's pay. */
  stars = 0;
  /** Star perks bought: kept through every start over. */
  perks: Record<string, number> = {};
  private helperTimer = 0;
  arena: Arena = { x: 0, y: 0, w: 1300, h: 640 };
  nozzles: Nozzle[] = [{ x: 0, y: 320, dx: 0.8, dy: -0.6 }];
  time = 0;
  fx: Fx[] = [];
  producing = false;
  /** The chain of pops going on now, or the last one. */
  combo = { chain: 0, points: 0, multiplier: 1, frenzy: false, timer: 0 };

  private rng: Rng;
  private queue: CascadeEvent[] = [];
  private seq = 0;
  private nextId = 1;
  private nextGadgetId = 0;
  private acc = 0;
  private toEmit = 0;
  /** Bubbles out since the last blow began. */
  private emitted = 0;
  private emitTimer = 0;
  private emitInterval = 0;
  private emitRadius = 0;
  /** Seconds until the machine blows its next bubble by itself, and how many it has blown since the hoops were last charged. */
  /** Off, the machine blows nothing by itself: for tests and recordings that count bubbles. */
  auto = true;
  /** Whether the game is out to get you: off in tests that are about something else. */
  risk = true;
  /** 0 to 1: how annoyed the sun is.  Full, it throws a tantrum. */
  grudge = 0;
  tantrum: { what: Tantrum; warn: number; left: number; ax: number; ay: number } | null = null;
  /** The sun's dare: offered, then on, with the pops still needed and the points staked. */
  dare: { on: boolean; left: number; pops: number; stake: number } | null = null;
  private dareTimer = 0;
  /** Seconds the wheel is still on offer. */
  wheelLeft = 0;
  /** A chain's bonus that can still be flipped for: the stake doubles with every win. */
  flipOffer: { stake: number; flips: number; left: number } | null = null;
  /** Stars staked on reaching a machine within some seconds of this run. */
  bet: { stars: number; tier: number; by: number } | null = null;
  runTime = 0;
  private autoTimer = 0;
  private autoCount = 0;
  private emitNozzle = 0;
  private runs: Array<{ colour: number; left: number; speed: number; side: number }> = [];
  private born: Bubble[] = [];

  constructor(seed = 1) {
    this.rng = new Rng(seed);
  }

  level(id: string): number {
    return this.unlocks[id] ?? 0;
  }

  // ------------------------------------------------------------ machine

  /** How many ordinary colours are blown: clear, plus each colour unlocked.  They come in order. */
  colours(): number {
    let n = 1;
    while (n < COLOURS && this.level(`colour-${n}`)) n++;
    return n;
  }

  capacity(): number {
    return Math.round(TIERS[this.tier].capacity * (1 + this.level("tank") * TANK_PER_LEVEL));
  }

  /** Levels of a special bubble past the one that unlocked it. */
  extra(type: string): number {
    return Math.max(0, this.level(`type-${type}`) - 1);
  }

  /** What a frenzy multiplies a chain's pay by. */
  frenzyPay(): number {
    return REWARD.frenzyMultiplier + UPGRADE.frenzy * this.level("frenzy");
  }

  /** Bubbles the machine blows each second by itself. */
  perSecond(): number {
    return TIERS[this.tier].perSecond * (1 + UPGRADE.bellows * this.level("bellows"));
  }

  liveCount(): number {
    let n = 0;
    for (const b of this.bubbles) if (b.life !== "popped") n++;
    return n;
  }


  /** Radius of a freshly blown bubble at this pressure. */
  bubbleRadius(pressure = this.pressure): number {
    const area = this.arena.w * this.arena.h;
    const base = clamp(Math.sqrt((BUBBLE.fillShare * area) / (Math.PI * this.capacity())), BUBBLE.minRadius / PRESSURE.radiusHigh,
      BUBBLE.maxRadius / PRESSURE.radiusLow);
    const mult = PRESSURE.radiusLow + (PRESSURE.radiusHigh - PRESSURE.radiusLow) * pressure;
    return Math.max(BUBBLE.minRadius, base * mult);
  }

  /** What pressing Blow would do right now. */
  batchPlan(pressure = this.pressure): { count: number; radius: number; room: number } {
    const cap = this.capacity();
    const share = PRESSURE.batchMin + (PRESSURE.batchMax - PRESSURE.batchMin) * pressure;
    const room = Math.max(0, cap - this.liveCount());
    return { count: Math.min(Math.max(1, Math.round(cap * share)), room), radius: this.bubbleRadius(pressure), room };
  }

  setPressure(p: number): void {
    this.pressure = clamp(p, 0, 1);
  }

  setLayout(arena: Arena, nozzles: Nozzle[]): void {
    this.arena = arena;
    this.nozzles = nozzles;
    for (const b of this.bubbles) {
      b.x = clamp(b.x, arena.x + b.r, arena.x + arena.w - b.r - 1);
      b.y = clamp(b.y, arena.y + b.r, arena.y + arena.h - b.r);
      b.prevX = b.x;
    }
    for (const c of this.coins) {
      c.x = clamp(c.x, arena.x + 14, arena.x + arena.w - 14);
      if (c.rest) c.y = this.floor();
    }
  }

  /** Blow a batch.  Never while one is leaving the nozzles, never past capacity. */
  blow(): boolean {
    if (this.producing) return false;
    const plan = this.batchPlan();
    if (plan.count <= 0) return false;
    this.producing = true;
    this.toEmit = plan.count;
    this.emitted = 0;
    this.emitRadius = plan.radius;
    this.emitInterval = Math.min(PRODUCTION.perBubble, PRODUCTION.maxSeconds / plan.count);
    this.emitTimer = 0.2;
    for (const g of this.gadgets) g.charges = this.hoopCharges(g);
    return true;
  }

  /** Let go of the blower: the stream ends, though the shortest puff still gives one bubble. */
  stopBlow(): void {
    if (!this.producing) return;
    this.toEmit = this.emitted > 0 ? 0 : Math.min(this.toEmit, 1);
    if (this.toEmit === 0) this.producing = false;
  }

  /** A fresh bubble with nothing rolled. */
  make(r: number, colour: number, special: Special = "normal"): Bubble {
    return {
      id: this.nextId++, x: 0, y: 0, vx: 0, vy: 0, r, colour, special, life: "live", phase: this.rng.range(0, Math.PI * 2),
      emerge: 1, age: 0, hoopMask: 0, prevX: 0, portals: 0, spin: 0, bounceWait: 0, wrapped: false, jackpot: false,
    };
  }

  private rollBubble(r: number, colour: number): Bubble {
    const lucky = 1 + FLOW.luckyPerLevel * this.level("lucky");
    let special: Special = "normal";
    if (this.level("type-rainbow") && this.rng.next() < POWER.rainbowChance * lucky * (1 + TYPE.chance * this.extra("rainbow"))) colour = RAINBOW;
    const roll = this.rng.next();
    let edge = 0;
    for (const [name, chance] of Object.entries(POWER.chance) as Array<[Exclude<Special, "normal">, number]>) {
      if (!this.level(`type-${name}`)) continue;
      edge += chance * lucky * (1 + TYPE.chance * this.extra(name));
      if (roll < edge) {
        special = name;
        break;
      }
    }
    const b = this.make(r, colour, special);
    if (this.tier >= LATE.foundry) b.age = LATE.bornAge;
    if (this.risk && this.tier >= RISK.mysteryTier && special === "normal" && this.rng.next() < 1 / RISK.mysteryOneIn) b.mystery = true;
    // once in a long while a machine blows a giant
    if (this.tier > 0 && this.rng.next() < ((1 + UPGRADE.giants * this.level("giants")) * (1 + this.perk("giantseed")) * (this.tier >= LATE.infinity ? LATE.giants : 1)) / JACKPOT.oneIn) {
      b.jackpot = true;
      b.r *= JACKPOT.radius;
    }
    return b;
  }

  /** Put plain bubbles straight into the left of the arena, in groups of one colour. */
  seed(count: number): void {
    const a = this.arena;
    const r = this.bubbleRadius();
    let gx = 0;
    let gy = 0;
    let colour = this.rng.int(this.colours());
    let left = 0;
    for (let i = 0; i < count && this.liveCount() < this.capacity(); i++) {
      if (left <= 0) {
        left = 3;
        colour = (colour + 1 + this.rng.int(2)) % this.colours();
        gx = this.rng.range(a.x + a.w * 0.12, a.x + a.w * 0.4);
        gy = this.rng.range(a.y + a.h * 0.2, a.y + a.h * 0.8);
      }
      left--;
      const b = this.make(r, colour);
      for (let tries = 0; tries < 40; tries++) {
        const ang = this.rng.range(0, Math.PI * 2);
        const d = r * this.rng.range(1.2, 2.4 + tries * 0.1);
        b.x = clamp(gx + Math.cos(ang) * d, a.x + r, a.x + a.w - r * 2);
        b.y = clamp(gy + Math.sin(ang) * d, a.y + r, a.y + a.h - r);
        if (!this.bubbles.some((o) => Math.hypot(o.x - b.x, o.y - b.y) < o.r + b.r)) break;
      }
      b.prevX = b.x;
      this.bubbles.push(b);
    }
  }

  private emitOne(): void {
    const idx = this.emitNozzle % this.nozzles.length;
    const n = this.nozzles[idx];
    this.emitNozzle++;
    // each nozzle blows short runs of one colour that fly together
    let run = this.runs[idx];
    if (!run || run.left <= 0) {
      run = this.runs[idx] = {
        colour: this.rng.int(this.colours()), left: PRODUCTION.runMin + this.rng.int(PRODUCTION.runMax - PRODUCTION.runMin + 1),
        speed: this.rng.range(0.5, 1.9), side: this.rng.range(-0.6, 0.6),
      };
    }
    run.left--;
    const b = this.rollBubble(this.emitRadius, run.colour);
    const speed = PRODUCTION.launchSpeed * run.speed * this.rng.range(0.8, 1.2);
    const side = run.side + this.rng.range(-0.18, 0.18);
    b.x = n.x + n.dx * b.r * 0.3;
    b.y = n.y + n.dy * b.r * 0.3;
    b.vx = (n.dx - n.dy * side) * speed;
    b.vy = (n.dy + n.dx * side) * speed;
    b.emerge = 0;
    b.prevX = b.x;
    this.bubbles.push(b);
    this.fx.push({ kind: "spawn", nozzle: idx, x: b.x, y: b.y, r: b.r });
    if (b.jackpot) this.fx.push({ kind: "jackpot", x: b.x, y: b.y, points: 0, born: true });
  }

  // ------------------------------------------------------------ the loop

  /** Advance by real seconds, in fixed steps.  Long gaps are capped. */
  step(dt: number): void {
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= PHYSICS.step) {
      this.acc -= PHYSICS.step;
      this.tick(PHYSICS.step);
    }
  }

  tick(h: number): void {
    this.time += h;
    if (this.producing) {
      this.emitTimer -= h;
      while (this.toEmit > 0 && this.emitTimer <= 0) {
        this.emitOne();
        this.toEmit--;
        this.emitted++;
        this.emitTimer += this.emitInterval;
      }
      if (this.toEmit === 0) this.producing = false;
    } else {
      // a machine keeps blowing by itself, slowly, while it has room; holding the button is the fast way
      const rate = this.perSecond();
      if (this.auto && rate > 0 && this.liveCount() < this.capacity()) {
        this.autoTimer -= h;
        if (this.autoTimer <= 0) {
          this.autoTimer += 1 / rate;
          this.emitRadius = this.bubbleRadius();
          this.emitOne();
          // hoops charge once a batch; a batch's worth of the machine's own bubbles charges them too
          if (++this.autoCount >= Math.max(1, Math.round(this.capacity() / 2))) {
            this.autoCount = 0;
            for (const g of this.gadgets) g.charges = this.hoopCharges(g);
          }
        }
      } else this.autoTimer = Math.min(this.autoTimer, rate > 0 ? 1 / rate : 0);
    }
    this.physics(h);
    this.fall(h);
    this.menace(h);
    this.help(h);
    if (this.feats && (this.featTimer += h) >= 0.5) {
      this.featTimer = 0;
      this.checkFeats();
    }
    this.touchGadgets(h);
    this.edges();
    while (this.queue.length && this.queue[0].t <= this.time) this.run(this.queue.shift()!);
    if (this.combo.timer > 0 && (this.combo.timer -= h) <= 0 && this.queue.length === 0) this.endCombo();
    else if (this.combo.timer <= 0 && this.combo.chain > 0) {
      // the clock ran out while pops were still queued: end as soon as the queue is empty, or the count hangs on screen
      if (this.queue.length > 0) this.combo.timer = 0.01;
      else this.endCombo();
    }
    if (this.bubbles.some((b) => b.life === "popped")) this.bubbles = this.bubbles.filter((b) => b.life !== "popped");
    if (this.born.length) {
      this.bubbles.push(...this.born);
      this.born = [];
    }
  }

  /** The breeze's pull on a bubble of this age, as an acceleration. */
  wind(age: number): number {
    const slow = 1 - FLOW.breezePerLevel * this.level("breeze");
    return ((PHYSICS.drag * this.arena.w) / FLOW.crossSeconds) * slow * (1 + age * FLOW.windPerAge);
  }

  private physics(h: number): void {
    const a = this.arena;
    const bs = this.bubbles;
    const n = bs.length;
    let maxR = 1;
    let pull = false;
    for (const b of bs) {
      if (b.r > maxR) maxR = b.r;
      if (b.special === "magnet") pull = true;
    }
    const magnet = this.level("magnetism");
    const cell = Math.max(maxR * 2, magnet ? MAGNET.range : 0, pull ? POWER.magnetRange * (1 + TYPE.magnetRange * this.extra("magnet")) : 0, 24);
    const cols = Math.max(1, Math.ceil(a.w / cell)) + 2;
    const grid = new Map<number, number[]>();
    const keyOf = (b: Bubble) => Math.floor((b.x - a.x) / cell) + 1 + cols * (Math.floor((b.y - a.y) / cell) + 1);
    for (let i = 0; i < n; i++) {
      const key = keyOf(bs[i]);
      const list = grid.get(key);
      if (list) list.push(i);
      else grid.set(key, [i]);
    }
    for (let i = 0; i < n; i++) {
      const b = bs[i];
      const key = keyOf(b);
      for (let gy = -1; gy <= 1; gy++) {
        for (let gx = -1; gx <= 1; gx++) {
          const list = grid.get(key + gx + cols * gy);
          if (!list) continue;
          for (const j of list) {
            if (j <= i) continue;
            const o = bs[j];
            const dx = o.x - b.x;
            const dy = o.y - b.y;
            const d = Math.hypot(dx, dy) || 0.001;
            const ux = dx / d;
            const uy = dy / d;
            const min = b.r * Math.max(0.3, b.emerge) + o.r * Math.max(0.3, o.emerge);
            if (d < min) {
              // soft, elastic separation
              const f = ((min - d) / min) * PHYSICS.push * 60 * h * 4;
              b.vx -= ux * f;
              b.vy -= uy * f;
              o.vx += ux * f;
              o.vy += uy * f;
              const fix = (min - d) * 0.3;
              b.x -= ux * fix;
              b.y -= uy * fix;
              o.x += ux * fix;
              o.y += uy * fix;
            } else if (b.colour === o.colour) {
              if (magnet && d < MAGNET.range) {
                const f = MAGNET.force * magnet * h * (1 - d / MAGNET.range);
                b.vx += ux * f;
                b.vy += uy * f;
                o.vx -= ux * f;
                o.vy -= uy * f;
              }
              // a magnet bubble drags its own colour towards it, and is not dragged back
              const range = POWER.magnetRange * (1 + TYPE.magnetRange * this.extra("magnet"));
              if (d < range) {
                const f = POWER.magnetForce * h * (1 - d / range);
                if (b.special === "magnet") { o.vx -= ux * f; o.vy -= uy * f; }
                if (o.special === "magnet") { b.vx += ux * f; b.vy += uy * f; }
              }
            }
          }
        }
      }
    }
    // forces from the gadgets
    for (const g of this.gadgets) {
      if (g.stowed || g.asleep) continue;
      const gx = a.x + g.fx * a.w;
      const gy = a.y + g.fy * a.h;
      if (g.kind === "fan" || g.kind === "dumbfan" || g.kind === "dryer") {
        const aim = this.fanAim(g);
        const force = GADGET.fanForce * (g.kind === "dumbfan" ? GADGET.dumbForce : 1);
        const cx = Math.cos(aim);
        const cy = Math.sin(aim);
        for (const b of bs) {
          const dx = b.x - gx;
          const dy = b.y - gy;
          const d = Math.hypot(dx, dy);
          if (d > GADGET.fanRange || d < 1) continue;
          const along = (dx * cx + dy * cy) / d;
          if (along < 0.45) continue; // only in the cone in front of it
          const f = force * (1 - d / GADGET.fanRange) * along * h;
          b.vx += cx * f;
          b.vy += cy * f;
          if (g.kind === "dryer") b.age += GADGET.dryerRate * h * (1 - d / GADGET.fanRange);
        }
      } else if (g.kind === "vortex") {
        for (const b of bs) {
          if (b.spin >= GADGET.vortexBudget) continue;
          const dx = b.x - gx;
          const dy = b.y - gy;
          const d = Math.hypot(dx, dy);
          if (d > GADGET.vortexRadius || d < 1) continue;
          b.spin += h;
          const k = 1 - d / GADGET.vortexRadius;
          // round and round, pulled in a little, and sheltered from the breeze
          b.vx += ((-dy / d) * GADGET.vortexSpin * k - (dx / d) * GADGET.vortexPull - this.wind(b.age) * 0.9) * h;
          b.vy += ((dx / d) * GADGET.vortexSpin * k - (dy / d) * GADGET.vortexPull) * h;
        }
      }
    }
    const drag = Math.exp(-PHYSICS.drag * h);
    for (const b of bs) {
      b.prevX = b.x;
      if (b.emerge < 1) b.emerge = Math.min(1, b.emerge + h * 3.2);
      if (b.bounceWait > 0) b.bounceWait -= h;
      let rate = b.special === "clock" ? POWER.clockRate + TYPE.clockRate * this.extra("clock") : 1;
      let slow = 1;
      for (const g of this.gadgets) {
        if (g.stowed || g.asleep || (g.kind !== "lamp" && g.kind !== "freezer")) continue;
        const d = Math.hypot(b.x - (a.x + g.fx * a.w), b.y - (a.y + g.fy * a.h));
        if (g.kind === "lamp" && d < GADGET.lampRadius) rate += GADGET.lampRate;
        if (g.kind === "freezer" && d < GADGET.freezerRadius) slow = Math.exp(-GADGET.freezerDrag * h);
      }
      b.age += h * rate;
      if (this.tantrum && this.tantrum.what === "gust" && this.tantrum.warn <= 0) {
        b.vx += this.tantrum.ax * h;
        b.vy += this.tantrum.ay * h;
      }
      // ripened all it can: leave it too long and it bursts for nothing
      if (this.menacing() && b.life === "live" && this.ripeness(b.age) >= this.ripeCap()) {
        b.over = (b.over ?? 0) + h;
        if (b.over >= RISK.overripe) this.dud(b, "overripe");
      }
      // a slow wander so the stream breathes, and the breeze towards the spikes
      const w = this.time * 0.45 + b.phase;
      b.vx += (Math.cos(w * 1.3 + b.phase * 3) * PHYSICS.wander + this.wind(b.age)) * h;
      b.vy += Math.sin(w) * PHYSICS.wander * h;
      b.vx *= drag * slow;
      b.vy *= drag * slow;
      b.x += b.vx * h;
      b.y += b.vy * h;
    }
  }

  /** The arena's edges: three that bounce, and the spike wall that always pops. */
  private edges(): void {
    const a = this.arena;
    for (const b of this.bubbles) {
      if (b.life === "popped") continue;
      const left = a.x + b.r;
      const top = a.y + b.r;
      const bottom = a.y + a.h - b.r;
      if (b.emerge >= 1) {
        if (b.x < left) { b.x += (left - b.x) * 0.3; b.vx = Math.abs(b.vx) * 0.5; }
        if (b.y < top) { b.y += (top - b.y) * 0.3; b.vy = Math.abs(b.vy) * 0.5; }
        if (b.y > bottom) { b.y += (bottom - b.y) * 0.3; b.vy = -Math.abs(b.vy) * 0.5; }
      }
      if (b.x + b.r >= a.x + a.w) {
        if (b.special === "ghost" && !b.wrapped) {
          // a ghost goes through the wall once and comes round again
          b.wrapped = true;
          b.age += TYPE.ghostAge * this.extra("ghost");
          b.x = a.x + b.r + 2;
          b.prevX = b.x;
          b.hoopMask = 0;
          this.fx.push({ kind: "gadget", gadget: -1, x: a.x + a.w, y: b.y, what: "portal" });
        } else {
          this.pop(b, "wall");
        }
      } else if (b.age >= FLOW.maxLife) {
        this.pop(b, "age");
      }
    }
  }

  // ------------------------------------------------------------ gadgets

  gadgetPos(g: Gadget, exit = false): { x: number; y: number } {
    return { x: this.arena.x + (exit ? g.fx2 : g.fx) * this.arena.w, y: this.arena.y + (exit ? g.fy2 : g.fy) * this.arena.h };
  }

  hoopCharges(g: Gadget): number {
    const u = UNLOCKS.find((o) => o.id === g.unlock);
    if (!u || g.kind !== "hoop") return 0;
    return (u.charges ?? 0) + (u.chargesPerLevel ?? 0) * (this.level(u.id) - 1);
  }

  slots(): number {
    return TIERS[this.tier].slots;
  }

  placed(): number {
    return this.gadgets.filter((g) => !g.stowed).length;
  }

  /** Bubbles pressing on a round gadget are pushed back out and bounced; fn runs for each one. */
  private bounceOff(x: number, y: number, radius: number, kick: number, fn: (b: Bubble) => void): void {
    for (const b of this.bubbles) {
      if (b.life === "popped") continue;
      const dx = b.x - x;
      const dy = b.y - y;
      const d = Math.hypot(dx, dy) || 0.001;
      const min = radius + b.r;
      if (d >= min) continue;
      const nx = dx / d;
      const ny = dy / d;
      b.x = x + nx * min;
      b.y = y + ny * min;
      const into = b.vx * nx + b.vy * ny;
      if (into < 0) {
        b.vx -= 2 * into * nx;
        b.vy -= 2 * into * ny;
      }
      b.vx += nx * kick;
      b.vy += ny * kick;
      fn(b);
    }
  }

  /** True the first time only: marks that this once-only gadget has had its turn with the bubble. */
  private firstMeeting(b: Bubble, bit: number): boolean {
    if ((b.met ?? 0) & bit) return false;
    b.met = (b.met ?? 0) | bit;
    return true;
  }

  private touchGadgets(h: number): void {
    for (const g of this.gadgets) {
      if (g.stowed || g.asleep) continue;
      const { x, y } = this.gadgetPos(g);
      const did = (bx = x, by = y) => this.fx.push({ kind: "gadget", gadget: g.id, x: bx, y: by, what: g.kind });
      switch (g.kind) {
        case "duck":
          this.bounceOff(x, y, 28, 110, (b) => {
            if (!this.firstMeeting(b, MET.duck)) return;
            b.r *= GADGET.duckGrowth;
            did(b.x, b.y);
          });
          break;
        case "pig":
          this.bounceOff(x, y, 30, 110, (b) => {
            if (b.life !== "live" || !this.firstMeeting(b, MET.pig)) return;
            this.drop(b.x, b.y, Math.max(1, Math.round(this.worth(b) * GADGET.pigShare)));
            did(b.x, b.y);
          });
          break;
        case "cat":
          this.bounceOff(x, y, 28, 0, (b) => {
            if (b.bounceWait > 0 || b.life !== "live") return;
            b.bounceWait = 0.35;
            did(b.x, b.y);
            if (this.rng.int(GADGET.catPopOneIn) === 0) {
              this.pop(b, "cactus");
              return;
            }
            const a = this.rng.range(0, Math.PI * 2);
            b.vx = Math.cos(a) * GADGET.catSwat;
            b.vy = Math.sin(a) * GADGET.catSwat;
          });
          break;
        case "banana":
          for (const b of this.bubbles) {
            if (b.life === "popped" || b.bounceWait > 0 || Math.hypot(b.x - x, b.y - y) > 26 + b.r) continue;
            b.bounceWait = 0.7;
            const sp = Math.hypot(b.vx, b.vy) || 1;
            const to = Math.max(sp * 2, GADGET.bananaSkid);
            b.vx = (b.vx / sp) * to;
            b.vy = (b.vy / sp) * to;
            did(b.x, b.y);
          }
          break;
        case "trampoline":
          for (const b of this.bubbles) {
            if (b.life === "popped" || Math.abs(b.x - x) > 34 + b.r * 0.4 || b.y < y - b.r - 12 || b.y > y + 12) continue;
            b.y = y - b.r - 12;
            b.vy = -GADGET.trampolineKick;
            if (b.bounceWait <= 0) {
              b.bounceWait = 0.25;
              did(b.x, y);
            }
          }
          break;
        case "toaster":
          for (const b of this.bubbles) {
            if (b.life !== "live" || Math.hypot(b.x - x, b.y - y) > 26 + b.r || !this.firstMeeting(b, MET.toaster)) continue;
            b.age += GADGET.toasterRipen;
            b.x = x;
            b.y = y - 30 - b.r;
            b.vx *= 0.3;
            b.vy = -GADGET.toasterPop;
            did(x, y - 24);
          }
          break;
        case "cushion": {
          g.wait = Math.max(0, (g.wait ?? 0) - h);
          if (g.wait > 0) break;
          if (!this.bubbles.some((b) => b.life !== "popped" && Math.hypot(b.x - x, b.y - y) < 24 + b.r)) break;
          g.wait = GADGET.cushionWait;
          for (const b of this.bubbles) {
            if (b.life === "popped") continue;
            const dx = b.x - x;
            const dy = b.y - y;
            const d = Math.hypot(dx, dy) || 0.001;
            if (d > GADGET.cushionRadius) continue;
            const k = GADGET.cushionBlast * (1 - d / GADGET.cushionRadius);
            b.vx += (dx / d) * k;
            b.vy += (dy / d) * k;
          }
          did();
          break;
        }
        case "dice":
          for (const b of this.bubbles) {
            if (b.life !== "live" || Math.hypot(b.x - x, b.y - y) > 26 + b.r || !this.firstMeeting(b, MET.dice)) continue;
            const face = this.rng.int(6);
            b.luck = (b.luck ?? 1) * RISK.dice[face];
            did(b.x, b.y);
            this.fx.push({ kind: "roll", x: b.x, y: b.y - b.r, text: `${face + 1}`, good: RISK.dice[face] >= 1 });
          }
          break;
        case "slot":
          for (const b of this.bubbles) {
            if (b.life !== "live" || Math.hypot(b.x - x, b.y - y) > 28 + b.r || !this.firstMeeting(b, MET.slot)) continue;
            const hit = this.rng.int(RISK.slotOneIn) === 0;
            b.luck = (b.luck ?? 1) * (hit ? RISK.slotPays : RISK.slotCosts);
            did(b.x, b.y);
            this.fx.push({ kind: "roll", x: b.x, y: b.y - b.r, text: hit ? "777" : "no", good: hit });
          }
          break;
        case "disco":
          if (this.colours() < 2) break;
          for (const b of this.bubbles) {
            if (b.life !== "live" || b.colour === RAINBOW || Math.hypot(b.x - x, b.y - y) > GADGET.discoRadius) continue;
            if (!this.firstMeeting(b, MET.disco)) continue;
            // some other colour than the one it came in with
            b.colour = (b.colour + 1 + this.rng.int(this.colours() - 1)) % this.colours();
            did(b.x, b.y);
          }
          break;
        case "hoop": {
          if (g.charges <= 0) break;
          const bit = 1 << (HOOP_BIT[g.hoop ?? ""] ?? 0);
          for (const b of this.bubbles) {
            if (b.life !== "live" || b.hoopMask & bit) continue;
            if ((b.prevX - x) * (b.x - x) > 0) continue; // did not cross the hoop's line this step
            if (Math.abs(b.y - y) > GADGET.hoopRadius) continue;
            b.hoopMask |= bit;
            if (!this.applyHoop(g, b)) continue;
            g.charges--;
            this.fx.push({ kind: "gadget", gadget: g.id, x, y: b.y, what: "hoop" });
            if (g.charges <= 0) break;
          }
          break;
        }
        case "bumper":
          for (const b of this.bubbles) {
            if (b.life === "popped") continue;
            const dx = b.x - x;
            const dy = b.y - y;
            const d = Math.hypot(dx, dy) || 0.001;
            const min = GADGET.bumperRadius + b.r;
            if (d >= min) continue;
            const nx = dx / d;
            const ny = dy / d;
            b.x = x + nx * min;
            b.y = y + ny * min;
            const into = b.vx * nx + b.vy * ny;
            if (into < 0) {
              b.vx -= 2 * into * nx;
              b.vy -= 2 * into * ny;
            }
            b.vx += nx * GADGET.bumperKick;
            b.vy += ny * GADGET.bumperKick;
            if (b.bounceWait <= 0) {
              b.bounceWait = 0.35;
              b.age += GADGET.bumperRipen;
              this.fx.push({ kind: "gadget", gadget: g.id, x: x + nx * GADGET.bumperRadius, y: y + ny * GADGET.bumperRadius, what: "bumper" });
            }
          }
          break;
        case "wall": {
          const hx = (Math.cos(g.angle) * GADGET.wallLength) / 2;
          const hy = (Math.sin(g.angle) * GADGET.wallLength) / 2;
          for (const b of this.bubbles) {
            if (b.life === "popped") continue;
            // nearest point of the plank to the bubble
            const t = clamp(((b.x - x) * hx + (b.y - y) * hy) / (hx * hx + hy * hy), -1, 1);
            const dx = b.x - (x + hx * t);
            const dy = b.y - (y + hy * t);
            const d = Math.hypot(dx, dy) || 0.001;
            const min = b.r + 7;
            if (d >= min) continue;
            const nx = dx / d;
            const ny = dy / d;
            b.x += nx * (min - d);
            b.y += ny * (min - d);
            const into = b.vx * nx + b.vy * ny;
            if (into < 0) {
              b.vx -= 1.5 * into * nx;
              b.vy -= 1.5 * into * ny;
            }
          }
          break;
        }
        case "cactus":
          for (const b of this.bubbles) {
            if (b.life !== "live") continue;
            if (Math.hypot(b.x - x, b.y - y) < GADGET.cactusRadius + b.r) this.pop(b, "cactus");
          }
          break;
        case "portal": {
          const out = this.gadgetPos(g, true);
          for (const b of this.bubbles) {
            if (b.life === "popped" || b.portals >= GADGET.portalUses) continue;
            if (Math.hypot(b.x - x, b.y - y) > GADGET.portalRadius) continue;
            b.portals++;
            b.x = out.x;
            b.y = out.y;
            b.prevX = b.x;
            b.hoopMask = 0;
            this.fx.push({ kind: "gadget", gadget: g.id, x: out.x, y: out.y, what: "portal" });
          }
          break;
        }
        default:
          break;
      }
    }
  }

  /** True when the hoop changed the bubble (and so spends a charge). */
  private applyHoop(g: Gadget, b: Bubble): boolean {
    switch (g.hoop) {
      case "paint":
        if (b.colour === g.colour || b.colour === RAINBOW || g.colour >= this.colours()) return false;
        b.colour = g.colour;
        return true;
      case "pump":
        b.r *= GADGET.pumpGrowth;
        return true;
      case "rainbow":
        if (b.colour === RAINBOW) return false;
        b.colour = RAINBOW;
        return true;
      default: {
        const to = g.hoop && HOOP_SPECIAL[g.hoop];
        if (!to || b.special !== "normal") return false;
        b.special = to;
        return true;
      }
    }
  }

  moveGadget(id: number, x: number, y: number, exit = false): boolean {
    const g = this.gadgets.find((o) => o.id === id);
    if (!g || g.stowed) return false;
    const a = this.arena;
    // onto the square under the pointer, if nothing else stands there
    const c = clamp(Math.floor(((x - a.x) / a.w) * GRID.cols), 0, GRID.cols - 1);
    const r = clamp(Math.floor(((y - a.y) / a.h) * GRID.rows), 0, GRID.rows - 1);
    if (this.squareTaken(c, r, g, exit)) return false;
    const fx = (c + 0.5) / GRID.cols;
    const fy = (r + 0.5) / GRID.rows;
    if (exit) { g.fx2 = fx; g.fy2 = fy; } else { g.fx = fx; g.fy = fy; }
    return true;
  }

  /** A tap on a gadget: fans and planks turn an eighth, a paint hoop changes colour. */
  tapGadget(id: number): boolean {
    const g = this.gadgets.find((o) => o.id === id);
    if (!g || g.stowed) return false;
    if (g.asleep) {
      g.asleep = false; // woken
      return true;
    }
    if (g.kind === "fan" || g.kind === "dumbfan" || g.kind === "dryer" || g.kind === "wall") {
      g.angle = (g.angle + Math.PI / 4) % (Math.PI * 2);
      return true;
    }
    if (g.hoop === "paint") {
      if (this.colours() < 2) return false; // only clear so far: nothing to change to
      g.colour = (g.colour + 1) % this.colours();
      return true;
    }
    return false;
  }

  gadgetAt(x: number, y: number): { gadget: Gadget; exit: boolean } | undefined {
    for (let i = this.gadgets.length - 1; i >= 0; i--) {
      const g = this.gadgets[i];
      if (g.stowed) continue;
      const p = this.gadgetPos(g);
      if (g.kind === "hoop") {
        if (Math.abs(x - p.x) < 26 && Math.abs(y - p.y) < GADGET.hoopRadius + 14) return { gadget: g, exit: false };
      } else if (Math.hypot(x - p.x, y - p.y) < 44) return { gadget: g, exit: false };
      if (g.kind === "portal") {
        const q = this.gadgetPos(g, true);
        if (Math.hypot(x - q.x, y - q.y) < 44) return { gadget: g, exit: true };
      }
    }
    return undefined;
  }

  /** True if a gadget out in the arena (or a portal's far end) stands on this square, other than the one being moved. */
  squareTaken(c: number, r: number, self?: Gadget, exit = false): boolean {
    const on = (fx: number, fy: number) => Math.floor(fx * GRID.cols) === c && Math.floor(fy * GRID.rows) === r;
    for (const g of this.gadgets) {
      if (g.stowed) continue;
      if (!(g === self && !exit) && on(g.fx, g.fy)) return true;
      if (g.kind === "portal" && !(g === self && exit) && on(g.fx2, g.fy2)) return true;
    }
    return false;
  }

  /** The middle of the free square nearest a spot, as shares of the arena; the spot's own square if the grid is full. */
  private freeSquare(fx: number, fy: number, self?: Gadget, exit = false): { fx: number; fy: number } {
    let best = { fx: (clamp(Math.floor(fx * GRID.cols), 0, GRID.cols - 1) + 0.5) / GRID.cols, fy: (clamp(Math.floor(fy * GRID.rows), 0, GRID.rows - 1) + 0.5) / GRID.rows };
    let bestD = Infinity;
    for (let c = 0; c < GRID.cols; c++) {
      for (let r = 0; r < GRID.rows; r++) {
        if (this.squareTaken(c, r, self, exit)) continue;
        const d = Math.hypot(((c + 0.5) / GRID.cols - fx) * 2, (r + 0.5) / GRID.rows - fy);
        if (d < bestD) {
          bestD = d;
          best = { fx: (c + 0.5) / GRID.cols, fy: (r + 0.5) / GRID.rows };
        }
      }
    }
    return best;
  }

  /** Stand a gadget on free squares of its own, as near as can be to where it is. */
  private settle(g: Gadget): void {
    const p = this.freeSquare(g.fx, g.fy, g);
    g.fx = p.fx;
    g.fy = p.fy;
    if (g.kind === "portal") {
      const q = this.freeSquare(g.fx2, g.fy2, g, true);
      g.fx2 = q.fx;
      g.fy2 = q.fy;
    }
  }

  /** Where a fan is blowing just now: a dumb fan's head swings by itself around where its foot points. */
  fanAim(g: Gadget): number {
    return g.kind === "dumbfan" ? g.angle + Math.sin(this.time * GADGET.dumbSpeed + g.id * 1.9) * GADGET.dumbSwing : g.angle;
  }

  /** Bring a stowed gadget out, or put one away. */
  toggleStow(id: number): boolean {
    const g = this.gadgets.find((o) => o.id === id);
    if (!g) return false;
    if (g.stowed && this.placed() >= this.slots()) return false;
    g.stowed = !g.stowed;
    if (!g.stowed) this.settle(g);
    return true;
  }

  private addGadget(u: Unlock): void {
    const n = this.gadgets.length;
    const g: Gadget = {
      id: this.nextGadgetId++, unlock: u.id, kind: u.gadget!, hoop: u.hoop,
      // spread out so a new one never lands on top of another
      fx: 0.22 + 0.6 * ((n * 0.618) % 1), fy: 0.2 + 0.6 * ((n * 0.381 + 0.3) % 1), fx2: 0.12, fy2: 0.5,
      angle: u.gadget === "fan" || u.gadget === "dumbfan" || u.gadget === "dryer" ? -Math.PI / 2 : u.gadget === "wall" ? Math.PI / 4 : 0,
      colour: this.colours() - 1, charges: 0, stowed: this.placed() >= this.slots(),
    };
    g.charges = this.hoopCharges(g);
    this.gadgets.push(g);
    if (!g.stowed) this.settle(g);
  }

  // ------------------------------------------------------------ pops

  bubbleAt(x: number, y: number, slack = 8): Bubble | undefined {
    let best: Bubble | undefined;
    let bestD = Infinity;
    for (const b of this.bubbles) {
      if (b.life !== "live") continue;
      const d = Math.hypot(b.x - x, b.y - y);
      if (d <= Math.max(b.r + slack, 22) && d < bestD) {
        best = b;
        bestD = d;
      }
    }
    return best;
  }

  /** How far this bubble's wave would reach if popped now. */
  reachOf(b: Pick<Bubble, "r" | "special" | "colour">, frenzy = this.frenzyArmed): number {
    let reach = b.r + WAVE.baseReach * (1 + WAVE.reachPerShockLevel * this.level("shockwave"));
    if (b.special === "bomb") reach *= WAVE.bombReach * (1 + TYPE.bombReach * this.extra("bomb"));
    if (b.colour === RAINBOW) reach *= WAVE.rainbowReach * (1 + TYPE.rainbowReach * this.extra("rainbow"));
    if (frenzy) reach *= REWARD.frenzyReach;
    return reach;
  }

  /** What a long life is worth: the multiplier for a bubble of this age. */
  ripeCap(): number {
    return FLOW.ripeCap + FLOW.ripeCapPerLevel * this.level("patience");
  }

  ripeness(age: number): number {
    const cap = this.ripeCap();
    return Math.min(cap, 1 + FLOW.ripenRate * (1 + FLOW.ripenPerLevel * this.level("ripening")) * (1 + PERK.ripen * this.perk("oldsoap")) * age);
  }

  /** Pop the bubble at a point as a wave would.  The player has no way to do this: it is for tests and recordings. */
  popAt(x: number, y: number): boolean {
    const b = this.bubbleAt(x, y);
    if (!b) return false;
    this.pop(b, "wave");
    return true;
  }

  private schedule(e: Omit<CascadeEvent, "seq">): void {
    const ev: CascadeEvent = { ...e, seq: this.seq++ };
    let lo = 0;
    let hi = this.queue.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.queue[mid].t <= ev.t) lo = mid + 1;
      else hi = mid;
    }
    this.queue.splice(lo, 0, ev);
  }

  private run(e: CascadeEvent): void {
    if (e.kind === "echo") {
      this.wave(e.x, e.y, e.colour, e.reach, true, e.t);
      return;
    }
    const b = this.bubbles.find((o) => o.id === e.id);
    if (b && b.life === "pending") this.pop(b, e.cause);
  }

  /** What a bubble is before it ages: its kind's pay times its colour's.  A colour pays twice the one before;
   *  a rainbow pays like the best colour owned. */
  rank(b: Bubble): number {
    const gems = 1 + UPGRADE.gems * this.level("gems");
    const base = b.special === "gold" ? REWARD.gold * gems * (1 + TYPE.pay * this.extra("gold"))
      : b.special === "bonus" ? REWARD.bonus * gems * (1 + TYPE.pay * this.extra("bonus")) : REWARD.normal;
    const giant = b.jackpot ? JACKPOT.pays + UPGRADE.fatGiant * this.level("fatgiant") : 1;
    return base * (1 + UPGRADE.value * this.level("value")) * colourValue(b.colour === RAINBOW ? this.colours() - 1 : b.colour) * giant * this.starBonus() * (b.luck ?? 1);
  }

  /** Every gnome that can see a bubble claps, and it pays more. */
  private clapped(b: Bubble): number {
    let seen = 0;
    for (const g of this.gadgets) {
      if (g.kind !== "gnome" || g.stowed || g.asleep) continue;
      const p = this.gadgetPos(g);
      if (Math.hypot(b.x - p.x, b.y - p.y) < GADGET.gnomeRadius) seen++;
    }
    return 1 + GADGET.gnomePay * seen;
  }

  /** What the spikes would pay for this bubble right now, before any chain bonus: the number written on it. */
  worth(b: Bubble): number {
    return Math.max(this.rank(b) > 0 ? 1 : 0, Math.round(this.rank(b) * this.ripeness(b.age) * SPIKES[this.spikes].pay * this.clapped(b)));
  }

  private pop(b: Bubble, cause: Cause): void {
    const c = this.combo;
    if (c.timer <= 0) {
      // a new chain; a frenzy that is ready is spent on it
      const frenzy = this.frenzyArmed;
      if (frenzy) {
        this.frenzyArmed = false;
        this.heat = 0;
      }
      c.chain = 0;
      c.points = 0;
      c.multiplier = 1;
      c.frenzy = frenzy;
    }
    c.timer = FLOW.comboWindow + FLOW.comboWindowPerLevel * this.level("combo");
    b.life = "popped";
    const index = c.chain++;
    const mult = Math.min(REWARD.comboCap * (this.tier >= LATE.forge ? LATE.comboCap : 1), 1 + Math.floor(index / REWARD.comboEvery));
    const ripe = this.ripeness(b.age);
    let points = this.rank(b) * mult * ripe * this.clapped(b);
    if (cause === "wall") points *= SPIKES[this.spikes].pay;
    if (c.frenzy) points *= this.frenzyPay();
    // a mystery bubble: many times over, or nothing at all
    let fizzled = false;
    if (b.mystery) {
      fizzled = this.rng.next() < 0.5;
      points *= fizzled ? 0 : RISK.mysteryPays;
    }
    points = Math.max(this.rank(b) > 0 && !fizzled ? 1 : 0, Math.round(points));
    if (b.mystery) this.fx.push({ kind: "mystery", x: b.x, y: b.y, won: !fizzled, points });
    if (this.dare?.on) this.dare.pops--;
    c.points += points;
    c.multiplier = Math.max(c.multiplier, mult);
    this.drop(b.x, b.y, points);
    this.stats.lifetimePoints += points;
    this.stats.runPoints += points;
    this.stats.lifetimePops++;
    if (b.jackpot) {
      this.stats.jackpots++;
      this.fx.push({ kind: "jackpot", x: b.x, y: b.y, points, born: false });
    }
    this.stats.bestBubble = Math.max(this.stats.bestBubble, points);
    this.stats.bestChain = Math.max(this.stats.bestChain, c.chain);
    if (!c.frenzy && !this.frenzyArmed) {
      this.heat = Math.min(REWARD.heatFull, this.heat + REWARD.heatPerPop * (1 + UPGRADE.heat * this.level("heat")) * (this.tier >= LATE.infinity ? LATE.heat : 1));
      if (this.heat >= REWARD.heatFull) {
        this.frenzyArmed = true;
        this.fx.push({ kind: "frenzyReady" });
      }
    }
    this.fx.push({ kind: "pop", x: b.x, y: b.y, r: b.r, colour: b.colour, special: b.special, chain: c.chain, cause, points, ripe });
    if (MILESTONES.includes(c.chain)) this.fx.push({ kind: "milestone", chain: c.chain });

    const reach = this.reachOf(b, c.frenzy);
    if (fizzled) {
      // it takes its neighbours with it, for nothing
      for (const t of this.bubbles) {
        if (t.life === "live" && Math.hypot(t.x - b.x, t.y - b.y) - t.r <= reach) this.dud(t, "mystery");
      }
      return;
    }
    this.wave(b.x, b.y, b.colour, reach, false, this.time);
    const echo = WAVE.echoReach[this.level("echo")];
    if (echo > 0) {
      this.schedule({ t: this.time + WAVE.echoDelay, kind: "echo", id: b.id, x: b.x, y: b.y, colour: b.colour, reach: reach * echo, cause: "wave" });
    }
    if (b.special === "lightning") this.arc(b);
    if (b.special === "heart") {
      for (const t of this.bubbles) {
        if (t.life !== "popped" && Math.hypot(t.x - b.x, t.y - b.y) - t.r * WAVE.targetSlack <= reach) t.age += POWER.heartSeconds + TYPE.heartSeconds * this.extra("heart");
      }
    }
    if (b.special === "twin") {
      // two plain bubbles: they cannot split again, so this always ends
      for (const side of [-1, 1]) {
        const k = this.make(b.r * POWER.twinSize, b.colour);
        k.x = b.x;
        k.y = b.y + side * b.r * 0.5;
        k.prevX = k.x;
        k.vx = b.vx;
        k.vy = b.vy + side * 120;
        k.age = b.age * Math.min(1, 0.5 + TYPE.twinAge * this.extra("twin"));
        k.emerge = 0.4;
        k.hoopMask = b.hoopMask;
        k.portals = b.portals;
        k.spin = b.spin;
        this.born.push(k);
      }
    }
  }

  /**
   * A shockwave.  The strict rule: an ordinary colour pops only its own
   * colour; only a rainbow source pops everything; nothing ordinary pops a
   * rainbow.
   */
  private wave(x: number, y: number, colour: number, reach: number, echo: boolean, now: number): void {
    this.fx.push({ kind: "wave", x, y, reach, colour, echo });
    for (const t of this.bubbles) {
      if (t.life !== "live") continue;
      if (colour !== RAINBOW && t.colour !== colour) continue;
      const d = Math.hypot(t.x - x, t.y - y);
      if (d - t.r * WAVE.targetSlack > reach) continue;
      t.life = "pending";
      this.schedule({ t: now + d / WAVE.speed, kind: "pop", id: t.id, x: 0, y: 0, colour: 0, reach: 0, cause: "wave" });
    }
  }

  /** Lightning: not a shockwave.  It jumps to the nearest bubbles of any colour. */
  private arc(b: Bubble): void {
    const near = this.bubbles
      .filter((t) => t.life === "live")
      .map((t) => ({ t, d: Math.hypot(t.x - b.x, t.y - b.y) }))
      .filter((o) => o.d <= WAVE.lightningRange)
      .sort((p, q) => p.d - q.d || p.t.id - q.t.id)
      .slice(0, WAVE.lightningJumps + this.extra("lightning"));
    near.forEach(({ t }, i) => {
      t.life = "pending";
      const delay = WAVE.lightningDelay * (i + 1);
      this.schedule({ t: this.time + delay, kind: "pop", id: t.id, x: 0, y: 0, colour: 0, reach: 0, cause: "bolt" });
      this.fx.push({ kind: "bolt", x1: b.x, y1: b.y, x2: t.x, y2: t.y, delay });
    });
  }

  private endCombo(): void {
    const c = this.combo;
    c.timer = 0;
    // a long chain pays on top, in one big coin dropped where it ended
    let bonus = 0;
    if (c.chain >= CHAIN_BONUS.from) {
      bonus = Math.round(c.points * Math.min(CHAIN_BONUS.cap, c.chain * CHAIN_BONUS.perPop) * (1 + UPGRADE.finale * this.level("finale")));
      if (bonus > 0) {
        const a = this.arena;
        const x = a.x + a.w * 0.62, y = a.y + a.h * 0.35;
        this.drop(x, y, bonus);
        this.stats.lifetimePoints += bonus;
        this.stats.runPoints += bonus;
        this.fx.push({ kind: "bonus", x, y, points: bonus, chain: c.chain });
        if (this.menacing()) this.flipOffer = { stake: bonus, flips: 0, left: RISK.flipSeconds };
      }
    }
    const result: CascadeResult = { chain: c.chain, points: c.points, multiplier: c.multiplier, frenzy: c.frenzy, bonus };
    this.fx.push({ kind: "cascadeEnd", result });
    c.chain = 0; // ended once: the next pop starts a new one
  }

  pendingEvents(): number {
    return this.queue.length;
  }

  // ------------------------------------------------------------ the shop

  cost(u: Unlock): number {
    const scale = u.scale ?? (u.group === "hoops" ? PRICE.hoopScale : PRICE.levelScale);
    return Math.round(u.cost * Math.pow(scale, this.level(u.id)));
  }

  /** Shown in the shop once the machine is big enough. */
  available(u: Unlock): boolean {
    return this.tier >= u.tier && (!u.needs || this.level(u.needs) > 0);
  }

  buy(id: string): boolean {
    const u = UNLOCKS.find((o) => o.id === id);
    if (!u || !this.available(u) || this.level(id) >= u.max) return false;
    const cost = this.cost(u);
    if (this.wallet < cost) return false;
    this.wallet -= cost;
    this.unlocks[id] = this.level(id) + 1;
    if (u.gadget) {
      // a hoop's levels are charges; any other gadget's are more of it
      const own = u.hoop ? this.gadgets.find((g) => g.unlock === id) : undefined;
      if (own) own.charges = this.hoopCharges(own);
      else this.addGadget(u);
    }
    return true;
  }

  nextTierCost(): number | null {
    return this.tier + 1 < TIERS.length ? TIERS[this.tier + 1].cost : null;
  }

  buyTier(): boolean {
    const cost = this.nextTierCost();
    if (cost === null || this.wallet < cost) return false;
    this.wallet -= cost;
    this.tier++;
    return true;
  }

  /** How many of the 50 unlockables are owned. */
  /** What the next set of spikes costs; null at the top or while the machine is too small for it. */
  nextSpikeCost(): number | null {
    const next = SPIKES[this.spikes + 1];
    return next && next.tier <= this.tier ? next.cost : null;
  }

  buySpikes(): boolean {
    const cost = this.nextSpikeCost();
    if (cost === null || this.wallet < cost) return false;
    this.wallet -= cost;
    this.spikes++;
    return true;
  }

  /** Everything that can be bought, with what it costs: for the shop's badges and the next-goal bar. */
  offers(): Array<{ tab: "machine" | "types" | "gadgets" | "hoops" | "boosts"; name: string; cost: number }> {
    const out: ReturnType<Game["offers"]> = [];
    const tier = this.nextTierCost();
    if (tier !== null) out.push({ tab: "machine", name: TIERS[this.tier + 1].name, cost: tier });
    const spike = this.nextSpikeCost();
    if (spike !== null) out.push({ tab: "machine", name: SPIKES[this.spikes + 1].name, cost: spike });
    for (const u of UNLOCKS) {
      if (this.available(u) && this.level(u.id) < u.max) out.push({ tab: u.group, name: u.name, cost: this.cost(u) });
    }
    return out;
  }

  // ------------------------------------------------------------ soap stars

  /** What every bubble's pay is multiplied by, for the stars owned. */
  starBonus(): number {
    return 1 + (STARS.bonus + PERK.shine * this.perk("shine")) * this.stars;
  }

  /** Stars this run has earned so far: more than are owned only once the run has outdone the last. */
  starsWaiting(): number {
    if (this.tier < STARS.tier) return 0;
    return Math.max(0, Math.floor(Math.cbrt(this.stats.runPoints / STARS.per)));
  }

  /** Start over: points, machine, spikes and every unlock go; the stars earned stay for good. */
  rebirth(): boolean {
    const gain = this.starsWaiting();
    if (gain <= 0) return false;
    this.stars += gain;
    this.stats.rebirths++;
    this.stats.runPoints = 0;
    this.wallet = 0;
    this.tier = 0;
    this.spikes = 0;
    this.unlocks = {};
    this.gadgets = [];
    this.bubbles = [];
    this.coins = [];
    this.queue = [];
    this.heat = 0;
    this.frenzyArmed = false;
    this.combo.timer = 0;
    this.combo.chain = 0;
    this.producing = false;
    this.toEmit = 0;
    this.grudge = 0;
    this.tantrum = null;
    this.dare = null;
    this.dareTimer = 0;
    this.wheelLeft = 0;
    this.flipOffer = null;
    this.runTime = 0;
    this.startRun();
    return true;
  }

  // ------------------------------------------------------------ out to get you

  /** True once the sun has taken an interest: from the first machine on. */
  menacing(): boolean {
    return this.risk && this.tier >= RISK.fromTier;
  }

  /** A bubble that bursts and pays nothing: no coin, no chain. */
  private dud(b: Bubble, why: "overripe" | "burn" | "mystery"): void {
    if (b.life !== "live") return;
    b.life = "popped";
    this.fx.push({ kind: "dud", x: b.x, y: b.y, r: b.r, colour: b.colour, why });
  }

  /** The tantrums the sun knows at this machine. */
  tantrums(): Tantrum[] {
    const out: Tantrum[] = ["gust"];
    if (this.tier >= RISK.burnTier) out.push("burn");
    if (this.tier >= RISK.crowTier) out.push("crow");
    if (this.tier >= RISK.napTier) out.push("nap");
    return out;
  }

  private nap(): boolean {
    const awake = this.gadgets.filter((g) => !g.stowed && !g.asleep);
    if (!awake.length) return false;
    awake[this.rng.int(awake.length)].asleep = true;
    return true;
  }

  private menace(h: number): void {
    if (!this.menacing()) return;
    this.runTime += h;
    if (this.wheelLeft > 0) this.wheelLeft = Math.max(0, this.wheelLeft - h);
    if (this.flipOffer && (this.flipOffer.left -= h) <= 0) this.flipOffer = null;
    if (this.bet) {
      if (this.tier >= this.bet.tier) {
        this.stars += this.bet.stars * 2;
        this.fx.push({ kind: "bet", won: true, stars: this.bet.stars * 2 });
        this.bet = null;
      } else if (this.runTime > this.bet.by) {
        this.fx.push({ kind: "bet", won: false, stars: this.bet.stars });
        this.bet = null;
      }
    }
    // the dare
    if (this.dare) {
      this.dare.left -= h;
      if (this.dare.on && this.dare.pops <= 0) {
        const won = this.dare.stake * RISK.darePays;
        this.wallet += won;
        this.fx.push({ kind: "dare", phase: "won", points: won });
        this.dare = null;
      } else if (this.dare.left <= 0) {
        if (this.dare.on) this.fx.push({ kind: "dare", phase: "lost", points: this.dare.stake });
        else this.answerDare(false);
        this.dare = null;
      }
    } else if (!this.tantrum && (this.dareTimer += h) >= RISK.dareEvery && this.wallet >= 10) {
      this.dareTimer = 0;
      this.dare = { on: false, left: RISK.dareAnswer, pops: RISK.darePops, stake: Math.floor(this.wallet * RISK.dareStake) };
      this.fx.push({ kind: "dare", phase: "offered", points: this.dare.stake });
    }
    // the grudge and its tantrums
    const t = this.tantrum;
    if (!t) {
      if (this.liveCount() > 0) this.grudge = Math.min(1, this.grudge + h / RISK.grudgeSeconds);
      if (this.grudge >= 1) {
        const all = this.tantrums();
        const what = all[this.rng.int(all.length)];
        // a gust blows any way but the way the breeze already goes
        const a = this.rng.range(Math.PI * 0.6, Math.PI * 1.6);
        this.tantrum = { what, warn: RISK.warn, left: what === "gust" ? RISK.gustSeconds : 1, ax: Math.cos(a) * RISK.gustForce, ay: Math.sin(a) * RISK.gustForce };
        this.grudge = 0;
        this.fx.push({ kind: "tantrum", what, phase: "warn" });
      }
      return;
    }
    if (t.warn > 0) {
      if ((t.warn -= h) > 0) return;
      let eaten = 0;
      if (t.what === "burn") {
        const shade = this.gadgets.filter((g) => g.kind === "umbrella" && !g.stowed && !g.asleep).map((g) => this.gadgetPos(g));
        const live = this.bubbles.filter((b) => b.life === "live").sort((p, q) => q.age - p.age);
        for (const b of live.slice(0, Math.ceil(live.length * RISK.burnShare))) {
          if (!shade.some((p) => Math.hypot(b.x - p.x, b.y - p.y) < RISK.umbrellaRadius)) this.dud(b, "burn");
        }
      } else if (t.what === "crow") {
        const scared = this.gadgets.some((g) => g.kind === "scarecrow" && !g.stowed && !g.asleep);
        const lying = this.coins.filter((c) => c.rest);
        const take = Math.floor(lying.length * RISK.crowShare * (scared ? 0.5 : 1));
        for (let i = 0; i < take; i++) {
          const c = lying.splice(this.rng.int(lying.length), 1)[0];
          eaten += c.value;
          this.coins.splice(this.coins.indexOf(c), 1);
        }
      } else if (t.what === "nap") this.nap();
      this.fx.push({ kind: "tantrum", what: t.what, phase: "start", eaten });
      return;
    }
    if ((t.left -= h) <= 0) {
      this.fx.push({ kind: "tantrum", what: t.what, phase: "end" });
      this.tantrum = null;
      this.wheelLeft = RISK.wheelSeconds;
    }
  }

  /** Take the sun's dare, or turn it down (which annoys it). */
  answerDare(yes: boolean): boolean {
    const d = this.dare;
    if (!d || d.on) return false;
    if (!yes || d.stake < 1 || this.wallet < d.stake) {
      this.grudge = Math.min(1, this.grudge + RISK.dareRefuse);
      this.fx.push({ kind: "dare", phase: "refused", points: 0 });
      this.dare = null;
      return !yes;
    }
    this.wallet -= d.stake;
    d.on = true;
    d.left = RISK.dareSeconds;
    this.fx.push({ kind: "dare", phase: "on", points: d.stake });
    return true;
  }

  /** What a spin of the wheel would stake right now. */
  wheelStake(): number {
    return Math.floor(this.wallet * RISK.wheelStake);
  }

  /** Spin the sun's wheel while it is on offer.  Returns the slice it stopped on. */
  spin(): { slice: number; stake: number; won: number } | null {
    const stake = this.wheelStake();
    if (this.wheelLeft <= 0 || stake < 1) return null;
    this.wheelLeft = 0;
    this.wallet -= stake;
    let roll = this.rng.next() * WHEEL.reduce((n, w) => n + w.weight, 0);
    let slice = 0;
    while (roll >= WHEEL[slice].weight) roll -= WHEEL[slice++].weight;
    const w = WHEEL[slice];
    const won = Math.round(stake * w.pay);
    this.wallet += won;
    if (w.id === "star") this.stars++;
    if (w.id === "nap") this.nap();
    this.grudge *= 1 - RISK.wheelCalm;
    this.fx.push({ kind: "wheel", slice, stake, won });
    return { slice, stake, won };
  }

  /** Double or nothing on a chain's bonus.  The stake is points in hand, so it cannot be more than you have. */
  flip(): boolean | null {
    const f = this.flipOffer;
    if (!f) return null;
    const stake = Math.min(f.stake, this.wallet);
    if (stake < 1) return null;
    const won = this.rng.next() < 0.5;
    this.wallet += won ? stake : -stake;
    this.fx.push({ kind: "flip", won, stake });
    if (won && f.flips + 1 < RISK.flipMax) this.flipOffer = { stake: stake * 2, flips: f.flips + 1, left: RISK.flipSeconds };
    else this.flipOffer = null;
    return won;
  }

  /** The stars a bet on the next run would stake. */
  betStake(): number {
    return Math.min(RISK.betMax, Math.floor((this.stars + this.starsWaiting()) * RISK.betShare));
  }

  /** Start over and bet stars on reaching a machine in time. */
  rebirthWithBet(): boolean {
    const stake = this.betStake();
    if (stake < 1 || !this.rebirth()) return false;
    this.stars -= stake;
    this.bet = { stars: stake, tier: Math.max(RISK.betTier, this.tier + 1), by: RISK.betMinutes * 60 };
    return true;
  }

  /** What the star perks give a run at its start. */
  private startRun(): void {
    this.tier = Math.max(this.tier, this.perk("headstart"));
    for (let c = 1; c <= this.perk("colours"); c++) this.unlocks[`colour-${c}`] = 1;
    this.wallet = Math.max(this.wallet, PERK.pocket[this.perk("pocket")]);
  }

  /** How far along an achievement is. */
  progress(a: Achievement): number {
    const s = this.stats;
    switch (a.stat) {
      case "pops": return s.lifetimePops;
      case "chain": return s.bestChain;
      case "bubble": return s.bestBubble;
      case "points": return s.lifetimePoints;
      case "tier": return this.tier;
      case "jackpots": return s.jackpots;
      case "rebirths": return s.rebirths;
      case "unlocks": return this.collected();
      case "spikes": return this.spikes;
      case "colours": return this.colours();
    }
  }

  /** Pay out every achievement that has just been done. */
  private checkFeats(): void {
    for (const a of ACHIEVEMENTS) {
      if (this.achieved.has(a.id) || this.progress(a) < a.goal) continue;
      this.achieved.add(a.id);
      this.stars += a.stars;
      this.fx.push({ kind: "achieved", name: a.name, stars: a.stars });
    }
  }

  perk(id: string): number {
    return this.perks[id] ?? 0;
  }

  /** Stars the next level of a perk costs; null at its top. */
  perkCost(id: string): number | null {
    const p = PERKS.find((o) => o.id === id);
    return p && this.perk(id) < p.costs.length ? p.costs[this.perk(id)] : null;
  }

  /** Spend stars on a perk.  A star spent stops adding to pay. */
  buyPerk(id: string): boolean {
    const cost = this.perkCost(id);
    if (cost === null || this.stars < cost) return false;
    this.stars -= cost;
    this.perks[id] = this.perk(id) + 1;
    return true;
  }

  /** The shop helper: every so often it buys the cheapest boost that can be afforded. */
  private help(h: number): void {
    const wait = PERK.helper[this.perk("helper")];
    if (!wait || (this.helperTimer += h) < wait) return;
    this.helperTimer = 0;
    let best: Unlock | undefined;
    for (const u of UNLOCKS) {
      if (u.group !== "boosts" || !this.available(u) || this.level(u.id) >= u.max) continue;
      if (!best || this.cost(u) < this.cost(best)) best = u;
    }
    if (best && this.cost(best) <= this.wallet && this.buy(best.id)) this.fx.push({ kind: "helped", name: best.name });
  }

  collected(): number {
    return this.tier + this.spikes + UNLOCKS.filter((u) => this.level(u.id) > 0).length;
  }

  // ------------------------------------------------------------ coins

  private floor(): number {
    return this.arena.y + this.arena.h - 13;
  }

  private drop(x: number, y: number, value: number): void {
    if (value <= 0) return;
    const a = this.arena;
    this.coins.push({
      x: clamp(x, a.x + 14, a.x + a.w - 14), y: Math.min(y, this.floor()), vx: this.rng.range(-320, 30), vy: this.rng.range(-320, -80),
      value, rest: false, phase: this.rng.range(0, 6.28),
    });
  }

  private fall(h: number): void {
    const a = this.arena;
    const floor = this.floor();
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      if (c.rest) {
        // the coin magnet takes a coin that has lain long enough
        const wait = COIN.vacuumWait[this.level("vacuum")];
        if (wait > 0 && (c.lain = (c.lain ?? 0) + h) >= wait) {
          this.wallet += c.value;
          this.fx.push({ kind: "coin", x: c.x, y: c.y, value: c.value });
          this.coins.splice(i, 1);
        }
        continue;
      }
      c.vy += COIN.gravity * h;
      c.x = clamp(c.x + c.vx * h, a.x + 14, a.x + a.w - 14);
      c.y += c.vy * h;
      if (c.y < floor) continue;
      c.y = floor;
      if (c.vy > 160) {
        c.vy *= -COIN.bounce;
        c.vx *= 0.6;
        continue;
      }
      c.rest = true;
      c.vx = c.vy = 0;
      if (this.coins.length > COIN.max) {
        // a crowded floor: this coin joins the nearest one lying there
        let near: Coin | undefined;
        for (const o of this.coins) if (o !== c && o.rest && (!near || Math.abs(o.x - c.x) < Math.abs(near.x - c.x))) near = o;
        if (near) {
          near.value += c.value;
          this.coins.splice(i, 1);
        }
      }
    }
  }

  /** Points lying about, not yet picked up. */
  loose(): number {
    let sum = 0;
    for (const c of this.coins) sum += c.value;
    return sum;
  }

  /** Pick up every coin within reach of a point.  Returns what they were worth. */
  collectAt(x: number, y: number, reach: number = COIN.reach): number {
    let got = 0;
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      if (Math.hypot(c.x - x, c.y - y) > reach) continue;
      got += c.value;
      this.fx.push({ kind: "coin", x: c.x, y: c.y, value: c.value });
      this.coins.splice(i, 1);
    }
    this.wallet += got;
    return got;
  }

  /** Pick up everything on the floor (the keyboard's way). */
  collectAll(): number {
    let got = 0;
    for (const c of this.coins) {
      if (!c.rest) continue;
      got += c.value;
      this.fx.push({ kind: "coin", x: c.x, y: c.y, value: c.value });
    }
    this.coins = this.coins.filter((c) => !c.rest);
    this.wallet += got;
    return got;
  }

  // ------------------------------------------------------------ saving

  save(extra: Pick<SaveData, "settings" | "tutorialDone">): SaveData {
    return {
      v: 2, wallet: this.wallet, loose: this.loose(), tier: this.tier, spikes: this.spikes, unlocks: { ...this.unlocks },
      gadgets: this.gadgets.map(({ unlock, fx, fy, fx2, fy2, angle, colour, stowed }) => ({ unlock, fx, fy, fx2, fy2, angle, colour, stowed })),
      pressure: this.pressure, heat: this.heat, frenzyArmed: this.frenzyArmed, stats: { ...this.stats }, stars: this.stars, perks: { ...this.perks }, achieved: [...this.achieved],
      bet: this.bet ? { ...this.bet } : null, runTime: this.runTime, ...extra,
    };
  }

  /** Restore progress.  The arena starts empty: bubbles are blown afresh. */
  load(d: SaveData): void {
    this.wallet = d.wallet;
    // what was left on the floor is there again, in a few coins
    this.coins = [];
    const piles = d.loose > 0 ? Math.min(6, d.loose) : 0;
    for (let i = 0; i < piles; i++) {
      const value = Math.floor(d.loose / piles) + (i === 0 ? d.loose % piles : 0);
      this.coins.push({ x: this.arena.x + this.arena.w * (0.2 + (0.6 * (i + 0.5)) / piles), y: this.floor(), vx: 0, vy: 0, value, rest: true, phase: i });
    }
    this.tier = clamp(d.tier, 0, TIERS.length - 1);
    this.spikes = clamp(d.spikes, 0, SPIKES.length - 1);
    this.unlocks = {};
    for (const u of UNLOCKS) {
      const l = clamp(Math.floor(d.unlocks[u.id] ?? 0), 0, u.max);
      if (l > 0) this.unlocks[u.id] = l;
    }
    this.pressure = PRESSURE.default; // there is no pressure control any more: old saves fall back to the middle
    this.heat = clamp(d.heat, 0, REWARD.heatFull);
    this.frenzyArmed = d.frenzyArmed;
    this.stats = { ...d.stats };
    this.stars = d.stars ?? 0;
    this.perks = { ...(d.perks ?? {}) };
    this.achieved = new Set(d.achieved ?? []);
    this.bet = d.bet ? { ...d.bet } : null;
    this.runTime = d.runTime ?? 0;
    this.gadgets = [];
    this.nextGadgetId = 0;
    for (const u of UNLOCKS) {
      if (!u.gadget || !this.level(u.id)) continue;
      const saved = d.gadgets.filter((o) => o.unlock === u.id);
      for (let k = 0; k < (u.hoop ? 1 : this.level(u.id)); k++) {
        this.addGadget(u);
        const g = this.gadgets[this.gadgets.length - 1];
        const s = saved[k];
        if (s) {
          Object.assign(g, { fx: s.fx, fy: s.fy, fx2: s.fx2, fy2: s.fy2, angle: s.angle, colour: s.colour });
          g.stowed = s.stowed || this.placed() > this.slots();
          if (!g.stowed) this.settle(g);
        }
      }
    }
  }
}
