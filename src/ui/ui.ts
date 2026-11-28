import { HOOPS, TIERS, UPGRADES, type HoopType, type UpgradeId } from "../config/balance";
import type { Game } from "../game/game";
import type { CascadeResult, Settings } from "../game/types";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const fmt = (n: number) => n.toLocaleString("en-GB");

export interface UiHooks {
  onBlow(): void;
  onPressure(p: number): void;
  onBought(kind: "tier" | "upgrade" | "hoop"): void;
  onSettings(s: Settings): void;
  onReset(): void;
  /** The simulation stops while settings are open. */
  onPause(paused: boolean): void;
}

type Tab = "machine" | "effects" | "hoops";

/** The HUD, the controls, the shop and the settings: everything that is not the canvas. */
export class Ui {
  tutorial = 0;
  private tab: Tab = "machine";
  private last = "";
  private shopKey = "";
  private resultTimer = 0;

  constructor(private game: Game, private settings: Settings, private hooks: UiHooks) {
    $("blow").addEventListener("click", () => hooks.onBlow());
    const pressure = $<HTMLInputElement>("pressure");
    pressure.addEventListener("input", () => hooks.onPressure(Number(pressure.value) / 100));
    $("open-shop").addEventListener("click", () => this.toggleShop());
    $("close-shop").addEventListener("click", () => this.toggleShop(false));
    document.querySelectorAll<HTMLButtonElement>(".tab").forEach((t) =>
      t.addEventListener("click", () => {
        this.tab = t.dataset.tab as Tab;
        this.shopKey = "";
      }));
    $("shop-list").addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-buy]");
      if (btn) this.buy(btn.dataset.buy!, btn.dataset.id!);
    });

    const dialog = $<HTMLDialogElement>("settings");
    $("open-settings").addEventListener("click", () => {
      this.fillSettings();
      dialog.showModal();
      hooks.onPause(true);
    });
    $("close-settings").addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => hooks.onPause(false));
    const changed = () => {
      this.settings.volume = Number($<HTMLInputElement>("volume").value) / 100;
      this.settings.muted = $<HTMLInputElement>("muted").checked;
      this.settings.reducedMotion = $<HTMLInputElement>("reduced").checked;
      this.settings.haptics = $<HTMLInputElement>("haptics").checked;
      hooks.onSettings(this.settings);
    };
    for (const id of ["volume", "muted", "reduced", "haptics"]) $(id).addEventListener("input", changed);
    $("reset").addEventListener("click", () => {
      if (confirm("Reset all progress? Points, machine, upgrades and hoops are lost.")) {
        dialog.close();
        hooks.onReset();
      }
    });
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
    if (open) $("close-shop").focus();
  }

  private buy(kind: string, id: string): void {
    const g = this.game;
    let ok = false;
    if (kind === "tier") ok = g.buyTier();
    else if (kind === "upgrade") ok = g.buyUpgrade(id as UpgradeId);
    else if (kind === "hoop") ok = g.buyHoop(id as HoopType);
    else if (kind === "hoop-up") ok = g.upgradeHoop(Number(id));
    if (!ok) return;
    if (this.tutorial === 2) this.tutorial = 3;
    this.shopKey = "";
    this.hooks.onBought(kind === "tier" ? "tier" : kind.startsWith("hoop") ? "hoop" : "upgrade");
  }

  showResult(r: CascadeResult): void {
    if (r.chain < 2) return;
    const el = $("result");
    el.textContent = `${r.frenzy ? "Frenzy! " : ""}Chain ${r.chain}  ·  +${fmt(r.points)}${r.multiplier > 1 ? `  ·  ×${r.multiplier}` : ""}`;
    el.classList.add("show");
    clearTimeout(this.resultTimer);
    this.resultTimer = window.setTimeout(() => el.classList.remove("show"), 2400);
  }

  /** Called every frame; touches the DOM only when something changed. */
  update(): void {
    const g = this.game;
    const plan = g.batchPlan();
    const cap = g.capacity();
    const live = g.liveCount();
    const key = [g.wallet, g.stats.lifetimePops, g.stats.bestChain, Math.round(g.heat), g.frenzyArmed, g.phase, g.tier,
      cap, live, plan.count, Math.round(plan.radius), Math.round(g.pressure * 100), this.tutorial, this.shopOpen()].join("|");
    if (key !== this.last) {
      this.last = key;
      $("wallet").textContent = fmt(g.wallet);
      $("pops").textContent = fmt(g.stats.lifetimePops);
      $("best").textContent = fmt(g.stats.bestChain);
      $("heat-fill").style.width = `${g.heat}%`;
      $("heat").classList.toggle("ready", g.frenzyArmed);
      $("heat-label").textContent = g.frenzyArmed ? "Frenzy ready: next pop ×2" : g.cascade.frenzy && g.phase === "RESOLVING" ? "Frenzy!" : "Heat";
      $("tier-name").textContent = TIERS[g.tier].name;
      $("capacity").textContent = `${live} / ${cap} bubbles · ${TIERS[g.tier].nozzles} nozzle${TIERS[g.tier].nozzles > 1 ? "s" : ""}`;
      $<HTMLInputElement>("pressure").value = String(Math.round(g.pressure * 100));
      $("pressure-value").textContent = `${Math.round(g.pressure * 100)}%`;
      const size = plan.radius > 40 ? "large" : plan.radius > 26 ? "medium" : plan.radius > 17 ? "small" : "tiny";
      $("estimate").textContent = plan.room === 0 ? "the machine is full" : `about ${plan.count} ${size} bubble${plan.count === 1 ? "" : "s"}`;
      const blow = $<HTMLButtonElement>("blow");
      blow.disabled = g.phase !== "AIMING" || plan.count === 0;
      blow.classList.toggle("nudge", this.tutorial === 1 && !blow.disabled);
      const shop = $<HTMLButtonElement>("open-shop");
      shop.classList.toggle("nudge", this.tutorial === 2 && !this.shopOpen() && g.wallet >= 8);

      const hint = $("hint");
      let text = "";
      let nudge = true;
      if (g.phase === "RESOLVING") { text = "Chain resolving…"; nudge = false; }
      else if (g.phase === "PRODUCING") { text = "Blowing…"; nudge = false; }
      else if (this.tutorial === 0) text = "Pop a bubble!";
      else if (this.tutorial === 1) text = "Press Blow for more bubbles";
      else if (this.tutorial === 2) text = g.wallet >= 8 ? "Open the Shop and buy something" : "Pop bubbles to earn points";
      else { text = live === 0 ? "Ready to blow" : "Choose a bubble"; nudge = false; }
      hint.textContent = text;
      hint.classList.toggle("nudge", nudge);
    }
    if (this.shopOpen()) this.renderShop();
  }

  private renderShop(): void {
    const g = this.game;
    const key = [this.tab, g.wallet, g.phase, g.tier, ...Object.values(g.levels), ...g.hoops.map((h) => `${h.type}${h.level}`)].join("|");
    if (key === this.shopKey) return;
    this.shopKey = key;
    document.querySelectorAll<HTMLButtonElement>(".tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === this.tab)));
    const can = g.canShop();
    const item = (name: string, lvl: string, text: string, cost: number | null, kind: string, id: string, label = "") => {
      const afford = cost !== null && g.wallet >= cost && can;
      const button = cost === null
        ? `<button class="btn small" disabled>${label || "Max"}</button>`
        : `<button class="btn small ${afford ? "can" : ""}" data-buy="${kind}" data-id="${id}" ${afford ? "" : "disabled"}>${fmt(cost)}</button>`;
      return `<div class="item"><h3>${name}<span class="lvl">${lvl}</span></h3>${button}<p>${text}</p></div>`;
    };
    const out: string[] = [];
    if (!can) out.push(`<p class="locked">Shop reopens when the bubbles settle</p>`);
    if (this.tab === "machine") {
      const next = TIERS[g.tier + 1];
      out.push(next
        ? item(next.name, `tier ${g.tier + 2} of ${TIERS.length}`, `Holds ${next.capacity} bubbles (now ${TIERS[g.tier].capacity}), ${next.nozzles} nozzles (now ${TIERS[g.tier].nozzles})`, next.cost, "tier", "")
        : item(TIERS[g.tier].name, "top tier", "The machine is complete.", null, "", ""));
    }
    if (this.tab !== "hoops") {
      for (const u of UPGRADES.filter((o) => o.tab === this.tab)) {
        const l = g.levels[u.id];
        out.push(item(u.name, `level ${l} of ${u.max}`, l >= u.max ? "At its best." : u.describe(l), l >= u.max ? null : g.upgradeCost(u.id), "upgrade", u.id));
      }
    } else {
      out.push(`<p class="note">Hoops float in the arena. Drag them where the bubbles fly: a bubble that passes through is changed. Charges refill each time you blow. Slots: ${g.hoops.length} of ${g.hoopSlots()} (more with a bigger machine).</p>`);
      for (const d of HOOPS) {
        const own = g.hoops.find((h) => h.type === d.type);
        if (own) {
          const top = own.level >= d.maxLevel;
          out.push(item(d.name, `level ${own.level} of ${d.maxLevel} · ${g.hoopCharges(own)} charges`, top ? d.describe : `${d.describe} Next level: +${d.chargesPerLevel} charge${d.chargesPerLevel > 1 ? "s" : ""}.`, top ? null : g.hoopUpgradeCost(own), "hoop-up", String(own.id)));
        } else if (g.hoops.length >= g.hoopSlots()) {
          out.push(item(d.name, `${d.charges} charges`, d.describe, null, "", "", "No slot"));
        } else {
          out.push(item(d.name, `${d.charges} charges`, d.describe, d.cost, "hoop", d.type));
        }
      }
    }
    $("shop-list").innerHTML = out.join("");
  }
}
