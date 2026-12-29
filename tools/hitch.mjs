// Long frames on a phone profile, with no screenshot in the way: the autopilot plays, and every frame over a limit is
// logged with when it happened and what the game was doing.
//   node tools/hitch.mjs <webkit|chromium> [seconds] [file] [query] [limit ms] [landscape] ["<second>:<js>" ...]
import { webkit, chromium, devices } from './pw_silent.mjs';
import path from 'node:path';
import os from 'node:os';
const load0 = os.loadavg()[0];
const [which = 'webkit', secs = 45, file = 'dist/index.html', query = '', limit = 40, land = ''] = process.argv.slice(2);
// more arguments: things to do on the way, as "<second>:<javascript>", e.g. "8:DV.enterRoom()" "14:DV.exitRoom()";
// "<second>:rotate" turns the phone (swaps the viewport's width and height)
const todo = process.argv.slice(8).map((a) => { const i = a.indexOf(':'); return [+a.slice(0, i), a.slice(i + 1)]; }).sort((a, b) => a[0] - b[0]);
const type = which === 'webkit' ? webkit : chromium;
const browser = await type.launch(type === chromium ? { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] } : {});
const { defaultBrowserType, ...dev } = devices[land ? 'iPhone 14 landscape' : 'iPhone 14'];
const ctx = await browser.newContext({ ...dev });
if (type === webkit) await ctx.addInitScript({ path: new URL('./check/silent-init.js', import.meta.url).pathname }).catch(() => {});
const page = await ctx.newPage();
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
const t0 = Date.now();
await page.goto('file://' + path.resolve(file) + '?' + query);
await page.waitForFunction(() => window.DV && document.body.classList.contains('m'), null, { timeout: 60000 });
const ready = Date.now() - t0;
await page.tap('#go');
await page.evaluate((limit) => {
  const L = (window.__hitch = { list: [], n: 0, sum: 0, all: [], np: DV.renderer.info.programs ? DV.renderer.info.programs.length : -1 }); let last = performance.now(); const start = last;
  const tick = () => {
    const now = performance.now(), d = now - last; last = now; L.n++; L.sum += d; if (L.all.length < 20000) L.all.push(d);
    const np = DV.renderer.info.programs ? DV.renderer.info.programs.length : -1;
    if (d > limit) { const g = DV.quest.state.goal; L.list.push([+((now - start) / 1000).toFixed(1), Math.round(d), g ? g.id : 'done', document.body.classList.contains('r') ? 'room' : DV.P.mode, Math.round(DV.P.pos.y), np - L.np]); }
    L.np = np;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick); DV.pilot = true;
}, +limit);
let at = 0;
for (const [t, js] of todo) {
  await page.waitForTimeout(Math.max(0, (t - at) * 1000)); at = t;
  if (js === 'rotate') { const v = page.viewportSize(); await page.setViewportSize({ width: v.height, height: v.width }); } // the phone is turned
  else await page.evaluate(js).catch((e) => errs.push('todo ' + String(e).slice(0, 200)));
}
await page.waitForTimeout(Math.max(0, (+secs - at) * 1000));
const res = await page.evaluate(() => {
  const L = window.__hitch, a = L.all.slice().sort((x, y) => x - y), q = (p) => +a[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(1);
  const g = DV.quest.state.goal;
  return { view: [innerWidth, innerHeight], overflowX: document.documentElement.scrollWidth > innerWidth, frames: L.n, avg: +(L.sum / L.n).toFixed(2), p50: q(0.5), p95: q(0.95), p99: q(0.99), max: +a[a.length - 1].toFixed(0), long: L.list, goal: g ? g.id : 'done', rings: DV.rings.total, res: [DV.gl.st.W, DV.gl.st.H], det: +DV.gl.st.det.toFixed(2), tier: DV.Q.tier, progs: DV.renderer.info.programs ? DV.renderer.info.programs.length : -1 };
});
console.log(JSON.stringify({ which, file, readyMs: ready, load0: +load0.toFixed(2), load1: +os.loadavg()[0].toFixed(2), ...res, errs }));
await browser.close();
