// Fast feet in a boost and the Space jump, through the real keyboard:
//   node tools/feet.mjs <out prefix> [start: sea|swim|sky|jet|giant] [file]
// Holds Up and Shift, takes a burst of close crops of the duck, logs the leg joints; then presses Space and logs
// the jump (height, time in the air), then Space twice (second press in the air).
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = 'feet', start = 'sea', file = 'dist/dev.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
await page.goto('file://' + path.resolve(file) + '?play&start=' + start);
await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 60000 });
await page.waitForTimeout(1200);
const sample = (ms) => page.evaluate((ms) => new Promise((res) => {
  const L = [], t0 = performance.now();
  (function f() { const P = DV.P, j = DV.duck.joints; L.push([Math.round(performance.now() - t0), +P.pos.y.toFixed(2), P.grounded ? 1 : 0, P.mode, +(DV.duck.rig ? 0 : 0)]); if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(L); })();
}), ms);
const legs = (ms) => page.evaluate((ms) => new Promise((res) => {
  const L = [], t0 = performance.now(), A = DV.duck.angle, names = ['left hip pitch', 'left knee'];
  (function f() { L.push([+A[2].toFixed(3), +A[3].toFixed(3)]); if (performance.now() - t0 < ms) requestAnimationFrame(f); else res({ names, L }); })();
}), ms);
const R = { start };
// 1. boost: hold Up + Shift
await page.keyboard.down('ArrowUp'); await page.keyboard.down('Shift');
await page.waitForTimeout(900);
for (let i = 0; i < 6; i++) { await page.screenshot({ path: `${out}_${start}_${i}.png`, clip: { x: 440, y: 200, width: 400, height: 400 } }); }
const lg = await legs(700);
// how many times does the first leg joint change direction in 0.7 s
let turns = 0; for (let i = 2; i < lg.L.length; i++) { const a = lg.L[i - 1][0] - lg.L[i - 2][0], b = lg.L[i][0] - lg.L[i - 1][0]; if (a * b < 0) turns++; }
R.boost = { mode: await page.evaluate(() => DV.P.mode), kmh: await page.evaluate(() => Math.round(DV.P.speed * 3.6)), joint: lg.names[0], range: [Math.min(...lg.L.map((x) => x[0])), Math.max(...lg.L.map((x) => x[0]))], reversalsIn700ms: turns, frames: lg.L.length };
await page.keyboard.up('Shift'); await page.keyboard.up('ArrowUp');
await page.waitForTimeout(1500);
// 1b. from the side: run to the right of the screen before the camera has come round
if (await page.evaluate(() => DV.P.mode === 'walk')) {
  await page.keyboard.down('ArrowRight'); await page.keyboard.down('Shift');
  await page.waitForTimeout(260);
  for (let i = 0; i < 6; i++) await page.screenshot({ path: `${out}_${start}_side${i}.png`, clip: { x: 440, y: 200, width: 400, height: 400 } });
  await page.keyboard.up('Shift'); await page.keyboard.up('ArrowRight');
  await page.waitForTimeout(1500);
}
// 2. one jump (only means something when walking)
if (await page.evaluate(() => DV.P.mode === 'walk')) {
  const y0 = await page.evaluate(() => DV.P.pos.y);
  const pr = sample(2600); await page.waitForTimeout(100); await page.keyboard.press('Space');
  const L = await pr; const top = Math.max(...L.map((x) => x[1])); const air = L.filter((x) => !x[2]);
  R.jump = { rose: +(top - y0).toFixed(2), airMs: air.length ? air[air.length - 1][0] - air[0][0] : 0, endMode: L[L.length - 1][3] };
  await page.screenshot({ path: `${out}_${start}_jump.png` });
  // 3. Space twice
  await page.waitForTimeout(600);
  const pr2 = sample(1500); await page.waitForTimeout(100); await page.keyboard.press('Space'); await page.waitForTimeout(350); await page.keyboard.press('Space');
  const L2 = await pr2; R.twice = { endMode: L2[L2.length - 1][3], can: await page.evaluate(() => DV.P.can) };
}
console.log(JSON.stringify({ ...R, errs }));
await browser.close();
