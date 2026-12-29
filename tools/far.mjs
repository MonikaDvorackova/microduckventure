// Far from home: does the picture hold? Stands the duck on the sea floor at a distance, lets it walk, and measures
// how much the picture changes between frames while NOTHING moves (paused game, camera still): any change is jitter.
//   node tools/far.mjs <out prefix> <distance in km> [file]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = 'far', km = '1000', file = 'dist/dev.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
await page.goto('file://' + path.resolve(file) + '?play&start=swim&q=0');
await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 60000 });
const found = await page.evaluate((km) => {
  const T = DV.terrain, d = km * 1000; let best = null;
  for (let r = 0; r < 4000 && !best; r += 20) for (let a = 0; a < 6.283; a += 0.2) { const x = d + Math.sin(a) * r, z = d * 0.37 + Math.cos(a) * r, h = T(x, z); if (h > -30 && h < -8) { best = [x, z, h]; break; } }
  if (!best) return null;
  DV.P.can.swim = false; DV.player.setMode('walk'); DV.player.place(best[0], best[1]); DV.P.grounded = true; return best;
}, +km);
await page.waitForTimeout(1500);
// walk forward 1.5 s with the real key, sampling the duck's height above the CPU ground and the frame-to-frame
// change of the vertical position (a steady walk on a smooth floor changes it smoothly)
await page.keyboard.down('ArrowUp');
const walk = await page.evaluate(() => new Promise((res) => {
  const L = [], t0 = performance.now();
  (function f() { const P = DV.P; L.push(P.pos.y - DV.terrain(P.pos.x, P.pos.z)); if (performance.now() - t0 < 1500) requestAnimationFrame(f); else res(L); })();
}));
await page.screenshot({ path: `${out}_${km}km_a.png` });
await page.waitForTimeout(120);
await page.screenshot({ path: `${out}_${km}km_b.png` });
await page.keyboard.up('ArrowUp');
const info = await page.evaluate(() => ({ pos: DV.P.pos.toArray().map((v) => +v.toFixed(2)), mode: DV.P.mode }));
console.log(JSON.stringify({ km: +km, found, standMin: +Math.min(...walk).toFixed(3), standMax: +Math.max(...walk).toFixed(3), info, errs }));
await browser.close();
