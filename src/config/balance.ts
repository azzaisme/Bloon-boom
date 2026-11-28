// Every tunable number lives here.  Balance decisions are recorded in the README.

/** Bubbles start clear.  Each colour after it is unlocked in turn and pays twice the one before. */
export const COLOUR_NAMES = ["clear", "cyan", "mint", "purple", "amber", "rose"] as const;
export const COLOUR_HEX = ["#dfeaf7", "#3fc4ee", "#5fd98a", "#a877f2", "#ffab3d", "#ff6a9c"] as const;
/** Ordinary colours, clear included. */
export const COLOURS = COLOUR_HEX.length;
/** What a bubble of this colour pays, before everything else: 1, 2, 4, 8, 16, 32. */
export const colourValue = (colour: number): number => 2 ** colour;
export const RAINBOW_HEX = ["#ff6a9c", "#ffab3d", "#ffe45c", "#5fd98a", "#3fc4ee", "#a877f2"] as const;
/** Colour index of the wildcard. */
export const RAINBOW = 6;

export interface MachineTier {
  name: string;
  capacity: number;
  nozzles: number;
  cost: number;
  /** Gadgets that can be out in the arena at once. */
  slots: number;
  /** Bubbles the machine blows each second by itself, while it has room.  The wand does nothing alone. */
  perSecond: number;
  /** A rule of its own that this machine brings, in words. */
  rule?: string;
}

export const TIERS: MachineTier[] = [
  { name: "Bubble Wand", capacity: 6, nozzles: 1, cost: 0, slots: 6, perSecond: 0 },
  { name: "Bubble Blower", capacity: 14, nozzles: 2, cost: 50, slots: 10, perSecond: 0.5 },
  { name: "Bubble Generator", capacity: 30, nozzles: 3, cost: 20000, slots: 14, perSecond: 1.5 },
  { name: "Bubble Factory", capacity: 60, nozzles: 4, cost: 15000000, slots: 18, perSecond: 4 },
  { name: "Bubble Reactor", capacity: 110, nozzles: 6, cost: 2600000000, slots: 24, perSecond: 8 },
  { name: "Quantum Bubbler", capacity: 200, nozzles: 8, cost: 60000000000, slots: 30, perSecond: 16 },
  // past the top of the building: the same eight nozzles, and each machine changes a rule
  { name: "Bubble Foundry", capacity: 200, nozzles: 8, cost: 500000000000, slots: 36, perSecond: 20, rule: "Bubbles are born already ripened, as if four seconds old." },
  { name: "Star Forge", capacity: 200, nozzles: 8, cost: 800000000000, slots: 42, perSecond: 26, rule: "A chain's multiplier can climb twice as high." },
  { name: "Infinity Bubbler", capacity: 200, nozzles: 8, cost: 3000000000000, slots: 48, perSecond: 34, rule: "Giants are three times as common, and the Heat bar fills twice as fast." },
];

/** The rules the machines past the Quantum Bubbler bring. */
export const LATE = { foundry: 6, forge: 7, infinity: 8, bornAge: 4, comboCap: 2, giants: 3, heat: 2 };

export interface SpikeLevel {
  name: string;
  /** What a bubble popped by the wall pays, times this. */
  pay: number;
  cost: number;
  /** Machine tier it can be bought from. */
  tier: number;
}

/** The spike wall is upgraded like the machine: each set of spikes pays more per bubble it pops. */
export const SPIKES: SpikeLevel[] = [
  { name: "Wooden stakes", pay: 1, cost: 0, tier: 0 },
  { name: "Iron spikes", pay: 1.5, cost: 700, tier: 1 },
  { name: "Saw teeth", pay: 2.5, cost: 95000, tier: 2 },
  { name: "Golden spikes", pay: 4, cost: 2600000, tier: 3 },
  { name: "Diamond spikes", pay: 6, cost: 60000000, tier: 4 },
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
  fillShare: 0.2,
  minRadius: 14,
  maxRadius: 46,
};

/** The breeze that carries bubbles to the spike wall, and what a long life is worth. */
export const FLOW = {
  /** Seconds a plain bubble takes to cross the arena with nothing in its way. */
  crossSeconds: 9,
  /** The breeze pushes a bubble harder for every second it has lived, so no loop lasts for ever. */
  windPerAge: 1 / 25,
  /** A bubble this old pops by itself, wherever it is. */
  maxLife: 70,
  /** Value added per second lived: at 0.25 a bubble is worth x3.5 after ten seconds. */
  ripenRate: 0.25,
  /** The age multiplier stops here before upgrades. */
  ripeCap: 12,
  ripeCapPerLevel: 6,
  ripenPerLevel: 0.2,
  /** Seconds after a pop in which the next pop continues the chain. */
  comboWindow: 1.3,
  comboWindowPerLevel: 0.5,
  breezePerLevel: 0.12,
  luckyPerLevel: 0.25,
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

export type Special = "normal" | "gold" | "bomb" | "lightning" | "bonus" | "heart" | "ghost" | "clock" | "magnet" | "twin";

/** What each power does, in numbers. */
export const POWER = {
  /** A heart's pop adds this many seconds of age to every bubble in reach. */
  heartSeconds: 6,
  /** A clock bubble ages this many times as fast. */
  clockRate: 3,
  /** A magnet bubble pulls its own colour from this far, this hard. */
  magnetRange: 260,
  magnetForce: 240,
  /** A twin leaves two plain bubbles this share of its size. */
  twinSize: 0.74,
  /** Chance per blown bubble once the type is unlocked. */
  chance: { gold: 0.03, bonus: 0.05, bomb: 0.04, lightning: 0.04, heart: 0.04, twin: 0.04, clock: 0.04, magnet: 0.03, ghost: 0.03 } as Record<Exclude<Special, "normal">, number>,
  rainbowChance: 0.012,
};

export type HoopType = "paint" | "pump" | "star" | "gilding" | "fuse" | "spark" | "heart" | "twin" | "clock" | "magnet" | "ghost" | "rainbow";
export type GadgetKind = "fan" | "dumbfan" | "slot" | "dice" | "umbrella" | "scarecrow" | "dryer" | "duck" | "trampoline" | "banana" | "cat" | "toaster" | "cushion" | "pig" | "disco" | "gnome" | "bumper" | "wall" | "vortex" | "portal" | "lamp" | "freezer" | "cactus" | "hoop";

/**
 * The game is out to get you.  The sun bears a grudge that fills while bubbles are in the air; when it is full the sun
 * throws a tantrum.  Nothing here takes a machine or an unlock: it costs what you were about to earn, or a stake you chose.
 */
export const RISK = {
  /** Nothing is out to get you until the first machine is built. */
  fromTier: 1,
  /** A bubble that has ripened all it can bursts for nothing this many seconds later; it shakes for the last few. */
  overripe: 12,
  overripeWarn: 6,
  /** Seconds of bubbles in the air to fill the grudge, and the warning before a tantrum lands. */
  grudgeSeconds: 55,
  warn: 2.5,
  /** A gust shoves every bubble one way for this long. */
  gustSeconds: 3.5,
  gustForce: 900,
  /** Sunburn bursts this share of the bubbles for nothing, ripest first, unless an umbrella shades them. */
  burnShare: 0.3,
  burnTier: 2,
  umbrellaRadius: 130,
  /** A crow eats this share of the coins lying on the floor; a scarecrow halves it. */
  crowShare: 0.35,
  crowTier: 2,
  /** Sabotage puts a gadget to sleep until it is tapped. */
  napTier: 3,
  /** A dare: pop this many in this long.  The stake is this share of your points; winning pays it back this many times. */
  dareEvery: 150,
  dareAnswer: 12,
  dareSeconds: 20,
  darePops: 30,
  dareStake: 0.1,
  darePays: 3,
  /** Saying no to the sun annoys it this much. */
  dareRefuse: 0.3,
  /** The wheel is offered for this long after a tantrum; the stake is this share of your points; a spin calms the sun. */
  wheelSeconds: 14,
  wheelStake: 0.25,
  wheelCalm: 0.5,
  /** A chain's bonus can be flipped for, double or nothing, this many times. */
  flipSeconds: 7,
  flipMax: 5,
  /** One bubble in this many is a mystery: it pays this many times over, or nothing and takes its neighbours with it. */
  mysteryOneIn: 50,
  mysteryTier: 2,
  mysteryPays: 20,
  /** The slot machine: one pull in this many is three of a kind. */
  slotOneIn: 12,
  slotPays: 5,
  slotCosts: 0.7,
  /** The dice: what each face does to a bubble's worth. */
  dice: [0, 0.5, 1, 1, 1.5, 2],
  /** A bet on a fresh run: reach this machine within this many minutes.  Up to this share of your stars, and no more than this. */
  betTier: 2,
  betMinutes: 8,
  betShare: 0.25,
  betMax: 5,
};

/** The sun's wheel: the chance of each slice is its weight out of the total, and it is shown. */
export const WHEEL = [
  { id: "double", name: "Double", weight: 30, pay: 2 },
  { id: "lose", name: "Nothing", weight: 35, pay: 0 },
  { id: "half", name: "Half again", weight: 10, pay: 1.5 },
  { id: "triple", name: "Triple", weight: 10, pay: 3 },
  { id: "nap", name: "Stake back, a gadget naps", weight: 10, pay: 1 },
  { id: "star", name: "Stake back and a star", weight: 5, pay: 1 },
] as const;

/** Gadgets stand on a grid across the arena, one to a square: this many squares across and down. */
export const GRID = { cols: 12, rows: 6 };

export const GADGET = {
  hoopRadius: 60,
  pumpGrowth: 1.35,
  fanRange: 270,
  fanForce: 640,
  /** The dumb fan swings this far each side of where its foot points, this fast, and blows this share as hard. */
  dumbSwing: 1.0,
  dumbSpeed: 1.5,
  dumbForce: 0.85,
  bumperRadius: 34,
  bumperKick: 190,
  /** Seconds of age a bounce adds. */
  bumperRipen: 1,
  wallLength: 170,
  vortexRadius: 165,
  vortexSpin: 520,
  vortexPull: 190,
  /** Seconds a bubble can spend in whirlpools in all. */
  vortexBudget: 9,
  portalRadius: 38,
  /** Times one bubble can take a portal. */
  portalUses: 2,
  lampRadius: 140,
  lampRate: 2,
  freezerRadius: 140,
  freezerDrag: 5,
  cactusRadius: 26,
  /** The silly ones.  A hair dryer is a fan whose air also ripens, this many extra seconds a second. */
  dryerRate: 1.5,
  /** A rubber duck squeezes a bubble this much bigger, once. */
  duckGrowth: 1.2,
  trampolineKick: 520,
  /** A banana peel sends a bubble off at twice its speed, and never slower than this. */
  bananaSkid: 380,
  /** A cat bats a bubble away this fast; one time in this many it pops it instead. */
  catSwat: 460,
  catPopOneIn: 8,
  /** A toaster adds this many seconds of age, once, and throws the bubble up this fast. */
  toasterRipen: 4,
  toasterPop: 420,
  /** A whoopee cushion shoves everything within this far, this hard, then needs this long to fill again. */
  cushionRadius: 170,
  cushionBlast: 520,
  cushionWait: 1.2,
  /** A piggy bank drops a coin worth this share of the bubble, once, and the bubble flies on. */
  pigShare: 0.25,
  discoRadius: 120,
  /** A bubble popped where a gnome can see it pays this much more, for each gnome watching. */
  gnomeRadius: 130,
  gnomePay: 0.3,
};

export type UnlockGroup = "types" | "gadgets" | "hoops" | "boosts";

export interface Unlock {
  id: string;
  group: UnlockGroup;
  name: string;
  cost: number;
  /** Machine tier (0 is the wand) it appears at. */
  tier: number;
  /** Levels it can be bought to. */
  max: number;
  /** What it does; for a levelled one, what the next level gives. */
  describe: (level: number) => string;
  special?: Exclude<Special, "normal"> | "rainbow";
  gadget?: GadgetKind;
  hoop?: HoopType;
  /** Another unlock that has to be owned first. */
  needs?: string;
  /** The colour it adds to every batch. */
  colour?: number;
  /** Hoop charges per batch at level 1 and per further level. */
  charges?: number;
  chargesPerLevel?: number;
  /** How much dearer each level is than the last, when not the usual. */
  scale?: number;
}

/** Prices climb with the machine a thing arrives with: income does too. */
const TIER_PRICE = [2.2, 12, 240, 4000, 60000, 600000, 600000, 600000, 600000];
const price = (cost: number, tier: number): number => {
  const v = cost * TIER_PRICE[tier];
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1);
  return Math.round(v / unit) * unit;
};

/** What each level of a special bubble past the first adds. */
export const TYPE = {
  levels: 5,
  chance: 0.15,
  pay: 0.25,
  bombReach: 0.15,
  heartSeconds: 2,
  twinAge: 0.1,
  clockRate: 0.5,
  magnetRange: 0.15,
  ghostAge: 3,
  rainbowReach: 0.1,
};

/** A special bubble is unlocked once, then levelled: every level makes it commoner and its power stronger. */
const type = (id: string, name: string, cost: number, tier: number, text: string, more: string): Unlock =>
  ({ id: `type-${id}`, group: "types", name, cost: price(cost, tier), tier, max: TYPE.levels, scale: 5,
    describe: (l) => (l === 0 ? text : `Next level: ${Math.round(TYPE.chance * 100)}% more common, and ${more}.`), special: id as Unlock["special"] });
const colour = (index: number, name: string, cost: number, tier: number): Unlock => ({
  id: `colour-${index}`, group: "types", name, cost: price(cost, tier), tier, max: 1, colour: index,
  needs: index > 1 ? `colour-${index - 1}` : undefined,
  describe: () => `Joins every batch and pays ×${colourValue(index)}. More colours pay more, but a wave only pops its own colour.`,
});
/** A gadget can be bought several times over: each level is one more of it to place. */
const gadget = (id: string, kind: GadgetKind, name: string, cost: number, tier: number, copies: number, text: string): Unlock =>
  ({ id, group: "gadgets", name, cost: price(cost, tier), tier, max: copies, scale: 3, describe: () => text, gadget: kind });
const hoop = (h: HoopType, name: string, cost: number, tier: number, charges: number, per: number, text: string): Unlock =>
  ({ id: `hoop-${h}`, group: "hoops", name, cost: price(cost, tier), tier, max: 4, describe: () => text, gadget: "hoop", hoop: h, charges, chargesPerLevel: per });
const boost = (id: string, name: string, cost: number, tier: number, max: number, describe: (l: number) => string, scale?: number): Unlock =>
  ({ id, group: "boosts", name, cost: price(cost, tier), tier, max, describe, scale });

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** Everything to unlock besides the machines and the sets of spikes. */
export const UNLOCKS: Unlock[] = [
  // colours: bubbles start clear; each colour pays double the one before and must be unlocked in turn
  colour(1, "Blue bubbles", 20, 0),
  colour(2, "Green bubbles", 60, 1),
  colour(3, "Purple bubbles", 200, 2),
  colour(4, "Orange bubbles", 700, 3),
  colour(5, "Pink bubbles", 2500, 4),

  // bubble types: each takes the shape of its power
  type("gold", "Gem bubble", 40, 0, "Cut like a gem. Pays ×15.", "pays 25% more"),
  type("bonus", "Star bubble", 60, 0, "Star shaped. Pays ×4.", "pays 25% more"),
  type("bomb", "Bomb bubble", 140, 1, "A bomb with a fuse. Its wave reaches almost twice as far.", "its wave reaches 15% further"),
  type("lightning", "Bolt bubble", 180, 1, "A lightning bolt. Its pop jumps to three bubbles of any colour.", "jumps to one more bubble"),
  type("heart", "Heart bubble", 900, 2, "A heart. Its pop ripens every bubble in reach by six seconds.", "ripens them two seconds more"),
  type("twin", "Twin bubble", 1200, 2, "Two bubbles stuck together. It pops into two plain ones.", "its two bubbles keep more of its age"),
  type("clock", "Clock bubble", 6000, 3, "An alarm clock. It ripens three times as fast.", "ripens faster still"),
  type("magnet", "Magnet bubble", 8000, 3, "A horseshoe magnet. It drags its own colour along with it.", "pulls from 15% further"),
  type("ghost", "Ghost bubble", 60000, 4, "A ghost. It drifts through the spike wall once and comes round again.", "comes round older"),
  type("rainbow", "Rainbow bubble", 90000, 4, "Striped. Its wave pops every colour, and it pays like your best colour.", "its wave reaches 10% further"),

  // gadgets: placed in the arena, dragged anywhere, tapped to turn
  gadget("fan", "fan", "Fan", 12, 0, 6, "Blows bubbles the way it points. Tap it to turn it."),
  gadget("dumbfan", "dumbfan", "Dumb fan", 25, 0, 6, "Swings its head from side to side and blows wherever it happens to be looking. Tap it to turn its foot."),
  gadget("bumper", "bumper", "Bumper", 45, 0, 6, "Bounces bubbles away. Every bounce ripens the bubble by a second."),
  gadget("wall", "wall", "Plank", 110, 1, 6, "A plank bubbles slide along. Tap it to turn it."),
  gadget("duck", "duck", "Rubber duck", 70, 0, 4, "Bubbles bounce off it with a squeak. The first squeeze leaves a bubble a fifth bigger, so its pop reaches further."),
  gadget("trampoline", "trampoline", "Trampoline", 150, 1, 4, "Flings whatever lands on it straight up."),
  gadget("banana", "banana", "Banana peel", 300, 1, 4, "A bubble that touches it slips and shoots off twice as fast."),
  gadget("cat", "cat", "Cat", 600, 2, 3, "Bats bubbles away in any direction it likes. One time in eight it pops the bubble instead. It is a cat."),
  gadget("toaster", "toaster", "Toaster", 1500, 2, 4, "Toasts each bubble once: it pops up four seconds riper."),
  gadget("dryer", "dryer", "Hair dryer", 2500, 2, 4, "A fan with hot air: bubbles in its draught ripen faster. Tap it to turn it."),
  gadget("cactus", "cactus", "Cactus", 500, 2, 4, "Pops whatever touches it, to set off a chain where you want one."),
  gadget("vortex", "vortex", "Whirlpool", 800, 2, 4, "Bubbles circle it for a while before the breeze wins."),
  gadget("lamp", "lamp", "Sun lamp", 5000, 3, 4, "Bubbles in its light ripen three times as fast."),
  gadget("dice", "dice", "Loaded dice", 3000, 2, 2, "Rolls for each bubble once. A one makes it worthless, a six doubles it. On average, nothing changes."),
  gadget("umbrella", "umbrella", "Umbrella", 5000, 2, 2, "Bubbles in its shade cannot be sunburnt."),
  gadget("scarecrow", "scarecrow", "Scarecrow", 5000, 2, 1, "While it is out, crows eat half as many coins."),
  gadget("slot", "slot", "Slot machine", 15000, 3, 2, "Each bubble pulls the lever once. One pull in twelve is three of a kind and pays five times over; the rest cost the bubble 30% of its worth."),
  gadget("cushion", "cushion", "Whoopee cushion", 4000, 3, 3, "Sit a bubble on it and it lets rip: everything nearby is blown outwards."),
  gadget("pig", "pig", "Piggy bank", 9000, 3, 3, "The first time a bubble bumps it, a coin worth a quarter of the bubble falls out. The bubble flies on."),
  gadget("disco", "disco", "Disco ball", 20000, 3, 3, "Bubbles that drift into its light come out some other colour. Which one is anybody's guess."),
  gadget("gnome", "gnome", "Garden gnome", 40000, 4, 3, "Stands there. A bubble popped where he can see it pays 30% more, because he claps."),
  gadget("freezer", "freezer", "Cold patch", 12000, 3, 4, "Bubbles crawl through it, and keep ripening while they do."),
  gadget("portal", "portal", "Portal", 70000, 4, 3, "In at the blue end, out at the orange. A bubble can take it twice."),

  // hoops: a bubble that flies through is changed, while the hoop has charges
  hoop("paint", "Paint hoop", 30, 0, 5, 3, "Paints bubbles one of the colours you own. Tap it to change its colour."),
  hoop("pump", "Pump hoop", 90, 1, 4, 2, "Inflates bubbles: bigger bubble, bigger wave."),
  hoop("star", "Star hoop", 220, 1, 3, 1, "Turns plain bubbles into stars."),
  hoop("gilding", "Gem hoop", 700, 2, 2, 1, "Turns plain bubbles into gems."),
  hoop("fuse", "Fuse hoop", 900, 2, 3, 1, "Turns plain bubbles into bombs."),
  hoop("spark", "Spark hoop", 1300, 2, 3, 1, "Turns plain bubbles into bolts."),
  hoop("heart", "Heart hoop", 6000, 3, 2, 1, "Turns plain bubbles into hearts."),
  hoop("twin", "Twin hoop", 9000, 3, 3, 1, "Turns plain bubbles into twins."),
  hoop("clock", "Clock hoop", 14000, 3, 2, 1, "Turns plain bubbles into clocks."),
  hoop("magnet", "Magnet hoop", 60000, 4, 2, 1, "Turns plain bubbles into magnets."),
  hoop("ghost", "Ghost hoop", 120000, 4, 2, 1, "Turns plain bubbles into ghosts."),
  hoop("rainbow", "Rainbow hoop", 500000, 5, 1, 1, "Turns a bubble into a rainbow."),

  // boosts: bought in levels
  boost("value", "Richer soap", 12, 0, 25, (l) => `Every bubble is worth ×${(1 + UPGRADE.value * (l + 1)).toFixed(2)} (now ×${(1 + UPGRADE.value * l).toFixed(2)})`, 2),
  boost("shockwave", "Shockwave", 18, 0, 8, (l) => `Waves reach ${pct(WAVE.reachPerShockLevel * (l + 1))} further`),
  boost("ripening", "Ripening", 40, 0, 5, (l) => `Bubbles gain value ${pct(FLOW.ripenPerLevel * (l + 1))} faster`),
  boost("tank", "Tank capacity", 80, 1, 5, (l) => `Capacity +${(l + 1) * 10}%`),
  boost("combo", "Combo keeper", 200, 1, 3, (l) => `A chain waits ${(FLOW.comboWindow + FLOW.comboWindowPerLevel * (l + 1)).toFixed(1)} s for its next pop`),
  boost("echo", "Echo", 600, 2, 3, (l) => `Each pop sends a second, delayed wave at ${pct(WAVE.echoReach[l + 1])} reach`),
  boost("magnetism", "Magnetism", 500, 2, 3, (l) => `Matching colours drift together (strength ${l + 1})`),
  boost("breeze", "Gentle breeze", 800, 2, 3, (l) => `The breeze is ${pct(FLOW.breezePerLevel * (l + 1))} slower, so bubbles live longer`),
  boost("patience", "Patience", 5000, 3, 5, (l) => `A bubble can ripen to ×${FLOW.ripeCap + FLOW.ripeCapPerLevel * (l + 1)}`),
  boost("lucky", "Lucky soap", 4000, 3, 5, (l) => `Special bubbles are ${pct(FLOW.luckyPerLevel * (l + 1))} more common`),
  boost("bellows", "Bellows", 120, 1, 10, (l) => `The machine blows ${pct(UPGRADE.bellows * (l + 1))} more bubbles a second by itself`, 1.9),
  boost("heat", "Hot hands", 250, 1, 5, (l) => `The Heat bar fills ${pct(UPGRADE.heat * (l + 1))} faster`),
  boost("gems", "Gem polish", 900, 2, 10, (l) => `Gems and stars pay ${pct(UPGRADE.gems * (l + 1))} more`, 1.8),
  boost("finale", "Grand finale", 1200, 2, 5, (l) => `A long chain's bonus is ${pct(UPGRADE.finale * (l + 1))} bigger`),
  boost("giants", "Lucky giant", 1500, 2, 5, (l) => `Giant jackpot bubbles are ${pct(UPGRADE.giants * (l + 1))} more common`),
  boost("fatgiant", "Fat giant", 2500, 2, 5, (l) => `A giant pays ${JACKPOT.pays + UPGRADE.fatGiant * (l + 1)} times over (now ${JACKPOT.pays + UPGRADE.fatGiant * l})`),
  boost("frenzy", "Wild frenzy", 6000, 3, 5, (l) => `A frenzy pays ×${REWARD.frenzyMultiplier + UPGRADE.frenzy * (l + 1)} (now ×${REWARD.frenzyMultiplier + UPGRADE.frenzy * l})`),
  boost("vacuum", "Coin magnet", 300, 1, 3, (l) => `Coins lying on the floor fly to you after ${COIN.vacuumWait[l + 1]} s`),
];

export const UNLOCK_TOTAL = UNLOCKS.length + TIERS.length - 1 + SPIKES.length - 1;

export const PRICE = { levelScale: 2.1, hoopScale: 1.9 };

export const TANK_PER_LEVEL = 0.1;
export const MAGNET = { range: 230, force: 26 };

export const PRODUCTION = {
  /** Seconds a whole batch takes to leave the nozzles, at most. */
  maxSeconds: 1.6,
  perBubble: 0.07,
  launchSpeed: 300,
  /** Bubbles leave a nozzle in runs of one colour, this many long, so a batch has groups to aim at. */
  runMin: 2,
  runMax: 4,
};

/** Coins: what pops drop, to be swept up along the floor. */
export const COIN = {
  gravity: 1100,
  bounce: 0.35,
  /** How close the pointer must come to pick one up. */
  reach: 58,
  /** Past this many on the floor, a landing coin joins its neighbour. */
  max: 90,
  /** Seconds a coin lies before the coin magnet takes it, by level. */
  vacuumWait: [0, 6, 3, 1],
};

/** What a level of each of the levelled boosts adds. */
export const UPGRADE = {
  /** Richer soap: this much more for every bubble, per level. */
  value: 0.25,
  bellows: 0.2,
  heat: 0.2,
  gems: 0.2,
  finale: 0.5,
  giants: 0.25,
  fatGiant: 10,
  frenzy: 0.5,
};

/** Star perks: bought with soap stars, kept through every start over.  A star spent no longer adds to pay, so each is a choice. */
export interface Perk {
  id: string;
  name: string;
  /** Stars each level costs. */
  costs: number[];
  describe: (level: number) => string;
}

export const PERK = {
  /** Points a run starts with, per level of Pocket money. */
  pocket: [0, 500, 5000, 100000, 2000000],
  /** How much faster bubbles ripen, per level of Old soap. */
  ripen: 0.2,
  /** Seconds between the helper's purchases, by level. */
  helper: [0, 6, 2, 0.5],
  /** What a level of Star shine adds to each star's bonus. */
  shine: 0.02,
};

export const PERKS: Perk[] = [
  { id: "headstart", name: "Head start", costs: [2, 6, 20], describe: (l) => `A new run starts with the ${["Bubble Blower", "Bubble Generator", "Bubble Factory"][l]} already built` },
  { id: "colours", name: "Dyed in the wool", costs: [1, 2, 4, 8, 16], describe: (l) => `A new run starts with ${l + 1} colour${l ? "s" : ""} unlocked` },
  { id: "pocket", name: "Pocket money", costs: [1, 3, 8, 20], describe: (l) => `A new run starts with ${PERK.pocket[l + 1].toLocaleString("en")} points` },
  { id: "oldsoap", name: "Old soap", costs: [2, 4, 8, 14, 22], describe: (l) => `Bubbles ripen ${Math.round(PERK.ripen * (l + 1) * 100)}% faster, in every run` },
  { id: "helper", name: "Shop helper", costs: [5, 12, 25], describe: (l) => `A helper buys the cheapest boost for you every ${PERK.helper[l + 1]} s` },
  { id: "giantseed", name: "Giant seed", costs: [4, 10, 18], describe: (l) => `Giant jackpot bubbles are ${["twice", "three times", "four times"][l]} as common` },
  { id: "shine", name: "Star shine", costs: [6, 12, 20, 30, 45], describe: (l) => `Each star you keep adds ${Math.round((STARS.bonus + PERK.shine * (l + 1)) * 100)}% to every bubble's pay` },
];

/** The rare giant bubble. */
export const JACKPOT = {
  /** One bubble in this many, once a machine is owned. */
  oneIn: 220,
  pays: 50,
  radius: 1.7,
};

/** What a long chain pays on top when it ends: this share of what it earned, per pop, up to the cap. */
export const CHAIN_BONUS = { from: 10, perPop: 0.01, cap: 1 };

/** Starting over for soap stars. */
export const STARS = {
  /** Machine tier from which starting over is offered. */
  tier: 2,
  /** Stars for a run are the cube root of its points over this. */
  per: 250000,
  /** What each star adds to every bubble's pay. */
  bonus: 0.05,
};

export const PHYSICS = {
  step: 1 / 60,
  drag: 1.6,
  wander: 16,
  push: 15,
};


/** A feat that pays soap stars the first time it is done. */
export interface Achievement {
  id: string;
  name: string;
  /** What to do, in words. */
  text: string;
  stars: number;
  /** Which number it watches, and how far that has to get. */
  stat: "pops" | "chain" | "bubble" | "points" | "tier" | "jackpots" | "rebirths" | "unlocks" | "spikes" | "colours";
  goal: number;
}

const feat = (stat: Achievement["stat"], goal: number, stars: number, name: string, text: string): Achievement =>
  ({ id: `${stat}-${goal}`, name, text, stars, stat, goal });

export const ACHIEVEMENTS: Achievement[] = [
  feat("pops", 100, 1, "First hundred", "Pop 100 bubbles"),
  feat("pops", 1000, 1, "Popper", "Pop 1,000 bubbles"),
  feat("pops", 10000, 1, "Pop star", "Pop 10,000 bubbles"),
  feat("pops", 100000, 2, "Pop idol", "Pop 100,000 bubbles"),
  feat("pops", 1000000, 3, "Pop legend", "Pop a million bubbles"),
  feat("chain", 10, 1, "Chain gang", "Make a chain of 10"),
  feat("chain", 25, 1, "Domino", "Make a chain of 25"),
  feat("chain", 50, 1, "Avalanche", "Make a chain of 50"),
  feat("chain", 100, 2, "Century", "Make a chain of 100"),
  feat("chain", 200, 3, "The whole room", "Make a chain of 200"),
  feat("bubble", 100, 1, "A good one", "Pop one bubble worth 100"),
  feat("bubble", 10000, 1, "A great one", "Pop one bubble worth 10,000"),
  feat("bubble", 1000000, 2, "Million bubble", "Pop one bubble worth a million"),
  feat("bubble", 1000000000, 3, "Billion bubble", "Pop one bubble worth a billion"),
  feat("points", 10000, 1, "Pocket change", "Earn 10,000 points in all"),
  feat("points", 1000000, 1, "Millionaire", "Earn a million points in all"),
  feat("points", 1000000000, 2, "Billionaire", "Earn a billion points in all"),
  feat("points", 1000000000000, 3, "Trillionaire", "Earn a trillion points in all"),
  feat("tier", 1, 1, "Machine age", "Build the Bubble Blower"),
  feat("tier", 3, 1, "Factory floor", "Build the Bubble Factory"),
  feat("tier", 5, 2, "Quantum leap", "Build the Quantum Bubbler"),
  feat("tier", 8, 3, "To infinity", "Build the Infinity Bubbler"),
  feat("colours", 6, 1, "Full palette", "Unlock every colour"),
  feat("spikes", 4, 2, "Sharpest in town", "Buy the best spikes"),
  feat("jackpots", 1, 1, "Jackpot!", "Pop a giant"),
  feat("jackpots", 10, 2, "Giant slayer", "Pop 10 giants"),
  feat("jackpots", 50, 3, "Giant farmer", "Pop 50 giants"),
  feat("unlocks", 30, 1, "Collector", "Unlock 30 things"),
  feat("unlocks", 60, 2, "Hoarder", "Unlock 60 things"),
  feat("rebirths", 1, 2, "Born again", "Start over once"),
  feat("rebirths", 5, 3, "Old soul", "Start over five times"),
];
