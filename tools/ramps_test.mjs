// The boat's ramps and swells (src/game/ramps.js), with the real keyboard: jump height and air time at both speeds,
// ramps taken from the side and from behind, a hop on a crest against a hop on flat water, pictures, frame time.
//   node tools/ramps_test.mjs <out prefix> [file] [only: jump,side,wave,rates,look,time]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = 'ramps', file = 'dist/ramps_helper.html', only = 'jump,side,wave,rates,look,time'] = process.argv.slice(2), want = (k) => only.split(',').includes(k);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const R = {}, errs = [];
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
  page.on('console', (m) => { if (m.type() === 'error' || /shader|GLSL/i.test(m.text())) errs.push(m.text().slice(0, 400)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 200)));
  await page.goto('file://' + path.resolve(file) + '?play&start=boat&q=1&duck=plain');
  await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 60000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    const D = window.DV, P = D.P, W = window;
    // a frame-by-frame log: time, height, and whether the boat is off what it rides
    W.log = []; (function f() { W.log.push([performance.now(), P.pos.y, P.pos.y > 0.705 + P.water + 0.12 ? 1 : 0, Math.hypot(P.vel.x, P.vel.z), P.water]); if (W.log.length > 4000) W.log.shift(); requestAnimationFrame(f); })();
    W.set = (x, z, yaw) => { D.player.place(x, z, 0.705); D.player.setMode('boat'); P.yaw = P.cam.yaw = yaw; P.yawRate = 0; P.surge = 0; P.spin = 0; D.auto.on = false; };
    // a ramp with a clear run of 170 m before it
    W.ramp = () => { const t = D.terrain; const c = D.ramps.ramps.filter((r) => { if (!r.on) return false; for (let k = -190; k < 260; k += 15) if (t(r.x + r.dx * k, r.z + r.dz * k) > -2) return false; return true; }); c.sort((a, b) => Math.hypot(a.x - P.pos.x, a.z - P.pos.z) - Math.hypot(b.x - P.pos.x, b.z - P.pos.z)); return c[0]; };
    // the boat at (s along, l across) of a ramp, heading turned by `turn` from the way up
    W.at = (s, l, turn) => { const r = W.R; W.set(r.x + r.dx * s - r.dz * l, r.z + r.dz * s + r.dx * l, Math.atan2(r.dx, -r.dz) + turn); };
    W.calm = () => { for (const s of D.ramps.swells) s.on = false; }; W.R = W.ramp();
    W.rel = () => { const r = W.R, x = P.pos.x - r.x, z = P.pos.z - r.z; return { s: +(x * r.dx + z * r.dz).toFixed(1), l: +(-x * r.dz + z * r.dx).toFixed(1), y: +P.pos.y.toFixed(2), kmh: Math.round(Math.hypot(P.vel.x, P.vel.z) * 3.6) }; };
  });
  R.ramps = await page.evaluate(() => ({ on: DV.ramps.ramps.filter((r) => r.on).length, swells: DV.ramps.swells.filter((r) => r.on).length, near: DV.ramps.ramps.filter((r) => r.on).map((r) => Math.round(Math.hypot(r.x - DV.P.pos.x, r.z - DV.P.pos.z))).sort((a, b) => a - b).slice(0, 5) }));
  // the longest flight in the log since t0: peak height above flat water, seconds
  const flight = (t0) => page.evaluate((t0) => { let best = { air: 0, peak: 0 }, a = null, pk = 0; for (const [t, y, up] of window.log) { if (t < t0) continue; if (up) { if (a === null) { a = t; pk = 0; } pk = Math.max(pk, y - 0.705); } else if (a !== null) { if (t - a > best.air) best = { air: t - a, peak: pk }; a = null; } } return { air: +(best.air / 1000).toFixed(2), peak: +best.peak.toFixed(2) }; }, t0);
  const now = () => page.evaluate(() => performance.now()), K = page.keyboard;
  if (want('jump')) {
    await page.evaluate(() => window.calm());
    for (const [name, key] of [['boost', 'Shift'], ['cruise', 'ArrowUp']]) {
      await page.evaluate(() => window.at(-170, 0, 0)); const t0 = await now(), n0 = await page.evaluate(() => DV.ramps.st.launches); await K.down(key);
      if (name === 'boost') { await page.waitForFunction(() => window.rel().s > 14, null, { timeout: 15000 }); await page.waitForTimeout(250); await page.screenshot({ path: `${out}_jump.png` }); }
      if (name === 'cruise') { await page.evaluate(() => { const r = window.R; window.DV.free = { pos: [r.x - r.dz * 30 + r.dx * 8, 7, r.z + r.dx * 30 + r.dz * 8], look: [r.x + r.dx * 4, 3, r.z + r.dz * 4], fov: 45 }; }); await page.waitForFunction(() => window.rel().s > 1, null, { timeout: 15000, polling: 'raf' }); await page.screenshot({ path: `${out}_up.png` }); await page.waitForFunction(() => window.rel().s > 9, null, { timeout: 15000, polling: 'raf' }); await page.screenshot({ path: `${out}_leap.png` }); await page.evaluate(() => { window.DV.free = null; }); }
      await page.waitForFunction((n) => DV.ramps.st.launches > n && DV.P.pos.y < 0.8, n0, { timeout: 15000 }).catch(() => {});
      await K.up(key); await page.waitForTimeout(150);
      R[name] = { ...await flight(t0), up: await page.evaluate(() => +DV.ramps.st.lastV.toFixed(1)), ...(await page.evaluate(() => window.rel())) };
    }
    // two turns in one jump
    await page.evaluate(() => window.at(-170, 0, 0)); const tr = await page.evaluate(() => DV.save.tricks | 0); await K.down('Shift');
    await page.waitForFunction(() => window.rel().s > 9, null, { timeout: 15000 }); await K.down('ArrowLeft'); await page.waitForTimeout(900); await page.screenshot({ path: `${out}_spin.png` });
    await page.waitForFunction(() => DV.P.pos.y < 0.8, null, { timeout: 8000 }); await K.up('ArrowLeft'); await K.up('Shift'); await page.waitForTimeout(100);
    R.spin = await page.evaluate((tr) => ({ turns: (DV.save.tricks | 0) - tr, toast: document.getElementById('toast').textContent }), tr);
    // a hop pressed on the ramp
    await page.waitForTimeout(500); // (the helm of the spin must be back to the middle)
    await page.evaluate(() => window.at(-170, 0, 0)); const t1 = await now(); await K.down('Shift'); await page.waitForFunction(() => window.rel().s > -3, null, { timeout: 15000, polling: 'raf' }); await K.press('Space');
    await page.waitForTimeout(3500); await K.up('Shift'); R.hopOnRamp = await flight(t1);
  }
  if (want('side')) {
    await page.evaluate(() => window.calm());
    // [name, where along, where across, heading from the way up]: square into a side, slanting, square into the back
    for (const [name, s, l, a] of [['side', 3, -90, Math.PI / 2], ['sideLow', -4, -90, Math.PI / 2], ['slant', -60, -75, 0.85], ['behind', 110, 1, Math.PI], ['behindMiddle', 110, 0, Math.PI]]) {
      await page.evaluate(([s, l, a]) => window.at(s, l, a), [s, l, a]); await K.down('Shift');
      await page.waitForFunction(() => { const r = window.rel(); return Math.abs(r.s) < 9.5 && Math.abs(r.l) < 6.5; }, null, { timeout: 15000, polling: 'raf' }).catch(() => { R[name + '_miss'] = 1; });
      const hit = await page.evaluate(() => { window.mn = 1e9; window.mx = 0; window.inside = 0; const t0 = performance.now(); (function f() { const v = Math.hypot(DV.P.vel.x, DV.P.vel.z) * 3.6, r = window.rel(); window.mn = Math.min(window.mn, v); window.mx = Math.max(window.mx, r.y); if (r.s > 0 && r.s < 7 && Math.abs(r.l) < 3.9 && r.y - 0.705 < 3 * Math.pow(r.s / 14 + 0.5, 1.65) - 0.9) window.inside++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); })(); return window.rel(); });
      if (name === 'side') { await page.waitForTimeout(150); await page.screenshot({ path: `${out}_side.png` }); await page.waitForTimeout(1900); } else await page.waitForTimeout(2050);
      R[name] = { hit, after2s: await page.evaluate(() => ({ ...window.rel(), slowest: Math.round(window.mn), highest: window.mx, framesInside: window.inside })) }; await K.up('Shift'); await page.waitForTimeout(100);
    }
  }
  if (want('rates')) { // the same jump and the same walls at other frame rates, stepped by hand; the wrap round the world; the other vehicles
    await page.evaluate(() => window.calm());
    R.rates = await page.evaluate(() => { const D = window.DV, P = D.P, o = {}; D.pause(true);
      for (const fps of [20, 30, 60, 120]) { const run = (s, l, a, T) => { window.at(s, l, a); D.auto.on = true; D.auto.x = 0; D.auto.y = 0; D.auto.go = 1; D.auto.boost = 1; let pk = 0, air = 0, inside = 0; for (let i = 0; i < T * fps; i++) { D.step(1 / fps); const r = window.rel(); pk = Math.max(pk, r.y - 0.705); if (P.pos.y > 0.705 + P.water + 0.12) air += 1 / fps; if (r.s > 0 && r.s < 7 && Math.abs(r.l) < 3.9 && r.y - 0.705 < 3 * Math.pow(r.s / 14 + 0.5, 1.65) - 0.9) inside++; } return { peak: +pk.toFixed(1), air: +air.toFixed(2), inside, end: window.rel() }; };
        o[fps] = { jump: run(-170, 0, 0, 6), side: run(3, -90, Math.PI / 2, 5), behind: run(110, 0.5, Math.PI, 5) }; }
      D.auto.on = false; delete window.__fixedDt; D.pause(false); return o; });
    await page.waitForTimeout(300);
    R.period = await page.evaluate(async () => { const D = window.DV, P = D.P, near = () => D.ramps.ramps.filter((r) => r.on).map((r) => [Math.round(((r.x % 65536) + 65536) % 65536), Math.round(((r.z % 65536) + 65536) % 65536)].join()).sort().join(' '); const wait = () => new Promise((r) => setTimeout(r, 250)); window.set(P.pos.x, P.pos.z, 0); await wait(); const x = P.pos.x, z = P.pos.z, a = near(), w = D.wraps; window.set(x + 65536, z, 0); await wait(); return { same: near() === a, wraps: D.wraps - w, visible: D.ramps.group.visible }; });
    R.others = await page.evaluate(async () => { const D = window.DV, P = D.P, o = {}; for (const m of ['sky', 'swim']) { D.start(m); await new Promise((r) => setTimeout(r, 500)); o[m] = { mode: P.mode, canBoat: P.can.boat, shown: D.ramps.group.visible, water: P.water }; } return o; });
  }
  if (want('wave')) {
    await page.reload(); await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 60000 }); await page.waitForTimeout(500);
    await page.evaluate(() => {
      const D = window.DV, P = D.P; for (const r of D.ramps.ramps) r.on = false;
      // in front of the biggest swell that still has time to live, `d` metres ahead of it, sailing at it (way 1) or with its back to it
      window.meet = (d) => { const c = D.ramps.swells.filter((s) => s.h > 0.95 * 3 && s.a < 0).sort((a, b) => a.a - b.a)[0]; if (!c) return null; const x = c.x + c.dx * (c.a + d), z = c.z + c.dz * (c.a + d); D.player.place(x, z, 0.705); D.player.setMode('boat'); P.yaw = P.cam.yaw = Math.atan2(-c.dx, c.dz); P.surge = 0; P.yawRate = 0; window.c = c; return { h: c.h, a: c.a }; };
      window.peak = (ms) => new Promise((res) => { let m = 0, air = 0, last = performance.now(); const t0 = last; (function f() { const t = performance.now(); m = Math.max(m, P.pos.y - 0.705); if (P.pos.y > 0.705 + P.water + 0.12) air += t - last; last = t; if (t - t0 < ms) requestAnimationFrame(f); else res({ peak: +m.toFixed(2), air: +(air / 1000).toFixed(2) }); })(); });
    });
    for (const [name, key, d] of [['cruise', 'ArrowUp', 90], ['boost', 'Shift', 150]]) {
      R['wave_' + name] = {};
      for (const how of ['flat hop', 'no hop', 'hop on the crest', 'hop too early', 'hop too late']) {
        await page.waitForFunction((d) => window.meet(d), d, { timeout: 45000 });
        if (how === 'flat hop') await page.evaluate(() => { const s = window.c; DV.P.yaw = DV.P.cam.yaw = Math.atan2(s.dx, -s.dz); }); // away from the wave
        await K.down(key);
        if (how === 'flat hop') await page.waitForTimeout(1500);
        else if (how === 'hop too early') await page.waitForFunction(() => { const s = window.c; return (DV.P.pos.x - s.x) * s.dx + (DV.P.pos.z - s.z) * s.dz - s.a < 40; }, null, { polling: 'raf', timeout: 15000 });
        else if (how === 'hop too late') await page.waitForFunction(() => { const s = window.c; return (DV.P.pos.x - s.x) * s.dx + (DV.P.pos.z - s.z) * s.dz - s.a < -29; }, null, { polling: 'raf', timeout: 15000 });
        else await page.waitForFunction(() => DV.P.swell > 0.75 * window.c.h, null, { polling: 'raf', timeout: 15000 });
        const pk = page.evaluate(() => window.peak(1800)); if (how !== 'no hop') await K.press('Space');
        if (name === 'boost' && how === 'hop on the crest') { await page.waitForTimeout(250); await page.screenshot({ path: `${out}_crest.png` }); }
        R['wave_' + name][how] = await pk; await K.up(key);
      }
    }
    // a boat at rest is lifted
    await page.waitForFunction(() => window.meet(30), null, { timeout: 45000 }); R.lifted = await page.evaluate(() => window.peak(6000));
  }
  if (want('look')) {
    await page.reload(); await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 60000 }); await page.waitForTimeout(500);
    await page.evaluate(() => { const D = window.DV, P = D.P; window.set = (x, z, yaw) => { D.player.place(x, z, 0.705); D.player.setMode('boat'); P.yaw = P.cam.yaw = yaw; };
      const r = D.ramps.ramps.filter((r) => r.on).sort((a, b) => Math.hypot(a.x - P.pos.x, a.z - P.pos.z) - Math.hypot(b.x - P.pos.x, b.z - P.pos.z))[0]; window.R = r;
      window.from = (d, off, yawOff = 0) => { const a = Math.atan2(r.dx, -r.dz) + off, x = r.x - Math.sin(a) * d, z = r.z + Math.cos(a) * d; window.set(x, z, a + yawOff); }; });
    for (const [n, d, off] of [['60', 60, 0.25], ['300', 300, 0.3], ['back', 45, 2.6], ['near', 24, 0.7]]) { await page.evaluate(([d, off]) => window.from(d, off, 0.12), [d, off]); await page.waitForTimeout(900); await page.screenshot({ path: `${out}_ramp${n}.png` }); }
    await page.waitForFunction(() => window.DV.ramps.swells.some((s) => s.h > 2.85 && s.a < 40), null, { timeout: 45000 });
    for (const [n, d, turn] of [['ahead', 55, 0], ['slant', 70, 0.7], ['far', 220, 0.2], ['ride', 6, 1.4], ['side', 25, 1.1], ['behind', -60, 0.2 + Math.PI]]) { await page.evaluate(([d, turn]) => { const c = window.DV.ramps.swells.filter((s) => s.h > 2.85 && s.a < 80).sort((a, b) => a.a - b.a)[0] || window.DV.ramps.swells[0]; window.set(c.x + c.dx * (c.a + d), c.z + c.dz * (c.a + d), Math.atan2(-c.dx, c.dz) + turn); }, [d, turn]); await page.waitForTimeout(700); await page.screenshot({ path: `${out}_swell_${n}.png` }); }
  }
  if (want('look')) {
    await page.evaluate(() => { const c = window.DV.ramps.swells.filter((s) => s.h > 2.7).sort((a, b) => a.a - b.a)[0] || window.DV.ramps.swells[0], x = c.x + c.dx * c.a, z = c.z + c.dz * c.a; window.set(x + c.dx * 30, z + c.dz * 30, Math.atan2(-c.dx, c.dz)); window.DV.free = { pos: [x + c.dx * 70 - c.dz * 60, 16, z + c.dz * 70 + c.dx * 60], look: [x, 0, z], fov: 50 }; });
    await page.waitForTimeout(400); await page.screenshot({ path: `${out}_swell_above.png` }); await page.evaluate(() => { window.DV.free = null; });
  }
  if (want('time')) {
    if (!want('look')) await page.evaluate(() => { window.from = () => window.at(-60, 0, 0); });
    // the GPU and the CPU together: how long 60 frames take back to back, each one waited for; with and without, turn by turn
    R.time = await page.evaluate(async () => {
      const D = window.DV, g = D.ramps.group, gl = D.renderer.getContext(), px = new Uint8Array(4), a = { with: [], without: [] }; window.from(60, 0.25, 0.1); await new Promise((r) => setTimeout(r, 1200));
      const real = D.ramps.update, info = {};
      for (let k = 0; k < 10; k++) for (const m of k % 2 ? ['with', 'without'] : ['without', 'with']) {
        D.P.can.boat = true; const kids = g.children.slice(); if (m === 'without') for (const c of kids) c.layers.disableAll(); else for (const c of kids) c.layers.enable(0);
        D.pause(true); const t0 = performance.now(); for (let i = 0; i < 20; i++) { D.renderer.info.autoReset = false; D.renderer.info.reset(); D.gl.frame(D.scene, D.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } a[m].push((performance.now() - t0) / 20); info[m] = [D.renderer.info.render.calls, D.renderer.info.render.triangles];
      }
      for (const c of g.children) c.layers.enable(0); D.pause(false);
      const med = (v) => +v.sort((x, y) => x - y)[v.length >> 1].toFixed(2); let t = performance.now(); for (let i = 0; i < 2000; i++) real(0, D.camera, D.P, D.env); const cpu = (performance.now() - t) / 2000;
      t = performance.now(); const x = D.P.pos.x; return { with: med(a.with), without: med(a.without), cpuUpdateMs: +cpu.toFixed(4), info, stats: D.ramps.stats() };
    });
  }
} catch (e) { errs.push('test: ' + e.message.slice(0, 300)); } finally { await browser.close(); }
console.log(JSON.stringify({ ...R, errs }, null, 1));
