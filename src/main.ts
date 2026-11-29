import { platform } from "./platform/opengame";
import { BUBBLE, TIERS, UNLOCK_TOTAL } from "./config/balance";
import { PopAudio } from "./audio/audio";
import { Game, MILESTONES } from "./game/game";
import type { Gadget, Settings } from "./game/types";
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
/** The page around the game (OpenGame) is resting it, or has it muted. */
let hostPaused = false;
let hostMuted = false;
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
  audio.setMuted(settings.muted || hostMuted);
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
      platform.track("machine_built", real.tier);
      relayout(true);
      view.machine.upgrade = 1;
      view.machine.surge = 1;
      view.cheer = 1;
    }
    save();
  },
  onStow: save,
  onGamble: (what, good) => {
    audio.chime(what === "dare" ? (good ? 9 : 3) : good ? 12 : 2);
    if (what !== "dare") vibrate(good ? [15, 30, 15] : [60]);
    save();
  },
  sunPage: () => view.sunPage(),
  sunMood(mood, seconds) {
    if (mood === "gloat") {
      view.gloat = seconds;
      view.sulk = 0;
    } else if (view.gloat <= 0) view.sulk = seconds;
  },
  note: (step) => audio.chime(step),
  onRebirth(stars) {
    void audio.unlock();
    for (let i = 0; i < 5; i++) window.setTimeout(() => audio.chime(3 + i * 2), i * 90);
    relayout(true);
    view.cheer = 1;
    ui.banner(`+${stars} soap star${stars === 1 ? "" : "s"}`, "everything pays more now");
    platform.track("started_over", real.stats.rebirths);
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

/** Coins near the pointer are picked up: sweep along the floor. */
function sweep(x: number, y: number): void {
  if (game.collectAt(x, y) > 0) void audio.unlock();
}

// ---------------------------------------------------------------- pointer

let drag: { gadget: Gadget; exit: boolean; startX: number; startY: number; moved: boolean; offX: number; offY: number } | null = null;

canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId);
  const p = view.toWorld(e.clientX, e.clientY);
  sweep(p.x, p.y);
  const hit = game.gadgetAt(p.x, p.y);
  if (hit) {
    const gp = game.gadgetPos(hit.gadget, hit.exit);
    drag = { gadget: hit.gadget, exit: hit.exit, startX: p.x, startY: p.y, moved: false, offX: gp.x - p.x, offY: gp.y - p.y };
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
  if (e.pointerType === "mouse") canvas.style.cursor = game.gadgetAt(p.x, p.y) ? "grab" : "default";
});

function release(): void {
  if (drag) {
    let changed = drag.moved;
    if (!drag.moved) {
      // a tap on a gadget turns or recolours it
      changed = game.tapGadget(drag.gadget.id);
    }
    if (changed) {
      tutorial?.moved();
      if (!tutorial) save();
    }
    drag = null;
    view.dragGadget = -1;
  }
}
canvas.addEventListener("pointerup", release);
canvas.addEventListener("pointercancel", release);

// ---------------------------------------------------------------- keyboard

window.addEventListener("keydown", (e) => {
  const tag = (e.target as HTMLElement).tagName;
  if (tag === "INPUT" || tag === "BUTTON" || ui.covered()) {
    if (e.key === "Escape" && ui.settingsOpen()) ui.closeSettings();
    else if (e.key === "Escape" && ui.shopOpen()) ui.toggleShop(false);
    return;
  }
  if (e.key === "b" || e.key === "B") { if (!e.repeat) hold(true); }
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
/** Seconds of slow motion left: the big moments get a beat to be seen. */
let slow = 0;

function frame(now: number): void {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (ui.covered()) {
    // a page covers the game: nothing moves and nothing needs painting
    if (holding) hold(false);
    requestAnimationFrame(frame);
    return;
  }
  if (hostPaused && holding) hold(false);
  if (!paused && !hostPaused) {
    if (holding && !game.producing) blow();
    slow = Math.max(0, slow - dt);
    game.step(slow > 0 && !view.reducedMotion ? dt * 0.3 : dt);
    const fx = game.fx.splice(0);
    let got = 0, gotX = 0, gotY = 0;
    view.consume(fx);
    const a = game.arena;
    let pops = 0;
    for (const f of fx) {
      if (f.kind === "pop") {
        // a wall of pops in one frame would be mush: the first few carry it
        if (pops++ < 6) {
          const size = (f.r - BUBBLE.minRadius) / (BUBBLE.maxRadius * 1.35 - BUBBLE.minRadius);
          audio.pop(size, ((f.x - a.x) / a.w) * 2 - 1, f.cause === "wall" ? 0.8 : 1);
        }
        dirty = true;
      } else if (f.kind === "coin") {
        dirty = true;
        got += f.value;
        gotX += f.x * f.value;
        gotY += f.y * f.value;
        if (now - coinAt > 70) {
          coinAt = now;
          audio.chime(5 + Math.min(7, Math.log10(f.value + 1) * 2));
        }
      } else if (f.kind === "milestone") {
        audio.chime(MILESTONES.indexOf(f.chain) * 2);
        vibrate([12, 30, 12]);
        if (f.chain >= 20) slow = 0.3;
      } else if (f.kind === "frenzyReady") audio.chime(9);
      else if (f.kind === "cascadeEnd") {
        ui.showResult(f.result);
        if (!tutorial) {
          platform.score("best_chain", real.stats.bestChain);
          platform.score("best_bubble", real.stats.bestBubble);
        }
      }
      else if (f.kind === "helped") dirty = true;
      else if (f.kind === "tantrum") {
        if (f.phase === "warn") {
          audio.chime(1);
          ui.banner({ gust: "Gust!", burn: "Sunburn!", crow: "Crow!", nap: "Sabotage!" }[f.what], "the sun has had enough of you");
          vibrate([30, 60, 30]);
        } else if (f.phase === "start" && f.what === "crow" && f.eaten) ui.toast("The crow ate", `−${fmt(f.eaten)}`);
        else if (f.phase === "start" && f.what === "nap") ui.toast("A gadget fell asleep", "tap it awake");
      } else if (f.kind === "dare") {
        if (f.phase === "offered") audio.chime(5);
        else if (f.phase === "won") { ui.banner("Dare won!", `+${fmt(f.points)}`); ui.sunPays(f.points); for (let i = 0; i < 3; i++) window.setTimeout(() => audio.chime(8 + i * 2), i * 80); }
        else if (f.phase === "lost") { ui.toast("Dare lost", `−${fmt(f.points)}`); view.gloat = 2.2; }
        else if (f.phase === "refused") ui.toast("The sun is annoyed", "grudge up");
      } else if (f.kind === "bet") {
        ui.banner(f.won ? "Bet won!" : "Bet lost", f.won ? `+${f.stars} ★` : `−${f.stars} ★`);
        dirty = true;
      } else if (f.kind === "mystery" && f.won) audio.chime(11);
      else if (f.kind === "achieved") {
        dirty = true;
        if (!tutorial) platform.unlock(real.achieved);
        audio.chime(8);
        window.setTimeout(() => audio.chime(12), 110);
        ui.toast(`✓ ${f.name}`, `+${f.stars} ★`);
      }
      else if (f.kind === "jackpot") {
        if (f.born) audio.chime(11);
        else {
          slow = 0.45;
          for (let i = 0; i < 4; i++) window.setTimeout(() => audio.chime(6 + i * 2), i * 70);
          vibrate([20, 40, 20, 40, 40]);
          ui.banner("Jackpot!", `+${f.points.toLocaleString("en")}`);
        }
      } else if (f.kind === "bonus") {
        audio.chime(10);
        if (f.chain >= 35) ui.banner(`Chain of ${f.chain}`, `bonus +${f.points.toLocaleString("en")}`);
      }
    }
    if (got > 0) {
      // what was just picked up flies to the points as one number
      const p = view.toPage(gotX / got, gotY / got);
      ui.fly(p.x, p.y, got);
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

// OpenGame's page, when the game is hosted there: it can rest the game and mute it.  Asked first, waited for never.
platform.start({
  onPause(p) { hostPaused = p; },
  onMute(m) { hostMuted = m; applySettings(); },
});
start();
// what was achieved before this visit, in case the page has not heard of it
platform.unlock(real.achieved);
requestAnimationFrame(() => platform.ready());
requestAnimationFrame(frame);

// The buttons' other faces (hover, pressed, greyed out) are separate pictures: fetch them now so the first press does not blink.
for (const colour of ["paper", "pink", "red", "green", "yellow", "tab"])
  for (const state of ["hover", "pressed", "disabled"]) new Image().src = `${import.meta.env.BASE_URL}ui/btn-${colour}-${state}.png`;
new Image().src = `${import.meta.env.BASE_URL}ui/switch-on.png`;
