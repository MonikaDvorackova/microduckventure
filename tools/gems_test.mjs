// The gems: the grey row from the start, each Earth gem seen from far (a picture) and taken, its card, its power, the
// save; the boat-only rule of Freedom with a real jump off the ramp; the compass of Distance.
//   node tools/gems_test.mjs <out prefix> [file]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = 'gems', file = 'dist/next.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errs = [];
const open = async (query, fresh) => {
  const page = await (fresh ? await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 }) : ctx).newPage();
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
  await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&' + query);
  await page.waitForFunction(() => window.DV && DV.P && DV.gems && document.body.classList.contains('g'), null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  return page;
};
const row = (page) => page.evaluate(() => ({ text: document.getElementById('gems').textContent, on: document.querySelectorAll('#gems i.on').length, all: document.querySelectorAll('#gems i').length }));
const info = (page) => page.evaluate(() => DV.gems.items.map((o) => ({ id: o.id, placed: o.placed, here: !!o.here, got: o.got, at: o.placed ? [Math.round(o.pos.x), Math.round(o.pos.y), Math.round(o.pos.z)] : null, d: o.placed ? Math.round(o.pos.distanceTo(DV.P.pos)) : null })));
const card = (page) => page.evaluate(() => { const e = document.getElementById('gemCard'); return { on: e.classList.contains('on'), text: e.innerText.replace(/\n+/g, ' | ') }; });
// stands the duck `dist` metres from a gem, `up` metres above it, looking at it, in `mode`
const look = (page, id, dist, up, mode) => page.evaluate(([id, dist, up, mode]) => {
  const o = DV.gems.by(id), P = DV.P, a = 0.6, x = o.pos.x + Math.sin(a) * dist, z = o.pos.z + Math.cos(a) * dist;
  DV.player.place(x, z, mode === 'boat' || mode === 'walk' ? undefined : o.pos.y + up); DV.player.setMode(mode); P.vel.set(0, 0, 0);
  P.yaw = P.cam.yaw = Math.atan2(o.pos.x - x, -(o.pos.z - z)); P.pitch = 0; P.hover = true;
}, [id, dist, up, mode]);
const R = {};
{
  const page = await open('start=jet');
  await page.waitForFunction(() => DV.gems.by('temperature').placed, null, { timeout: 30000 });
  R.row0 = await row(page); R.items = await info(page);
  await page.screenshot({ path: `${out}_0_row.png` });
  await page.click('#gems'); await page.waitForTimeout(300); await page.screenshot({ path: `${out}_0_list.png` });
  R.list = await page.evaluate(() => document.getElementById('gemPanel').innerText.replace(/\n+/g, ' | ').slice(0, 700));
  await page.click('#gemPanel');
  // each Earth gem from far, then from near, then taken
  const far = { pressure: [70, 76, 'swim'], distance: [2400, 120, 'fly'], temperature: [2200, 100, 'fly'], current: [2300, -330, 'fly'] };
  for (const id of ['pressure', 'distance', 'temperature', 'current']) {
    const [d, up, mode] = far[id];
    await look(page, id, d, up, id === 'pressure' ? 'walk' : mode); await page.waitForTimeout(2600);
    await page.screenshot({ path: `${out}_${id}_far.png` });
    await look(page, id, id === 'current' ? 320 : id === 'pressure' ? 16 : 60, id === 'pressure' ? 72 : 6, mode); await page.waitForTimeout(1800);
    await page.screenshot({ path: `${out}_${id}_near.png` });
    // fly or swim straight at it with the real keys
    await page.evaluate(() => { DV.P.hover = false; });
    if (id === 'pressure') await page.evaluate(() => { DV.P.pitch = -1.3; }); // head down into the pit
    await page.keyboard.down('Shift');
    const got = await page.waitForFunction((id) => DV.gems.by(id).got, id, { timeout: 15000 }).then(() => true, () => false);
    await page.keyboard.up('Shift'); await page.waitForTimeout(900);
    R[id] = { got, card: await card(page), row: await row(page), pow: await page.evaluate(() => ({ ...DV.P.pow })), d: await page.evaluate((id) => Math.round(DV.gems.by(id).pos.distanceTo(DV.P.pos)), id) };
    await page.screenshot({ path: `${out}_${id}_card.png` });
    await page.click('#gemCard').catch(() => {}); await page.waitForTimeout(300);
  }
  // the compass of Distance: an arrow to the nearest gem not found
  await page.waitForTimeout(800);
  R.compass = await page.evaluate(() => { const e = document.querySelector('.pl.gm'); return { on: e.style.opacity === '1', text: e.textContent }; });
  await page.screenshot({ path: `${out}_compass.png` });
  R.saved = await page.evaluate(() => { for (const k of Object.keys(localStorage)) { try { const v = JSON.parse(localStorage[k]); if (v && v.gems) return { key: k, gems: Object.keys(v.gems) }; } catch (e) {} } return null; });
  await page.close();
}
{
  // Freedom: only the boat takes it, off the ramp flat out
  const page = await open('start=boat');
  R.rowReload = await row(page);
  const f = await page.evaluate(() => { const o = DV.gems.by('freedom'), r = DV.ramps.near(o.pos.x, o.pos.z); return o.placed && r ? { gem: o.pos.toArray().map(Math.round), ramp: r } : null; });
  R.freedomAt = f;
  if (f) {
    // a swimmer under it: refused (a toast), not taken
    await page.evaluate(() => { const o = DV.gems.by('freedom'); DV.player.place(o.pos.x, o.pos.z, o.pos.y - 1); DV.player.setMode('fly'); DV.P.vel.set(0, 0, 0); DV.P.hover = true; });
    await page.waitForTimeout(900);
    R.freedomFly = { got: await page.evaluate(() => DV.gems.by('freedom').got), toast: await page.evaluate(() => document.getElementById('toast')?.innerText.replace(/\n+/g, ' | ') || '') };
    await page.screenshot({ path: `${out}_freedom_refused.png` });
    // the boat, 240 m before the ramp, in line with it
    await page.evaluate((r) => { const P = DV.P; P.hover = false; DV.player.place(r.x - r.dx * 240, r.z - r.dz * 240); DV.player.setMode('boat'); P.yaw = P.cam.yaw = Math.atan2(r.dx, -r.dz); P.vel.set(0, 0, 0); }, f.ramp);
    await page.waitForTimeout(1500); await page.screenshot({ path: `${out}_freedom_far.png` });
    await page.keyboard.down('Shift'); await page.keyboard.down('ArrowUp');
    const tr = await page.evaluate((r) => new Promise((res) => { const P = DV.P, o = DV.gems.by('freedom'); let top = 0, at = 0, n = 0, dmin = 1e9; const t0 = performance.now(); (function f() { n++; const s = (P.pos.x - r.x) * r.dx + (P.pos.z - r.z) * r.dz; if (P.pos.y > top) { top = P.pos.y; at = s; } dmin = Math.min(dmin, o.pos.distanceTo(P.pos)); if (o.got || performance.now() - t0 > 9000) res({ got: o.got, top: +top.toFixed(1), topAt: Math.round(at), dmin: +dmin.toFixed(1), mode: P.mode, kmh: Math.round(P.speed * 3.6), secs: +((performance.now() - t0) / 1000).toFixed(1) }); else requestAnimationFrame(f); })(); }), f.ramp);
    await page.keyboard.up('Shift'); await page.keyboard.up('ArrowUp'); await page.waitForTimeout(700);
    R.freedomJump = tr; R.freedomCard = await card(page); R.freedomPow = await page.evaluate(() => DV.P.pow.hops);
    await page.screenshot({ path: `${out}_freedom_card.png` });
  }
  R.rowEnd = await row(page);
  await page.close();
}
{
  // a duck with no webbed feet walks into the pit, takes the gem at the bottom, and the bubbles carry it out
  const page = await open('start=sea', true);
  R.pitRow0 = await row(page);
  await page.evaluate(() => { const P = DV.P, T = DV.PIT; DV.player.place(T.x + 26, T.z); DV.player.setMode('walk'); P.yaw = P.cam.yaw = -Math.PI / 2; });
  await page.waitForTimeout(600);
  await page.keyboard.down('ArrowUp'); await page.keyboard.down('Shift');
  const got = await page.waitForFunction(() => DV.gems.by('pressure').got, null, { timeout: 25000 }).then(() => true, () => false);
  await page.keyboard.up('ArrowUp'); await page.keyboard.up('Shift');
  const low = await page.evaluate(() => +DV.P.pos.y.toFixed(1));
  await page.waitForTimeout(1200); await page.screenshot({ path: `${out}_pit_card.png` });
  const outT = await page.evaluate(() => new Promise((res) => { const P = DV.P, T = DV.PIT, t0 = performance.now(); (function f() { const r = Math.hypot(P.pos.x - T.x, P.pos.z - T.z), t = (performance.now() - t0) / 1000; if ((r > T.r2 && P.grounded && P.pos.y > T.top - 3) || t > 20) res({ out: r > T.r2 && P.grounded, secs: +t.toFixed(1), r: +r.toFixed(1), y: +P.pos.y.toFixed(1), mode: P.mode, lift: DV.pitLift.on }); else requestAnimationFrame(f); })(); }));
  await page.screenshot({ path: `${out}_pit_out.png` });
  R.pitWalk = { got, low, ...outT, pow: await page.evaluate(() => DV.P.pow.swim) };
  await page.close();
}
console.log(JSON.stringify({ ...R, errs: errs.slice(0, 8) }));
await browser.close();
