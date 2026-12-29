// After the wings: is there a state where the keyboard cannot get the duck moving again?
//   node tools/stuck.mjs [file] [seed of the wander]
// The autopilot takes the wings; then real keys are pressed the way a player would, in many short random bouts
// (dash, let go, steer, dive, surface), and every half second the state is logged. A bout that ends with the duck
// having moved less than 1 m in 1.5 s while Up + Shift are held is reported.
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [file = 'dist/dev.html', seed = '1', bouts = '40'] = process.argv.slice(2);
let sd = +seed; const rnd = () => { sd = (sd * 1664525 + 1013904223) % 4294967296; return sd / 4294967296; };
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 })).newPage();
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
await page.goto('file://' + path.resolve(file) + '?play&start=swim&q=2');
await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 60000 });
await page.evaluate(() => { DV.pilot = true; });
await page.waitForFunction(() => DV.P.can.fly, null, { timeout: 90000 });
await page.evaluate(() => { DV.pilot = false; DV.auto.on = false; });
const st = () => page.evaluate(() => { const P = DV.P; return { m: P.mode, x: +P.pos.x.toFixed(1), y: +P.pos.y.toFixed(2), z: +P.pos.z.toFixed(1), v: +P.speed.toFixed(1), g: P.grounded ? 1 : 0, fr: +(P.frozen || 0).toFixed(1), menu: document.body.className }; });
const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Shift', 'Space'];
const held = new Set();
const set = async (want) => { for (const k of keys) { if (want.includes(k) && !held.has(k)) { await page.keyboard.down(k); held.add(k); } if (!want.includes(k) && held.has(k)) { await page.keyboard.up(k); held.delete(k); } } };
const log = [], stuck = [];
log.push(['after wings', await st()]);
for (let i = 0; i < +bouts; i++) {
  const r = rnd();
  const want = r < 0.2 ? [] : r < 0.4 ? ['Shift'] : r < 0.55 ? ['ArrowUp'] : r < 0.7 ? ['ArrowDown', 'Shift'] : r < 0.8 ? ['ArrowLeft'] : r < 0.9 ? ['ArrowDown'] : ['ArrowUp', 'Shift'];
  await set(want); await page.waitForTimeout(400 + rnd() * 1400);
  log.push([want.join('+') || 'nothing', await st()]);
  // the probe: let go, then hold Up + Shift for 1.5 s: does the duck get going?
  if (i % 4 === 3) {
    await set([]); await page.waitForTimeout(900);
    const a = await st(); await set(['ArrowUp', 'Shift']); await page.waitForTimeout(1500); const b = await st();
    const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    log.push(['PROBE Up+Shift moved ' + d.toFixed(1) + ' m', b]);
    if (d < 1) stuck.push({ from: a, to: b });
    // and Shift alone
    await set([]); await page.waitForTimeout(900);
    const c = await st(); await set(['Shift']); await page.waitForTimeout(1500); const e = await st();
    const d2 = Math.hypot(e.x - c.x, e.y - c.y, e.z - c.z);
    log.push(['PROBE Shift alone moved ' + d2.toFixed(1) + ' m', e]);
    if (d2 < 1) stuck.push({ shiftOnly: true, from: c, to: e });
  }
}
await set([]);
for (const l of log) console.log(l[0].padEnd(34), JSON.stringify(l[1]));
console.log(JSON.stringify({ stuck, errs }));
await browser.close();
