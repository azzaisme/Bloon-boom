import { SPIKES, TIERS, UNLOCKS, UNLOCK_TOTAL, type UnlockGroup } from "../config/balance";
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

type Tab = "machine" | UnlockGroup;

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
  private noPin = 0;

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
    } else if (act === "stow") {
      const gadget = g.gadgets.find((o) => o.unlock === id);
      if (gadget && g.toggleStow(gadget.id)) this.hooks.onStow();
    }
  }

  showResult(r: CascadeResult): void {
    if (r.chain < 3) return;
    const el = $("result");
    el.textContent = `${r.frenzy ? "Frenzy! " : ""}Chain ${r.chain}  ·  +${fmt(r.points)}${r.multiplier > 1 ? `  ·  ×${r.multiplier}` : ""}`;
    el.classList.add("show");
    clearTimeout(this.resultTimer);
    this.resultTimer = window.setTimeout(() => el.classList.remove("show"), 2200);
  }

  /** The player tried to pop with no pin left. */
  outOfPins(): void {
    this.noPin = performance.now() + 500;
  }

  /** Called every frame; touches the DOM only when something changed. */
  update(): void {
    const g = this.game;
    const plan = g.batchPlan();
    const cap = g.capacity();
    const live = g.liveCount();
    const pins = Math.floor(g.pins + 1e-6);
    const pinPart = Math.round((g.pins - pins) * 10);
    const t = this.tutor;
    const empty = performance.now() < this.noPin;
    const lying = g.coins.reduce((n, c) => n + (c.rest ? 1 : 0), 0);
    const loose = lying ? g.loose() : 0;
    const key = [g.wallet, g.stats.lifetimePops, g.stats.bestChain, Math.round(g.heat), g.frenzyArmed, g.producing, g.tier,
      cap, live, plan.count, Math.round(plan.radius), Math.round(g.pressure * 100), pins, pinPart, g.maxPins(), g.collected(),
      t?.step, this.shopOpen(), empty, loose].join("|");
    if (key !== this.last) {
      this.last = key;
      $("wallet").textContent = fmt(g.wallet);
      $("pops").textContent = fmt(g.stats.lifetimePops);
      $("best").textContent = fmt(g.stats.bestChain);
      $("collected").textContent = `${g.collected()} / ${UNLOCK_TOTAL}`;
      const max = g.maxPins();
      let pinHtml = "";
      for (let i = 0; i < max; i++) {
        const fill = i < pins ? 100 : i === pins ? pinPart * 10 : 0;
        pinHtml += `<i class="pin${fill >= 100 ? " full" : ""}" style="--fill:${fill}%"></i>`;
      }
      const pinBox = $("pins");
      if (pinBox.innerHTML !== pinHtml) pinBox.innerHTML = pinHtml;
      pinBox.setAttribute("aria-label", `${pins} of ${max} pins`);
      $("pin-stat").classList.toggle("empty", empty);
      $("heat-fill").style.width = `${g.heat}%`;
      $("heat").classList.toggle("ready", g.frenzyArmed);
      $("heat-label").textContent = g.frenzyArmed ? "Frenzy ready: next pop ×2" : g.combo.frenzy && g.combo.chain > 0 ? "Frenzy!" : "Heat";
      $("tier-name").textContent = t ? "Tutorial" : TIERS[g.tier].name;
      $("capacity").textContent = `${live} / ${cap} bubbles · ${g.placed()} / ${g.slots()} gadgets out`;
      const full = plan.room === 0;
      $("estimate").textContent = full ? "the machine is full" : `room for ${plan.room} more`;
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
      hint.textContent = t ? "" : empty ? "No pins left: they grow back" : sweepNow ? `Sweep the floor: ${fmt(loose)} in coins` : live === 0 && !g.producing ? "Blow some bubbles" : "";
      hint.classList.toggle("nudge", !t && !empty && (sweepNow || live === 0));
      $("floor").textContent = loose ? `+ ${fmt(loose)} on the floor` : "";
    }
    if (this.shopOpen()) this.renderShop();
  }

  private renderShop(): void {
    const g = this.game;
    const key = [this.tab, g.wallet, g.tier, g.spikes, g.placed(), ...UNLOCKS.map((u) => g.level(u.id)), ...g.gadgets.map((o) => (o.stowed ? 1 : 0))].join("|");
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
        ? item(next.name, `machine ${g.tier + 2} of ${TIERS.length}`, `Holds ${next.capacity} bubbles (now ${TIERS[g.tier].capacity}), ${next.nozzles} nozzles (now ${TIERS[g.tier].nozzles}), ${next.slots} gadgets out at once (now ${TIERS[g.tier].slots}). Opens new things in every tab.`, buyButton(next.cost, "tier", ""))
        : item(TIERS[g.tier].name, "top machine", "The machine is complete.", `<button class="btn small" disabled>Max</button>`));
      const spike = SPIKES[g.spikes + 1];
      const have = SPIKES[g.spikes];
      if (!spike) out.push(item(have.name, "top spikes", `The wall pays ×${have.pay} for every bubble it pops.`, `<button class="btn small" disabled>Max</button>`));
      else {
        const cost = g.nextSpikeCost();
        out.push(item(spike.name, `spikes ${g.spikes + 2} of ${SPIKES.length}`,
          `The spike wall pays ×${spike.pay} for every bubble it pops (now ×${have.pay}, ${have.name.toLowerCase()}).${cost === null ? ` Needs the ${TIERS[spike.tier].name}.` : ""}`,
          cost === null ? `<button class="btn small" disabled>Locked</button>` : buyButton(cost, "spikes", ""), cost === null ? "locked-item" : ""));
      }
      out.push(`<p class="note">Unlocked ${g.collected()} of ${UNLOCK_TOTAL}. Best single bubble: ${fmt(g.stats.bestBubble)} points.</p>`);
    } else {
      const notes: Record<UnlockGroup, string> = {
        types: "Bubbles start clear. Each colour you unlock pays double the one before, but splits the batch: a wave only pops its own colour. Power bubbles have the shape of their power.",
        gadgets: `Gadgets sit in the arena. Drag them anywhere; tap a fan or plank to turn it. Out now: ${g.placed()} of ${g.slots()} (a bigger machine holds more).`,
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
        const gadget = g.gadgets.find((o) => o.unlock === u.id);
        if (gadget) {
          const noRoom = gadget.stowed && g.placed() >= g.slots();
          buttons += `<button class="btn small" data-act="stow" data-id="${u.id}" ${noRoom ? "disabled" : ""}>${gadget.stowed ? (noRoom ? "No room" : "Bring out") : "Put away"}</button>`;
        }
        if (l < u.max) buttons += buyButton(g.cost(u), "buy", u.id);
        else if (!gadget) buttons += `<button class="btn small" disabled>${many ? "Max" : "Owned"}</button>`;
        let lvl = many ? `level ${l} of ${u.max}` : l ? "owned" : "";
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
