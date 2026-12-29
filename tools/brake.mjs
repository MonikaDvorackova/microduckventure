// The brake: in each vehicle, get going, hold Space 1.6 s, let go 1.5 s (must stay put), then press Shift (must go).
//   node tools/brake.mjs [file] [out prefix]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [file = 'dist/dev.html', out = ''] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const errs = [], rows = [];
for (const start of ['swim', 'sky', 'jet', 'space']) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
  page.on('console', (m) => { if (m.type() === 'error') errs.push(start + ': ' + m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errs.push(start + ': pageerror ' + e.message.slice(0, 300)));
  await page.goto('file://' + path.resolve(file) + '?play&start=' + start);
  await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 60000 });
  await page.waitForTimeout(700);
  const st = () => page.evaluate(() => ({ m: DV.P.mode, v: +(DV.P.speed * 3.6).toFixed(0), y: +DV.P.pos.y.toFixed(0), x: DV.P.pos.x, z: DV.P.pos.z, yy: DV.P.pos.y, yaw: DV.P.yaw }));
  await page.keyboard.down('Shift'); await page.waitForTimeout(1800); const a = await st(); await page.keyboard.up('Shift');
  await page.keyboard.down('Space'); await page.waitForTimeout(1600); const b = await st();
  await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(700); await page.keyboard.up('ArrowLeft'); const b2 = await st(); // turn while stopped
  await page.keyboard.up('Space'); await page.waitForTimeout(1500); const c = await st();
  if (out) await page.screenshot({ path: `${out}_${start}.png` });
  await page.keyboard.down('Shift'); await page.waitForTimeout(1200); const d = await st(); await page.keyboard.up('Shift');
  rows.push(`${start.padEnd(6)} boost ${a.m} ${a.v} km/h | Space 1.6 s: ${b.m} ${b.v} km/h | + Left 0.7 s: turned ${(b2.yaw - b.yaw).toFixed(2)} rad, ${b2.v} km/h | let go 1.5 s: ${c.m} ${c.v} km/h, drifted ${Math.hypot(c.x - b2.x, c.yy - b2.yy, c.z - b2.z).toFixed(1)} m | Shift again: ${d.m} ${d.v} km/h`);
  await page.close();
}
for (const r of rows) console.log(r);
console.log(JSON.stringify({ errs }));
await browser.close();
