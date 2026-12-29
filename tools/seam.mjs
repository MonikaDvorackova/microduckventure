// The periodic Earth: walk and fly across the seam (x = 32768) and check that nothing jumps.
//   node tools/seam.mjs <out prefix> [file]
// Prints, frame by frame around the crossing: x, the height above the ground, the ground height under the duck.
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = 'seam', file = 'dist/next.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
await page.goto('file://' + path.resolve(file) + '?play&start=sky&q=0');
await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 60000 });
const R = {};
// 1. the function itself: periodic, and continuous across the seam
R.fn = await page.evaluate(() => {
  const T = DV.terrain, W = 65536; let per = 0, jump = 0, slope = 0;
  for (let i = 0; i < 400; i++) {
    const x = (Math.random() - 0.5) * W, z = (Math.random() - 0.5) * W;
    per = Math.max(per, Math.abs(T(x, z) - T(x + W, z)), Math.abs(T(x, z) - T(x, z - W)), Math.abs(T(x, z) - T(x + 3 * W, z + 2 * W)));
    const zz = (Math.random() - 0.5) * W, a = T(32768 - 0.01, zz), b = T(-32768 + 0.01, zz), c = T(zz, 32768 - 0.01), d = T(zz, -32768 + 0.01);
    jump = Math.max(jump, Math.abs(a - b), Math.abs(c - d));
  }
  // the slope it reports against a finite difference, inside the seam band and in a biome
  for (const [x, z] of [[32000, 500], [-32500, -32300], [16000, 200], [300, -15000], [9000, 9000], [32700, 32760]]) {
    const h0 = T(x, z), gx = DV.TO ? DV.TO[1] : 0;
    const e = 0.25, fx = (T(x + e, z) - T(x - e, z)) / (2 * e); T(x, z);
    slope = Math.max(slope, Math.abs(fx - (DV.TO ? DV.TO[1] : fx)));
  }
  return { periodErr: per, seamJump: jump, slopeErr: slope };
});
// 2. fly across the seam low over the sea, 600 km/h, and log around the wrap
await page.evaluate(() => { let x = 32300, z = 0; for (let k = 0; k < 400 && DV.terrain(x, z) > -8; k++) z += 150; DV.player.place(x, z, 40); DV.player.setMode('fly'); DV.P.yaw = Math.PI / 2; DV.P.pitch = 0; DV.P.vel.set(160, 0, 0); });
await page.keyboard.down('Shift');
const log = await page.evaluate(() => new Promise((res) => {
  const L = []; let n = 0;
  (function f() { const P = DV.P; L.push([+P.pos.x.toFixed(1), +P.pos.y.toFixed(1), +DV.terrain(P.pos.x, P.pos.z).toFixed(2)]); if (++n < 420) requestAnimationFrame(f); else res(L); })();
}));
await page.keyboard.up('Shift');
const k = log.findIndex((r, i) => i > 0 && r[0] < log[i - 1][0] - 1000);
R.fly = { wrappedAtFrame: k, around: k > 0 ? log.slice(k - 2, k + 3) : log.slice(-3) };
await page.screenshot({ path: `${out}_after_wrap.png` });
// 3. two pictures one frame apart across the wrap, looking down at the land from 300 m: must be the same land
await page.evaluate(() => { DV.player.place(32760, 3000, 300); DV.player.setMode('fly'); DV.P.yaw = Math.PI / 2; DV.P.pitch = -0.5; DV.P.vel.set(0, 0, 0); DV.pause(true); DV.step(1 / 60); });
await page.screenshot({ path: `${out}_before.png` });
await page.evaluate(() => { DV.P.pos.x += 20; DV.step(1 / 60); DV.step(1 / 60); });
R.stepped = await page.evaluate(() => +DV.P.pos.x.toFixed(1));
await page.screenshot({ path: `${out}_after.png` });
console.log(JSON.stringify({ ...R, errs }));
await browser.close();
