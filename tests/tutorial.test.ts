import { describe, expect, it } from "vitest";
import { Tutorial, TUTOR_STEPS } from "../src/tutorial/tutorial";

describe("tutorial", () => {
  it("can be played through from the first step to the last", () => {
    const t = new Tutorial();
    const g = t.game;
    g.setLayout({ x: 0, y: 0, w: 1300, h: 640 }, [{ x: 40, y: 600, dx: 0.5, dy: -0.87 }]);
    const run = (seconds: number, until: number) => {
      for (let i = 0; i < seconds * 60 && t.index < until; i++) {
        g.tick(1 / 60);
        t.observe(g.fx.splice(0));
        t.update();
      }
    };
    expect(g.blow()).toBe(true);
    run(2, 1);
    expect(t.index).toBe(1);
    run(40, 2); // one reaches the wall
    expect(t.index).toBe(2);
    run(3, 3);
    expect(g.collectAll()).toBeGreaterThan(0);
    run(0.1, 3);
    expect(t.index).toBe(3);
    run(40, 99);
    g.blow();
    run(3, 99);
    const b = g.bubbles.find((o) => o.life === "live")!;
    expect(g.click(b.x, b.y)).toBe(true);
    run(1, 4);
    expect(t.index).toBe(4);
    expect(g.buy("fan")).toBe(true);
    run(0.1, 5);
    t.moved();
    run(0.1, 6);
    expect(t.index).toBe(6);
    expect(g.buy("hoop-paint")).toBe(true);
    run(0.1, 7);
    const hoop = g.gadgets.find((o) => o.kind === "hoop")!;
    g.moveGadget(hoop.id, 700, 320);
    const p = g.gadgetPos(hoop);
    for (let k = 0; k < 4 && t.index < 8; k++) {
      const c = g.make(20, k % 4, "normal");
      Object.assign(c, { x: p.x - 80, y: p.y, prevX: p.x - 80 });
      g.bubbles.push(c);
      run(4, 8);
    }
    expect(t.index).toBe(TUTOR_STEPS.length - 1);
    expect(t.last).toBe(true);
  });

  it("lets every step be skipped", () => {
    const t = new Tutorial();
    for (let i = 0; i < 20; i++) t.next();
    expect(t.last).toBe(true);
  });
});
