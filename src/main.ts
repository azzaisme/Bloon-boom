import { BUBBLE } from "./config/balance";
import { PopAudio } from "./audio/audio";
import { Game, MILESTONES } from "./game/game";
import type { Bubble, Hoop, Settings } from "./game/types";
import { computeLayout } from "./machine/layout";
import { clearSave, DEFAULT_SETTINGS, readSave, writeSave } from "./persistence/save";
import { View } from "./rendering/view";
import { Ui } from "./ui/ui";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const view = new View(canvas);
const audio = new PopAudio();

let game = new Game((Math.random() * 2 ** 31) | 0);
let settings: Settings = { ...DEFAULT_SETTINGS };
let paused = false;
let dirty = false;

function relayout(): void {
  const aspect = view.resize();
  const layout = computeLayout(aspect, game.tier);
  view.setLayout(layout);
  game.setLayout(layout.arena, layout.nozzles);
}

function applySettings(): void {
  audio.setVolume(settings.volume);
  audio.setMuted(settings.muted);
  view.reducedMotion = settings.reducedMotion || matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function save(): void {
  if (!game.stable()) {
    dirty = true; // written as soon as the bubbles settle
    return;
  }
  dirty = false;
  writeSave(game.save({ settings, tutorial: ui.tutorial }));
}

const ui = new Ui(game, settings, {
  onBlow: blow,
  onPressure(p) {
    game.setPressure(p);
    dirty = true;
  },
  onBought(kind) {
    void audio.unlock();
    audio.chime(kind === "tier" ? 7 : 2);
    if (kind === "tier") {
      relayout();
      view.machine.upgrade = 1;
      view.machine.surge = 1;
      view.cheer = 1;
    }
    save();
  },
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
});

function start(): void {
  const data = readSave();
  relayout();
  if (data) {
    game.load(data);
    Object.assign(settings, data.settings);
    ui.tutorial = data.tutorial;
    relayout(); // the tier decides the nozzles
    game.seed(Math.min(data.liveBubbles, game.capacity()));
  } else {
    game.seed(6, true);
  }
  applySettings();
}

function blow(): void {
  void audio.unlock();
  if (!game.blow()) return;
  view.blowing = 1.2;
  view.machine.surge = 1;
  if (ui.tutorial === 1) ui.tutorial = 2;
}

function vibrate(pattern: number | number[]): void {
  if (settings.haptics && "vibrate" in navigator) navigator.vibrate(pattern);
}

function pop(b: Bubble): void {
  void audio.unlock();
  if (!game.click(b.x, b.y)) return;
  view.hover = undefined;
  vibrate(8);
  if (ui.tutorial === 0) ui.tutorial = 1;
}

// ---------------------------------------------------------------- pointer

let drag: { hoop: Hoop; startX: number; startY: number; moved: boolean; offX: number; offY: number } | null = null;
let touchTarget: Bubble | undefined;

canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId);
  const p = view.toWorld(e.clientX, e.clientY);
  const bubble = game.bubbleAt(p.x, p.y);
  const hoop = game.phase === "AIMING" ? game.hoopAt(p.x, p.y) : undefined;
  if (hoop) {
    const hp = game.hoopPos(hoop);
    drag = { hoop, startX: p.x, startY: p.y, moved: false, offX: hp.x - p.x, offY: hp.y - p.y };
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
  if (drag) {
    if (Math.hypot(p.x - drag.startX, p.y - drag.startY) > 8) drag.moved = true;
    if (drag.moved) {
      game.moveHoop(drag.hoop.id, p.x + drag.offX, p.y + drag.offY);
      view.dragHoop = drag.hoop.id;
    }
    return;
  }
  const b = game.bubbleAt(p.x, p.y);
  if (e.pointerType === "mouse") {
    view.hover = b;
    canvas.style.cursor = game.phase === "AIMING" && game.hoopAt(p.x, p.y) ? "grab" : b ? "pointer" : "default";
  } else if (touchTarget && b !== touchTarget) {
    touchTarget = undefined;
    view.hover = undefined;
  }
});

function release(e: PointerEvent): void {
  if (drag) {
    const p = view.toWorld(e.clientX, e.clientY);
    if (drag.moved) save();
    else {
      // a tap on a hoop: pop the bubble under it if there is one, else change a paint hoop's colour
      const b = game.bubbleAt(p.x, p.y);
      if (b) pop(b);
      else if (game.cycleHoopColour(drag.hoop.id)) save();
    }
    drag = null;
    view.dragHoop = -1;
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
  if (tag === "INPUT" || tag === "BUTTON" || (document.getElementById("settings") as HTMLDialogElement).open) {
    if (e.key === "Escape" && ui.shopOpen()) ui.toggleShop(false);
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
  } else if (e.key === "b" || e.key === "B") blow();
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
  (window as unknown as Record<string, unknown>).popfinity = { get game() { return game; }, view, relayout };
}
let lastFrame = performance.now();
let frames = 0;
let worst = 0;
let fpsAt = lastFrame;
let lastPhase = game.phase;

function frame(now: number): void {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (!paused) {
    game.step(dt);
    const fx = game.fx.splice(0);
    view.consume(fx);
    const a = game.arena;
    for (const f of fx) {
      if (f.kind === "pop") {
        const size = (f.r - BUBBLE.minRadius) / (BUBBLE.maxRadius * 1.35 - BUBBLE.minRadius);
        audio.pop(size, ((f.x - a.x) / a.w) * 2 - 1, f.manual ? 1.2 : 1);
      } else if (f.kind === "milestone") {
        audio.chime(MILESTONES.indexOf(f.chain) * 2);
        vibrate([12, 30, 12]);
      } else if (f.kind === "frenzyReady") audio.chime(9);
      else if (f.kind === "cascadeEnd") ui.showResult(f.result);
    }
    view.update(dt);
    if (game.phase !== lastPhase) {
      lastPhase = game.phase;
      if (game.phase === "AIMING") save();
    } else if (dirty && game.stable() && frames === 0) save();
  }
  view.draw(game);
  ui.update();
  frames++;
  worst = Math.max(worst, dt * 1000);
  if (now - fpsAt >= 1000) {
    if (debug) debug.textContent = `${frames} fps · worst ${worst.toFixed(1)} ms · ${game.bubbles.length} bubbles · ${view.sprites.size()} sprites`;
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
    if (game.stable()) save();
    audio.pause();
  } else {
    lastFrame = performance.now();
    audio.resume();
  }
});
window.addEventListener("resize", relayout);
new ResizeObserver(relayout).observe(canvas);

start();
requestAnimationFrame(frame);
