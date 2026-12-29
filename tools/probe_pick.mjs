import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = '/tmp/pick', file = 'dist/next.html', view = 'yeti', reg = '200,60,110,180'] = process.argv.slice(2);
const [rx, ry, rw, rh] = reg.split(',').map(Number);
const browser = await chromium.launch({ headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-audio-output'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&start=jet&fps=60');
await page.waitForFunction(() => window.DV && DV.creatures && document.body.classList.contains('g'), null, { timeout: 90000 }); await page.waitForTimeout(800);
if (view.startsWith('go:')) { await page.evaluate((p) => DV.go(p), view.slice(3)); await page.waitForTimeout(6000); }
else if (view === 'yeti') {
  await page.evaluate(() => {
    const n = DV.creatures.nearest('yeti'), P = DV.P; let best = null;
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, x = n.x + Math.sin(a) * 8, z = n.z + Math.cos(a) * 8, h = DV.terrain(x, z), s = Math.abs(h - DV.terrain(n.x, n.z)) + (h < 0.4 ? 99 : 0); if (!best || s < best.s) best = { s, x, z }; }
    DV.free = null; DV.player.place(best.x, best.z); DV.player.setMode('walk'); P.grounded = true; P.vel.set(0, 0, 0); P.yaw = P.cam.yaw = Math.atan2(n.x - best.x, -(n.z - best.z)); P.pitch = 0;
  });
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const o = DV.creatures.pool.find((q) => q.on && q.c.id === 'yeti'), r = 8, a = o.yaw + 0.75, x = o.x + Math.sin(a) * r, z = o.z - Math.cos(a) * r, tall = 3.4 * o.c.size;
    DV.free = { pos: [x, Math.max(o.y + tall * 0.75, DV.terrain(x, z) + 0.5), z], look: [o.x, o.y + tall * 0.48, o.z], fov: 42 };
    DV.free.pos = [o.x + Math.sin(o.yaw) * 6, o.y + 2.6, o.z - Math.cos(o.yaw) * 6];
  });
}
await page.waitForTimeout(400);
if (process.argv[6] === 'ring') { // 8 views outward from the yeti, 3 m up: where the thing stands
  for (let k = 0; k < 8; k++) {
    await page.evaluate((k) => { const o = DV.creatures.pool.find((q) => q.on && q.c.id === 'yeti'), a = k / 8 * Math.PI * 2;
      DV.free = { pos: [o.x, o.y + 3, o.z], look: [o.x + Math.sin(a) * 50, o.y + 2, o.z - Math.cos(a) * 50], fov: 60 }; }, k);
    await page.waitForTimeout(350); await page.screenshot({ path: `${out}_ring${k}.png` });
  }
  console.log(JSON.stringify({ ring: 8, yeti: await page.evaluate(() => { const o = DV.creatures.pool.find((q) => q.on && q.c.id === 'yeti'); return [o.x, o.y, o.z].map((v) => +v.toFixed(1)); }) }));
  await browser.close(); process.exit(0);
}
// the region's mean colour, decoded in the page from a clipped shot
const mean = async () => {
  const b64 = (await page.screenshot({ clip: { x: rx, y: ry, width: rw, height: rh } })).toString('base64');
  return page.evaluate(async (b64) => {
    const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data; let s = 0, dark = 0; for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; s += l; if (l < 90) dark++; }
    return { mean: Math.round(s / (d.length / 4)), dark: +(dark / (d.length / 4)).toFixed(3) };
  }, b64);
};
await page.screenshot({ path: `${out}_view.png` });
const base = await mean();
const R = { base, cam: await page.evaluate(() => DV.camera.position.toArray().map((v) => +v.toFixed(1))), top: [], inner: [] };
// top level, then the children of whichever top-level group removes the dark part
const kids = (pathIdx) => page.evaluate((pi) => { let o = DV.scene; for (const i of pi) o = o.children[i]; return o.children.map((c, i) => ({ i, name: c.name || '', type: c.type, vis: c.visible, n: c.children.length, count: c.count })); }, pathIdx);
const test = async (pathIdx) => {
  await page.evaluate((pi) => { let o = DV.scene; for (const i of pi) o = o.children[i]; o.userData._v = o.visible; o.visible = false; }, pathIdx);
  await page.waitForTimeout(150); const m = await mean();
  await page.evaluate((pi) => { let o = DV.scene; for (const i of pi) o = o.children[i]; o.visible = o.userData._v; }, pathIdx);
  return m;
};
let at = [];
for (let depth = 0; depth < 4; depth++) {
  const list = (await kids(at)).filter((k) => k.vis);
  let found = null;
  for (const k of list) {
    const m = await test([...at, k.i]); const row = { depth, ...k, ...m };
    (depth ? R.inner : R.top).push(row);
    if (!found && base.dark > 0.05 && m.dark < base.dark * 0.4) found = k;
  }
  if (!found || !found.n) { R.found = found; break; }
  at = [...at, found.i]; R.path = (R.path || []).concat(found.name || found.type + '#' + found.i);
}
// inside the group found: every mesh, hidden through its material (the game may reset .visible each frame)
if (R.path && R.path.length) {
  const top = at.length ? at : null;
  const meshes = await page.evaluate((pi) => { let o = DV.scene; for (const i of pi) o = o.children[i]; const L = []; o.traverse((m) => { if (m.isMesh || m.isPoints || m.isLine) { m.userData._pick = L.length; L.push({ k: L.length, name: m.name || '', type: m.type, mat: m.material && m.material.type, blend: m.material && m.material.blending, tr: m.material && m.material.transparent, ro: m.renderOrder, u: m.material && m.material.uniforms ? Object.keys(m.material.uniforms).slice(0, 8).join(',') : '' }); } }); window.__pk = o; return L; }, at);
  R.meshes = [];
  for (const m of meshes) {
    await page.evaluate((k) => { window.__pk.traverse((q) => { if (q.userData._pick === k) { q.userData._mv = q.material.visible; q.material.visible = false; } }); }, m.k);
    await page.waitForTimeout(150); const v = await mean();
    await page.evaluate((k) => { window.__pk.traverse((q) => { if (q.userData._pick === k) q.material.visible = q.userData._mv; }); }, m.k);
    if (Math.abs(v.mean - base.mean) > 6 || Math.abs(v.dark - base.dark) > 0.1) R.meshes.push({ ...m, ...v });
  }
  R.nMeshes = meshes.length;
}
R.errs = errs;
console.log(JSON.stringify(R));
await browser.close();
