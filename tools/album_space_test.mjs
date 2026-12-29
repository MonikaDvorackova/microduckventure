import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = '/tmp/albsp', file = 'dist/next.html', want = ''] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-audio-output'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
const errs = []; page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&start=space&fps=60');
await page.waitForFunction(() => window.DV && DV.P && DV.P.pos.y > 30000 && DV.space && DV.space.vehicles, null, { timeout: 90000 });
await page.waitForTimeout(1500);
const R = { errs };
R.kinds = await page.evaluate((want) => { const f = DV.space.fauna; if (!f) return null; const id = want || (f.list.find((c) => c.rarity === 'common' && c.world) || f.list[0]).id; window.__id = id;
  return { n: f.list.length, ids: f.list.map((c) => c.id + ':' + c.rarity), id, inList: DV.creatures.extra.length, total: DV.creatures.total }; }, want);
if (!R.kinds) { console.log(JSON.stringify({ errs, note: 'no space.fauna in this build' })); await browser.close(); process.exit(1); }
// over its world, then 9 m from the group, hovering, looking at it a little to the side (the duck must not hide it)
const place = async (dist, up, off) => page.evaluate(async ([dist, up, off]) => {
  const s = DV.space, P = DV.P, V3 = P.pos.constructor, f = s.fauna, id = window.__id, c = f.list.find((e) => e.id === id), wd = c.world && s.worlds.find((w) => w.id === c.world);
  const small = () => { if (DV.player.setSize) DV.player.setSize(1, true); };
  const g = f.nearest(id); if (!g) return { none: true };
  const n = g.u.clone().sub(wd ? wd.c : g.u.clone().setScalar(0)).normalize(), t = new V3().crossVectors(n, Math.abs(n.y) < 0.9 ? new V3(0, 1, 0) : new V3(1, 0, 0)).normalize();
  const at = async (u) => { for (let k = 0; k < 3; k++) { small(); const p = s.toLocal(u.clone()); DV.player.place(p.x, p.z, p.y); DV.player.setMode('jet'); P.vel.set(0, 0, 0); P.hover = true; await new Promise((r) => setTimeout(r, 500)); small(); } };
  if (wd && (!s.world || s.world.id !== wd.id)) { await at(wd.c.clone().addScaledVector(n, wd.r + 2000)); await new Promise((r) => setTimeout(r, 1500)); }
  const g2 = f.nearest(id); await at(g2.u.clone().addScaledVector(n, up).addScaledVector(t, dist));
  const d = s.toLocal(g2.u.clone()).sub(P.pos), yaw = Math.atan2(d.x, -d.z) - off, pitch = Math.asin(d.y / d.length());
  P.yaw = P.cam.yaw = yaw; P.pitch = P.cam.pitch = Math.max(-1.4, Math.min(1.4, pitch)); P.vel.set(0, 0, 0); P.hover = true;
  return { world: s.world && s.world.id, d: Math.round(d.length()) };
}, [dist, up, off]);
R.placed = await place(4.6, 1.3, 0.42);
await page.waitForTimeout(1200);
R.seen = await page.evaluate(() => ({ near: [...(DV.space.fauna.near || [])], done: DV.creatures.done(window.__id), inView: DV.space.fauna.inView(DV.camera, innerWidth, innerHeight).map((b) => ({ id: b.c.id, ph: Math.round(b.ph) })) }));
await page.keyboard.press('KeyC'); await page.waitForTimeout(1500);
R.card = await page.evaluate(() => ({ alt: (document.querySelector('#postcard img') || {}).alt || '', album: Object.keys(DV.save.album || {}) }));
await page.screenshot({ path: `${out}_card.png` });
await page.keyboard.press('Escape'); await page.waitForTimeout(3500);
await page.keyboard.press('Escape'); await page.waitForTimeout(600);
await page.evaluate(() => document.getElementById('creaturesBtn').click()); await page.waitForTimeout(600);
R.list = await page.evaluate(() => ({ n: document.getElementById('creaturesN').textContent, intro: document.getElementById('creaturesIntro').textContent.slice(0, 60), heading: !!document.querySelector('#creaturesList h3.more'),
  photos: [...document.querySelectorAll('#creaturesList i.ph')].length, rows: [...document.querySelectorAll('#creaturesList .trick')].length }));
await page.screenshot({ path: `${out}_list.png` });
console.log(JSON.stringify(R));
await page.evaluate(() => localStorage.clear()); await browser.close();
