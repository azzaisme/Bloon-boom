import { BUBBLE, TIERS, UNLOCK_TOTAL } from "./config/balance";
import { PopAudio } from "./audio/audio";
import { Game, MILESTONES } from "./game/game";
import type { Bubble, Gadget, Settings } from "./game/types";
import { computeLayout } from "./machine/layout";
import { clearSave, DEFAULT_SETTINGS, readSave, writeSave } from "./persistence/save";
import { View } from "./rendering/view";
import { Tutorial, TUTOR_STEPS } from "./tutorial/tutorial";
import { fmt, Ui } from "./ui/ui";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const view = new View(canvas);
const audio = new PopAudio();

/** The player's own game, and the one on screen: the tutorial plays in a sandbox of its own. */
const real = new Game((Math.random() * 2 ** 31) | 0);
let game = real;
let tutorial: Tutorial | null = null;
let tutorialDone = false;
const settings: Settings = { ...DEFAULT_SETTINGS };
let paused = false;
let dirty = false;
let savedAt = 0;

const app = document.getElementById("app")!;

/** The game is always landscape: an upright screen gets the whole page turned on its side. */
function orient(): void {
  const w = document.documentElement.clientWidth;
  const h = document.documentElement.clientHeight;
  const upright = h > w * 1.05;
  view.rotated = upright;
  document.body.classList.toggle("rotated", upright);
  document.body.classList.toggle("compact", Math.min(w, h) < 540);
  app.style.width = upright ? `${h}px` : "";
  app.style.height = upright ? `${w}px` : "";
}

function relayout(force = false): void {
  orient();
  const aspect = view.resize();
  if (!aspect && !force) return; // same size as before: nothing to move
  const layout = computeLayout(aspect || (view.layout ? view.layout.w / view.layout.h : 16 / 9), game.tier);
  view.setLayout(layout);
  game.setLayout(layout.arena, layout.nozzles);
}

function applySettings(): void {
  audio.setVolume(settings.volume);
  audio.setMuted(settings.muted);
  view.reducedMotion = settings.reducedMotion || matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Only the real game is ever written: nothing done in the tutorial is kept. */
function save(): void {
  dirty = false;
  savedAt = performance.now();
  writeSave(real.save({ settings, tutorialDone }));
}

function show(g: Game): void {
  game = g;
  ui.game = g;
  view.hover = undefined;
  relayout(true);
}

function tutorView() {
  if (!tutorial) return null;
  const s = tutorial.step;
  return { step: tutorial.index + 1, of: TUTOR_STEPS.length, text: s.text, nudge: s.nudge, last: tutorial.last };
}

function startTutorial(): void {
  tutorial = new Tutorial();
  ui.toggleShop(false);
  show(tutorial.game);
  ui.tutor = tutorView();
}

function endTutorial(): void {
  tutorial = null;
  tutorialDone = true;
  ui.tutor = null;
  ui.toggleShop(false);
  show(real);
  save();
}

const ui = new Ui(game, settings, {
  onHold: hold,
  onBought(kind) {
    void audio.unlock();
    audio.chime(kind === "tier" ? 7 : 2);
    if (kind === "tier") {
      relayout(true);
      view.machine.upgrade = 1;
      view.machine.surge = 1;
      view.cheer = 1;
    }
    save();
  },
  onStow: save,
  onSettings() {
    applySettings();
    save();
  },
  onReset() {
    clearSave();
    location.reload();
  },
  onPause(p) {
    paused = p;
  },
  onPlay() {
    void audio.unlock();
    // a new player learns in the sandbox first; it can be ended at once
    if (!tutorialDone && !tutorial) startTutorial();
  },
  menuNote() {
    if (!tutorialDone && real.stats.lifetimePops === 0) return "";
    return `${TIERS[real.tier].name} · ${real.collected()} of ${UNLOCK_TOTAL} unlocked · ${fmt(real.wallet)} points`;
  },
  onTutorial(action) {
    if (action === "start") startTutorial();
    else if (action === "end") endTutorial();
    else if (tutorial) {
      tutorial.next();
      ui.tutor = tutorView();
    }
  },
});

function start(): void {
  const data = readSave();
  relayout();
  if (data) {
    real.load(data);
    Object.assign(settings, data.settings);
    tutorialDone = data.tutorialDone;
    relayout(true); // the machine decides the nozzles
  }
  applySettings();
  const query = new URLSearchParams(location.search);
  if (query.has("notutorial")) tutorialDone = true;
  // ?play goes straight to the game, past the menu
  if (query.has("play")) {
    ui.closeMenu();
    if (!tutorialDone) startTutorial();
  } else ui.openMenu();
}

/** True while the blow button or the B key is held: bubbles stream out until it is let go or the machine is full. */
let holding = false;

function hold(down: boolean): void {
  if (down === holding) return;
  holding = down;
  if (down) blow();
  else game.stopBlow();
}

window.addEventListener("keyup", (e) => { if (e.key === "b" || e.key === "B") hold(false); });

function blow(): void {
  void audio.unlock();
  if (!game.blow()) return;
  view.blowing = 1.2;
  view.machine.surge = 1;
}

function vibrate(pattern: number | number[]): void {
  if (settings.haptics && "vibrate" in navigator) navigator.vibrate(pattern);
}

function pop(b: Bubble): void {
  void audio.unlock();
  if (game.pins < 1) {
    ui.outOfPins();
    return;
  }
  if (!game.click(b.x, b.y)) return;
  view.hover = undefined;
  vibrate(8);
}

/** Coins near the pointer are picked up: sweep along the floor. */
function sweep(x: number, y: number): void {
  if (game.collectAt(x, y) > 0) void audio.unlock();
}

// ---------------------------------------------------------------- pointer

let drag: { gadget: Gadget; exit: boolean; startX: number; startY: number; moved: boolean; offX: number; offY: number } | null = null;
let touchTarget: Bubble | undefined;

canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId);
  const p = view.toWorld(e.clientX, e.clientY);
  sweep(p.x, p.y);
  const bubble = game.bubbleAt(p.x, p.y);
  const hit = game.gadgetAt(p.x, p.y);
  if (hit) {
    const gp = game.gadgetPos(hit.gadget, hit.exit);
    drag = { gadget: hit.gadget, exit: hit.exit, startX: p.x, startY: p.y, moved: false, offX: gp.x - p.x, offY: gp.y - p.y };
    return;
  }
  if (e.pointerType === "mouse") {
    if (bubble) pop(bubble);
  } else {
    // touch: hold to see the reach, lift to pop, slide off to cancel
    touchTarget = bubble;
    view.hover = bubble;
  }
});

canvas.addEventListener("pointermove", (e) => {
  const p = view.toWorld(e.clientX, e.clientY);
  if (!drag || !drag.moved) sweep(p.x, p.y);
  if (drag) {
    if (Math.hypot(p.x - drag.startX, p.y - drag.startY) > 8) drag.moved = true;
    if (drag.moved) {
      game.moveGadget(drag.gadget.id, p.x + drag.offX, p.y + drag.offY, drag.exit);
      view.dragGadget = drag.gadget.id;
    }
    return;
  }
  const b = game.bubbleAt(p.x, p.y);
  if (e.pointerType === "mouse") {
    view.hover = b;
    canvas.style.cursor = game.gadgetAt(p.x, p.y) ? "grab" : b ? "pointer" : "default";
  } else if (touchTarget && b !== touchTarget) {
    touchTarget = undefined;
    view.hover = undefined;
  }
});

function release(e: PointerEvent): void {
  if (drag) {
    const p = view.toWorld(e.clientX, e.clientY);
    let changed = drag.moved;
    if (!drag.moved) {
      // a tap on a gadget: pop the bubble under it if there is one, else turn or recolour it
      const b = game.bubbleAt(p.x, p.y);
      if (b) pop(b);
      else changed = game.tapGadget(drag.gadget.id);
    }
    if (changed) {
      tutorial?.moved();
      if (!tutorial) save();
    }
    drag = null;
    view.dragGadget = -1;
    return;
  }
  if (touchTarget && e.type === "pointerup") pop(touchTarget);
  touchTarget = undefined;
  if (e.pointerType !== "mouse") view.hover = undefined;
}
canvas.addEventListener("pointerup", release);
canvas.addEventListener("pointercancel", release);
canvas.addEventListener("pointerleave", () => {
  if (!drag && !touchTarget) view.hover = undefined;
});

// ---------------------------------------------------------------- keyboard

function nearestInDirection(dx: number, dy: number): Bubble | undefined {
  const from = view.hover ?? { x: game.arena.x + game.arena.w / 2, y: game.arena.y + game.arena.h / 2 };
  let best: Bubble | undefined;
  let bestScore = Infinity;
  for (const b of game.bubbles) {
    if (b.life !== "live" || b === view.hover) continue;
    const vx = b.x - from.x;
    const vy = b.y - from.y;
    const along = vx * dx + vy * dy;
    if (view.hover && along <= 0) continue;
    const across = Math.abs(vx * dy - vy * dx);
    const score = Math.abs(along) + across * 2.5;
    if (score < bestScore) {
      best = b;
      bestScore = score;
    }
  }
  return best;
}

window.addEventListener("keydown", (e) => {
  const tag = (e.target as HTMLElement).tagName;
  if (tag === "INPUT" || tag === "BUTTON" || ui.covered()) {
    if (e.key === "Escape" && ui.settingsOpen()) ui.closeSettings();
    else if (e.key === "Escape" && ui.shopOpen()) ui.toggleShop(false);
    return;
  }
  const dir: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (dir[e.key]) {
    const b = nearestInDirection(...dir[e.key]);
    if (b) view.hover = b;
    e.preventDefault();
  } else if (e.key === "Enter" || e.key === " ") {
    if (view.hover) pop(view.hover);
    e.preventDefault();
  } else if (e.key === "b" || e.key === "B") { if (!e.repeat) hold(true); }
  else if (e.key === "c" || e.key === "C") game.collectAll();
  else if (e.key === "s" || e.key === "S") ui.toggleShop();
  else if (e.key === "m" || e.key === "M") {
    settings.muted = !settings.muted;
    applySettings();
    save();
  } else if (e.key === "Escape") ui.toggleShop(false);
});

// ---------------------------------------------------------------- the loop

const debug = new URLSearchParams(location.search).has("debug") ? document.getElementById("debug")! : null;
if (debug) {
  debug.hidden = false;
  // a test hook: lets a profile run fill the machine and read the frame times
  (window as unknown as Record<string, unknown>).popfinity = {
    get game() { return game; }, get tutorial() { return tutorial; }, view, relayout: () => relayout(true), startTutorial, endTutorial,
  };
}
let lastFrame = performance.now();
let frames = 0;
let worst = 0;
let fpsAt = lastFrame;
let coinAt = 0;

function frame(now: number): void {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (ui.covered()) {
    // a page covers the game: nothing moves and nothing needs painting
    if (holding) hold(false);
    requestAnimationFrame(frame);
    return;
  }
  if (!paused) {
    if (holding && !game.producing) blow();
    game.step(dt);
    const fx = game.fx.splice(0);
    view.consume(fx);
    const a = game.arena;
    let pops = 0;
    for (const f of fx) {
      if (f.kind === "pop") {
        // a wall of pops in one frame would be mush: the first few carry it
        if (pops++ < 6) {
          const size = (f.r - BUBBLE.minRadius) / (BUBBLE.maxRadius * 1.35 - BUBBLE.minRadius);
          audio.pop(size, ((f.x - a.x) / a.w) * 2 - 1, f.cause === "manual" ? 1.2 : f.cause === "wall" ? 0.8 : 1);
        }
        dirty = true;
      } else if (f.kind === "coin") {
        dirty = true;
        if (now - coinAt > 70) {
          coinAt = now;
          audio.chime(5 + Math.min(7, Math.log10(f.value + 1) * 2));
        }
      } else if (f.kind === "milestone") {
        audio.chime(MILESTONES.indexOf(f.chain) * 2);
        vibrate([12, 30, 12]);
      } else if (f.kind === "frenzyReady") audio.chime(9);
      else if (f.kind === "cascadeEnd") ui.showResult(f.result);
    }
    if (tutorial) {
      tutorial.observe(fx);
      if (tutorial.update()) audio.chime(4);
      ui.tutor = tutorView();
    } else if (dirty && now - savedAt > 3000) save();
    view.update(dt);
  }
  view.draw(game);
  ui.update();
  frames++;
  worst = Math.max(worst, dt * 1000);
  if (now - fpsAt >= 1000) {
    if (debug) debug.textContent = `${frames} fps · worst ${worst.toFixed(1)} ms · ${game.bubbles.length} bubbles`;
    (window as unknown as Record<string, unknown>).popfinityFps = { fps: frames, worst };
    frames = 0;
    worst = 0;
    fpsAt = now;
  }
  requestAnimationFrame(frame);
}

// A hidden tab stops the clock: nothing pops while nobody is looking.
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (!tutorial) save();
    audio.pause();
  } else {
    lastFrame = performance.now();
    audio.resume();
  }
});
window.addEventListener("resize", () => relayout());
new ResizeObserver(() => relayout()).observe(canvas);

start();
requestAnimationFrame(frame);
