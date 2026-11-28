// Renders the itch.io art from art.html, and takes the page's screenshots from a running build.
//   npm run build && npx vite preview --port 4173 &     (the screenshots need the game)
//   node art/itch/render.cjs
// Needs Playwright (npm i -D playwright, or any install that provides it).
const path = require("path");
const { chromium } = require("playwright");

const OUT = path.resolve(__dirname, "../../itch");
const GAME = process.env.GAME_URL || "http://localhost:4173/";

(async () => {
  const br = await chromium.launch();
  for (const [kind, w, h, scales] of [["cover", 630, 500, [1, 2]], ["banner", 1920, 480, [1]]]) {
    for (const scale of scales) {
      const pg = await (await br.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale })).newPage();
      await pg.goto("file://" + path.join(__dirname, "art.html") + "?kind=" + kind);
      await pg.evaluate(() => document.fonts.ready);
      await pg.waitForTimeout(400);
      await pg.locator("#art").screenshot({ path: path.join(OUT, kind + (scale > 1 ? "@2x" : "") + ".png") });
      await pg.close();
    }
  }
  // screenshots: the menu, the first bubbles, a busy machine, the shop
  const pg = await (await br.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
  const snap = (name) => pg.screenshot({ path: path.join(OUT, name + ".png") });
  const blow = async (n) => { for (let i = 0; i < n; i++) { await pg.evaluate(() => { const g = window.popfinity.game; if (!g.producing) g.blow(); }); await pg.waitForTimeout(350); } };
  await pg.goto(GAME);
  await pg.waitForTimeout(1500);
  await snap("screenshot-1-menu");
  await pg.goto(GAME + "?debug&play&notutorial");
  await pg.waitForTimeout(800);
  await pg.evaluate(() => { document.getElementById("debug").hidden = true; });
  await blow(8);
  await snap("screenshot-2-first-bubbles");
  await pg.evaluate(() => {
    const p = window.popfinity, g = p.game;
    g.tier = 3; g.wallet = 1e12;
    for (let c = 1; c <= 5; c++) g.unlocks["colour-" + c] = 1;
    for (const id of ["type-gold", "type-bonus", "type-bomb", "type-lightning", "type-heart", "fan", "bumper", "hoop-paint"]) g.buy(id);
    g.wallet = 48250; p.relayout();
  });
  await blow(16);
  await pg.evaluate(() => { const g = window.popfinity.game; const b = g.bubbles.find((o) => o.life === "live" && o.x > g.arena.x + g.arena.w * 0.5); if (b) g.click(b.x, b.y); });
  await pg.waitForTimeout(450);
  await snap("screenshot-3-chain");
  await blow(6);
  await pg.click("#open-shop");
  await pg.click('.tab[data-tab="types"]');
  await pg.waitForTimeout(300);
  await snap("screenshot-4-shop");
  await br.close();
})();
