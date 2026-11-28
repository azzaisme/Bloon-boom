import { ShuffleBag } from "../game/rng";

const SAMPLES = [1, 2, 3, 4, 5, 6].map((n) => `./audio/pop-0${n}.wav`);
const MAX_VOICES = 32;
/** Seconds between two pops at least, so a 100 pop cascade stays a texture, not a wall. */
const MIN_GAP = 0.012;

/**
 * The recorded pops, played through one mixer: a shuffled bag so no sample
 * repeats back to back, small rate and gain changes, a voice cap and a
 * compressor on the way out.
 */
export class PopAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private buffers: AudioBuffer[] = [];
  private bag = new ShuffleBag(SAMPLES.length, Math.random);
  private voices = 0;
  private lastAt = 0;
  private volume = 0.8;
  private muted = false;
  private loading = false;

  /** Call from a tap or key press: browsers allow sound only after one. */
  async unlock(): Promise<void> {
    if (this.ctx) {
      if (this.ctx.state === "suspended") await this.ctx.resume();
      return;
    }
    if (this.loading) return;
    this.loading = true;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 12;
    comp.ratio.value = 6;
    comp.attack.value = 0.003;
    comp.release.value = 0.12;
    this.master = ctx.createGain();
    this.master.connect(comp).connect(ctx.destination);
    this.ctx = ctx;
    this.apply();
    try {
      this.buffers = await Promise.all(
        SAMPLES.map(async (url) => ctx.decodeAudioData(await (await fetch(url)).arrayBuffer())),
      );
    } catch {
      this.buffers = [];
    }
  }

  setVolume(v: number): void {
    this.volume = v;
    this.apply();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    this.apply();
  }

  private apply(): void {
    if (this.ctx) this.master.gain.value = this.muted ? 0 : this.volume;
  }

  pause(): void {
    void this.ctx?.suspend();
  }

  resume(): void {
    void this.ctx?.resume();
  }

  /**
   * One pop.  `size` is 0 for the smallest bubble and 1 for the largest:
   * larger is deeper.  `pan` is -1 left to 1 right.
   */
  pop(size: number, pan: number, loud = 1): void {
    const ctx = this.ctx;
    if (!ctx || this.muted || this.buffers.length === 0 || ctx.state !== "running") return;
    const now = ctx.currentTime;
    if (this.voices >= MAX_VOICES || now - this.lastAt < MIN_GAP) return;
    this.lastAt = now;
    const src = ctx.createBufferSource();
    src.buffer = this.buffers[this.bag.next()];
    src.playbackRate.value = 1.12 - 0.24 * Math.max(0, Math.min(1, size)) + (Math.random() - 0.5) * 0.06;
    const gain = ctx.createGain();
    // quieter as more voices sound, so dense chains do not pile up
    gain.gain.value = loud * (0.55 + Math.random() * 0.25) / (1 + this.voices * 0.06);
    let out: AudioNode = gain;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan)) * 0.8;
      gain.connect(p);
      out = p;
    }
    src.connect(gain);
    out.connect(this.master);
    this.voices++;
    src.onended = () => {
      this.voices--;
    };
    src.start();
  }

  /** A soft two-note accent for milestones and purchases, apart from the pop layer. */
  chime(step: number): void {
    const ctx = this.ctx;
    if (!ctx || this.muted || ctx.state !== "running") return;
    const base = 392 * Math.pow(2, Math.min(step, 12) / 12);
    [base, base * 1.5].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      const t0 = ctx.currentTime + i * 0.07;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.09, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.4);
      o.connect(g).connect(this.master);
      o.start(t0);
      o.stop(t0 + 0.45);
    });
  }
}
