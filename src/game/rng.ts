/** Seeded generator (mulberry32) so tests and replays are deterministic. */
export class Rng {
  private s: number;

  constructor(seed: number) {
    this.s = seed >>> 0;
  }

  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }

  int(n: number): number {
    return Math.floor(this.next() * n);
  }
}

/**
 * Hands out 0..n-1 in shuffled rounds, and never the same value twice in a
 * row, also where one round ends and the next begins.
 */
export class ShuffleBag {
  private bag: number[] = [];
  private last = -1;

  constructor(private n: number, private rand: () => number) {}

  next(): number {
    if (this.bag.length === 0) {
      this.bag = Array.from({ length: this.n }, (_, i) => i);
      for (let i = this.n - 1; i > 0; i--) {
        const j = Math.floor(this.rand() * (i + 1));
        [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
      }
      // The next value comes off the end: make sure it differs from the last one given.
      if (this.n > 1 && this.bag[this.n - 1] === this.last) {
        [this.bag[0], this.bag[this.n - 1]] = [this.bag[this.n - 1], this.bag[0]];
      }
    }
    this.last = this.bag.pop()!;
    return this.last;
  }
}
