import { og } from "@opengamehq/sdk";

/**
 * The game's side of OpenGame (opengame.io): pause and mute from the page around the game, achievements, two
 * leaderboards and a few events.  Nothing here is needed to play: outside OpenGame every call answers "unavailable"
 * and the game carries on, and no call is ever waited for.
 */
export interface PlatformHooks {
  /** The page rests the game (its poster is up, or the player switched away) or lets it go on. */
  onPause(paused: boolean): void;
  /** The page's own mute button. */
  onMute(muted: boolean): void;
}

let up: Promise<unknown> | null = null;
const sent = new Set<string>();
const best: Record<string, number> = {};
let scoreAt = 0;

export const platform = {
  /** Say hello to the page, before anything heavy loads.  Never rejects, never blocks. */
  start(hooks: PlatformHooks): void {
    try {
      up = og.init().catch(() => undefined);
      og.onPause(hooks.onPause);
      og.audio.onHostMute(hooks.onMute);
    } catch {
      up = null;
    }
  },

  /** The first frame the player can act in. */
  ready(): void {
    try {
      og.ready();
    } catch { /* not hosted */ }
  },

  /** Report achievements done, each once a visit.  A private preview and any other host just say no. */
  unlock(ids: Iterable<string>): void {
    if (!up) return;
    const fresh = [...ids].filter((id) => !sent.has(id));
    for (const id of fresh) sent.add(id);
    if (!fresh.length) return;
    void up.then(async () => {
      for (const id of fresh) {
        try {
          const r = await og.achievements.unlock(id);
          // not unlocked for want of a session (a preview, another host): leave it marked so it is not asked for every frame
          if (!r.ok && r.error === "network") sent.delete(id);
        } catch { /* the game keeps playing */ }
      }
    });
  },

  /** Put a personal best on a board, when it has grown, and not more than once every few seconds. */
  score(board: "best_chain" | "best_bubble", value: number): void {
    if (!up || !(value > (best[board] ?? 0))) return;
    const now = Date.now();
    if (now - scoreAt < 5000) return;
    scoreAt = now;
    best[board] = value;
    void up.then(() => og.leaderboard(board).submit(value)).catch(() => undefined);
  },

  /** A moment worth counting: a machine built, a start over. */
  track(name: "machine_built" | "started_over", level: number): void {
    try {
      og.track(name, { level });
    } catch { /* not hosted */ }
  },
};
