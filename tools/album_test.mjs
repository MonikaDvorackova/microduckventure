// The creature album: a yeti framed, key C: the postcard names it, its photo goes on its row (gold: rare), the list says
// how many are in the album; a reload keeps it; a picture with no creature adds nothing.
//   node tools/album_test.mjs <out prefix> [file]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = '/tmp/album', file = 'dist/next.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-audio-output'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
const errs = []; page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
const url = 'file://' + path.resolve(file) + '?play&q=0&duck=plain&start=jet&fps=60';
await page.goto(url);
await page.waitForFunction(() => window.DV && DV.creatures && document.body.classList.contains('g'), null, { timeout: 90000 }); await page.waitForTimeout(800);
const R = { errs };
// 1. a picture of the sea only: nothing for the album
await page.keyboard.press('KeyC'); await page.waitForTimeout(900);
R.empty = await page.evaluate(() => ({ alt: (document.querySelector('#postcard img') || {}).alt || '', album: Object.keys(DV.save.album || {}) }));
await page.keyboard.press('Escape'); await page.waitForTimeout(400);
// 2. on foot near a yeti, the camera framing it
await page.evaluate(() => {
  const n = DV.creatures.nearest('yeti'), P = DV.P; let best = null;
  for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, x = n.x + Math.sin(a) * 9, z = n.z + Math.cos(a) * 9, h = DV.terrain(x, z), s = Math.abs(h - DV.terrain(n.x, n.z)) + (h < 0.4 ? 99 : 0); if (!best || s < best.s) best = { s, x, z }; }
  DV.free = null; DV.player.place(best.x, best.z); DV.player.setMode('walk'); P.grounded = true; P.vel.set(0, 0, 0); P.yaw = P.cam.yaw = Math.atan2(n.x - best.x, -(n.z - best.z)); P.pitch = 0;
});
await page.waitForTimeout(1500);
await page.evaluate(() => { const o = DV.creatures.pool.find((q) => q.on && q.c.id === 'yeti'), a = o.yaw + 0.6, x = o.x + Math.sin(a) * 9, z = o.z - Math.cos(a) * 9;
  DV.free = { pos: [x, Math.max(o.y + 2.6, DV.terrain(x, z) + 1.2), z], look: [o.x, o.y + 1.8, o.z], fov: 50 }; });
await page.waitForTimeout(700);
R.inView = await page.evaluate(() => DV.creatures.inView(DV.camera, innerWidth, innerHeight).map((b) => ({ id: b.c.id, ph: Math.round(b.ph) })));
await page.keyboard.press('KeyC'); await page.waitForTimeout(1200);
R.card = await page.evaluate(() => ({ alt: (document.querySelector('#postcard img') || {}).alt || '', album: Object.keys(DV.save.album || {}) }));
await page.screenshot({ path: `${out}_card.png` });
await page.keyboard.press('Escape'); await page.waitForTimeout(3500);
R.toast = await page.evaluate(() => { const t = document.querySelector('#toast, .toast'); return t ? t.textContent.replace(/\s+/g, ' ').trim().slice(0, 140) : ''; });
// 3. the list
await page.evaluate(() => { DV.free = null; }); await page.keyboard.press('Escape'); await page.waitForTimeout(600);
await page.evaluate(() => document.getElementById('creaturesBtn').click()); await page.waitForTimeout(500);
R.list = await page.evaluate(() => ({ n: document.getElementById('creaturesN').textContent, photos: [...document.querySelectorAll('#creaturesList i.ph')].length, gold: [...document.querySelectorAll('#creaturesList i.ph.gold')].length,
  row: ([...document.querySelectorAll('#creaturesList .trick')].find((r) => /Yeti/.test(r.textContent)) || {}).textContent }));
await page.screenshot({ path: `${out}_list.png` });
// 4. a reload keeps it
await page.goto(url); await page.waitForFunction(() => window.DV && DV.creatures, null, { timeout: 90000 }); await page.waitForTimeout(800);
R.reload = await page.evaluate(() => ({ album: Object.keys(DV.save.album || {}), photos: DV.creatures.photos }));
console.log(JSON.stringify(R));
await page.evaluate(() => localStorage.clear()); await browser.close();
