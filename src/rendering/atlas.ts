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
/** A copy of a picture at a share of its size, so the frame loop never shrinks a big sheet. */
export function shrunk(img: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const x = c.getContext("2d")!;
  x.imageSmoothingQuality = "high";
  x.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

export class Atlas {
  private bubbles = new Image();
  private things = new Image();
  /** The bubble sheet at the sizes the screen needs, largest first; each half the one before. */
  private levels: { cell: number; img: HTMLCanvasElement }[] = [];
  /** The things sheet at screen size, and the share of the drawn size it is. */
  private small: CanvasImageSource = this.things;
  private share = 1;
  private fitted = 0;

  /**
   * Make copies of the sheets no bigger than this screen shows them.  Shrinking a 264 pixel cell to a
   * 40 pixel bubble on every draw is most of a frame on a phone; from a fitted copy it is next to nothing.
   */
  fit(scale: number, maxRadius: number): void {
    if (!this.ready() || Math.abs(scale - this.fitted) < this.fitted * 0.04) return;
    this.fitted = scale;
    const cols = this.bubbles.naturalWidth / meta.cell;
    const rows = this.bubbles.naturalHeight / meta.cell;
    this.levels = [];
    let cell = Math.min(meta.cell, Math.ceil(maxRadius * BUBBLE_CELL * scale));
    for (let i = 0; i < 3 && cell >= 24; i++) {
      this.levels.push({ cell, img: shrunk(this.bubbles, cols * cell, rows * cell) });
      cell = Math.ceil(cell / 2);
    }
    this.share = Math.min(1, scale);
    this.small = this.share < 0.95 ? shrunk(this.things, this.things.naturalWidth * this.share, this.things.naturalHeight * this.share) : this.things;
    if (this.small === this.things) this.share = 1;
  }

  constructor() {
    this.bubbles.src = "./sprites/bubbles.png";
    this.things.src = "./sprites/things.png";
  }

  ready(): boolean {
    return this.bubbles.complete && this.bubbles.naturalWidth > 0 && this.things.complete && this.things.naturalWidth > 0;
  }

  /** A bubble centred on x,y, its cell drawn w by h world units. */
  bubble(ctx: CanvasRenderingContext2D, colour: number, special: Special, scared: boolean, x: number, y: number, w: number, h: number): void {
    // the smallest copy that still has a pixel for every pixel on screen
    const need = Math.max(w, h) * this.fitted * 0.9;
    let img: CanvasImageSource = this.bubbles;
    let c = meta.cell;
    for (const l of this.levels) {
      if (l.cell < need && img !== this.bubbles) break;
      img = l.img;
      c = l.cell;
    }
    ctx.drawImage(img, (colour * 2 + (scared ? 1 : 0)) * c, ROW[special] * c, c, c, x - w / 2, y - h / 2, w, h);
  }

  /** A named sprite centred on x,y. */
  draw(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, o?: DrawOptions): void {
    const p = PLACES[name];
    if (!p) return;
    const w = (p.w / p.u) * (o?.sx ?? 1);
    const h = (p.h / p.u) * (o?.sy ?? 1);
    const alpha = o?.alpha ?? 1;
    const f = this.share;
    if (alpha !== 1) ctx.globalAlpha = alpha;
    if (o?.rot) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(o.rot);
      ctx.drawImage(this.small, p.x * f, p.y * f, p.w * f, p.h * f, -w / 2, -h / 2, w, h);
      ctx.restore();
    } else {
      ctx.drawImage(this.small, p.x * f, p.y * f, p.w * f, p.h * f, x - w / 2, y - h / 2, w, h);
    }
    if (alpha !== 1) ctx.globalAlpha = 1;
  }

  /** A sprite stretched over a box; inset skips that share of its width at each end (for a pipe's caps). */
  stretch(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, w: number, h: number, inset = 0): void {
    const p = PLACES[name];
    if (!p) return;
    const f = this.share;
    ctx.drawImage(this.small, (p.x + p.w * inset) * f, p.y * f, p.w * (1 - 2 * inset) * f, p.h * f, x, y, w, h);
  }
}
