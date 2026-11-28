import {
  BUBBLE, HOOP, HOOPS, MAGNET, PHYSICS, PRESSURE, PRICE, PRODUCTION, RAINBOW, REWARD, TANK_PER_LEVEL, TIERS,
  UPGRADES, WAVE, type HoopDefinition, type HoopType, type UpgradeId,
} from "../config/balance";
import { Rng } from "./rng";
import type {
  Arena, Bubble, CascadeEvent, CascadeResult, Fx, Hoop, Nozzle, Phase, SaveData, Special, Stats,
} from "./types";

export const MILESTONES = [5, 10, 20, 35, 50, 75, 100];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * The whole game without a screen: state machine, physics, production,
 * cascades, hoops and the shop.  The renderer and the audio read `bubbles`,
 * `hoops` and drain `fx`; nothing in here touches the DOM.
 */
export class Game {
  phase: Phase = "AIMING";
  bubbles: Bubble[] = [];
  hoops: Hoop[] = [];
  wallet = 0;
  tier = 0;
  levels: Record<UpgradeId, number> = {
    shockwave: 0, lightning: 0, bombs: 0, bonus: 0, precision: 0, echo: 0, magnetism: 0, tank: 0,
  };
  pressure = PRESSURE.default;
  heat = 0;
  frenzyArmed = false;
  stats: Stats = { lifetimePops: 0, lifetimePoints: 0, bestChain: 0 };
  arena: Arena = { x: 0, y: 0, w: 1300, h: 680 };
  nozzles: Nozzle[] = [{ x: 0, y: 340, dx: 1, dy: 0 }];
  time = 0;
  fx: Fx[] = [];
  /** The cascade being resolved, or the last one. */
  cascade = { id: 0, chain: 0, points: 0, multiplier: 1, frenzy: false };

  private rng: Rng;
  private queue: CascadeEvent[] = [];
  private seq = 0;
  private nextId = 1;
  private nextHoopId = 0;
  private acc = 0;
  private toEmit = 0;
  private emitTimer = 0;
  private emitInterval = 0;
  private emitRadius = 0;
  private emitNozzle = 0;
  private settle = 0;
  private runs: Array<{ colour: number; left: number; speed: number; side: number }> = [];

  constructor(seed = 1) {
    this.rng = new Rng(seed);
  }

  // ------------------------------------------------------------ machine

  capacity(): number {
    return Math.round(TIERS[this.tier].capacity * (1 + this.levels.tank * TANK_PER_LEVEL));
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
      b.x = clamp(b.x, arena.x + b.r, arena.x + arena.w - b.r);
      b.y = clamp(b.y, arena.y + b.r, arena.y + arena.h - b.r);
      b.prevY = b.y;
    }
  }

  /** Blow a batch.  Only while aiming; never past capacity. */
  blow(): boolean {
    if (this.phase !== "AIMING") return false;
    const plan = this.batchPlan();
    if (plan.count <= 0) return false;
    this.phase = "PRODUCING";
    this.toEmit = plan.count;
    this.emitRadius = plan.radius;
    this.emitInterval = Math.min(PRODUCTION.perBubble, PRODUCTION.maxSeconds / plan.count);
    this.emitTimer = 0.25;
    this.settle = 0.5;
    for (const h of this.hoops) h.charges = this.hoopCharges(h);
    return true;
  }

  private rollBubble(r: number): Bubble {
    const rng = this.rng;
    let colour = rng.int(5);
    let special: Special = "normal";
    if (rng.next() < BUBBLE.rainbowChance) colour = RAINBOW;
    const roll = rng.next();
    let edge = BUBBLE.goldChance;
    if (roll < edge) special = "gold";
    else if (roll < (edge += BUBBLE.lightningChancePerLevel * this.levels.lightning)) special = "lightning";
    else if (roll < (edge += BUBBLE.bombChancePerLevel * this.levels.bombs)) special = "bomb";
    else if (roll < (edge += BUBBLE.bonusChancePerLevel * this.levels.bonus)) special = "bonus";
    return {
      id: this.nextId++, x: 0, y: 0, vx: 0, vy: 0, r, colour, special, life: "live",
      phase: rng.range(0, Math.PI * 2), emerge: 1, hoopMask: 0, prevY: 0,
    };
  }

  /**
   * Put bubbles straight into the arena: the first six, and after a reload.
   * They land in small groups of one colour, so there is a chain to find.
   */
  seed(count: number, plain = false): void {
    const a = this.arena;
    const r = this.bubbleRadius();
    let gx = 0;
    let gy = 0;
    let colour = 0;
    let left = 0;
    for (let i = 0; i < count && this.liveCount() < this.capacity(); i++) {
      const b = this.rollBubble(r);
      if (plain) b.special = "normal";
      if (left <= 0) {
        left = plain ? 3 : PRODUCTION.runMin + this.rng.int(PRODUCTION.runMax - PRODUCTION.runMin + 1);
        colour = plain ? (colour + 1 + this.rng.int(2)) % 5 : this.rng.int(5);
        gx = this.rng.range(a.x + a.w * 0.15, a.x + a.w * 0.85);
        gy = this.rng.range(a.y + a.h * 0.2, a.y + a.h * 0.8);
      }
      left--;
      if (plain || b.colour !== RAINBOW) b.colour = colour;
      for (let tries = 0; tries < 40; tries++) {
        const ang = this.rng.range(0, Math.PI * 2);
        const d = r * this.rng.range(1.2, 2.4 + tries * 0.1);
        b.x = clamp(gx + Math.cos(ang) * d, a.x + r, a.x + a.w - r);
        b.y = clamp(gy + Math.sin(ang) * d, a.y + r, a.y + a.h - r);
        if (!this.bubbles.some((o) => Math.hypot(o.x - b.x, o.y - b.y) < o.r + b.r)) break;
      }
      b.prevY = b.y;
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
        colour: this.rng.int(5), left: PRODUCTION.runMin + this.rng.int(PRODUCTION.runMax - PRODUCTION.runMin + 1),
        speed: this.rng.range(0.45, 1.9), side: this.rng.range(-0.55, 0.55),
      };
    }
    run.left--;
    const b = this.rollBubble(this.emitRadius);
    if (b.colour !== RAINBOW) b.colour = run.colour;
    const speed = PRODUCTION.launchSpeed * run.speed * this.rng.range(0.8, 1.2);
    const side = run.side + this.rng.range(-0.18, 0.18);
    b.x = n.x + n.dx * b.r * 0.3;
    b.y = n.y + n.dy * b.r * 0.3;
    b.vx = (n.dx - n.dy * side) * speed;
    b.vy = (n.dy + n.dx * side) * speed;
    b.emerge = 0;
    b.prevY = b.y;
    this.bubbles.push(b);
    this.fx.push({ kind: "spawn", nozzle: idx, x: b.x, y: b.y, r: b.r });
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
    if (this.phase === "PRODUCING") {
      this.emitTimer -= h;
      while (this.toEmit > 0 && this.emitTimer <= 0) {
        this.emitOne();
        this.toEmit--;
        this.emitTimer += this.emitInterval;
      }
      if (this.toEmit === 0 && (this.settle -= h) <= 0) this.phase = "AIMING";
    }
    this.physics(h);
    this.crossHoops();
    if (this.phase === "RESOLVING") {
      while (this.queue.length && this.queue[0].t <= this.time) this.run(this.queue.shift()!);
      if (this.queue.length === 0) this.endCascade();
    }
    if (this.bubbles.some((b) => b.life === "popped")) this.bubbles = this.bubbles.filter((b) => b.life !== "popped");
  }

  private physics(h: number): void {
    const a = this.arena;
    const bs = this.bubbles;
    const n = bs.length;
    let maxR = 1;
    for (const b of bs) if (b.r > maxR) maxR = b.r;
    const magnet = this.levels.magnetism;
    const cell = Math.max(maxR * 2, magnet ? MAGNET.range : 0, 24);
    const cols = Math.max(1, Math.ceil(a.w / cell));
    const grid = new Map<number, number[]>();
    for (let i = 0; i < n; i++) {
      const b = bs[i];
      const key = Math.floor((b.x - a.x) / cell) + cols * Math.floor((b.y - a.y) / cell);
      const list = grid.get(key);
      if (list) list.push(i);
      else grid.set(key, [i]);
    }
    for (let i = 0; i < n; i++) {
      const b = bs[i];
      const cx = Math.floor((b.x - a.x) / cell);
      const cy = Math.floor((b.y - a.y) / cell);
      for (let gy = cy - 1; gy <= cy + 1; gy++) {
        for (let gx = cx - 1; gx <= cx + 1; gx++) {
          const list = grid.get(gx + cols * gy);
          if (!list) continue;
          for (const j of list) {
            if (j <= i) continue;
            const o = bs[j];
            const dx = o.x - b.x;
            const dy = o.y - b.y;
            const d = Math.hypot(dx, dy) || 0.001;
            const min = b.r * Math.max(0.3, b.emerge) + o.r * Math.max(0.3, o.emerge);
            if (d < min) {
              // soft, elastic separation
              const f = ((min - d) / min) * PHYSICS.push * 60 * h;
              const ux = dx / d;
              const uy = dy / d;
              b.vx -= ux * f * 4;
              b.vy -= uy * f * 4;
              o.vx += ux * f * 4;
              o.vy += uy * f * 4;
              const fix = (min - d) * 0.3;
              b.x -= ux * fix;
              b.y -= uy * fix;
              o.x += ux * fix;
              o.y += uy * fix;
            } else if (magnet && b.colour === o.colour && d < MAGNET.range) {
              const f = MAGNET.force * magnet * h * (1 - d / MAGNET.range);
              b.vx += (dx / d) * f;
              b.vy += (dy / d) * f;
              o.vx -= (dx / d) * f;
              o.vy -= (dy / d) * f;
            }
          }
        }
      }
    }
    const drag = Math.exp(-PHYSICS.drag * h);
    for (const b of bs) {
      b.prevY = b.y;
      if (b.emerge < 1) b.emerge = Math.min(1, b.emerge + h * 3.2);
      // a slow wander so the arena keeps breathing without becoming untargetable
      const w = this.time * 0.45 + b.phase;
      b.vx += Math.cos(w * 1.3 + b.phase * 3) * PHYSICS.wander * h;
      b.vy += Math.sin(w) * PHYSICS.wander * h;
      b.vx *= drag;
      b.vy *= drag;
      b.x += b.vx * h;
      b.y += b.vy * h;
      const left = a.x + b.r;
      const right = a.x + a.w - b.r;
      const top = a.y + b.r;
      const bottom = a.y + a.h - b.r;
      if (b.emerge < 1) {
        // a bubble still leaving its nozzle may start outside the arena: it is pulled in, not teleported
        if (b.x < left) b.vx += (left - b.x) * PHYSICS.wallPush * h;
        if (b.x > right) b.vx -= (b.x - right) * PHYSICS.wallPush * h;
        if (b.y < top) b.vy += (top - b.y) * PHYSICS.wallPush * h;
        if (b.y > bottom) b.vy -= (b.y - bottom) * PHYSICS.wallPush * h;
      } else {
        if (b.x < left) { b.x += (left - b.x) * 0.3; b.vx = Math.abs(b.vx) * 0.5; }
        if (b.x > right) { b.x += (right - b.x) * 0.3; b.vx = -Math.abs(b.vx) * 0.5; }
        if (b.y < top) { b.y += (top - b.y) * 0.3; b.vy = Math.abs(b.vy) * 0.5; }
        if (b.y > bottom) { b.y += (bottom - b.y) * 0.3; b.vy = -Math.abs(b.vy) * 0.5; }
      }
    }
  }

  // ------------------------------------------------------------ hoops

  hoopDef(type: HoopType): HoopDefinition {
    return HOOPS.find((d) => d.type === type)!;
  }

  hoopCharges(h: Hoop): number {
    const d = this.hoopDef(h.type);
    return d.charges + d.chargesPerLevel * (h.level - 1);
  }

  hoopPos(h: Hoop): { x: number; y: number } {
    return { x: this.arena.x + h.fx * this.arena.w, y: this.arena.y + h.fy * this.arena.h };
  }

  hoopSlots(): number {
    return HOOP.slots[this.tier];
  }

  private crossHoops(): void {
    for (const h of this.hoops) {
      if (h.charges <= 0) continue;
      const { x, y } = this.hoopPos(h);
      const bit = 1 << h.id;
      for (const b of this.bubbles) {
        if (b.life !== "live" || b.hoopMask & bit) continue;
        if ((b.prevY - y) * (b.y - y) > 0) continue; // did not cross the hoop's line this step
        if (Math.abs(b.x - x) > HOOP.radius) continue;
        b.hoopMask |= bit;
        if (!this.applyHoop(h, b)) continue;
        h.charges--;
        this.fx.push({ kind: "hoop", hoop: h.id, x: b.x, y, type: h.type });
        if (h.charges <= 0) break;
      }
    }
  }

  /** True when the hoop changed the bubble (and so spends a charge). */
  private applyHoop(h: Hoop, b: Bubble): boolean {
    switch (h.type) {
      case "paint":
        if (b.colour === h.colour || b.colour === RAINBOW) return false;
        b.colour = h.colour;
        return true;
      case "pump":
        b.r *= HOOP.pumpGrowth;
        return true;
      case "gilding":
        if (b.special !== "normal") return false;
        b.special = "gold";
        return true;
      case "fuse":
        if (b.special !== "normal") return false;
        b.special = "bomb";
        return true;
      case "spark":
        if (b.special !== "normal") return false;
        b.special = "lightning";
        return true;
      case "rainbow":
        if (b.colour === RAINBOW) return false;
        b.colour = RAINBOW;
        return true;
    }
  }

  hoopCost(type: HoopType): number {
    return this.hoopDef(type).cost;
  }

  hoopUpgradeCost(h: Hoop): number {
    return Math.round(this.hoopDef(h.type).cost * 0.6 * Math.pow(HOOP.upgradeScale, h.level));
  }

  canShop(): boolean {
    return this.phase === "AIMING";
  }

  buyHoop(type: HoopType): boolean {
    const cost = this.hoopCost(type);
    if (!this.canShop() || this.wallet < cost || this.hoops.length >= this.hoopSlots()) return false;
    if (this.hoops.some((h) => h.type === type)) return false;
    this.wallet -= cost;
    const n = this.hoops.length;
    const h: Hoop = {
      id: this.nextHoopId++, type, fx: 0.3 + 0.2 * (n % 3), fy: 0.72 - 0.12 * (n % 2), level: 1,
      colour: 4, charges: 0,
    };
    h.charges = this.hoopCharges(h);
    this.hoops.push(h);
    return true;
  }

  upgradeHoop(id: number): boolean {
    const h = this.hoops.find((o) => o.id === id);
    if (!h || !this.canShop() || h.level >= this.hoopDef(h.type).maxLevel) return false;
    const cost = this.hoopUpgradeCost(h);
    if (this.wallet < cost) return false;
    this.wallet -= cost;
    h.level++;
    h.charges = this.hoopCharges(h);
    return true;
  }

  moveHoop(id: number, x: number, y: number): boolean {
    const h = this.hoops.find((o) => o.id === id);
    if (!h || this.phase !== "AIMING") return false;
    const a = this.arena;
    h.fx = clamp((x - a.x) / a.w, HOOP.radius / a.w, 1 - HOOP.radius / a.w);
    h.fy = clamp((y - a.y) / a.h, 0.08, 0.94);
    return true;
  }

  cycleHoopColour(id: number): boolean {
    const h = this.hoops.find((o) => o.id === id);
    if (!h || h.type !== "paint" || this.phase !== "AIMING") return false;
    h.colour = (h.colour + 1) % 5;
    return true;
  }

  hoopAt(x: number, y: number): Hoop | undefined {
    for (let i = this.hoops.length - 1; i >= 0; i--) {
      const p = this.hoopPos(this.hoops[i]);
      if (Math.abs(x - p.x) < HOOP.radius + 10 && Math.abs(y - p.y) < HOOP.radius * 0.36 + 16) return this.hoops[i];
    }
    return undefined;
  }

  // ------------------------------------------------------------ cascades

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
    let reach = b.r + WAVE.baseReach * (1 + WAVE.reachPerShockLevel * this.levels.shockwave);
    if (b.special === "bomb") reach *= WAVE.bombReach;
    if (b.colour === RAINBOW) reach *= WAVE.rainbowReach;
    if (frenzy) reach *= REWARD.frenzyReach;
    return reach;
  }

  /** The player pops one bubble; everything after that is the cascade. */
  click(x: number, y: number): boolean {
    if (this.phase !== "AIMING") return false;
    const b = this.bubbleAt(x, y);
    if (!b) return false;
    const frenzy = this.frenzyArmed;
    if (frenzy) {
      this.frenzyArmed = false;
      this.heat = 0;
    }
    this.cascade = { id: this.cascade.id + 1, chain: 0, points: 0, multiplier: 1, frenzy };
    this.phase = "RESOLVING";
    this.pop(b, true);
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
    if (b && b.life === "pending") this.pop(b, false);
  }

  private pop(b: Bubble, manual: boolean): void {
    const c = this.cascade;
    b.life = "popped";
    const index = c.chain++;
    const base = b.special === "gold" ? REWARD.gold : b.special === "bonus" ? REWARD.bonus : REWARD.normal;
    const mult = Math.min(REWARD.comboCap, 1 + Math.floor(index / REWARD.comboEvery));
    let points = base * mult;
    if (manual) points *= 1 + this.levels.precision;
    if (c.frenzy) points *= REWARD.frenzyMultiplier;
    points = Math.round(points);
    c.points += points;
    c.multiplier = Math.max(c.multiplier, mult);
    this.wallet += points;
    this.stats.lifetimePoints += points;
    this.stats.lifetimePops++;
    if (!c.frenzy && !this.frenzyArmed) {
      this.heat = Math.min(REWARD.heatFull, this.heat + REWARD.heatPerPop);
      if (this.heat >= REWARD.heatFull) {
        this.frenzyArmed = true;
        this.fx.push({ kind: "frenzyReady" });
      }
    }
    this.fx.push({ kind: "pop", x: b.x, y: b.y, r: b.r, colour: b.colour, special: b.special, chain: c.chain, manual, points });
    if (MILESTONES.includes(c.chain)) this.fx.push({ kind: "milestone", chain: c.chain });

    const reach = this.reachOf(b, c.frenzy);
    this.wave(b.x, b.y, b.colour, reach, false, this.time);
    const echo = WAVE.echoReach[this.levels.echo];
    if (echo > 0) {
      this.schedule({ t: this.time + WAVE.echoDelay, kind: "echo", id: b.id, x: b.x, y: b.y, colour: b.colour, reach: reach * echo });
    }
    if (b.special === "lightning") this.arc(b);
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
      this.schedule({ t: now + d / WAVE.speed, kind: "pop", id: t.id, x: 0, y: 0, colour: 0, reach: 0 });
    }
  }

  /** Lightning: not a shockwave.  It jumps to the nearest bubbles of any colour. */
  private arc(b: Bubble): void {
    const near = this.bubbles
      .filter((t) => t.life === "live")
      .map((t) => ({ t, d: Math.hypot(t.x - b.x, t.y - b.y) }))
      .filter((o) => o.d <= WAVE.lightningRange)
      .sort((p, q) => p.d - q.d || p.t.id - q.t.id)
      .slice(0, WAVE.lightningJumps);
    near.forEach(({ t }, i) => {
      t.life = "pending";
      const delay = WAVE.lightningDelay * (i + 1);
      this.schedule({ t: this.time + delay, kind: "pop", id: t.id, x: 0, y: 0, colour: 0, reach: 0 });
      this.fx.push({ kind: "bolt", x1: b.x, y1: b.y, x2: t.x, y2: t.y, delay });
    });
  }

  private endCascade(): void {
    const c = this.cascade;
    this.stats.bestChain = Math.max(this.stats.bestChain, c.chain);
    const result: CascadeResult = { chain: c.chain, points: c.points, multiplier: c.multiplier, frenzy: c.frenzy };
    this.fx.push({ kind: "cascadeEnd", result });
    this.phase = "AIMING";
  }

  pendingEvents(): number {
    return this.queue.length;
  }

  // ------------------------------------------------------------ the shop

  upgradeCost(id: UpgradeId): number {
    const def = UPGRADES.find((u) => u.id === id)!;
    return Math.round(def.base * PRICE.baseFactor * Math.pow(PRICE.levelScale, this.levels[id]));
  }

  buyUpgrade(id: UpgradeId): boolean {
    const def = UPGRADES.find((u) => u.id === id)!;
    if (!this.canShop() || this.levels[id] >= def.max) return false;
    const cost = this.upgradeCost(id);
    if (this.wallet < cost) return false;
    this.wallet -= cost;
    this.levels[id]++;
    return true;
  }

  nextTierCost(): number | null {
    return this.tier + 1 < TIERS.length ? TIERS[this.tier + 1].cost : null;
  }

  buyTier(): boolean {
    const cost = this.nextTierCost();
    if (cost === null || !this.canShop() || this.wallet < cost) return false;
    this.wallet -= cost;
    this.tier++;
    return true;
  }

  // ------------------------------------------------------------ saving

  /** Only a stable state is saved: never mid-cascade or mid-batch. */
  stable(): boolean {
    return this.phase === "AIMING";
  }

  save(extra: Pick<SaveData, "settings" | "tutorial">): SaveData {
    return {
      v: 1, wallet: this.wallet, tier: this.tier, levels: { ...this.levels },
      hoops: this.hoops.map(({ type, fx, fy, level, colour }) => ({ type, fx, fy, level, colour })),
      pressure: this.pressure, heat: this.heat, frenzyArmed: this.frenzyArmed, stats: { ...this.stats },
      liveBubbles: this.liveCount(), ...extra,
    };
  }

  /** Restore progress.  Bubbles are blown afresh by the caller with `seed`. */
  load(d: SaveData): void {
    this.wallet = d.wallet;
    this.tier = clamp(d.tier, 0, TIERS.length - 1);
    for (const u of UPGRADES) this.levels[u.id] = clamp(d.levels[u.id] ?? 0, 0, u.max);
    this.pressure = clamp(d.pressure, 0, 1);
    this.heat = clamp(d.heat, 0, REWARD.heatFull);
    this.frenzyArmed = d.frenzyArmed;
    this.stats = { ...d.stats };
    this.hoops = [];
    this.nextHoopId = 0;
    for (const s of d.hoops.slice(0, this.hoopSlots())) {
      const h: Hoop = { id: this.nextHoopId++, type: s.type, fx: s.fx, fy: s.fy, level: s.level, colour: s.colour, charges: 0 };
      h.charges = this.hoopCharges(h);
      this.hoops.push(h);
    }
  }
}
