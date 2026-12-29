// The Nest: (1) the test shortcut lands the duck beside its ducklings, several in view and around it within a few
// seconds; (2) landed elsewhere on the Nest, a name points at them ("Your N ducklings · D m").
//   node tools/nest_test.mjs <out prefix> [file] [width height]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = '/tmp/nest', file = 'dist/next.html', W = '1280', H = '720'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-audio-output'] });
const page = await (await browser.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1 })).newPage();
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
await page.goto('file://' + path.resolve(file) + '?play&q=0&start=jet&duck=plain&fps=60');
await page.waitForFunction(() => window.DV && DV.go && document.body.classList.contains('g'), null, { timeout: 90000 });
await page.waitForTimeout(800);
const R = { errs };
const kidsSeen = () => page.evaluate(() => {
  const N = DV.nest, cam = DV.camera, V3 = DV.P.pos.constructor, v = new V3(); let inView = 0, near = 0;
  for (const o of N.kids) { if (!o.on) continue; v.copy(o.pos); v.y += 0.3; const d = v.distanceTo(DV.P.pos); if (d < 8) near++; v.project(cam); if (v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1) inView++; }
  const c = N.centre(), lab = [...document.querySelectorAll('.pl')].filter((e) => +getComputedStyle(e).opacity > 0.5).map((e) => e.textContent);
  return { count: N.count, here: N.here, on: N.kids.filter((o) => o.on).length, inView, near, toCentre: c ? Math.round(DV.P.pos.distanceTo(c)) : null, mode: DV.P.mode, world: DV.space.world && DV.space.world.id, labels: lab };
});
// (1) the shortcut
R.go = await page.evaluate(() => DV.go('nest'));
await page.waitForTimeout(3000);
R.landed = await kidsSeen();
await page.waitForTimeout(4000);
R.after7s = await kidsSeen();
await page.screenshot({ path: `${out}_1_shortcut.png` });
// (2) elsewhere on the Nest: 200 m from them, on foot, looking away
await page.evaluate(() => { const c = DV.nest.centre(), P = DV.P; const x = c.x + 200, z = c.z + 60; DV.player.place(x, z); DV.player.setMode('walk'); P.vel.set(0, 0, 0); P.yaw = P.cam.yaw = Math.atan2(x - c.x, -(z - c.z)); });
await page.waitForTimeout(2500);
R.elsewhere = await kidsSeen();
await page.screenshot({ path: `${out}_2_elsewhere.png` });
console.log(JSON.stringify(R));
await browser.close();
