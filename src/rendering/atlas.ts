import type { Special } from "../game/types";
import meta from "./sprites.json";

interface Place { x: number; y: number; w: number; h: number; u: number }
const PLACES = meta.sprites as Record<string, Place>;
const ROW: Record<string, number> = Object.fromEntries(meta.powers.map((p, i) => [p, i]));

/** A bubble's whole cell, in units of its radius. */
export const BUBBLE_CELL = meta.cell / meta.r;

export interface DrawOptions {
  rot?: number;
  /** Scale across and down; 1 is the size it was drawn at. */
  sx?: number;
  sy?: number;
  alpha?: number;
}

/**
 * The two sheets drawn with klad (art/sprites.py): every bubble, and every
 * coin, spike, gadget, hoop and machine part.  The game paints nothing of
 * its own but effects.
 */
export class Atlas {
  private bubbles = new Image();
  private things = new Image();

  constructor() {
    this.bubbles.src = "./sprites/bubbles.png";
    this.things.src = "./sprites/things.png";
  }

  ready(): boolean {
    return this.bubbles.complete && this.bubbles.naturalWidth > 0 && this.things.complete && this.things.naturalWidth > 0;
  }

  /** A bubble centred on x,y, its cell drawn w by h world units. */
  bubble(ctx: CanvasRenderingContext2D, colour: number, special: Special, scared: boolean, x: number, y: number, w: number, h: number): void {
    const c = meta.cell;
    ctx.drawImage(this.bubbles, (colour * 2 + (scared ? 1 : 0)) * c, ROW[special] * c, c, c, x - w / 2, y - h / 2, w, h);
  }

  /** A named sprite centred on x,y. */
  draw(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, o?: DrawOptions): void {
    const p = PLACES[name];
    if (!p) return;
    const w = (p.w / p.u) * (o?.sx ?? 1);
    const h = (p.h / p.u) * (o?.sy ?? 1);
    const alpha = o?.alpha ?? 1;
    if (alpha !== 1) ctx.globalAlpha = alpha;
    if (o?.rot) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(o.rot);
      ctx.drawImage(this.things, p.x, p.y, p.w, p.h, -w / 2, -h / 2, w, h);
      ctx.restore();
    } else {
      ctx.drawImage(this.things, p.x, p.y, p.w, p.h, x - w / 2, y - h / 2, w, h);
    }
    if (alpha !== 1) ctx.globalAlpha = 1;
  }

  /** A sprite stretched over a box; inset skips that share of its width at each end (for a pipe's caps). */
  stretch(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, w: number, h: number, inset = 0): void {
    const p = PLACES[name];
    if (!p) return;
    ctx.drawImage(this.things, p.x + p.w * inset, p.y, p.w * (1 - 2 * inset), p.h, x, y, w, h);
  }
}
