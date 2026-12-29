import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = '/tmp/beam', file = 'dist/beam_dev.html', want = 'all'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-audio-output'] });
const R = { errs: [], views: {} };
// from: 'start' or 'gem' (dx, dz: metres from it); y: true height; at: look at the gem's foot (0) or up the line (fraction of the angle)
const VIEWS = {
  sea: { from: 'start', y: 3 }, a2k: { from: 'start', y: 2000 }, a12k: { from: 'start', y: 12000 }, a60k: { from: 'start', y: 60000 },
  a150k: { from: 'start', y: 150000 }, a300k: { from: 'start', y: 300000 }, a1000k: { from: 'start', y: 1000000 },
  top60k: { from: 'gem', dx: 0, dz: 1, y: 60000 }, top12k: { from: 'gem', dx: 0, dz: 1, y: 12000 }, g5kN: { from: 'gem', dx: 0, dz: -5000, y: 3 }, g5kS: { from: 'gem', dx: 0, dz: 5000, y: 3 }, g500: { from: 'gem', dx: -500, dz: 0, y: 3 },
  at: { from: 'gem', dx: -14, dz: 0, y: 0 }, inside: { from: 'gem', dx: -1, dz: 0, y: 60 }, summit: { go: 'summit' }, freedom: { go: 'ramp' },
};
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
  page.on('console', (m) => { if (m.type() === 'error') R.errs.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => R.errs.push('pageerror: ' + e.message.slice(0, 300)));
  await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&start=jet');
  await page.waitForFunction(() => window.DV && DV.P && DV.gems && document.body.classList.contains('g'), null, { timeout: 90000 });
  await page.waitForTimeout(3500);
  for (const [name, v] of Object.entries(VIEWS)) {
    if (want !== 'all' && !want.split(',').includes(name)) continue;
    if (v.go) { await page.evaluate((g) => { clearInterval(window.__hold); DV.go(g); }, v.go); await page.waitForTimeout(3000); }
    else {
      await page.evaluate((v) => {
        const o = DV.gems.by('distance'); o.mag = 0; o.r = 0; // (not taken while it is looked at)
        const x = v.from === 'gem' ? o.home.x + v.dx : 0, z = v.from === 'gem' ? o.home.z + v.dz : 0;
        const gy = Math.max(DV.terrain(x, z), 0), y = (v.y < 100 ? gy + 1 : 0) + v.y;
        clearInterval(window.__hold);
        DV.player.setMode(v.y > 9000 ? 'jet' : 'fly');
        DV.player.place(x, z, y + DV.space.frame.t.y);
        window.__hold = setInterval(() => { // held in place, looking half-way between the foot and the top that shows
          const P = DV.P, c = DV.camera.position, t = DV.space.frame.t.y;
          P.pos.x += (x - P.pos.x) - 65536 * Math.round((x - P.pos.x) / 65536); P.pos.z += (z - P.pos.z) - 65536 * Math.round((z - P.pos.z) / 65536);
          P.pos.y = y + t; P.vel.set(0, 0, 0);
          const dx = o.pos.x - c.x, dz = o.pos.z - c.z, h = Math.hypot(dx, dz), el = Math.atan2(o.pos.y - (o.drop || 0) - c.y, h);
          P.yaw = P.cam.yaw = Math.atan2(dx, -dz); P.pitch = Math.max(-1.35, Math.min(1.2, el + (v.y > 9000 && h > 1000 ? 0.12 : 0)));
        }, 8);
      }, v);
      await page.waitForTimeout(3500);
    }
    const info = await page.evaluate(() => {
      const o = DV.gems.by('distance'), c = DV.camera, V = o.home.constructor, pts = [], b = o.pos.clone(); b.x += o.fx || 0; b.z += o.fz || 0; b.y -= o.drop || 0;
      for (let i = 0; i <= 60; i++) { const y = (i / 60) ** 2 * 0.8 * o.beamH, p = new V(b.x, b.y + y, b.z), q = p.clone().applyMatrix4(c.matrixWorldInverse); p.project(c); pts.push(q.z < 0 ? [(p.x + 1) * 640, (1 - p.y) * 360] : null); }
      return { pts, foot: pts[0], alt: Math.round(DV.space.earthAlt), y: Math.round(DV.P.pos.y), away: !!DV.space.world, horiz: Math.round(Math.hypot(b.x - c.position.x, b.z - c.position.z)), H: Math.round(o.beamH), on: +o.u.uOn.value.toFixed(2), axis: +o.u.uAxis.value.toFixed(2), glow: +(o.u.uGlow ? o.u.uGlow.value : 0).toFixed(2), calls: DV.renderer.info.render.calls, mode: DV.P.mode };
    });
    const buf = await page.screenshot({ path: `${out}_${name}.png` });
    const m = v.go ? null : await page.evaluate(async ({ b64, pts }) => {
      const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
      const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 720; const g = cv.getContext('2d'); g.drawImage(im, 0, 0); const D = g.getImageData(0, 0, 1280, 720).data;
      const gr = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x > 1279 || y > 719) return null; const i = (y * 1280 + x) * 4; return D[i + 1] - (D[i] + D[i + 2]) / 2; };
      let seen = 0, green = 0, lo = 1e9, hi = -1e9; const ex = [];
      for (const p of pts) { if (!p || p[0] < 26 || p[0] > 1254 || p[1] < 2 || p[1] > 718) continue; seen++; let best = -999; for (let d = -4; d <= 4; d++) best = Math.max(best, gr(p[0] + d, p[1]) ?? -999); const side = Math.max(gr(p[0] - 24, p[1]), gr(p[0] + 24, p[1])); ex.push(Math.round(best - side)); if (best - side > 25) { green++; lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); } }
      let all = 0; for (let i = 0; i < D.length; i += 4) if (D[i + 1] > 90 && D[i + 1] > D[i] * 1.35 && D[i + 1] > D[i + 2] * 1.2) all++;
      return { sampled: seen, green, px: hi > lo ? Math.round(hi - lo) : 0, contrast: ex.filter((_, i) => i % 6 === 0), greenPixels: all };
    }, { b64: buf.toString('base64'), pts: info.pts });
    delete info.pts; if (info.foot) info.foot = info.foot.map(Math.round);
    R.views[name] = { ...info, ...m };
  }
  if (want === 'all' || want.includes('logic')) {
    // the copy it stands on: kept until another is clearly nearer, taken along by the game's own jump, hidden once taken or away
    const at = async (x, z, y) => { await page.evaluate(([x, z, y]) => { clearInterval(window.__hold); DV.player.setMode('jet'); DV.player.place(x, z, y); }, [x, z, y]); const seen = []; for (let i = 0; i < 4; i++) { seen.push(await page.evaluate(() => { const o = DV.gems.by('distance'); return [Math.round(o.pos.x + (o.fx || 0) - DV.camera.position.x), Math.round(o.pos.z + (o.fz || 0) - DV.camera.position.z), +o.u.uOn.value.toFixed(2), DV.wraps]; })); await page.waitForTimeout(120); } return seen; };
    const h = await page.evaluate(() => { const o = DV.gems.by('distance').home; return [o.x, o.z]; }), L = {};
    L.sideA = await at(h[0] - 32768 + 1500, h[1] - 9000, 20000); L.sideB = await at(h[0] - 32768 - 1500, h[1] - 9000, 20000); L.beyond = await at(h[0] - 32768 - 6000, h[1] - 9000, 20000); L.back = await at(h[0] - 32768 + 1500, h[1] - 9000, 20000);
    // flown across the edge of the game's map, every frame watched: the biggest step of the line's place
    L.wrap = await page.evaluate(() => new Promise((ok) => { const o = DV.gems.by('distance'), P = DV.P; DV.player.place(32768 - 300, 5000, 20000); let last = null, big = 0, n = 0; const w0 = DV.wraps, f = () => { P.pos.x += 20; const a = o.pos.x + (o.fx || 0) - DV.camera.position.x; if (n > 5) big = Math.max(big, Math.abs(a - last)); last = a; if (++n < 60) requestAnimationFrame(f); else ok({ biggestStep: Math.round(big), wraps: DV.wraps - w0 }); }; requestAnimationFrame(f); }));
    const beam = () => page.evaluate(() => { const o = DV.gems.by('distance'); return { shown: o.group.visible && o.beam.visible, calls: DV.renderer.info.render.calls, world: DV.space.world ? DV.space.world.id : 'earth' }; });
    L.before = await beam();
    await page.evaluate(() => DV.go('star')); await page.waitForTimeout(3000); L.onMoon = await beam();
    await page.evaluate(() => { DV.gems.load({ distance: 1 }); DV.go('space'); }); await page.waitForTimeout(2500); L.taken = await beam();
    R.views.logic = L;
  }
} catch (e) { R.errs.push('test: ' + e.message.slice(0, 300)); }
console.log(JSON.stringify(R.errs)); for (const [k, v] of Object.entries(R.views)) console.log(k, JSON.stringify(v));
await browser.close();
