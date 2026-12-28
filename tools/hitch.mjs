// Long frames on a phone profile, with no screenshot in the way: the autopilot plays, and every frame over a limit is
// logged with when it happened and what the game was doing.
//   node tools/hitch.mjs <webkit|chromium> [seconds] [file] [query] [limit ms] [landscape]
import { webkit, chromium, devices } from 'playwright';
import path from 'node:path';
const [which = 'webkit', secs = 45, file = 'dist/index.html', query = '', limit = 40, land = ''] = process.argv.slice(2);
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
  const L = (window.__hitch = { list: [], n: 0, sum: 0, all: [] }); let last = performance.now(); const start = last;
  const tick = () => {
    const now = performance.now(), d = now - last; last = now; L.n++; L.sum += d; if (L.all.length < 20000) L.all.push(d);
    if (d > limit) { const g = DV.quest.state.goal; L.list.push([+((now - start) / 1000).toFixed(1), Math.round(d), g ? g.id : 'done', DV.P.mode, Math.round(DV.P.pos.y)]); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick); DV.pilot = true;
}, +limit);
await page.waitForTimeout(+secs * 1000);
const res = await page.evaluate(() => {
  const L = window.__hitch, a = L.all.slice().sort((x, y) => x - y), q = (p) => +a[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(1);
  const g = DV.quest.state.goal;
  return { frames: L.n, avg: +(L.sum / L.n).toFixed(2), p50: q(0.5), p95: q(0.95), p99: q(0.99), max: +a[a.length - 1].toFixed(0), long: L.list, goal: g ? g.id : 'done', rings: DV.rings.total, res: [DV.gl.st.W, DV.gl.st.H], det: +DV.gl.st.det.toFixed(2), tier: DV.Q.tier };
});
console.log(JSON.stringify({ which, readyMs: ready, ...res, errs }));
await browser.close();
