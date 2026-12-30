// Phone pass: iPhone profile with real touch events. node tools/phone.mjs <out.jpg> <webkit|chromium> [throttle] [landscape] [file]
import { webkit, chromium, devices } from './pw_silent.mjs';
import { execFileSync } from 'node:child_process';
import path from 'node:path'; import fs from 'node:fs';
const [out, which = 'chromium', throttle = 0, land = '', file = 'dist/dev.html', query = 'stats'] = process.argv.slice(2);
const type = which === 'webkit' ? webkit : chromium;
const browser = await type.launch(type === chromium ? { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] } : {});
const { defaultBrowserType, ...dev } = devices[land ? 'iPhone 14 landscape' : 'iPhone 14'];
const ctx = await browser.newContext({ ...dev });
const page = await ctx.newPage();
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 400)); });
page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 400)));
let cdp = null;
if (+throttle && type === chromium) { cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: +throttle }); }
const t0 = Date.now();
await page.goto('file://' + path.resolve(file) + '?' + query);
await page.waitForFunction(() => window.DV && document.body.classList.contains('m'), null, { timeout: 60000 });
const ready = Date.now() - t0;
const dir = path.join(path.dirname(out), 'phone_' + path.basename(out, '.jpg')); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
let n = 0; const shot = () => page.screenshot({ path: path.join(dir, String(n++).padStart(2, '0') + '.png') });
const W = dev.viewport.width, H = dev.viewport.height;
await shot();                                         // the menu
await page.tap('#go'); await page.waitForTimeout(1500); await shot();
// one thumb: press, drag up-right, hold (real touch points through CDP in Chromium, synthetic pointer events in WebKit)
const touch = async (kind, pts) => {
  if (cdp) return cdp.send('Input.dispatchTouchEvent', { type: kind, touchPoints: pts.map((p, i) => ({ x: p[0], y: p[1], id: i })) });
  const map = { touchStart: 'pointerdown', touchMove: 'pointermove', touchEnd: 'pointerup' };
  return page.evaluate(([type, pts]) => pts.forEach((p, i) => document.getElementById('c').dispatchEvent(new PointerEvent(type, { pointerId: 10 + i, pointerType: 'touch', clientX: p[0], clientY: p[1], bubbles: true, isPrimary: i === 0 }))), [map[kind], kind === 'touchEnd' ? [[0, 0]] : pts]);
};
if (!cdp) cdp = type === chromium ? await ctx.newCDPSession(page) : null;
const x0 = W * 0.35, y0 = H * 0.7;
await touch('touchStart', [[x0, y0]]);
for (let i = 1; i <= 10; i++) { await touch('touchMove', [[x0 + i * 2, y0 - i * 6]]); await page.waitForTimeout(30); }
await page.waitForTimeout(1800); await shot();
const walked = await page.evaluate(() => ({ pos: DV.P.pos.toArray().map((v) => +v.toFixed(1)), speed: +DV.P.speed.toFixed(1) }));
await touch('touchEnd', []);
await page.evaluate(() => { DV.give('palms'); DV.perfReset(); });
await page.waitForTimeout(900);
await touch('touchStart', [[x0, y0]]);
for (let i = 1; i <= 10; i++) { await touch('touchMove', [[x0 + i * 4, y0 - i * 2]]); await page.waitForTimeout(30); }
await page.waitForTimeout(1200); await shot();
// second finger = boost
if (type === chromium) { await touch('touchMove', [[x0 + 40, y0 - 20], [W * 0.8, H * 0.8]]).catch(() => 0); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0 + 40, y: y0 - 20, id: 0 }, { x: W * 0.8, y: H * 0.5, id: 1 }] }).catch(() => 0); }
else await page.evaluate(() => document.getElementById('boost')?.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 30, pointerType: 'touch', bubbles: true })));
await page.waitForTimeout(2500); await shot();
const st = await page.evaluate(() => ({ perf: DV.perfGet(), res: [DV.gl.st.W, DV.gl.st.H], det: +DV.gl.st.det.toFixed(2), tier: DV.Q.tier, mode: DV.P.mode, speed: +DV.P.speed.toFixed(1), boost: +DV.P.boost.toFixed(2), calls: DV.renderer.info.render.calls, tris: DV.renderer.info.render.triangles, dpr: devicePixelRatio, vw: innerWidth, vh: innerHeight, overflowX: document.documentElement.scrollWidth > innerWidth, touchUI: document.body.classList.contains('t') }));
await page.evaluate(() => { DV.auto.on = false; }); 
await page.tap('#nest').catch(() => 0); await page.waitForTimeout(1200); await shot();
console.log(which, JSON.stringify({ readyMs: ready, walked, st, errs: [...new Set(errs)].slice(0, 6) }));
await browser.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-threads', '2', '-pattern_type', 'glob', '-i', path.join(dir, '*.png'), '-vf', `tile=${n}x1`, '-q:v', '4', '-frames:v', '1', out]);
