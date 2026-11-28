// Every tunable number lives here.  Balance decisions are recorded in the README.

export const COLOUR_NAMES = ["cyan", "mint", "purple", "amber", "rose"] as const;
export const COLOUR_HEX = ["#3fc4ee", "#5fd98a", "#a877f2", "#ffab3d", "#ff6a9c"] as const;
export const RAINBOW_HEX = ["#ff6a9c", "#ffab3d", "#ffe45c", "#5fd98a", "#3fc4ee", "#a877f2"] as const;
/** Colour index of the wildcard. */
export const RAINBOW = 5;

export interface MachineTier {
  name: string;
  capacity: number;
  nozzles: number;
  cost: number;
}

export const TIERS: MachineTier[] = [
  { name: "Bubble Wand", capacity: 6, nozzles: 1, cost: 0 },
  { name: "Bubble Blower", capacity: 18, nozzles: 2, cost: 8 },
  { name: "Bubble Generator", capacity: 42, nozzles: 3, cost: 140 },
  { name: "Bubble Factory", capacity: 90, nozzles: 4, cost: 1100 },
  { name: "Bubble Reactor", capacity: 170, nozzles: 6, cost: 8000 },
  { name: "Quantum Bubbler", capacity: 300, nozzles: 8, cost: 55000 },
];

export const PRESSURE = {
  default: 0.5,
  /** Share of capacity blown at pressure 0 and 1. */
  batchMin: 0.5,
  batchMax: 1.0,
  /** Radius multiplier at pressure 0 and 1. */
  radiusLow: 1.35,
  radiusHigh: 0.7,
};

export const BUBBLE = {
  /** Share of the arena a full machine's bubbles cover at pressure 50%. */
  fillShare: 0.26,
  minRadius: 13,
  maxRadius: 50,
  /** Natural chances per blown bubble. */
  rainbowChance: 0.012,
  goldChance: 0.02,
  /** Per upgrade level. */
  lightningChancePerLevel: 0.025,
  bombChancePerLevel: 0.025,
  bonusChancePerLevel: 0.04,
};

export const WAVE = {
  /** Reach beyond the source's own edge, in arena px, before upgrades. */
  baseReach: 88,
  reachPerShockLevel: 0.11,
  bombReach: 1.9,
  rainbowReach: 1.5,
  speed: 520,
  /** Share of the target's radius that counts as inside the wave. */
  targetSlack: 0.6,
  echoDelay: 0.34,
  echoReach: [0, 0.7, 0.85, 1.0],
  lightningJumps: 3,
  lightningRange: 420,
  lightningDelay: 0.11,
};

export const REWARD = {
  normal: 1,
  gold: 15,
  bonus: 4,
  comboCap: 12,
  comboEvery: 4,
  frenzyMultiplier: 2,
  frenzyReach: 1.25,
  heatPerPop: 2,
  heatFull: 100,
};

export type UpgradeId =
  | "shockwave" | "lightning" | "bombs" | "bonus" | "precision" | "echo" | "magnetism" | "tank";

export interface UpgradeDefinition {
  id: UpgradeId;
  tab: "machine" | "effects";
  name: string;
  base: number;
  max: number;
  /** What the next level gives, shown in the shop. */
  describe: (level: number) => string;
}

export const PRICE = { baseFactor: 0.7, levelScale: 2.1 };

const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;

export const UPGRADES: UpgradeDefinition[] = [
  { id: "shockwave", tab: "effects", name: "Shockwave", base: 18, max: 8,
    describe: (l) => `Waves reach ${Math.round(WAVE.reachPerShockLevel * (l + 1) * 100)}% further` },
  { id: "precision", tab: "effects", name: "Precision", base: 60, max: 5,
    describe: (l) => `The bubble you pop yourself pays ×${l + 2}` },
  { id: "lightning", tab: "effects", name: "Lightning", base: 65, max: 6,
    describe: (l) => `${pct(BUBBLE.lightningChancePerLevel * (l + 1))} of bubbles arc to 3 others, any colour` },
  { id: "bombs", tab: "effects", name: "Bombs", base: 90, max: 6,
    describe: (l) => `${pct(BUBBLE.bombChancePerLevel * (l + 1))} of bubbles burst with a far bigger wave` },
  { id: "bonus", tab: "effects", name: "Bonus bubbles", base: 130, max: 6,
    describe: (l) => `${pct(BUBBLE.bonusChancePerLevel * (l + 1))} of bubbles pay ×4` },
  { id: "echo", tab: "effects", name: "Echo", base: 210, max: 3,
    describe: (l) => `Each pop sends a second, delayed wave at ${Math.round(WAVE.echoReach[l + 1] * 100)}% reach` },
  { id: "magnetism", tab: "effects", name: "Magnetism", base: 160, max: 3,
    describe: (l) => `Matching colours drift together (strength ${l + 1})` },
  { id: "tank", tab: "machine", name: "Tank capacity", base: 40, max: 5,
    describe: (l) => `Capacity +${(l + 1) * 10}%` },
];

export const TANK_PER_LEVEL = 0.1;
export const MAGNET = { range: 230, force: 26 };

export type HoopType = "gilding" | "paint" | "pump" | "fuse" | "spark" | "rainbow";

export interface HoopDefinition {
  type: HoopType;
  name: string;
  cost: number;
  /** Charges per batch at level 1, and gained per further level. */
  charges: number;
  chargesPerLevel: number;
  maxLevel: number;
  colour: string;
  describe: string;
}

export const HOOPS: HoopDefinition[] = [
  { type: "paint", name: "Paint hoop", cost: 30, charges: 5, chargesPerLevel: 3, maxLevel: 4, colour: "#ff6a9c",
    describe: "Recolours bubbles that pass through. Tap the hoop to change its colour." },
  { type: "pump", name: "Pump hoop", cost: 70, charges: 4, chargesPerLevel: 2, maxLevel: 4, colour: "#5fd98a",
    describe: "Inflates bubbles that pass through: bigger bubble, bigger wave." },
  { type: "gilding", name: "Gilding hoop", cost: 150, charges: 2, chargesPerLevel: 1, maxLevel: 4, colour: "#ffd447",
    describe: "Crowns plain bubbles gold: they pay ×15." },
  { type: "fuse", name: "Fuse hoop", cost: 220, charges: 3, chargesPerLevel: 1, maxLevel: 4, colour: "#d9503f",
    describe: "Turns plain bubbles into bombs." },
  { type: "spark", name: "Spark hoop", cost: 260, charges: 3, chargesPerLevel: 1, maxLevel: 4, colour: "#fff27a",
    describe: "Turns plain bubbles into lightning bubbles." },
  { type: "rainbow", name: "Rainbow hoop", cost: 900, charges: 1, chargesPerLevel: 1, maxLevel: 3, colour: "#ffffff",
    describe: "Turns a bubble into a rainbow wildcard." },
];

export const HOOP = {
  /** Half width of the opening, in arena px. */
  radius: 62,
  pumpGrowth: 1.35,
  /** Hoop slots by machine tier (index 0 is the wand). */
  slots: [1, 2, 2, 3, 3, 4],
  upgradeScale: 1.9,
};

export const PRODUCTION = {
  /** Seconds a whole batch takes to leave the nozzles, at most. */
  maxSeconds: 1.5,
  perBubble: 0.05,
  launchSpeed: 520,
  /** Bubbles leave a nozzle in runs of one colour, this many long, so a batch has groups to aim at. */
  runMin: 2,
  runMax: 4,
};

export const PHYSICS = {
  step: 1 / 60,
  drag: 1.6,
  wander: 16,
  push: 15,
  wallPush: 14,
};
