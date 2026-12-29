// On foot everywhere, in the real page with the real keyboard (the ArrowUp key held).
//   node tools/walk_test.mjs <file> <place: summit | cheese | rest> <out prefix>
// Stuck: under 1 m covered in 2 s with the key held. (Thousands of walks without a browser: tools/walk_sim.mjs.)
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [file = 'dist/walk_dev.html', place = 'summit', out = '/tmp/walk'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-audio-output'] });
const R = { file, place, walks: [], errs: [] }, S = (v) => Math.round(v * 100) / 100;
let shot = false;
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
  page.on('console', (m) => { if (m.type() === 'error') R.errs.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => R.errs.push('pageerror: ' + e.message.slice(0, 300)));
  await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&start=jet');
  await page.waitForFunction(() => window.DV && DV.P && DV.gems && document.body.classList.contains('g'), null, { timeout: 90000 });
  const st = () => page.evaluate(() => { const P = DV.P, w = DV.space.world; DV.terrain(P.pos.x, P.pos.z); const o = { x: P.pos.x, y: P.pos.y, z: P.pos.z, mode: P.mode, g: P.grounded, slope: Math.hypot(DV.TO[1], DV.TO[2]), feet: P.pos.y - DV.terrain(P.pos.x, P.pos.z) - 0.585 * P.size, t: performance.now() };
    const u = DV.space.toUniverse(P.pos.clone()); o.u = [u.x, u.y, u.z]; if (w) o.deep = w.r - P.pos.distanceTo(w.cg); return o; });
  // stands the duck at a (a universe point on another world, else x, z) facing the way a, and holds the key
  async function walk(name, at, yaw, secs, o = {}) {
    for (let i = 0; i < (at.u ? 2 : 1); i++) { await page.evaluate(({ at, yaw }) => { const P = DV.P; let x = at.x, z = at.z; if (at.u) { const p = P.pos.clone().set(...at.u); DV.space.toLocal(p); x = p.x; z = p.z; } DV.player.place(x, z); DV.player.setMode('walk'); P.grounded = true; P.pitch = 0; P.yaw = P.cam.yaw = yaw; P.yawRate = 0; }, { at, yaw }); await page.waitForTimeout(250); }
    if (o.shift) await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('ArrowUp'); const T = [await st()]; let stuck = null;
    while (T.at(-1).t - T[0].t < secs * 1000) {
      await page.waitForTimeout(500); const a = await st(); T.push(a);
      const b = T.findLast((q) => a.t - q.t >= 1950); if (b && !stuck) { const d = Math.hypot(...a.u.map((v, i) => v - b.u[i])); if (d < 1) { stuck = { after: S((a.t - T[0].t) / 1000), moved: S(d), slope: S(a.slope), at: a.u.map(S) }; if (!shot) { shot = true; await page.screenshot({ path: out + '_stuck.png' }); } } }
      if (o.deep && a.deep < 0) break;
    }
    if (o.pic) await page.screenshot({ path: out + '_' + name + '.png' });
    await page.keyboard.up('ArrowUp'); if (o.shift) await page.keyboard.up('ShiftLeft');
    const a = T[0], z = T.at(-1); let len = 0; for (let i = 1; i < T.length; i++) len += Math.hypot(...T[i].u.map((v, k) => v - T[i - 1].u[k])); const m = T.find((q) => q.t - a.t > 900) || a;
    R.walks.push({ name, secs: S((z.t - a.t) / 1000), dist: S(len), speed: S(Math.hypot(...z.u.map((v, i) => v - m.u[i])) / Math.max(0.1, (z.t - m.t) / 1000)), climbed: S(z.u[1] - a.u[1]), steepest: S(Math.max(...T.map((q) => q.slope))), modes: [...new Set(T.map((q) => q.mode))].join(), feet: S(Math.max(...T.map((q) => Math.abs(q.feet)))), ...(z.deep !== undefined ? { deep: S(a.deep) + ' to ' + S(z.deep) } : {}), stuck });
  }
  const goTo = async (id) => { await page.evaluate((i) => DV.go(i), id); await page.waitForTimeout(3500); await page.keyboard.press('Digit1'); await page.waitForTimeout(300); };
  // the bottom of a crater near the duck, lo to hi metres deep, the steepest there is
  const crater = (lo, hi) => page.evaluate(([lo, hi]) => { const w = DV.space.world, P = DV.P, O = DV.TO, cx = P.pos.x, cz = P.pos.z; let best = null;
    for (let i = -40; i <= 40; i++) for (let j = -40; j <= 40; j++) { let x = cx + i * 20, z = cz + j * 20; const dep = () => w.r - Math.hypot(x - w.cg.x, w.ground(x, z) - w.cg.y, z - w.cg.z); if (dep() < 2) continue; w.ground(x, z); const wall = Math.hypot(O[1], O[2]);
      for (let k = 0; k < 600; k++) { w.ground(x, z); const g = Math.hypot(O[1], O[2]); if (g < 0.03) break; x -= O[1] / g * Math.min(1, g); z -= O[2] / g * Math.min(1, g); }
      const d = dep(); if (d < lo || d > hi) continue; if (!best || wall > best.wall) { const u = DV.space.toUniverse(P.pos.clone().set(x, w.ground(x, z), z)); best = { u: [u.x, u.y, u.z], deep: d, wall }; } }
    return best; }, [lo, hi]);
  if (place === 'summit') {
    await goTo('summit'); const s = await page.evaluate(() => { const h = DV.gems.by('temperature').home; return { x: h.x, z: h.z, y: h.y }; }); R.summit = s;
    await walk('north_face', { x: 6242.08, z: -4943.87 + 14 }, 0, 6, { pic: true });
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; await walk('up' + k * 45, { x: s.x - Math.sin(a) * 75, z: s.z + Math.cos(a) * 75 }, a, 6); }
  } else if (place === 'cheese') {
    await goTo('cheese'); const c = await crater(9, 26); R.crater = c;
    for (let k = 0; k < 8; k++) await walk('out' + k * 45, c, k * Math.PI / 4, file.includes('before') ? 7 : 14, { deep: true, pic: k === 0 });
  } else {
    await goTo('home');
    const spot = (lo, hi, g0, g1) => page.evaluate(([lo, hi, g0, g1]) => { const h = DV.quest.spots.home; for (let i = 1; i < 60000; i++) { const a = i * 2.39996, r = 4 * Math.sqrt(i), x = h.x + Math.sin(a) * r, z = h.z + Math.cos(a) * r, y = DV.terrain(x, z), g = Math.hypot(DV.TO[1], DV.TO[2]); if (y > lo && y < hi && g >= g0 && g <= g1) return { x, z, a: Math.atan2(DV.TO[1], -DV.TO[2]) }; } }, [lo, hi, g0, g1]);
    const flat = await spot(3, 90, 0, 0.02), beach = await spot(-0.3, 0.3, 0.05, 9), steep = await spot(2, 90, 0.8, 9);
    await walk('flat', flat, 0, 4); await walk('flat_run', flat, 0, 4, { shift: true });
    await walk('beach_up', beach, beach.a, 4); await walk('beach_down', beach, beach.a + Math.PI, 5); if (steep) await walk('steep_home', steep, steep.a, 5);
    // a jump on the way
    await page.evaluate(() => DV.player.place(DV.P.pos.x, DV.P.pos.z)); await walk('flat_again', flat, 1.57, 1); const y0 = (await st()).y; await page.keyboard.press('Space'); await page.waitForTimeout(300); R.jump = S((await st()).y - y0); await page.waitForTimeout(700);
    await page.evaluate(() => { DV.player.setSize(40, true); }); await walk('giant', flat, 0, 5, { pic: true }); await page.evaluate(() => DV.player.setSize(1, true));
    await goTo('snow'); const c = await crater(3, 25); R.snowCrater = c; if (c) for (const k of [0, 2, 5]) await walk('snow' + k * 45, c, k * Math.PI / 4, 6);
  }
} catch (e) { R.errs.push('test: ' + e.message.slice(0, 400)); }
await browser.close();
console.log(JSON.stringify({ ...R, walks: undefined })); for (const w of R.walks) console.log(JSON.stringify(w));
