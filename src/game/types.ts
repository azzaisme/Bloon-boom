import type { HoopType, UpgradeId } from "../config/balance";

export type Special = "normal" | "gold" | "bomb" | "lightning" | "bonus";
export type Life = "live" | "pending" | "popped";
export type Phase = "AIMING" | "RESOLVING" | "PRODUCING";

export interface Bubble {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  /** 0..4 an ordinary colour, 5 the rainbow wildcard. */
  colour: number;
  special: Special;
  life: Life;
  /** Each bubble wobbles and wanders on its own phase. */
  phase: number;
  /** 0 as it leaves the nozzle, 1 fully blown. */
  emerge: number;
  /** One bit per hoop id it has already been through. */
  hoopMask: number;
  prevY: number;
}

export interface Hoop {
  id: number;
  type: HoopType;
  /** Position as a share of the arena, so a resize keeps it in place. */
  fx: number;
  fy: number;
  level: number;
  /** Colour a paint hoop gives. */
  colour: number;
  charges: number;
}

export interface Nozzle {
  x: number;
  y: number;
  /** Unit direction bubbles leave in. */
  dx: number;
  dy: number;
}

export interface Arena {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CascadeEvent {
  t: number;
  seq: number;
  kind: "pop" | "echo";
  /** For a pop: the bubble.  For an echo: the origin and what it carries. */
  id: number;
  x: number;
  y: number;
  colour: number;
  reach: number;
}

export interface CascadeResult {
  chain: number;
  points: number;
  multiplier: number;
  frenzy: boolean;
}

/** What the simulation tells the renderer and the audio about. */
export type Fx =
  | { kind: "pop"; x: number; y: number; r: number; colour: number; special: Special; chain: number; manual: boolean; points: number }
  | { kind: "wave"; x: number; y: number; reach: number; colour: number; echo: boolean }
  | { kind: "bolt"; x1: number; y1: number; x2: number; y2: number; delay: number }
  | { kind: "hoop"; hoop: number; x: number; y: number; type: HoopType }
  | { kind: "spawn"; nozzle: number; x: number; y: number; r: number }
  | { kind: "milestone"; chain: number }
  | { kind: "frenzyReady" }
  | { kind: "cascadeEnd"; result: CascadeResult };

export interface Stats {
  lifetimePops: number;
  lifetimePoints: number;
  bestChain: number;
}

export interface SaveData {
  v: 1;
  wallet: number;
  tier: number;
  levels: Partial<Record<UpgradeId, number>>;
  hoops: Array<Pick<Hoop, "type" | "fx" | "fy" | "level" | "colour">>;
  pressure: number;
  heat: number;
  frenzyArmed: boolean;
  stats: Stats;
  liveBubbles: number;
  settings: Settings;
  tutorial: number;
}

export interface Settings {
  volume: number;
  muted: boolean;
  reducedMotion: boolean;
  haptics: boolean;
}
