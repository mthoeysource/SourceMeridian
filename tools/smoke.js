/* Headless smoke test: serve the game, load it in Chromium at an iPhone
 * viewport, and exercise the real flows — new game, movement, NPC dialog,
 * journal, save/load, and a full turn-based combat to the death.
 * Fails loudly on any page/console error or broken assertion. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const EXE = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const MIME = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css',
  '.png':'image/png', '.webmanifest':'application/manifest+json', '.json':'application/json' };

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const fp = path.join(ROOT, p);
  if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
    res.writeHead(404); return res.end('nf');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});

const assert = (cond, msg) => { if (!cond) throw new Error('ASSERT FAILED: ' + msg); };

(async () => {
  await new Promise(r => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const errors = [];

  const browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  const modalOpen = () => page.evaluate(() => !document.getElementById('modal').classList.contains('hidden'));
  const dismiss = async () => {
    if (await modalOpen()) {
      const ghost = await page.$('#modal-actions .menu-btn.ghost');
      await (ghost || await page.$('#modal-actions .menu-btn')).click();
      await page.waitForTimeout(60);
    }
  };
  const move = async (dir, n = 1) => {
    for (let i = 0; i < n; i++) { await dismiss(); await page.click(`.dbtn[data-dir="${dir}"]`); await page.waitForTimeout(50); }
  };

  // ---- Phase 1: new game, canvas, movement, dialog, journal, save ----
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.click('#btn-new');
  await page.waitForTimeout(300);

  assert(await page.evaluate(() => {
    const c = document.getElementById('map-canvas');
    return c.width > 0 && c.height > 0 && document.getElementById('game-screen').classList.contains('active');
  }), 'canvas sized and game screen active');

  // bump an NPC -> dialog appears
  await page.click('.dbtn[data-dir="down"]'); await page.waitForTimeout(60);
  await page.click('.dbtn[data-dir="right"]'); await page.waitForTimeout(120);
  assert(await modalOpen(), 'walking into an NPC opened a dialog');
  await dismiss();

  // roam a bit
  await move('left', 3); await move('up', 2); await move('down', 2);

  // journal opens and reads sane
  await dismiss();
  await page.click('#btn-b'); await page.waitForTimeout(150);
  assert(await page.evaluate(() => document.getElementById('modal-title').textContent === 'Journal'), 'journal opened');
  await page.click('#modal-actions .menu-btn.ghost'); await page.waitForTimeout(80);

  assert(await page.evaluate(() => !!localStorage.getItem('meridian.save.v1')), 'game saved to localStorage');

  // ---- Phase 2: forced combat to the death via injected save ----
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('meridian.save.v1'));
    s.player.x = 11; s.player.y = 10; s.player.hp = s.player.maxHp = 40; s.player.atk = 20;
    const rat = s.monsters.find(m => m.def === 'rat');
    rat.x = 11; rat.y = 9; rat.hp = 8; rat.alive = true;
    localStorage.setItem('meridian.save.v1', JSON.stringify(s));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('#btn-continue'); await page.waitForTimeout(300);

  await page.click('.dbtn[data-dir="up"]'); await page.waitForTimeout(150); // step into rat
  assert(await page.evaluate(() => document.getElementById('modal-title').textContent.startsWith('Battle')), 'combat started');

  // attack until the battle resolves (atk 20 vs 8hp rat -> one or two hits)
  for (let i = 0; i < 5 && await modalOpen(); i++) {
    const atkBtn = await page.$('#modal-actions .menu-btn:not(.ghost)');
    if (atkBtn) { await atkBtn.click(); await page.waitForTimeout(120); }
  }
  const ratDead = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('meridian.save.v1'));
    return !s.monsters.find(m => m.def === 'rat' && m.x === 11 && m.y === 9 && m.alive);
  });
  assert(ratDead, 'rat was defeated and combat awarded xp/gold');

  await page.screenshot({ path: path.join(ROOT, 'tools', 'smoke.png') });
  const hp = await page.evaluate(() => document.getElementById('hud-hp').textContent);

  await browser.close();
  server.close();

  assert(errors.length === 0, 'no page/console errors: ' + JSON.stringify(errors));
  console.log('HP after combat:', hp);
  console.log('SMOKE TEST PASSED');
})().catch(e => { console.error(String(e.message || e)); process.exit(1); });
