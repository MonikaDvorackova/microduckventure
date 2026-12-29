import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = '/tmp/station', file = 'dist/next.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-audio-output'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
await page.goto('file://' + path.resolve(file) + '?play&q=0&start=space&duck=plain&fps=60');
await page.waitForFunction(() => window.DV && DV.P && DV.P.pos.y > 30000 && DV.space && DV.space.vehicles, null, { timeout: 90000 });
await page.waitForTimeout(1200);
const R = { errs };
const toast = () => page.evaluate(() => { const t = document.querySelector('#toast, .toast'); return t ? t.textContent.replace(/\s+/g, ' ').trim().slice(0, 120) : ''; });
const st = () => page.evaluate(() => { const P = DV.P, v = P.veh; if (!v || !v.rail) return { mode: P.mode };
  const sts = v.rail.stations, near = sts.map((q) => ({ n: q.name, d: +v.rail.delta(v.s, q.s).toFixed(2) })).sort((a, b) => Math.abs(a.d) - Math.abs(b.d))[0];
  return { mode: P.mode, drv: +P.drv.toFixed(2), s: +v.s.toFixed(1), station: P.station ? P.station.name : null, near, boost: v.boost !== undefined ? +(+v.boost).toFixed(2) : null }; });
// to the Cheese Moon, beside the train, on board (Space beside it)
await page.evaluate(() => {
  const s = DV.space, P = DV.P, v = s.vehicles.find((x) => x.rail), wd = s.worlds.find((x) => x.id === v.world);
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
await page.keyboard.press('Space'); await page.waitForTimeout(900);
R.board = { ...(await st()), toast: await toast() };
await page.screenshot({ path: `${out}_1_board.png` });
// 2. go, fast
await page.keyboard.down('ArrowUp'); await page.keyboard.down('Shift'); await page.waitForTimeout(6000);
R.go = await st(); await page.screenshot({ path: `${out}_2_rockets.png` });
await page.keyboard.up('Shift'); await page.keyboard.up('ArrowUp');
// 3. coasting into the next station
await page.evaluate(() => { const P = DV.P, v = P.veh, q = v.rail.stations[1]; v.s = q.s - 70; P.drv = 20; P.railT = 0; });
await page.waitForTimeout(9000);
R.coast = { ...(await st()), toast: await toast() }; await page.screenshot({ path: `${out}_3_station.png` });
// 4. braking just past a station, going away from it: stops where it is, never backs up to it
await page.evaluate(() => { const P = DV.P, v = P.veh, q = v.rail.stations[2]; v.s = q.s + 60; P.drv = 30; P.railT = 0; });
await page.keyboard.down('Space'); await page.waitForTimeout(3000); await page.keyboard.up('Space'); await page.waitForTimeout(1500);
R.brakeAway = await st();
// 5. leave again
await page.evaluate(() => { const P = DV.P, v = P.veh, q = v.rail.stations[1]; v.s = q.s; P.drv = 0; });
await page.waitForTimeout(600);
await page.keyboard.down('ArrowUp'); await page.waitForTimeout(2500); await page.keyboard.up('ArrowUp');
R.leave = await st();
// 6. the guide in space, and the names of worlds not visited yet
await page.keyboard.press('Digit5').catch(() => {});
await page.evaluate(() => { const P = DV.P; DV.player.place(P.pos.x, P.pos.z, 60000); DV.player.setMode('jet'); P.vel.set(0, 0, 0); });
await page.waitForTimeout(4000);
R.guide = await page.evaluate(() => ({ guide: DV.space.guide && { id: DV.space.guide.id, name: DV.space.guide.name, km: Math.round((DV.space.guide.dist || 0) / 1000) },
  names: [...document.querySelectorAll('.pl')].filter((e) => e.style.opacity !== '0' && e.textContent).map((e) => (e.classList.contains('nw') ? 'new: ' : '') + e.textContent.trim()).slice(0, 8) }));
await page.screenshot({ path: `${out}_6_guide.png` });
console.log(JSON.stringify(R));
await browser.close();
