// The waves the boat surfs (src/game/ramps.js), with the real keyboard: is one in view from the boat's start and while
// sailing; over a wave without being thrown up; along its face (how long, how fast against flat water); a hop at the
// crest against a hop on flat water; the ramps still work (the Freedom gem's jump); what they cost; pictures.
//   node tools/waves_test.mjs <out prefix> [file] [only: view,over,surf,hop,ramp,cost,look,others]
import { chromium } from 'playwright';
import path from 'node:path';
const [out = 'waves', file = 'dist/waves_test.html', only = 'view,over,surf,hop,ramp,cost,look,others'] = process.argv.slice(2), want = (k) => only.split(',').includes(k);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const R = {}, errs = [];
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage(), K = page.keyboard;
  page.on('console', (m) => { if (m.type() === 'error' || /shader|GLSL/i.test(m.text())) errs.push(m.text().slice(0, 400)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
  await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&start=boat');
  await page.waitForFunction(() => window.DV && DV.P && DV.gems && document.body.classList.contains('g'), null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const D = window.DV, P = D.P, W = window, S = D.ramps, FL = 0.705, WV = S.WAVE || { WAY: 0.7, HALF: 85 };
    // the nearest wave 1.5 m high or more in the width of the picture, looking along rays from the boat
    W.ahead = (far) => { let b = far; for (let q = -40; q <= 40; q += 4) { const y = P.yaw + q * Math.PI / 180; for (let d = 6; d < b; d += 5) if (S.swellAt(P.pos.x + Math.sin(y) * d, P.pos.z - Math.cos(y) * d) > 1.5) { b = d; break; } } return b < far ? b : null; };
    // the best big wave: the one whose whole crest is up (the shallows sink parts of them)
    W.pick = () => { const L = S.swells.filter((s) => s.on && s.h > (S.WAVE ? 4 : 2.7)); const v = (s) => (s.w && s.w.k ? s.w.k.reduce((a, b) => a + b, 0) : -s.a / 100); return W.c = L.sort((a, b) => v(b) - v(a))[0]; };
    // the boat `a` metres ahead of the crest, `l` along it, heading `turn` from the way the wave goes
    W.at = (a, l, turn) => { const c = W.c, w = Math.atan2(c.dx, -c.dz), x = c.x + c.dx * (c.a + a) - c.dz * l, z = c.z + c.dz * (c.a + a) + c.dx * l; D.player.place(x, z, FL); D.player.setMode('boat'); P.pos.y = FL + S.swellAt(x, z); P.yaw = P.cam.yaw = w + turn; P.yawRate = P.surge = P.spin = 0; };
    W.log = (ms, stop) => new Promise((res) => { const o = { rise: 0, wave: 0, air: 0, held: 0, kmh: 0, kmhHeld: 0, low: 99 }; const t0 = performance.now(); let last = t0; (function f() { const t = performance.now(), dt = (t - last) / 1000, v = Math.hypot(P.vel.x, P.vel.z) * 3.6; last = t; o.rise = Math.max(o.rise, P.pos.y - FL); o.low = Math.min(o.low, P.pos.y - FL); o.wave = Math.max(o.wave, P.swell); if (P.pos.y > FL + P.water + 0.12) o.air += dt; if (S.st.hold > 0.3) { o.held += dt; o.kmhHeld = Math.max(o.kmhHeld, v); } o.kmh = Math.max(o.kmh, v); if (t - t0 < ms) requestAnimationFrame(f); else { for (const k in o) o[k] = +o[k].toFixed(2); res(o); } })(); });
  });
  const log = (ms) => page.evaluate((ms) => window.log(ms), ms), shot = (n) => page.screenshot({ path: `${out}_${n}.png` }), toast = () => page.evaluate(() => document.getElementById('toast').innerText.replace(/\n+/g, ' | '));
  if (want('view')) {
    R.start = await page.evaluate(() => ({ nearestAhead: window.ahead(600), crests: DV.ramps.swells.filter((s) => s.h > 1.5).map((s) => Math.round(Math.hypot(s.x + s.dx * s.a - DV.P.pos.x, s.z + s.dz * s.a - DV.P.pos.z))).sort((a, b) => a - b) }));
    await shot('start');
    const watch = (s) => page.evaluate((s) => new Promise((res) => { const d = []; const t0 = performance.now(); (function f() { if (Math.hypot(DV.P.vel.x, DV.P.vel.z) > 5 || s < 6) d.push(window.ahead(600)); if (performance.now() - t0 < s * 1000) setTimeout(f, 200); else { const near = d.filter((x) => x !== null && x < 250); res({ looks: d.length, within250: Math.round(100 * near.length / d.length) + '%', none600: d.filter((x) => x === null).length, median: d.map((x) => x ?? 999).sort((a, b) => a - b)[d.length >> 1] }); } })(); }), s);
    R.still = await watch(4);
    await K.down('ArrowUp'); R.cruise = await watch(9); await shot('sailing'); await K.up('ArrowUp');
    await page.evaluate(() => { window.DV.P.yaw += Math.PI / 2; }); await K.down('Shift'); R.boost = await watch(9); await K.up('Shift');
  }
  if (want('look')) {
    for (const [n, a, l, turn] of [['300m', 300, 40, Math.PI], ['100m', 100, 30, Math.PI + 0.25], ['40m', 42, 20, Math.PI + 0.7], ['behind', -100, 0, 0.2]]) { await page.evaluate(([a, l, turn]) => { window.pick(); window.at(a, l, turn); }, [a, l, turn]); await page.waitForTimeout(450); await shot(n); }
    await page.evaluate(() => { const c = window.pick(); window.at(120, 60, Math.PI); const x = c.x + c.dx * c.a, z = c.z + c.dz * c.a; DV.free = { pos: [x + c.dx * 230 - c.dz * 60, 90, z + c.dz * 230 + c.dx * 60], look: [x, 0, z], fov: 55 }; });
    await page.waitForTimeout(400); await shot('above'); await page.evaluate(() => { DV.free = null; });
  }
  if (want('surf')) {
    // flat water first: the fastest the boat goes there
    for (const [name, key] of [['cruise', 'ArrowUp'], ['boost', 'Shift']]) {
      await page.evaluate(() => { DV.ramps.st.calm = true; window.pick(); window.at(60, -300, 1.57); }); await K.down(key); await page.waitForTimeout(1800); const flat = await log(1500);
      await page.evaluate(() => { DV.ramps.st.calm = false; window.pick(); window.at(name === 'x' ? 0 : 24, -270, 1.45); }); // before the wave, along it: it comes and takes the boat
      const t = log(name === 'boost' ? 8500 : 11000); await page.waitForTimeout(2600); await shot('face_' + name); const said = await toast(); const o = await t; await K.up(key); await page.waitForTimeout(500);
      R['surf_' + name] = { flatKmh: flat.kmh, surfKmh: o.kmhHeld, heldSeconds: o.held, air: o.air, toastThen: said, toastAfter: await toast(), best: await page.evaluate(() => +DV.ramps.st.best.toFixed(1)) };
    }
  }
  if (want('over')) for (const [name, key, a, turn] of [['cruise from the front', 'ArrowUp', 70, Math.PI], ['boost from the front', 'Shift', 110, Math.PI], ['boost from behind', 'Shift', -110, 0]]) {
    await page.evaluate(([a, turn]) => { window.pick(); window.at(a, 0, turn); }, [a, turn]); await K.down(key); R['over, ' + name] = await log(3600); await K.up(key); }
  if (want('hop')) for (const [name, key, d] of [['cruise', 'ArrowUp', 90], ['boost', 'Shift', 130]]) {
    await page.evaluate(() => { DV.ramps.st.calm = true; window.pick(); window.at(60, -300, 1.57); }); await K.down(key); await page.waitForTimeout(1200); let t = log(1500); await K.press('Space'); const flat = await t;
    await page.evaluate((d) => { DV.ramps.st.calm = false; window.pick(); window.at(d, 0, Math.PI); }, d); t = log(5200);
    await page.waitForFunction(() => DV.P.swell > 0.85 * window.c.h, null, { polling: 'raf', timeout: 5000 }).catch(() => { R['hop_' + name + '_missed'] = 1; }); await K.press('Space'); await page.waitForTimeout(450); await shot('air_' + name);
    const o = await t; await K.up(key); R['hop_' + name] = { flat: flat.rise, flatAir: flat.air, crest: o.rise, crestAir: o.air, wave: o.wave };
  }
  if (want('ramp')) {
    const r = await page.evaluate(() => { const o = DV.gems.by('freedom'), r = DV.ramps.near(o.pos.x, o.pos.z), P = DV.P; DV.player.place(r.x - r.dx * 240, r.z - r.dz * 240, 0.705); DV.player.setMode('boat'); P.yaw = P.cam.yaw = Math.atan2(r.dx, -r.dz); P.surge = 0; return r; });
    await page.waitForTimeout(800); await K.down('Shift'); await K.down('ArrowUp');
    R.ramp = await page.evaluate((r) => new Promise((res) => { const P = DV.P, n0 = DV.ramps.st.launches; let top = 0, wave = 0; const t0 = performance.now(); (function f() { const s = (P.pos.x - r.x) * r.dx + (P.pos.z - r.z) * r.dz; if (s < 60) { top = Math.max(top, P.pos.y); wave = Math.max(wave, Math.abs(s) < 60 ? DV.ramps.swellAt(r.x + r.dx * s, r.z + r.dz * s) : 0); } if (performance.now() - t0 > 7500 || s > 120) res({ launches: DV.ramps.st.launches - n0, top: +top.toFixed(1), waveBesideRamp: +wave.toFixed(2), gem: DV.gems.by('freedom').got }); else requestAnimationFrame(f); })(); }), r);
    await K.up('Shift'); await K.up('ArrowUp');
  }
  if (want('cost')) {
    R.cost = await page.evaluate(async () => {
      const D = DV, g = D.ramps.group, gl = D.renderer.getContext(), px = new Uint8Array(4), a = { with: [], without: [] }, info = {}; window.pick(); window.at(150, 0, Math.PI); await new Promise((r) => setTimeout(r, 700));
      for (let k = 0; k < 8; k++) for (const m of k % 2 ? ['with', 'without'] : ['without', 'with']) {
        for (const c of g.children) if (m === 'without') c.layers.disableAll(); else c.layers.enable(0);
        D.pause(true); D.renderer.info.autoReset = false; const t0 = performance.now(); for (let i = 0; i < 20; i++) { D.renderer.info.reset(); D.gl.frame(D.scene, D.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } a[m].push((performance.now() - t0) / 20); info[m] = [D.renderer.info.render.calls, D.renderer.info.render.triangles];
      }
      for (const c of g.children) c.layers.enable(0); D.pause(false); const med = (v) => +v.sort((x, y) => x - y)[v.length >> 1].toFixed(2);
      const t = performance.now(); for (let i = 0; i < 1000; i++) D.ramps.update(0, D.camera, D.P, D.env); return { frameMsWith: med(a.with), frameMsWithout: med(a.without), callsTris: info, updateMs: +((performance.now() - t) / 1000).toFixed(4), stats: { ...D.ramps.stats() } };
    });
  }
  if (want('others')) { // a flier sees them, and nothing touches it when it skims the sea; a swimmer at the surface
    await page.evaluate(() => { DV.start('sky'); const c = window.pick(), P = DV.P; DV.player.place(c.x + c.dx * 260, c.z + c.dz * 260, 70); DV.player.setMode('fly'); P.yaw = P.cam.yaw = Math.atan2(-c.dx, c.dz); P.pitch = -0.2; P.hover = true; P.vel.set(0, 0, 0); }); await page.waitForTimeout(900); await shot('flier');
    await page.evaluate(() => { const c = window.pick(), P = DV.P; DV.player.place(c.x + c.dx * 200, c.z + c.dz * 200, 3); P.yaw = P.cam.yaw = Math.atan2(-c.dx, c.dz); P.pitch = 0; P.hover = false; }); await K.down('ArrowRight'); await page.waitForTimeout(60); await K.up('ArrowRight');
    const sk = page.evaluate(() => new Promise((res) => { const P = DV.P; let lo = 99, hi = -99; const t0 = performance.now(); (function f() { lo = Math.min(lo, P.pos.y); hi = Math.max(hi, P.pos.y); if (performance.now() - t0 < 4000) requestAnimationFrame(f); else res({ mode: P.mode, lo: +lo.toFixed(2), hi: +hi.toFixed(2), wavesShown: DV.ramps.group.children[1].visible, rampsShown: DV.ramps.group.children[0].visible }); })(); })); await page.waitForTimeout(2200); await shot('skim'); R.skim = await sk;
    await page.evaluate(() => { DV.start('swim'); const c = window.pick(); DV.player.place(c.x + c.dx * 40, c.z + c.dz * 40, -0.7); DV.player.setMode('swim'); DV.P.vel.set(0, 0, 0); }); R.swimmer = await page.evaluate(() => new Promise((res) => { const P = DV.P; let lo = 99, hi = -99, m = 0; const x = P.pos.x, z = P.pos.z, t0 = performance.now(); (function f() { lo = Math.min(lo, P.pos.y); hi = Math.max(hi, P.pos.y); m = Math.max(m, Math.hypot(P.pos.x - x, P.pos.z - z)); if (performance.now() - t0 < 4500) requestAnimationFrame(f); else res({ mode: P.mode, lo: +lo.toFixed(2), hi: +hi.toFixed(2), moved: +m.toFixed(2) }); })(); }));
  }
} catch (e) { errs.push('test: ' + e.message.slice(0, 400)); } finally { await browser.close(); }
console.log(JSON.stringify({ ...R, errs }, null, 1));
