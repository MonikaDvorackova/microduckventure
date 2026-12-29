// The ducklings: a picture and a few numbers in each way of moving. One start per run (each under 2 minutes).
//   node tools/ducklings_test.mjs <out prefix> <file> <case: ground | sea | air | space | giant | car | train | more | seam | perf | uncapped>
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out, file, what] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', ...(what === 'uncapped' ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] }); // (uncapped: perf without the 60 frames a second limit, which hides a small cost)
const errs = [], R = { what };
const open = async (q) => {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 400)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
  await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&' + q);
  await page.waitForFunction(() => window.DV && DV.P && document.body.classList.contains('g'), null, { timeout: 40000 }).catch(async (e) => { console.log('NO START', await page.evaluate(() => document.getElementById('status')?.textContent), errs.slice(0, 5)); await browser.close(); process.exit(1); }); await page.waitForTimeout(1500); return page;
};
// where each one is: how far from the duck, how high its soles are over the ground, its up and its heading against the way it moves
const st = (page) => page.evaluate(() => { const P = DV.P, K = DV.ducklings, S = P.size; return { mode: P.mode, S, kmh: Math.round(P.speed * 3.6), y: +P.pos.y.toFixed(1), n: K.count, shown: K.mesh.visible, kids: K.kids.filter((o) => o.on).map((o) => ({ d: +(o.rel.length() / S).toFixed(2), sole: +((P.pos.y + o.rel.y - 0.17565 * S - DV.terrain(P.pos.x + o.rel.x, P.pos.z + o.rel.z)) / S).toFixed(2), y: +(P.pos.y + o.rel.y).toFixed(2), dyaw: +Math.atan2(Math.sin(o.yaw - P.yaw), Math.cos(o.yaw - P.yaw)).toFixed(2), k: +o.k.toFixed(2) })) }; });
const shot = async (page, name) => { await page.screenshot({ path: `${out}_${name}.png` }); R[name] = await st(page); };
// a look from the side and in front, near: DV.free holds the camera
const free = (page, side, up, along, fov = 40) => page.evaluate(([side, up, along, fov]) => { const P = DV.P, S = P.size, fx = Math.sin(P.yaw), fz = -Math.cos(P.yaw), c = [P.pos.x - fx * 1.2 * S, P.pos.y, P.pos.z - fz * 1.2 * S]; DV.free = { pos: [c[0] + (fx * along - fz * side) * S, c[1] + up * S, c[2] + (fz * along + fx * side) * S], look: c, fov }; }, [side, up, along, fov]);
const unfree = (page) => page.evaluate(() => { DV.free = null; });
const got = (page, ids) => page.evaluate((ids) => { for (const id of ids) DV.give(id); }, ids);
const hold = async (page, keys, ms) => { for (const k of keys) await page.keyboard.down(k); await page.waitForTimeout(ms); };
const let_ = async (page, keys) => { for (const k of keys) await page.keyboard.up(k); };
if (what === 'ground') {
  const p = await open('start=sea'); R.none = await st(p);
  await p.evaluate(() => { for (const k of ['palms', 'boat', 'wings', 'jet', 'giant']) DV.save.got[k] = 1; DV.save.small = 1; DV.save.ride = 0; DV.toggleSize; DV.ducklings.setCount(5); });
  await hold(p, ['ArrowUp'], 2500); await shot(p, 'walk'); await free(p, 3.2, 0.7, 1.2); await p.waitForTimeout(150); await free(p, 3.2, 0.7, 1.2); await p.waitForTimeout(60); await shot(p, 'walk_side'); await unfree(p);
  await hold(p, ['Shift'], 1800); await shot(p, 'run'); await p.keyboard.press('Space'); await p.waitForTimeout(450); await shot(p, 'jump'); await let_(p, ['Shift']);
  await hold(p, ['ArrowLeft'], 1200); await shot(p, 'turn'); await let_(p, ['ArrowLeft', 'ArrowUp']); await p.waitForTimeout(1500); await shot(p, 'still');
  await free(p, 2.2, 0.35, 0.9, 38); await p.waitForTimeout(200); await shot(p, 'still_side');
}
if (what === 'sea') {
  let p = await open('start=swim'); await p.evaluate(() => DV.ducklings.setCount(5));
  await hold(p, ['ArrowRight'], 700); await let_(p, ['ArrowRight']); await p.waitForTimeout(1200); await shot(p, 'swim'); await hold(p, ['Shift'], 1200); await shot(p, 'swim_boost'); await let_(p, ['Shift']);
  await free(p, 3, 0.8, 1); await p.waitForTimeout(50); await shot(p, 'swim_side'); await p.context().close();
  p = await open('start=boat'); await p.evaluate(() => DV.ducklings.setCount(5)); await hold(p, ['ArrowUp'], 2500); await shot(p, 'boat'); await hold(p, ['Shift'], 2200); await shot(p, 'boat_boost'); await let_(p, ['Shift', 'ArrowUp']); await p.waitForTimeout(2500); await shot(p, 'boat_slow');
  await free(p, 4, 1.2, -1.5); await p.waitForTimeout(150); await shot(p, 'boat_side');
}
if (what === 'air') {
  const p = await open('start=jet'); await p.evaluate(() => DV.ducklings.setCount(5));
  R.at = await st(p); await p.waitForTimeout(1500); await shot(p, 'fly'); await hold(p, ['ArrowLeft'], 700); await shot(p, 'fly_turn'); await let_(p, ['ArrowLeft']); await hold(p, ['Shift'], 2500); await shot(p, 'jet'); await let_(p, ['Shift']);
}
if (what === 'space') {
  const p = await open('start=space'); await p.evaluate(() => DV.ducklings.setCount(5)); await p.waitForTimeout(1000); await shot(p, 'space'); await hold(p, ['Shift'], 1500); await let_(p, ['Shift']); await p.waitForTimeout(120); await hold(p, ['Shift'], 2200); R.gear = await p.evaluate(() => DV.P.gear); await shot(p, 'gear2'); await let_(p, ['Shift']);
}
if (what === 'giant') {
  const p = await open('start=giant'); await p.waitForTimeout(3000); await shot(p, 'giant0'); await hold(p, ['ArrowUp'], 5000); await shot(p, 'giant'); await let_(p, ['ArrowUp']); await free(p, 3.4, 0.8, 1.2); await p.waitForTimeout(200); await shot(p, 'giant_side');
}
if (what === 'car') {
  const p = await open('start=space'); await p.waitForFunction(() => DV.P.pos.y > 30000 && DV.space.vehicles); await p.evaluate(() => DV.ducklings.setCount(5));
  const w0 = await p.evaluate(() => DV.warps);
  await p.evaluate(() => { const s = DV.space, P = DV.P, v = s.vehicles.find((x) => x.id === 'rover'), wd = s.worlds.find((x) => x.id === v.world); const star = DV.quest.items.find((q) => q.id === 'giant'); if (star) { star.r = 2; star.mag = 0; }
    const n = wd.c.clone().multiplyScalar(-1).normalize(), q = s.toLocal(wd.c.clone().addScaledVector(n, wd.r + 300)); DV.player.place(q.x, q.z, q.y); DV.player.setMode('jet'); P.vel.set(0, 0, 0); });
  await p.waitForFunction(() => DV.space.world && DV.space.world.id === DV.space.vehicles.find((x) => x.id === 'rover').world, null, { timeout: 20000 }); await p.waitForTimeout(700); await shot(p, 'moon_air'); R.warps = (await p.evaluate(() => DV.warps)) - w0;
  await p.evaluate(() => { const P = DV.P, v = DV.space.vehicles.find((x) => x.id === 'rover'), V = P.pos.constructor, q = v.pos.clone().add(new V(((v.size && v.size.width) || 1.6) * 0.5 + 1.6, 1.2, 0).applyQuaternion(v.group.quaternion)); DV.player.place(q.x, q.z, q.y); DV.player.setMode('walk'); P.vel.set(0, 0, 0); const c = v.pos.clone().sub(P.pos); P.yaw = P.cam.yaw = Math.atan2(c.x, -c.z); });
  await p.waitForTimeout(1600); await shot(p, 'beside'); await p.keyboard.press('Space'); await p.waitForTimeout(500); await hold(p, ['ArrowUp'], 2500); await shot(p, 'drive'); await let_(p, ['ArrowUp']);
}
// once around the Earth, swimming over the seam with the boost held: the furthest any duckling gets from the duck, frame by frame
const seam = async (p) => {
  await p.evaluate(() => { DV.player.place(-32700, DV.P.pos.z, -12); DV.player.setMode('swim'); DV.P.yaw = DV.P.cam.yaw = -Math.PI / 2; }); await p.waitForTimeout(700);
  await p.keyboard.down('Shift');
  R.seam = await p.evaluate(() => new Promise((res) => { const w0 = DV.wraps, t0 = performance.now(); let m = 0, n = 0; (function f() { n++; for (const o of DV.ducklings.kids) m = Math.max(m, o.rel.length()); if (performance.now() - t0 > 4000) res({ wraps: DV.wraps - w0, frames: n, furthest: +m.toFixed(2), x: Math.round(DV.P.pos.x), mode: DV.P.mode }); else requestAnimationFrame(f); })(); }));
  await p.keyboard.up('Shift'); await shot(p, 'after_seam');
};
if (what === 'seam') { const p = await open('start=swim'); await p.evaluate(() => DV.ducklings.setCount(5)); await seam(p); }
if (what === 'more') {
  let p = await open('start=swim'); await p.evaluate(() => DV.ducklings.setCount(5)); await p.waitForTimeout(1500); await shot(p, 'swim'); await seam(p); await hold(p, ['Shift'], 1500); await shot(p, 'swim_boost'); await let_(p, ['Shift']);
  await p.context().close();
  p = await open('start=boat'); await p.evaluate(() => DV.ducklings.setCount(5)); await hold(p, ['ArrowUp'], 2500); await shot(p, 'boat'); await hold(p, ['Shift'], 2000); await shot(p, 'boat_boost'); await let_(p, ['Shift']);
  R.hop = await (async () => { const w = p.evaluate(() => new Promise((res) => { const t0 = performance.now(); let d = 0, k = 0; (function f() { d = Math.max(d, DV.P.pos.y); for (const o of DV.ducklings.kids) k = Math.max(k, DV.P.pos.y + o.rel.y); if (performance.now() - t0 > 2000) res({ duckTop: +d.toFixed(2), ducklingsTop: +k.toFixed(2) }); else requestAnimationFrame(f); })(); })); await p.keyboard.press('Space'); await p.waitForTimeout(450); await p.screenshot({ path: out + '_boat_hop.png' }); return w; })();
  await let_(p, ['ArrowUp']); await p.waitForTimeout(1800); await free(p, 3.6, 0.9, -1.8); await p.waitForTimeout(150); await shot(p, 'boat_side'); await p.context().close();
  // a giant in the deep sea: its ducklings float
  p = await open('start=giant'); await p.evaluate(() => { const s = DV.quest.spots.boat; DV.player.place(s.x, s.z); DV.player.setMode('walk'); }); await p.waitForTimeout(800); await hold(p, ['ArrowUp'], 5000); await shot(p, 'giant_sea'); await let_(p, ['ArrowUp']);
}
if (what === 'train') {
  const p = await open('start=space'); await p.waitForFunction(() => DV.P.pos.y > 30000 && DV.space.vehicles); await p.evaluate(() => DV.ducklings.setCount(5));
  R.t = await p.evaluate(async () => { const v = DV.space.vehicles.find((x) => x.rail), P = DV.P; if (!v) return null; const s = DV.space, wd = s.worlds.find((x) => x.id === v.world), n = wd.c.clone().multiplyScalar(-1).normalize(), q = s.toLocal(wd.c.clone().addScaledVector(n, wd.r + 300)); const star = DV.quest.items.find((o) => o.id === 'giant'); if (star) { star.r = 2; star.mag = 0; } DV.player.place(q.x, q.z, q.y); DV.player.setMode('jet'); P.vel.set(0, 0, 0); return v.id; });
  await p.waitForFunction((id) => DV.space.world && DV.space.world.id === DV.space.vehicles.find((x) => x.id === id).world, R.t, { timeout: 20000 }); await p.waitForTimeout(500);
  await p.evaluate((id) => DV.player.drive(DV.space.vehicles.find((x) => x.id === id)), R.t); await hold(p, ['ArrowUp'], 2500); await shot(p, 'train'); await let_(p, ['ArrowUp']); await p.keyboard.press('Digit1'); await p.waitForTimeout(1500); await shot(p, 'train_out');
}
if (what === 'perf' || what === 'uncapped') { // the same place, 0 then 5 ducklings, twice, 20 s each
  const p = await open('start=sea'); await p.waitForTimeout(6000); R.runs = [];
  for (const n of [0, 5, 0, 5]) { await p.evaluate((n) => DV.ducklings.setCount(n), n); await p.waitForTimeout(1500); R.runs.push(await p.evaluate((n) => new Promise((res) => { const a = []; let l = 0; const t0 = performance.now(); (function f(t) { if (l) a.push(t - l); l = t; if (t - t0 < 20000) requestAnimationFrame(f); else { a.sort((x, y) => x - y); const s = DV.ducklings; res({ n, shown: s.mesh.visible, frames: a.length, p50: +a[a.length >> 1].toFixed(2), p99: +a[Math.floor(a.length * 0.99)].toFixed(2), calls: DV.renderer.info.render.calls }); } })(t0); }), n)); }
  // the module's own CPU time a frame
  R.cpuMs = await p.evaluate(() => { const t = performance.now(); for (let i = 0; i < 2000; i++) DV.ducklings.update(0.0001, DV.P, DV.env, DV.camera, false); return +((performance.now() - t) / 2000).toFixed(4); });
  R.tri = await p.evaluate(() => DV.ducklings.triangles);
}
console.log(JSON.stringify({ ...R, errs: errs.slice(0, 6) })); await browser.close();
