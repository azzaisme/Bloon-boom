import type { GadgetKind, HoopType, Special } from "../config/balance";

export type { Special };
export type Life = "live" | "pending" | "popped";
/** Why a bubble popped. */
/** The things the sun does when its grudge is full. */
export type Tantrum = "gust" | "burn" | "crow" | "nap";
export type Cause = "wave" | "bolt" | "wall" | "cactus" | "age";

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
  /** Seconds lived: what makes it worth more. */
  age: number;
  /** One bit per gadget id whose hoop it has already been through. */
  hoopMask: number;
  prevX: number;
  /** Portal trips taken, seconds spent in whirlpools, and seconds until it can bounce again. */
  portals: number;
  spin: number;
  bounceWait: number;
  /** A ghost that has already been through the wall. */
  wrapped: boolean;
  /** The rare giant: pays many times over. */
  jackpot: boolean;
  /** Seconds since it ripened all it can: too long and it bursts for nothing. */
  over?: number;
  /** What the dice and the slot machine have done to its worth: 1 is untouched. */
  luck?: number;
  /** Pays many times over, or nothing: nobody knows until it pops. */
  mystery?: boolean;
  /** One bit for each once-only gadget that has had its turn with this bubble (see MET in game.ts). */
  met?: number;
}

export interface Gadget {
  id: number;
  /** The unlock that owns it. */
  unlock: string;
  kind: GadgetKind;
  hoop?: HoopType;
  /** Position as a share of the arena, so a resize keeps it in place. */
  fx: number;
  fy: number;
  /** A portal's exit. */
  fx2: number;
  fy2: number;
  /** Radians, in steps of an eighth of a turn. */
  angle: number;
  /** Colour a paint hoop gives. */
  colour: number;
  charges: number;
  /** Put to sleep by the sun: it does nothing until it is tapped. */
  asleep?: boolean;
  /** Seconds until a whoopee cushion has filled again. */
  wait?: number;
  /** Owned but not out in the arena. */
  stowed: boolean;
}

/** What a pop leaves behind: it falls to the floor and waits to be picked up. */
export interface Coin {
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  /** Lying on the floor. */
  rest: boolean;
  phase: number;
  /** Seconds it has lain there. */
  lain?: number;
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
  cause: Cause;
}

export interface CascadeResult {
  chain: number;
  points: number;
  multiplier: number;
  frenzy: boolean;
  /** What the chain paid on top for its length. */
  bonus: number;
}

/** What the simulation tells the renderer and the audio about. */
export type Fx =
  | { kind: "pop"; x: number; y: number; r: number; colour: number; special: Special; chain: number; cause: Cause; points: number; ripe: number }
  | { kind: "wave"; x: number; y: number; reach: number; colour: number; echo: boolean }
  | { kind: "bolt"; x1: number; y1: number; x2: number; y2: number; delay: number }
  | { kind: "gadget"; gadget: number; x: number; y: number; what: GadgetKind }
  | { kind: "coin"; x: number; y: number; value: number }
  | { kind: "spawn"; nozzle: number; x: number; y: number; r: number }
  | { kind: "milestone"; chain: number }
  | { kind: "frenzyReady" }
  | { kind: "cascadeEnd"; result: CascadeResult }
  | { kind: "jackpot"; x: number; y: number; points: number; born: boolean }
  | { kind: "bonus"; x: number; y: number; points: number; chain: number }
  | { kind: "helped"; name: string }
  | { kind: "dud"; x: number; y: number; r: number; colour: number; why: "overripe" | "burn" | "mystery" }
  | { kind: "roll"; x: number; y: number; text: string; good: boolean }
  | { kind: "tantrum"; what: Tantrum; phase: "warn" | "start" | "end"; eaten?: number }
  | { kind: "dare"; phase: "offered" | "on" | "won" | "lost" | "refused"; points: number }
  | { kind: "wheel"; slice: number; stake: number; won: number }
  | { kind: "flip"; won: boolean; stake: number }
  | { kind: "bet"; won: boolean; stars: number }
  | { kind: "mystery"; x: number; y: number; won: boolean; points: number }
  | { kind: "achieved"; name: string; stars: number };

export interface Stats {
  lifetimePops: number;
  lifetimePoints: number;
  bestChain: number;
  /** The most one bubble has paid. */
  bestBubble: number;
  /** Points earned since the last start over: what soap stars are counted from. */
  runPoints: number;
  /** Times started over. */
  rebirths: number;
  /** Giants popped. */
  jackpots: number;
}

export interface SaveData {
  v: 2;
  wallet: number;
  /** Coins left lying on the floor. */
  loose: number;
  tier: number;
  spikes: number;
  unlocks: Record<string, number>;
  gadgets: Array<Pick<Gadget, "unlock" | "fx" | "fy" | "fx2" | "fy2" | "angle" | "colour" | "stowed">>;
  pressure: number;
  heat: number;
  frenzyArmed: boolean;
  stats: Stats;
  /** Soap stars kept through every start over. */
  stars: number;
  /** Star perks bought, by id and level. */
  perks: Record<string, number>;
  /** Achievements done, by id. */
  achieved: string[];
  bet?: { stars: number; tier: number; by: number } | null;
  runTime?: number;
  settings: Settings;
  tutorialDone: boolean;
}

export interface Settings {
  volume: number;
  muted: boolean;
  reducedMotion: boolean;
  haptics: boolean;
}
