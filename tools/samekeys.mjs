import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [file = 'dist/dev.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 })).newPage();
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
await page.goto('file://' + path.resolve(file) + '?play&start=sea&q=2');
await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 60000 });
await page.waitForTimeout(800);
// places: the ground height wanted, found by a scan round the start
const PLACES = { 'deep floor (-12 m)': [-14, -10], 'shallows (-0.9 m)': [-1.0, -0.8], 'dry land (+3 m)': [2, 5] };
const HAVE = { 'no parts': [], 'webbed feet': ['palms'], 'feet + wings': ['palms', 'wings'] };
const KEYS = [['Shift'], ['ArrowUp'], ['Space'], ['ArrowLeft'], ['ArrowUp', 'Shift']];
const rows = [];
for (const [pn, [lo, hi]] of Object.entries(PLACES)) for (const [hn, parts] of Object.entries(HAVE)) for (const ks of KEYS) {
  const ok = await page.evaluate(({ lo, hi, parts }) => {
    const P = DV.P, T = DV.terrain;
    let best = null;
    for (let r = 20; r < 3000 && !best; r += 15) for (let a = 0; a < 6.283; a += 0.12) { const x = Math.sin(a) * r, z = Math.cos(a) * r, h = T(x, z); if (h > lo && h < hi) { best = [x, z]; break; } }
    if (!best) return false;
    P.can.swim = parts.includes('palms'); P.can.fly = parts.includes('wings'); P.can.jet = false;
    DV.player.setMode('walk'); DV.player.place(best[0], best[1]); P.grounded = true; P.pitch = 0; P.yawRate = 0; P.runT = 0;
    return true;
  }, { lo, hi, parts });
  if (!ok) { rows.push([pn, hn, ks.join('+'), 'no such place found']); continue; }
  await page.waitForTimeout(350);
  const a = await page.evaluate(() => ({ x: DV.P.pos.x, y: DV.P.pos.y, z: DV.P.pos.z, yaw: DV.P.yaw }));
  for (const k of ks) await page.keyboard.down(k);
  await page.waitForTimeout(1600);
  const b = await page.evaluate(() => ({ x: DV.P.pos.x, y: DV.P.pos.y, z: DV.P.pos.z, yaw: DV.P.yaw, m: DV.P.mode, v: DV.P.speed }));
  for (const k of ks) await page.keyboard.up(k);
  const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  rows.push([pn, hn, ks.join('+'), `${b.m}, moved ${d.toFixed(1)} m, turned ${(b.yaw - a.yaw).toFixed(2)} rad, ${(b.v * 3.6).toFixed(0)} km/h`, d < 1 ? 'STAYED IN PLACE' : '']);
  await page.waitForTimeout(250);
}
for (const r of rows) console.log(r[0].padEnd(20), r[1].padEnd(13), r[2].padEnd(14), r[3], r[4] || '');
console.log(JSON.stringify({ stayed: rows.filter((r) => r[4]).length, errs }));
await browser.close();
