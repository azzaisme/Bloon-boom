import { ACHIEVEMENTS, PERKS, RISK, SPIKES, STARS, TIERS, UNLOCKS, UNLOCK_TOTAL, WHEEL, type UnlockGroup } from "../config/balance";
import type { Game } from "../game/game";
import type { CascadeResult, Settings } from "../game/types";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
export const fmt = (n: number) => Math.round(n).toLocaleString("en-GB");

export interface UiHooks {
  /** The blow button is held down, or let go. */
  onHold(down: boolean): void;
  onBought(kind: "tier" | "unlock"): void;
  /** A gadget was put away or brought out. */
  onStow(): void;
  /** A dare was answered, the wheel spun or a coin flipped: something to save, and to make a noise about. */
  onGamble(what: "dare" | "wheel" | "flip", good: boolean): void;
  /** Where the sun is on the page. */
  sunPage(): { x: number; y: number };
  /** The sun cackles over what it took, or sulks over what it lost, for this many seconds. */
  sunMood(mood: "gloat" | "sulk", seconds: number): void;
  /** A short note, higher for a bigger step. */
  note(step: number): void;
  /** Started over, for this many soap stars. */
  onRebirth(stars: number): void;
  onSettings(s: Settings): void;
  onReset(): void;
  /** The simulation stops while settings are open. */
  onPause(paused: boolean): void;
  onTutorial(action: "start" | "next" | "end"): void;
  /** Play pressed on the menu. */
  onPlay(): void;
  /** What the menu says about the saved game; empty when there is none. */
  menuNote(): string;
}

/** Where the klad pictures for the page live. */
const PIC = `${import.meta.env.BASE_URL}ui/`;

type Tab = "machine" | UnlockGroup | "stars";

export interface TutorView {
  step: number;
  of: number;
  text: string;
  nudge?: "blow" | "shop";
  last: boolean;
}

/** Soap bubbles drifting up behind a page: cut from the same klad sheet as the game's own. */
function floatBubbles(box: HTMLElement): void {
  for (let i = 0; i < 14; i++) {
    const b = document.createElement("i");
    const size = 36 + ((i * 53) % 90);
    b.style.cssText = `left:${(i * 37 + 5) % 96}%;width:${size}px;height:${size}px;background-position:${-((i * 3) % 7) * size}px 0;`
      + `background-size:${size * 7}px ${size}px;animation-duration:${9 + ((i * 7) % 11)}s;animation-delay:${-((i * 29) % 17)}s;--sway:${(i % 2 ? 1 : -1) * (12 + (i % 5) * 6)}px`;
    box.appendChild(b);
  }
}

/** The HUD, the controls, the shop and the settings: everything that is not the canvas. */
export class Ui {
  /** Set while the tutorial runs. */
  tutor: TutorView | null = null;
  private tab: Tab = "machine";
  private last = "";
  private shopKey = "";
  private resultTimer = 0;

  constructor(public game: Game, private settings: Settings, private hooks: UiHooks) {
    const blow = $("blow");
    blow.addEventListener("pointerdown", (e) => { e.preventDefault(); hooks.onHold(true); });
    blow.addEventListener("contextmenu", (e) => e.preventDefault()); // a long press must not open a menu
    blow.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) hooks.onHold(true); });
    blow.addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") hooks.onHold(false); });
    for (const up of ["pointerup", "pointercancel", "blur"]) window.addEventListener(up, () => hooks.onHold(false));
    $("open-shop").addEventListener("click", () => this.toggleShop());
    $("close-shop").addEventListener("click", () => this.toggleShop(false));
    document.querySelectorAll<HTMLButtonElement>(".tab").forEach((t) =>
      t.addEventListener("click", () => {
        this.tab = t.dataset.tab as Tab;
        this.shopKey = "";
        $("shop-list").scrollTop = 0;
      }));
    // tap a bar in the top row to be told what it is
    $("heat").addEventListener("click", () => this.toast("Frenzy bar", `every pop fills it; when full, your next chain pays ×${this.game.frenzyPay()}`));
    $("grudge").addEventListener("click", () => this.toast("The sun's temper", "it fills by itself; when full the sun throws a tantrum at your bubbles"));
    $("offers").addEventListener("click", (e) => {
      const act = (e.target as HTMLElement).closest<HTMLElement>("[data-act]")?.dataset.act;
      const g = this.game;
      const here = (e.target as HTMLElement).getBoundingClientRect();
      const from = { x: here.left + here.width / 2, y: here.top + here.height / 2 };
      if (act === "dare-yes" || act === "dare-no") {
        const took = g.answerDare(act === "dare-yes") && act === "dare-yes";
        this.hooks.onGamble("dare", act === "dare-yes");
        // the sun holds the stake until the dare is settled
        if (took) {
          this.sinking = performance.now() + 900;
          this.shower(this.walletAt(), this.hooks.sunPage(), 8);
        }
      } else if (act === "spin") {
        if (this.spinning) return;
        const r = g.spin();
        if (r) this.playSlots(r);
      } else if (act === "flip") {
        const stake = g.flipOffer ? Math.min(g.flipOffer.stake, g.wallet) : 0;
        const won = g.flip();
        if (won !== null) {
          this.hooks.onGamble("flip", won);
          if (won) this.payOut(from, stake, 10);
          else this.sunTakes(this.walletAt(), 12, 1.6);
        }
      }
      this.offerKey = "";
    });
    $("shop-list").addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-act]");
      if (btn) this.act(btn.dataset.act!, btn.dataset.id ?? "");
    });
    $("tutor-next").addEventListener("click", () => hooks.onTutorial(this.tutor?.last ? "end" : "next"));
    $("tutor-end").addEventListener("click", () => hooks.onTutorial("end"));

    const dialog = { close: () => this.page("settings", false) };
    $("open-settings").addEventListener("click", () => this.openSettings());
    $("close-settings").addEventListener("click", () => dialog.close());
    $("to-menu").addEventListener("click", () => {
      dialog.close();
      this.openMenu();
    });
    $("menu-settings").addEventListener("click", () => this.openSettings());
    $("menu-play").addEventListener("click", () => {
      this.page("menu", false);
      hooks.onPlay();
    });
    $("menu-tutorial").addEventListener("click", () => {
      this.page("menu", false);
      hooks.onTutorial("start");
    });
    for (const box of document.querySelectorAll<HTMLElement>(".page .float")) floatBubbles(box);
    const changed = () => {
      this.settings.volume = Number($<HTMLInputElement>("volume").value) / 100;
      this.settings.muted = $<HTMLInputElement>("muted").checked;
      this.settings.reducedMotion = $<HTMLInputElement>("reduced").checked;
      this.settings.haptics = $<HTMLInputElement>("haptics").checked;
      hooks.onSettings(this.settings);
    };
    for (const id of ["volume", "muted", "reduced", "haptics"]) $(id).addEventListener("input", changed);
    $("play-tutorial").addEventListener("click", () => {
      dialog.close();
      this.page("menu", false);
      hooks.onTutorial("start");
    });
    // asked twice in the page itself: some hosts never show a browser confirm box
    const reset = $<HTMLButtonElement>("reset");
    let armed = 0;
    reset.addEventListener("click", () => {
      if (performance.now() < armed) {
        dialog.close();
        hooks.onReset();
        return;
      }
      armed = performance.now() + 4000;
      reset.textContent = "Tap again to erase everything";
      window.setTimeout(() => { reset.textContent = "Reset progress"; }, 4000);
    });
  }

  /** Show or hide one of the pages that cover the game; the game stands still under them. */
  private page(id: "menu" | "settings", open: boolean): void {
    $(id).hidden = !open;
    this.hooks.onPause(this.covered());
  }

  /** True while the menu or the settings cover the game. */
  covered(): boolean {
    return !$("menu").hidden || !$("settings").hidden;
  }

  settingsOpen(): boolean {
    return !$("settings").hidden;
  }

  openSettings(): void {
    this.fillSettings();
    this.page("settings", true);
  }

  closeSettings(): void {
    this.page("settings", false);
  }

  openMenu(): void {
    const note = this.hooks.menuNote();
    $("menu-play").textContent = note ? "Continue" : "Play";
    $("menu-note").textContent = note;
    this.page("menu", true);
  }

  closeMenu(): void {
    this.page("menu", false);
  }

  private fillSettings(): void {
    $<HTMLInputElement>("volume").value = String(Math.round(this.settings.volume * 100));
    $<HTMLInputElement>("muted").checked = this.settings.muted;
    $<HTMLInputElement>("reduced").checked = this.settings.reducedMotion;
    $<HTMLInputElement>("haptics").checked = this.settings.haptics;
  }

  shopOpen(): boolean {
    return !$("shop").hidden;
  }

  toggleShop(open = !this.shopOpen()): void {
    $("shop").hidden = !open;
    this.shopKey = "";
    if (open) {
      if (this.tutor?.nudge === "shop") this.tab = this.game.level("fan") ? "hoops" : "gadgets";
      $("close-shop").focus();
    }
  }

  private act(act: string, id: string): void {
    const g = this.game;
    this.shopKey = "";
    if (act === "tier") {
      if (g.buyTier()) this.hooks.onBought("tier");
    } else if (act === "spikes") {
      if (g.buySpikes()) this.hooks.onBought("unlock");
    } else if (act === "buy") {
      if (g.buy(id)) this.hooks.onBought("unlock");
    } else if (act === "rebirth") {
      // asked twice: it takes everything but the stars
      if (performance.now() > this.rebirthArmed) this.rebirthArmed = performance.now() + 4000;
      else {
        this.rebirthArmed = 0;
        const gain = g.starsWaiting();
        if (g.rebirth()) this.hooks.onRebirth(gain);
      }
    } else if (act === "rebirth-bet") {
      if (performance.now() > this.betArmed) this.betArmed = performance.now() + 4000;
      else {
        this.betArmed = 0;
        const gain = g.starsWaiting();
        if (g.rebirthWithBet()) this.hooks.onRebirth(gain);
      }
    } else if (act === "perk") {
      if (g.buyPerk(id)) this.hooks.onBought("unlock");
    } else if (act === "stow" || act === "unstow") {
      // put the last one out away, or bring the first stowed one out
      const mine = g.gadgets.filter((o) => o.unlock === id);
      const gadget = act === "stow" ? mine.reverse().find((o) => !o.stowed) : mine.find((o) => o.stowed);
      if (gadget && g.toggleStow(gadget.id)) this.hooks.onStow();
    }
  }

  /** A big word across the arena, for the rare moments. */
  banner(text: string, small = ""): void {
    const el = $("banner");
    el.textContent = text;
    if (small) el.appendChild(Object.assign(document.createElement("small"), { textContent: small }));
    el.classList.remove("show");
    void el.offsetWidth; // start the animation again
    el.classList.add("show");
  }

  /** A small note that slides in at the top right, for a goal done. */
  toast(text: string, small: string): void {
    const el = Object.assign(document.createElement("div"), { className: "toast" });
    el.append(text, Object.assign(document.createElement("b"), { textContent: small }));
    $("toasts").appendChild(el);
    window.setTimeout(() => el.remove(), 3600);
  }

  private flying = 0;
  /** Coins picked up fly, as a number, from where they lay to the points. */
  fly(x: number, y: number, value: number): void {
    if (this.flying >= 10 || this.settings.reducedMotion) return;
    const to = $("wallet").getBoundingClientRect();
    const el = document.createElement("span");
    el.className = "fly";
    el.textContent = `+${fmt(value)}`;
    document.body.appendChild(el);
    this.flying++;
    const mid = { x: (x + to.left) / 2 + (Math.random() - 0.5) * 80, y: Math.min(y, to.top) - 40 - Math.random() * 60 };
    const anim = el.animate([
      { transform: `translate(${x}px, ${y}px) scale(1.3)`, opacity: 1 },
      { transform: `translate(${mid.x}px, ${mid.y}px) scale(1.1)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${to.left + 10}px, ${to.top}px) scale(0.6)`, opacity: 0.4 },
    ], { duration: 520 + Math.random() * 160, easing: "ease-in" });
    anim.onfinish = () => {
      el.remove();
      this.flying--;
      const stat = $("points-stat");
      stat.classList.remove("bump");
      void stat.offsetWidth;
      stat.classList.add("bump");
    };
  }

  /** The points shown: they roll up to what is owned instead of jumping. */
  private shown = -1;
  private rebirthArmed = 0;
  private betArmed = 0;
  private offerKey = "";
  private spinning = false;
  /** Points already owned that the counter has not been shown yet: winnings still on their way out of the machine. */
  private owed = 0;
  /** Until then the counter rolls down instead of dropping, so a stake is seen to leave. */
  private sinking = 0;

  private walletAt(): { x: number; y: number } {
    const r = $("wallet").getBoundingClientRect();
    return { x: r.left + Math.min(40, r.width / 2), y: r.top + r.height / 2 };
  }

  /** Coins (or a star) fly from one place on the page to another. */
  private shower(from: { x: number; y: number }, to: { x: number; y: number }, count: number, pic = "fly-coin", land?: () => void): void {
    if (this.settings.reducedMotion) {
      land?.();
      return;
    }
    for (let i = 0; i < count; i++) {
      const el = Object.assign(new Image(), { src: `${PIC}${pic}.png`, className: "flycoin", alt: "" });
      document.body.appendChild(el);
      const sx = from.x + (Math.random() - 0.5) * 36;
      const sy = from.y + (Math.random() - 0.5) * 20;
      const mx = (sx + to.x) / 2 + (Math.random() - 0.5) * 120;
      const my = Math.min(sy, to.y) - 30 - Math.random() * 70;
      const spin = (Math.random() - 0.5) * 720;
      const anim = el.animate([
        { transform: `translate(${sx}px, ${sy}px) scale(0.5) rotate(0deg)`, opacity: 0 },
        { transform: `translate(${sx}px, ${sy - 12}px) scale(1.1) rotate(${spin * 0.1}deg)`, opacity: 1, offset: 0.12 },
        { transform: `translate(${mx}px, ${my}px) scale(1.15) rotate(${spin * 0.55}deg)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${to.x}px, ${to.y}px) scale(0.55) rotate(${spin}deg)`, opacity: 0.7 },
      ], { duration: 620 + Math.random() * 260, delay: i * 38, easing: "ease-in-out", fill: "backwards" });
      anim.onfinish = () => {
        el.remove();
        if (i === 0 || i === count - 1 || i % 4 === 0) land?.();
      };
    }
  }

  private bumpPoints(bad = false): void {
    const stat = $("points-stat");
    stat.classList.remove("bump", "robbed");
    void stat.offsetWidth;
    stat.classList.add(bad ? "robbed" : "bump");
  }

  /** Winnings pour from somewhere into the points, which only then count them. */
  payOut(from: { x: number; y: number }, points: number, coins: number): void {
    this.owed += points;
    let paid = false;
    this.shower(from, this.walletAt(), coins, "fly-coin", () => {
      if (!paid) this.owed -= points;
      paid = true;
      this.bumpPoints();
      this.hooks.note(10);
    });
    this.hooks.sunMood("sulk", 2.6);
  }

  /** The sun pays up from where it hangs (a dare won). */
  sunPays(points: number): void {
    this.payOut(this.hooks.sunPage(), points, 18);
  }

  /** Coins are swept off to the sun, which is delighted. */
  sunTakes(from: { x: number; y: number }, coins: number, seconds: number): void {
    this.sinking = performance.now() + 900;
    this.bumpPoints(true);
    this.shower(from, this.hooks.sunPage(), coins);
    this.hooks.sunMood("gloat", seconds);
  }

  private slots: HTMLElement | null = null;
  private timers: number[] = [];
  private later(ms: number, run: () => void): void {
    this.timers.push(window.setTimeout(run, ms));
  }

  /**
   * The sun's slot machine.  The spin is already settled; this plays it out: the stake flies in, the lever drops, the reels
   * stop one by one, and then the winnings pour into the points or the sun makes off with the lot.
   */
  private playSlots(r: { slice: number; stake: number; won: number }): void {
    const ids = WHEEL.map((w) => w.id);
    const id = ids[r.slice];
    const still = this.settings.reducedMotion;
    this.spinning = true;
    this.offerKey = "";
    this.slots ??= $("stage").appendChild(Object.assign(document.createElement("div"), { id: "slots" }));
    const box = this.slots;
    box.className = "";
    box.innerHTML = `<div class="cab"><img class="body" src="${PIC}slots-body.png" alt=""><div class="marquee">The sun's slots</div>
      <div class="reels">${[0, 1, 2].map(() => `<div class="reel"><div class="strip"></div></div>`).join("")}</div>
      <div class="readout">${fmt(r.stake)} in…</div><img class="lever" src="${PIC}slots-lever.png" alt=""></div>`;
    void box.offsetWidth;
    box.classList.add("in");
    const cab = box.querySelector<HTMLElement>(".cab")!;
    const spot = (fx: number, fy: number) => {
      const c = cab.getBoundingClientRect();
      return { x: c.left + c.width * fx, y: c.top + c.height * fy };
    };
    // the stake goes in: the counter rolls down by it, and holds the winnings back until they pour out
    this.owed += r.won;
    this.sinking = performance.now() + 1200;
    if (!still) this.shower(this.walletAt(), spot(0.5, 0.12), 10);
    const strips = [...box.querySelectorAll<HTMLElement>(".strip")];
    const stops = [1150, 1650, 2250];
    strips.forEach((strip, i) => {
      const n = still ? 1 : 14 + i * 7;
      const tiles: string[] = [];
      for (let k = 0; k < n - 1; k++) tiles.push(ids[(k * 5 + i * 2 + ((k * k) % 3)) % ids.length]);
      tiles.push(id);
      strip.innerHTML = tiles.map((t) => `<img src="${PIC}reel-${t}.png" alt="">`).join("");
      if (still) return;
      strip.animate([{ transform: "translateY(0)" }, { transform: `translateY(${(-(n - 1) / n) * 100}%)` }],
        { duration: stops[i] - 300, delay: 300, easing: "cubic-bezier(0.18, 0.62, 0.3, 1.06)", fill: "both" });
      this.later(stops[i], () => {
        this.hooks.note(4 + i * 2);
        strip.parentElement!.classList.add("stopped");
      });
    });
    if (!still) this.later(180, () => box.querySelector(".lever")!.classList.add("pulled"));
    this.later(still ? 100 : stops[2] + 350, () => {
      const read = box.querySelector<HTMLElement>(".readout")!;
      const tray = spot(0.5, 0.85);
      const gain = r.won - r.stake;
      this.hooks.onGamble("wheel", r.won >= r.stake);
      if (id === "lose") {
        read.textContent = `The sun takes it  −${fmt(r.stake)}`;
        box.classList.add("lost");
        this.bumpPoints(true);
        this.shower(tray, this.hooks.sunPage(), 18);
        this.hooks.sunMood("gloat", 2.8);
      } else {
        read.textContent = id === "nap" ? "Stake back… and a gadget dozes off" : id === "star" ? "Stake back and a soap star!" : `${WHEEL[r.slice].name}!  +${fmt(gain)}`;
        box.classList.add(gain > 0 || id === "star" ? "won" : "even");
        this.owed -= r.won;
        this.payOut(tray, r.won, id === "triple" ? 30 : id === "double" ? 20 : id === "half" ? 14 : 8);
        if (id === "star") this.shower(tray, this.rectMid($("open-shop")), 1, "fly-star");
        if (id === "nap") this.hooks.sunMood("gloat", 1.4);
      }
      if (id === "lose") this.owed -= r.won;
      this.later(2500, () => {
        box.classList.remove("in");
        box.classList.add("out");
        this.later(260, () => {
          box.className = "";
          box.innerHTML = "";
          this.spinning = false;
          this.offerKey = "";
          this.timers.length = 0;
        });
      });
    });
  }

  private rectMid(el: HTMLElement): { x: number; y: number } {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  /** The sun's grudge in the top bar, and whatever it is offering just now: a dare, its wheel, a flip. */
  private offers(): void {
    const g = this.game;
    const bar = $("grudge");
    const on = g.menacing() && !this.tutor;
    bar.hidden = !on;
    if (!on) {
      if (this.offerKey) $("offers").innerHTML = this.offerKey = "";
      return;
    }
    $("grudge-fill").style.width = `${(g.tantrum ? 1 : g.grudge) * 100}%`;
    bar.classList.toggle("mad", !!g.tantrum || g.grudge > 0.85);
    const label = g.tantrum ? "Tantrum!" : `Tantrum in ${Math.max(1, Math.ceil((1 - g.grudge) * RISK.grudgeSeconds))} s`;
    if ($("grudge-label").textContent !== label) $("grudge-label").textContent = label;
    // Each card is built once and stays; only its numbers are rewritten.  (Rebuilding a card every tick replayed its
    // entrance, so it blinked, and a button could be swapped out from under a tap.)
    const d = g.dare;
    const cards: Array<{ id: string; html: () => string; vals: Record<string, string> }> = [];
    const v = (name: string) => `<span data-v="${name}"></span>`;
    if (d && !d.on) {
      cards.push({ id: "dare-offer", vals: { stake: fmt(d.stake), win: fmt(d.stake * RISK.darePays), left: `${Math.ceil(d.left)} s` },
        html: () => `<b>The sun dares you</b> Pop ${RISK.darePops} in ${RISK.dareSeconds} s. Stake ${v("stake")}, win ${v("win")}. <i>${v("left")}</i>
          <button class="btn small can" data-act="dare-yes">Take it</button><button class="btn small" data-act="dare-no">No</button>` });
    } else if (d) {
      cards.push({ id: "dare-on", vals: { pops: String(Math.max(0, d.pops)), left: `${Math.ceil(d.left)} s`, win: fmt(d.stake * RISK.darePays) },
        html: () => `<b>Dare</b> ${v("pops")} more to pop · <i>${v("left")}</i> · ${v("win")} if you make it` });
    }
    if (!this.spinning && g.wheelLeft > 0 && g.wheelStake() >= 1) {
      const total = WHEEL.reduce((n, w) => n + w.weight, 0);
      cards.push({ id: "slots-offer", vals: { stake: fmt(g.wheelStake()), left: `${Math.ceil(g.wheelLeft)} s` },
        html: () => `<img class="mini" src="${PIC}reel-lose.png" alt=""><b>The sun's slots</b> Stake ${v("stake")} (a quarter of your points). <i>${v("left")}</i>
          <button class="btn small can" data-act="spin">Pull</button><div class="slices">${WHEEL.map((w) => `<span>${Math.round((w.weight / total) * 100)}% ${w.name}</span>`).join("")}</div>` });
    }
    const f = g.flipOffer;
    if (f && Math.min(f.stake, Math.floor(g.wallet)) >= 1) {
      cards.push({ id: "flip-offer", vals: { stake: fmt(Math.min(f.stake, Math.floor(g.wallet))), left: `${Math.ceil(f.left)} s` },
        html: () => `<b>Double or nothing</b> ${v("stake")} of your points on a coin. <i>${v("left")}</i>
          <button class="btn small can" data-act="flip">Flip</button>` });
    }
    const box = $("offers");
    this.offerKey = cards.map((c) => c.id).join("|") || " ";
    for (const el of [...box.children] as HTMLElement[]) if (!cards.some((c) => c.id === el.dataset.card)) el.remove();
    for (const c of cards) {
      let el = box.querySelector<HTMLElement>(`[data-card="${c.id}"]`);
      if (!el) {
        el = Object.assign(document.createElement("div"), { className: `offer${c.id.startsWith("dare") ? " dare" : ""}`, innerHTML: c.html() });
        el.dataset.card = c.id;
        box.appendChild(el);
      }
      for (const [name, text] of Object.entries(c.vals)) {
        const span = el.querySelector<HTMLElement>(`[data-v="${name}"]`);
        if (span && span.textContent !== text) span.textContent = text;
      }
    }
  }

  showResult(r: CascadeResult): void {
    if (r.chain < 3) return;
    const el = $("result");
    el.textContent = `${r.frenzy ? "Frenzy! " : ""}Chain ${r.chain}  ·  +${fmt(r.points + r.bonus)}${r.multiplier > 1 ? `  ·  ×${r.multiplier}` : ""}`;
    el.classList.add("show");
    clearTimeout(this.resultTimer);
    this.resultTimer = window.setTimeout(() => el.classList.remove("show"), 2200);
  }


  /** Called every frame; touches the DOM only when something changed. */
  update(): void {
    const g = this.game;
    this.offers();
    const plan = g.batchPlan();
    const cap = g.capacity();
    const live = g.liveCount();
    const t = this.tutor;
    const lying = g.coins.reduce((n, c) => n + (c.rest ? 1 : 0), 0);
    const loose = lying ? g.loose() : 0;
    const key = [g.wallet, g.stats.lifetimePops, g.stats.bestChain, Math.round(g.heat), g.frenzyArmed, g.producing, g.tier,
      cap, live, plan.count, Math.round(plan.radius), Math.round(g.pressure * 100), g.collected(),
      t?.step, this.shopOpen(), loose].join("|");
    // the points roll: a fifth of the way there each frame, never short of a whole point
    const have = Math.max(0, g.wallet - this.owed);
    if (this.shown !== have) {
      const d = have - this.shown;
      if (this.shown < 0 || this.settings.reducedMotion || (d < 0 && performance.now() > this.sinking)) this.shown = have;
      else this.shown += d > 0 ? Math.max(1, Math.ceil(d * 0.2)) : Math.min(-1, Math.floor(d * 0.14));
      $("wallet").textContent = fmt(this.shown);
    }
    if (key !== this.last) {
      this.last = key;
      $("pops").textContent = fmt(g.stats.lifetimePops);
      $("best").textContent = fmt(g.stats.bestChain);
      $("collected").textContent = `${g.collected()} / ${UNLOCK_TOTAL}`;
      $("heat-fill").style.width = `${g.heat}%`;
      $("heat").classList.toggle("ready", g.frenzyArmed);
      $("heat-label").textContent = g.frenzyArmed ? `Frenzy ready: next chain ×${g.frenzyPay()}` : g.combo.frenzy && g.combo.chain > 0 ? "Frenzy!" : `Frenzy ×${g.frenzyPay()} · ${Math.round(g.heat)}%`;
      $("tier-name").textContent = t ? "Tutorial" : TIERS[g.tier].name + (g.stars ? `  ★ ${g.stars}` : "");
      $("capacity").textContent = `${live} / ${cap} bubbles${g.perSecond() ? ` · ${+g.perSecond().toFixed(1)} a second` : ""} · ${g.placed()} / ${g.slots()} gadgets out`;
      const full = plan.room === 0;
      // what there is to buy: a count on the shop button and its tabs, and how near the cheapest thing is
      const offers = t ? [] : g.offers();
      const can = offers.filter((o) => o.cost <= g.wallet);
      const badge = (el: HTMLElement, n: number) => (n ? el.setAttribute("data-badge", String(n)) : el.removeAttribute("data-badge"));
      const perks = PERKS.filter((p) => { const c = g.perkCost(p.id); return c !== null && c <= g.stars; }).length;
      badge($("open-shop"), can.length);
      document.querySelectorAll<HTMLElement>(".tab").forEach((el) => badge(el, el.dataset.tab === "stars" ? perks : can.filter((o) => o.tab === el.dataset.tab).length));
      const goal = offers.reduce<(typeof offers)[number] | null>((a, o) => (!a || o.cost < a.cost ? o : a), null);
      const near = goal ? Math.min(1, g.wallet / goal.cost) : 0;
      $("goal-fill").style.width = `${near * 100}%`;
      $("goal").classList.toggle("ready", near >= 1);
      const est = $("estimate");
      if (!goal) est.textContent = t ? "" : "everything is bought";
      else if (near >= 1) est.innerHTML = `<b>You can buy: ${goal.name}</b>`;
      else est.textContent = `Next: ${goal.name} · ${fmt(goal.cost)}`;
      const blow = $<HTMLButtonElement>("blow");
      // never disabled: a disabled button would swallow the press that starts the next hold
      blow.classList.toggle("full", full && !g.producing);
      blow.classList.toggle("nudge", t?.nudge === "blow" && !full && !g.producing);
      $("open-shop").classList.toggle("nudge", t?.nudge === "shop" && !this.shopOpen());

      const tutor = $("tutor");
      tutor.hidden = !t;
      if (t) {
        $("tutor-step").textContent = `Tutorial ${t.step} / ${t.of}`;
        $("tutor-text").textContent = t.text;
        $("tutor-next").textContent = t.last ? "Start playing" : "Skip step";
        $("tutor-end").hidden = t.last;
      }
      const hint = $("hint");
      const sweepNow = lying >= 6 || (lying > 0 && live === 0);
      hint.textContent = t ? "" : sweepNow ? `Sweep the floor: ${fmt(loose)} in coins` : live === 0 && !g.producing ? "Blow some bubbles" : "";
      hint.classList.toggle("nudge", !t && (sweepNow || live === 0));
      $("floor").textContent = loose ? `+${fmt(loose)}` : "";
    }
    if (this.shopOpen()) this.renderShop();
  }

  private renderShop(): void {
    const g = this.game;
    const key = [this.tab, ...PERKS.map((p) => g.perk(p.id)), g.achieved.size, this.tab === "stars" ? ACHIEVEMENTS.map((a) => Math.floor(Math.min(1, g.progress(a) / a.goal) * 50)).join("") : "", g.wallet, g.tier, g.spikes, g.stars, g.starsWaiting(), performance.now() < this.rebirthArmed, performance.now() < this.betArmed, g.bet ? Math.ceil((g.bet.by - g.runTime) / 10) : 0, ...g.gadgets.map((o) => (o.asleep ? 1 : 0)), g.placed(), ...UNLOCKS.map((u) => g.level(u.id)), ...g.gadgets.map((o) => (o.stowed ? 1 : 0))].join("|");
    if (key === this.shopKey) return;
    this.shopKey = key;
    document.querySelectorAll<HTMLButtonElement>(".tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === this.tab)));
    const buyButton = (cost: number, act: string, id: string) => {
      const afford = g.wallet >= cost;
      return `<button class="btn small ${afford ? "can" : ""}" data-act="${act}" data-id="${id}" ${afford ? "" : "disabled"}>${fmt(cost)}</button>`;
    };
    const item = (name: string, lvl: string, text: string, buttons: string, cls = "") =>
      `<div class="item ${cls}"><h3>${name}<span class="lvl">${lvl}</span></h3><div class="acts">${buttons}</div><p>${text}</p></div>`;
    const out: string[] = [];
    if (this.tab === "machine") {
      const next = TIERS[g.tier + 1];
      out.push(next
        ? item(next.name, `machine ${g.tier + 2} of ${TIERS.length}`, `${next.rule ? `${next.rule} ` : ""}Blows ${next.perSecond} ${next.perSecond === 1 ? "bubble" : "bubbles"} a second by itself (now ${TIERS[g.tier].perSecond}). Holds ${next.capacity} bubbles (now ${TIERS[g.tier].capacity}), ${next.nozzles} nozzles (now ${TIERS[g.tier].nozzles}), ${next.slots} gadgets out at once (now ${TIERS[g.tier].slots}). Opens new things in every tab.`, buyButton(next.cost, "tier", ""))
        : item(TIERS[g.tier].name, "top machine", `The machine is complete: ${TIERS[g.tier].perSecond} bubbles a second by itself.`, `<button class="btn small" disabled>Max</button>`));
      const spike = SPIKES[g.spikes + 1];
      const have = SPIKES[g.spikes];
      if (!spike) out.push(item(have.name, "top spikes", `The wall pays ×${have.pay} for every bubble it pops.`, `<button class="btn small" disabled>Max</button>`));
      else {
        const cost = g.nextSpikeCost();
        out.push(item(spike.name, `spikes ${g.spikes + 2} of ${SPIKES.length}`,
          `The spike wall pays ×${spike.pay} for every bubble it pops (now ×${have.pay}, ${have.name.toLowerCase()}).${cost === null ? ` Needs the ${TIERS[spike.tier].name}.` : ""}`,
          cost === null ? `<button class="btn small" disabled>Locked</button>` : buyButton(cost, "spikes", ""), cost === null ? "locked-item" : ""));
      }
      if (g.tier >= STARS.tier || g.stars > 0) {
        const gain = g.starsWaiting();
        const armed = performance.now() < this.rebirthArmed;
        const after = 1 + STARS.bonus * (g.stars + gain);
        out.push(item("Soap stars", g.stars ? `★ ${g.stars} · every bubble pays ×${g.starBonus().toFixed(1)}` : "start over, stronger",
          gain > 0
            ? `Start over now for ${gain} soap star${gain === 1 ? "" : "s"}: every bubble then pays ×${after.toFixed(1)}, for good. Points, machines and everything unlocked start again. The more you earn first, the more stars. Stars can also be spent on perks that last, in the ★ tab.`
            : g.tier < STARS.tier ? `Reach the ${TIERS[STARS.tier].name} to earn more stars.` : "Earn more points this run to earn a star.",
          `<button class="btn small ${gain > 0 ? "can" : ""}" data-act="rebirth" ${gain > 0 ? "" : "disabled"}>${armed ? "Sure?" : gain > 0 ? `+${gain} ★` : "0 ★"}</button>${
            g.risk && gain > 0 && g.betStake() >= 1
              ? `<button class="btn small" data-act="rebirth-bet" title="Start over and bet ${g.betStake()} of your stars that you reach the ${TIERS[Math.max(RISK.betTier, g.perk("headstart") + 1)].name} within ${RISK.betMinutes} minutes. Win and they come back doubled; lose and they are gone.">${performance.now() < this.betArmed ? "Sure?" : `Bet ${g.betStake()} ★`}</button>` : ""}`, "stars"));
        if (g.bet) out.push(item("Your bet", `${g.bet.stars} ★ at stake`, `Reach the ${TIERS[g.bet.tier].name} in the next ${Math.max(0, Math.ceil((g.bet.by - g.runTime) / 60))} min to win ${g.bet.stars * 2} ★. Miss it and they are gone.`, "", "stars"));
      }
      out.push(`<p class="note">Unlocked ${g.collected()} of ${UNLOCK_TOTAL}. Best single bubble: ${fmt(g.stats.bestBubble)} points.</p>`);
    } else if (this.tab === "stars") {
      out.push(`<p class="note">You hold ★ ${g.stars}: every bubble pays ×${g.starBonus().toFixed(2)}. Stars come from goals (below) and from starting over. Perks cost stars and last for good. A star you spend stops adding to pay, so choose.</p>`);
      for (const p of PERKS) {
        const l = g.perk(p.id);
        const cost = g.perkCost(p.id);
        out.push(item(p.name, `level ${l} of ${p.costs.length}`, cost === null ? "At its best." : p.describe(l),
          cost === null ? `<button class="btn small" disabled>Max</button>`
            : `<button class="btn small ${g.stars >= cost ? "can" : ""}" data-act="perk" data-id="${p.id}" ${g.stars >= cost ? "" : "disabled"}>${cost} ★</button>`, l ? "owned" : ""));
      }
      // goals: the nearest first, the done ones last
      const todo = ACHIEVEMENTS.filter((a) => !g.achieved.has(a.id)).sort((a, b) => g.progress(b) / b.goal - g.progress(a) / a.goal);
      out.push(`<p class="note">Goals: ${g.achieved.size} of ${ACHIEVEMENTS.length} done. Each pays stars the first time.</p>`);
      for (const a of todo) {
        const have = Math.min(a.goal, g.progress(a));
        out.push(`<div class="item goal"><h3>${a.name}<span class="lvl">+${a.stars} ★</span></h3><p>${a.text} · ${fmt(have)} / ${fmt(a.goal)}</p><i class="bar"><i style="width:${(have / a.goal) * 100}%"></i></i></div>`);
      }
      for (const a of ACHIEVEMENTS.filter((o) => g.achieved.has(o.id))) {
        out.push(`<div class="item goal done"><h3>✓ ${a.name}<span class="lvl">+${a.stars} ★</span></h3><p>${a.text}</p></div>`);
      }
    } else {
      const notes: Record<UnlockGroup, string> = {
        types: "Bubbles start clear. Each colour you unlock pays double the one before, but splits the batch: a wave only pops its own colour. Power bubbles have the shape of their power.",
        gadgets: `Gadgets sit in the arena. Drag them from square to square, one to a square; tap a fan or plank to turn it. Buy the same gadget again for another one. Out now: ${g.placed()} of ${g.slots()} (a bigger machine holds more).`,
        hoops: `A bubble that flies through a hoop is changed, while the hoop has charges. Charges refill each time you blow. Out now: ${g.placed()} of ${g.slots()}.`,
        boosts: "Boosts are bought in levels.",
      };
      out.push(`<p class="note">${notes[this.tab]}</p>`);
      for (const u of UNLOCKS.filter((o) => o.group === this.tab)) {
        const l = g.level(u.id);
        const many = u.max > 1;
        if (!g.available(u)) {
          const first = u.needs && !g.level(u.needs) ? UNLOCKS.find((o) => o.id === u.needs) : undefined;
          out.push(item(u.name, "", g.tier < u.tier ? `Comes with the ${TIERS[u.tier].name}.` : `Unlock ${first?.name.toLowerCase()} first.`, `<button class="btn small" disabled>Locked</button>`, "locked-item"));
          continue;
        }
        let buttons = "";
        const mine = g.gadgets.filter((o) => o.unlock === u.id);
        const gadget = mine[0];
        const placed = mine.filter((o) => !o.stowed).length;
        if (gadget) {
          const noRoom = g.placed() >= g.slots();
          if (placed < mine.length) buttons += `<button class="btn small" data-act="unstow" data-id="${u.id}" ${noRoom ? "disabled" : ""}>${noRoom ? "No room" : "Bring out"}</button>`;
          if (placed > 0) buttons += `<button class="btn small" data-act="stow" data-id="${u.id}">Put away</button>`;
        }
        if (l < u.max) buttons += buyButton(g.cost(u), "buy", u.id);
        else if (!gadget) buttons += `<button class="btn small" disabled>${many ? "Max" : "Owned"}</button>`;
        let lvl = many ? `level ${l} of ${u.max}` : l ? "owned" : "";
        if (u.gadget && !u.hoop) lvl = l ? `${l} of ${u.max} owned · ${placed} out` : `up to ${u.max}`;
        let text = u.describe(Math.min(l, u.max - 1));
        if (u.hoop) {
          const now = (u.charges ?? 0) + (u.chargesPerLevel ?? 0) * Math.max(0, l - 1);
          lvl += ` · ${now} charge${now === 1 ? "" : "s"}`;
          if (l > 0 && l < u.max) text += ` Next level: +${u.chargesPerLevel} charge${u.chargesPerLevel === 1 ? "" : "s"}.`;
        } else if (many && l >= u.max) text = "At its best.";
        out.push(item(u.name, lvl, text, buttons, l ? "owned" : ""));
      }
    }
    $("shop-list").innerHTML = out.join("");
  }
}
