// Looks at the boat before (or without) its physics: node tools/boat_look.mjs <out prefix> <file> [q] [shots, comma separated]
// moored: from below, from the swimmer's place, close above; riding (faked: P.pos moved each frame, the frame loop stepped by hand).
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = 'boat', file = 'dist/boat_dev.html', q = '0', only = ''] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const want = (n) => !only || only.split(',').includes(n);
const errs = [];
async function open(w, h, extra = '', start = 'swim') {
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })).newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 900)); });
  page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 400)));
  await page.goto('file://' + path.resolve(file) + `?play&start=${start}&q=${q}${extra}`);
  await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 60000 });
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    DV.pause(true);
    let best = null; for (let i = 0; i < 400; i++) { const x = (i % 20) * 60 - 600, z = Math.floor(i / 20) * 60 - 600; let m = -99; for (let k = 0; k < 6; k++) m = Math.max(m, DV.terrain(x + k * 40, z - k * 30)); if (!best || m < best.m) best = { x, z, m }; }
    window.SPOT = best; window.SZ = 1;
    // fake sailing: n frames at speed sp, turn rate yr, height function of the frame
    window.sail = (n, sp, yr, hop = 0, boost = 0) => {
      const P = DV.P; window.ST ||= { x: SPOT.x, z: SPOT.z, yaw: 0.6, y: 0.705 * SZ, vy: 0 }; const s = window.ST, dt = 1 / 60;
      if (hop) s.vy = hop;
      for (let i = 0; i < n; i++) {
        s.yaw += yr * dt; s.x += Math.sin(s.yaw) * sp * dt; s.z -= Math.cos(s.yaw) * sp * dt; s.vy -= 22 * SZ ** 0.5 * dt; s.y += s.vy * dt; if (s.y < 0.705 * SZ) { s.y = 0.705 * SZ; s.vy = 0; }
        const u = DV.player.update; DV.duck.root.visible = true;
        DV.player.update = (d, I) => { P.mode = 'walk'; P.grounded = true; P.size = P.sizeT = SZ; u.call(DV.player, d, { x: 0, y: 0, go: 0, boost: 0 }); };
        DV.__sail = s; DV.__v = { sp, yr, boost };
        DV.step(dt);
        DV.player.update = u;
      }
    };
  });
  return page;
}
const shot = async (page, n) => { if (want('cost')) { const c = (v) => page.evaluate((v) => { const g = DV.boat.group, u = DV.boat.update; if (!v) { g.parent.children.filter((o) => o.renderOrder === 12 || (o.renderOrder === 26 && o !== DV.spray.mesh)).forEach((o) => { o.visible = false; }); g.visible = false; } DV.renderer.info.autoReset = false; DV.renderer.info.reset(); DV.gl.frame(DV.scene, DV.camera); const r = [DV.renderer.info.render.calls, DV.renderer.info.render.triangles]; DV.renderer.info.autoReset = true; return r; }, v); const A = await c(1); await page.screenshot({ path: `${out}_${n}.png` }); const B = await c(0); console.log(n, 'boat adds', A[0] - B[0], 'calls', A[1] - B[1], 'triangles', JSON.stringify(await page.evaluate(() => DV.boat.stats()))); return; } await page.screenshot({ path: `${out}_${n}.png` }); const i = await page.evaluate(() => ({ calls: DV.renderer.info.render.calls, tris: DV.renderer.info.render.triangles, p: DV.P.pos.toArray().map((v) => +v.toFixed(2)), spot: SPOT })); console.log(n, JSON.stringify(i)); };
const free = (page, pos, look, fov = 56, n = 40, moor = true) => page.evaluate(([pos, look, fov, n, moor]) => {
  const s = SPOT; if (moor) DV.boat.moor(s.x, s.z);
  DV.free = { pos: [s.x + pos[0], pos[1], s.z + pos[2]], look: [s.x + look[0], look[1], s.z + look[2]], fov }; for (let i = 0; i < n; i++) DV.step(1 / 60);
}, [pos, look, fov, n, moor]);
if (['side', 'top', 'back', 'front', 'below', 'swimmer', 'surface', 'inside'].some(want)) {
  const p = await open(1280, 720);
  if (want('side')) { await free(p, [6.5, 2.4, 0.5], [0, 1.4, 0]); await shot(p, 'side'); }
  if (want('front')) { await free(p, [4, 1.6, -5.6], [0, 1.3, 0]); await shot(p, 'front'); }
  if (want('back')) { await free(p, [-2.4, 2.6, 4.6], [0, 1.2, 0]); await shot(p, 'back'); }
  if (want('inside')) { await free(p, [-1, 3.4, 2.4], [0.2, 0.3, -0.3]); await shot(p, 'inside'); }
  if (want('below')) { await free(p, [5, -8.5, 6], [0, -2.5, 0]); await shot(p, 'below'); }
  if (want('swimmer')) { await p.evaluate(() => { DV.free = null; const s = SPOT; DV.boat.moor(s.x, s.z); DV.player.place(s.x - 5, s.z + 8, -6); DV.player.setMode('swim'); DV.P.yaw = DV.P.cam.yaw = 0.6; DV.P.pitch = 0.45; for (let i = 0; i < 50; i++) DV.step(1 / 60); }); await shot(p, 'swimmer'); }
  if (want('surface')) { await free(p, [8, 1.5, 9], [0, 1, 0]); await shot(p, 'surface'); }
}
// riding with the real chase camera: the player's own update runs, then the boat's motion is written over it
const ride = async (page) => page.evaluate(() => {
  DV.free = null; DV.boat.moor(null); DV.boat.ride(true);
  const P = DV.P, bu = DV.boat.update;
  const cam = DV.camera, C = { yaw: 0.6 }; window.CAMSIDE = 0;
  // the frame reads P after player.update: patch duck.animate, which runs right after it
  const an = DV.duck.animate; DV.duck.animate = (o) => {
    const s = DV.__sail, v = DV.__v; if (s) {
      P.pos.set(s.x, s.y, s.z); P.yaw = s.yaw; P.yawRate = v.yr; P.vel.set(Math.sin(s.yaw) * v.sp, s.vy, -Math.cos(s.yaw) * v.sp); P.speed = v.sp; P.boost = v.boost; P.top = 60; P.mode = 'boat'; P.fwd.set(Math.sin(s.yaw), 0, -Math.cos(s.yaw)); P.grounded = s.y < 0.8;
      DV.duck.root.position.copy(P.pos); DV.duck.root.rotation.set(0, Math.PI - s.yaw, 0);
      let d = s.yaw - C.yaw; C.yaw += d * 0.09; const port = cam.aspect < 1, D = (port ? 6 : 5.2) * SZ, y = C.yaw + CAMSIDE;
      cam.position.set(s.x - Math.sin(y) * D, SZ * (0.7 + (s.y / SZ - 0.7) * 0.6 + 1.9), s.z + Math.cos(y) * D); cam.lookAt(s.x + Math.sin(y) * 2 * SZ, SZ * (1.3 + (s.y / SZ - 0.7) * 0.7), s.z - Math.cos(y) * 2 * SZ); cam.fov = port ? 72 : 64; cam.updateProjectionMatrix();
    } an.call(DV.duck, { ...o, mode: 'walk', grounded: true, moving: 0, dist: 0, gait: 0, speed: 0, boost: 0 });
  };
});
if (['ride', 'turn', 'hop', 'land', 'slow', 'ahead'].some(want)) {
  const p = await open(1280, 720); await ride(p);
  await p.evaluate(() => sail(30, 3, 0)); if (want('slow')) await shot(p, 'slow');
  await p.evaluate(() => sail(170, 38, 0, 0, 0.3)); if (want('ride')) await shot(p, 'ride');
  if (want('turn')) { await p.evaluate(() => sail(55, 40, 1.4, 0, 0.6)); await shot(p, 'turn'); await p.evaluate(() => { CAMSIDE = 2.3; sail(2, 40, 1.0); }); await shot(p, 'ahead'); await p.evaluate(() => { CAMSIDE = 0; sail(60, 40, 0); }); }
  if (want('hop')) { await p.evaluate(() => sail(16, 40, 0, 8)); await shot(p, 'hop'); await p.evaluate(() => sail(36, 40, 0)); await shot(p, 'land'); }
}
if (want('giant')) { const p = await open(1280, 720, '', 'giant'); await ride(p); await p.evaluate(() => { SZ = 40; sail(200, 130, 0.12); }); await shot(p, 'giant'); }
if (want('portrait')) { const p = await open(390, 760, '&touch'); await ride(p); await p.evaluate(() => { sail(180, 38, 0.15, 0, 0.3); }); await shot(p, 'portrait'); }
console.log([...new Set(errs)].slice(0, 8).join('\n') || 'no errors');
await browser.close();
