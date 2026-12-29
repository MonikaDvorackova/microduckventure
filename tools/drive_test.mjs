// The vehicles on the worlds, driven by the game's own driving with the real keyboard: get in (Space beside it),
// drive, steer, hop, step out (key 1). One vehicle per run.
//   node tools/drive_test.mjs <out prefix> [file] [vehicle id: rover, car, scooter, truck, train]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = 'drive', file = 'dist/next.html', vid = 'rover'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
await page.goto('file://' + path.resolve(file) + '?play&q=0&start=space&duck=plain');
await page.waitForFunction(() => window.DV && DV.P && DV.P.pos.y > 30000 && DV.space && DV.space.vehicles, null, { timeout: 90000 });
await page.waitForTimeout(1200);
const R = { vid };
// over the vehicle's world, so that the game re-bases on it
R.list = await page.evaluate(() => DV.space.vehicles.map((v) => v.id + '@' + v.world));
await page.evaluate((vid) => {
  const s = DV.space, P = DV.P, v = s.vehicles.find((x) => x.id === vid), wd = s.worlds.find((x) => x.id === v.world);
  const star = DV.quest.items.find((q) => q.id === 'giant'); if (star) { star.r = 2; star.mag = 0; }
  const n = wd.c.clone().multiplyScalar(-1).normalize(), p = s.toLocal(wd.c.clone().addScaledVector(n, wd.r + 300));
  DV.player.place(p.x, p.z, p.y); DV.player.setMode('jet'); P.vel.set(0, 0, 0);
}, vid);
await page.waitForFunction((vid) => DV.space.world && DV.space.world.id === DV.space.vehicles.find((x) => x.id === vid).world, vid, { timeout: 20000 });
await page.waitForTimeout(500);
// on foot beside it
await page.evaluate((vid) => {
  const P = DV.P, v = DV.space.vehicles.find((x) => x.id === vid), V3 = P.pos.constructor;
  const side = new V3(((v.size && v.size.width) || 1.6) * 0.5 + 1.6, 1.2, 0).applyQuaternion(v.group.quaternion), q = v.pos.clone().add(side);
  DV.player.place(q.x, q.z, q.y); DV.player.setMode('walk'); P.vel.set(0, 0, 0); const c = v.pos.clone().sub(P.pos); P.yaw = P.cam.yaw = Math.atan2(c.x, -c.z);
}, vid);
await page.waitForTimeout(1600);
const st = () => page.evaluate((vid) => { const P = DV.P, v = DV.space.vehicles.find((x) => x.id === vid), d = DV.duck.root.position; return { mode: P.mode, veh: P.veh ? P.veh.id : null, ridden: !!v.ridden, kmh: Math.round(P.speed * 3.6), over: +(P.pos.y - DV.terrain(P.pos.x, P.pos.z)).toFixed(2), duckToSeat: +d.distanceTo(v.seat).toFixed(2), carFromDuck: +v.pos.distanceTo(P.pos).toFixed(1), yaw: +P.yaw.toFixed(2), chip: document.getElementById('rideName').textContent, button: document.getElementById('jump').textContent, arrow: +document.getElementById('arrow').style.opacity, toast: document.getElementById('toast').textContent.slice(0, 70), world: DV.space.world && DV.space.world.id, nan: [P.pos.x, P.pos.y, P.pos.z, v.group.position.x].some((x) => !isFinite(x)) }; }, vid);
R.beside = await st(); await page.screenshot({ path: `${out}_1_beside.png` });
await page.keyboard.press('Space'); await page.waitForTimeout(500);
R.in = await st(); await page.screenshot({ path: `${out}_2_in.png` });
const p0 = await page.evaluate(() => DV.P.pos.toArray());
await page.keyboard.down('ArrowUp'); await page.keyboard.down('Shift');
const air = await page.evaluate(() => new Promise((res) => { let m = 0, off = 0, n = 0, top = 0; const t0 = performance.now(); (function f() { n++; m = Math.max(m, DV.P.pos.y - DV.terrain(DV.P.pos.x, DV.P.pos.z)); if (!DV.P.grounded) off++; top = Math.max(top, DV.P.speed * 3.6); if (performance.now() - t0 < 3000) requestAnimationFrame(f); else res({ highest: +m.toFixed(2), framesOff: off, frames: n, topKmh: Math.round(top) }); })(); }));
R.fast = await st(); R.fast.flatOut = air; await page.screenshot({ path: `${out}_3_fast.png` });
R.fast.moved = await page.evaluate((p0) => +Math.hypot(DV.P.pos.x - p0[0], DV.P.pos.z - p0[2]).toFixed(1), p0);
await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(1500); await page.keyboard.up('ArrowLeft');
R.turned = await st();
// a hop: the highest the wheels get over the ground in the next 3 s
await page.keyboard.press('Space');
R.hop = await page.evaluate(() => new Promise((res) => { let m = 0, off = 0; const t0 = performance.now(); (function f() { m = Math.max(m, DV.P.pos.y - DV.terrain(DV.P.pos.x, DV.P.pos.z)); if (!DV.P.grounded) off++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else res({ peak: +m.toFixed(2), airS: +(off / 60).toFixed(2) }); })(); }));
await page.screenshot({ path: `${out}_4_after_hop.png` });
// the train's brake: Space held at full speed (the others hop with it, so only on a rail)
if (await page.evaluate(() => !!(DV.P.veh && DV.P.veh.rail))) { await page.waitForTimeout(1500); const v0 = (await st()).kmh; await page.keyboard.down('Space'); await page.waitForTimeout(1200); R.brake = { before: v0, after: (await st()).kmh }; await page.keyboard.up('Space'); }
await page.keyboard.up('Shift'); await page.keyboard.up('ArrowUp'); await page.waitForTimeout(2500);
R.coast = await st();
await page.keyboard.down('ArrowDown'); await page.waitForTimeout(1500); await page.keyboard.up('ArrowDown');
R.backing = await st();
await page.waitForTimeout(1500);
await page.keyboard.press('Digit1'); await page.waitForTimeout(700);
R.out = await st(); await page.screenshot({ path: `${out}_5_out.png` });
// and in again, to see that it can be taken a second time where it was left
await page.keyboard.press('Space'); await page.waitForTimeout(500);
R.inAgain = await st();
console.log(JSON.stringify({ ...R, errs: errs.slice(0, 6) }));
await browser.close();
