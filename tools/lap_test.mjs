// The Time gem: one full lap on the Cheese Moon's train, with the real keys (Up and Shift held). How long it takes,
// how fast it gets, what the screen says on the way, the gem and its card at the end.
//   node tools/lap_test.mjs <out prefix> [file]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = 'lap', file = 'dist/next.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
await page.goto('file://' + path.resolve(file) + '?play&q=0&start=space&duck=plain');
await page.waitForFunction(() => window.DV && DV.P && DV.P.pos.y > 30000 && DV.space && DV.space.vehicles, null, { timeout: 90000 });
await page.waitForTimeout(1200);
const R = {};
await page.evaluate(() => {
  const s = DV.space, P = DV.P, v = s.vehicles.find((x) => x.rail), wd = s.worlds.find((x) => x.id === v.world);
  const star = DV.quest.items.find((q) => q.id === 'giant'); if (star) { star.r = 2; star.mag = 0; }
  const n = wd.c.clone().multiplyScalar(-1).normalize(), p = s.toLocal(wd.c.clone().addScaledVector(n, wd.r + 300));
  DV.player.place(p.x, p.z, p.y); DV.player.setMode('jet'); P.vel.set(0, 0, 0);
});
await page.waitForFunction(() => DV.space.world && DV.space.world.id === DV.space.vehicles.find((x) => x.rail).world, null, { timeout: 20000 });
await page.waitForTimeout(500);
await page.evaluate(() => {
  const P = DV.P, v = DV.space.vehicles.find((x) => x.rail), V3 = P.pos.constructor;
  const side = new V3(((v.size && v.size.width) || 1.6) * 0.5 + 1.6, 1.2, 0).applyQuaternion(v.group.quaternion), q = v.pos.clone().add(side);
  DV.player.place(q.x, q.z, q.y); DV.player.setMode('walk'); P.vel.set(0, 0, 0); const c = v.pos.clone().sub(P.pos); P.yaw = P.cam.yaw = Math.atan2(c.x, -c.z);
});
await page.waitForTimeout(1600);
await page.keyboard.press('Space'); await page.waitForTimeout(600);
R.in = await page.evaluate(() => ({ mode: DV.P.mode, veh: DV.P.veh && DV.P.veh.id, railKm: DV.P.veh && DV.P.veh.rail ? +(DV.P.veh.rail.length / 1000).toFixed(1) : null }));
await page.keyboard.down('ArrowUp'); await page.keyboard.down('Shift');
const t0 = Date.now(); R.marks = [];
for (const at of [5, 15, 30]) {
  await page.waitForTimeout(at * 1000 - (Date.now() - t0));
  R.marks.push(await page.evaluate(() => ({ kmh: Math.round(DV.P.speed * 3.6), pct: DV.lap.pct, tip: document.getElementById('gearTip').textContent, max: Math.round(DV.perf ? DV.perf.max : 0) })));
  await page.screenshot({ path: `${out}_${at}s.png` });
}
const got = await page.waitForFunction(() => DV.gems.by('time').got, null, { timeout: 240000 }).then(() => true, () => false);
R.lap = { got, secs: Math.round((Date.now() - t0) / 1000), kmh: await page.evaluate(() => Math.round(DV.P.speed * 3.6)), pct: await page.evaluate(() => DV.lap.pct) };
await page.waitForTimeout(900);
R.card = await page.evaluate(() => { const e = document.getElementById('gemCard'); return { on: e.classList.contains('on'), text: e.innerText.replace(/\n+/g, ' | ') }; });
await page.screenshot({ path: `${out}_card.png` });
// let go, then Space: the brake still stops it
await page.keyboard.up('ArrowUp'); await page.keyboard.up('Shift'); await page.keyboard.down('Space'); await page.waitForTimeout(4000);
R.braked = await page.evaluate(() => Math.round(DV.P.speed * 3.6)); await page.keyboard.up('Space');
R.pow = await page.evaluate(() => DV.P.pow.surge);
console.log(JSON.stringify({ ...R, errs: errs.slice(0, 8) }));
await browser.close();
