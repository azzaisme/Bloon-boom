// Records the itch.io page's GIFs from a running build, frame by frame on a stepped clock so they come out smooth.
//   npm run build && npx vite preview --port 4173 &
//   node art/itch/gifs.cjs
// Needs Playwright and ffmpeg.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium } = require("playwright");

const OUT = path.resolve(__dirname, "../../itch");
const GAME = process.env.GAME_URL || "http://localhost:4173/";
const FPS = 20;
const W = 960, H = 540; // recorded size; the GIFs are scaled to 640 wide

function encode(dir, name, width = 640, colours = 128) {
  const filter = `fps=${FPS},scale=${width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=${colours}:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`;
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(dir, "f%04d.png"), "-vf", filter, path.join(OUT, name + ".gif")]);
  console.log(name, (fs.statSync(path.join(OUT, name + ".gif")).size / 1e6).toFixed(2) + " MB");
}

/** A page whose clock only moves when told to, and a recorder that steps it one frame at a time. */
async function stage(br, url) {
  const pg = await (await br.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
  await pg.clock.install();
  await pg.goto(url);
  await pg.clock.runFor(1500);
  await pg.evaluate(() => { const d = document.getElementById("debug"); if (d) d.style.display = "none"; });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "popfinity-gif-"));
  let n = 0;
  /** Record `seconds`, calling each(frame) before every frame. */
  const roll = async (seconds, each) => {
    for (let i = 0; i < seconds * FPS; i++) {
      if (each) await each(i);
      await pg.clock.runFor(1000 / FPS);
      await pg.screenshot({ path: path.join(dir, `f${String(n++).padStart(4, "0")}.png`) });
    }
  };
  /** Let time pass without recording. */
  const skip = (seconds) => pg.clock.runFor(seconds * 1000);
  return { pg, dir, roll, skip };
}

const centre = async (pg, sel) => { const b = await (await pg.$(sel)).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
/** Where a point of the game's world is on the page. */
const onPage = (pg, x, y) => pg.evaluate(([x, y]) => {
  const v = window.popfinity.view, c = document.getElementById("game"), r = c.getBoundingClientRect();
  const k = c.width / c.clientWidth / v.scale, offX = (c.width / v.scale - v.layout.w) / 2;
  return [r.left + (x + offX) / k, r.top + y / k];
}, [x, y]);

// node gifs.cjs            records everything
// node gifs.cjs banner     records only the named ones: blow, chains, menu, banner
const want = (name) => process.argv.length < 3 || process.argv.slice(2).includes(name);

(async () => {
  const br = await chromium.launch();

  // 1. the first minute: hold to blow, bubbles ripen and pop on the spikes, sweep up the coins
  if (want("blow")) {
    const { pg, dir, roll } = await stage(br, GAME + "?debug&play&notutorial");
    await pg.evaluate(() => { const g = window.popfinity.game; g.tier = 1; g.unlocks["colour-1"] = 1; window.popfinity.relayout(); });
    const [bx, by] = await centre(pg, "#blow");
    await pg.mouse.move(bx, by);
    await roll(0.5);
    await pg.mouse.down();
    await roll(2.5);
    await pg.mouse.up();
    await roll(5.5);
    // sweep the floor from right to left
    const a = await pg.evaluate(() => { const g = window.popfinity.game.arena; return [g.x, g.y, g.w, g.h]; });
    const [x1, y1] = await onPage(pg, a[0] + a[2] - 20, a[1] + a[3] - 12);
    const [x0] = await onPage(pg, a[0] + a[2] * 0.3, a[1] + a[3] - 12);
    await pg.mouse.move(x1, y1 - 60);
    await roll(1.5, (i) => pg.mouse.move(x1 + ((x0 - x1) * i) / (1.5 * FPS), y1));
    await roll(0.6);
    encode(dir, "gif-1-blow-and-collect");
    await pg.close();
  }

  // 2. a full machine and a chain: pop one bubble with a pin and watch its colour go
  if (want("chains")) {
    const { pg, dir, roll, skip } = await stage(br, GAME + "?debug&play&notutorial");
    await pg.evaluate(() => {
      const p = window.popfinity, g = p.game;
      g.tier = 3; g.wallet = 1e12;
      for (let c = 1; c <= 5; c++) g.unlocks["colour-" + c] = 1;
      for (const id of ["type-gold", "type-bonus", "type-bomb", "type-lightning", "type-heart", "fan", "bumper", "hoop-paint"]) g.buy(id);
      g.wallet = 48250; p.relayout();
    });
    const fill = () => pg.evaluate(() => { const g = window.popfinity.game; if (!g.producing) g.blow(); });
    for (let i = 0; i < 10; i++) { await fill(); await skip(0.35); }
    const pop = async () => {
      // the bubble with the most neighbours of its own colour
      const at = await pg.evaluate(() => {
        const g = window.popfinity.game; let best = null, most = -1;
        for (const b of g.bubbles) {
          if (b.life !== "live" || b.emerge < 1) continue;
          let n = 0;
          for (const o of g.bubbles) if (o !== b && o.colour === b.colour && Math.hypot(o.x - b.x, o.y - b.y) < 170) n++;
          if (n > most) { most = n; best = b; }
        }
        return best ? [best.x, best.y] : null;
      });
      if (!at) return;
      const [x, y] = await onPage(pg, at[0], at[1]);
      await pg.mouse.move(x, y);
      await pg.mouse.click(x, y);
    };
    await roll(1.2, (i) => (i % 7 === 0 ? fill() : null));
    await pop();
    await roll(1.6, (i) => (i % 7 === 0 ? fill() : null));
    await pop();
    await roll(1.6, (i) => (i % 7 === 0 ? fill() : null));
    await pop();
    await roll(1.4, (i) => (i % 7 === 0 ? fill() : null));
    encode(dir, "gif-2-chains", 480, 80); // busier picture: a little smaller to stay under itch's 3 MB
    await pg.close();
  }

  // 3. the menu, in real time (its bubbles are CSS animations, which a stepped clock does not drive)
  if (want("menu")) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "popfinity-gif-"));
    const ctx = await br.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, recordVideo: { dir, size: { width: W, height: H } } });
    const pg = await ctx.newPage();
    await pg.goto(GAME);
    await pg.waitForTimeout(7000);
    await ctx.close();
    const video = fs.readdirSync(dir).find((f) => f.endsWith(".webm"));
    const filter = `fps=15,scale=640:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`;
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", "1.5", "-t", "5", "-i", path.join(dir, video), "-vf", filter, path.join(OUT, "gif-3-menu.gif")]);
    console.log("gif-3-menu", (fs.statSync(path.join(OUT, "gif-3-menu.gif")).size / 1e6).toFixed(2) + " MB");
  }

  // 4. the banner, bobbing: art.html poses itself for any moment of a loop, so the last frame meets the first
  if (want("banner")) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "popfinity-gif-"));
    const pg = await (await br.newContext({ viewport: { width: 1920, height: 480 }, deviceScaleFactor: 0.5 })).newPage();
    await pg.goto("file://" + path.join(__dirname, "art.html") + "?kind=banner");
    await pg.evaluate(() => document.fonts.ready);
    await pg.waitForTimeout(400);
    const frames = 3 * FPS;
    for (let i = 0; i < frames; i++) {
      await pg.evaluate((t) => window.pose(t), i / frames);
      await pg.locator("#art").screenshot({ path: path.join(dir, `f${String(i).padStart(4, "0")}.png`) });
    }
    encode(dir, "banner", 960, 128);
    await pg.close();
  }
  await br.close();
})();
