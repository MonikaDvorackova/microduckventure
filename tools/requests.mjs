// What does the game ask the network (or blob:/data: URLs) for while it runs? A strict frame policy may refuse those.
//   node tools/requests.mjs <url>
import { chromium } from './pw_silent.mjs';
const url = process.argv[2];
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => {
  const log = (window.__calls = []);
  const wrap = (obj, name, label) => { const f = obj[name]; if (typeof f !== 'function') return; obj[name] = function (...a) { log.push(label + ' ' + String(a[0] && a[0].type ? a[0].type : a[0]).slice(0, 60)); return f.apply(this, a); }; };
  wrap(window, 'fetch', 'fetch'); wrap(URL, 'createObjectURL', 'createObjectURL'); wrap(XMLHttpRequest.prototype, 'open', 'xhr');
  const W = window.Worker; window.Worker = function (...a) { log.push('Worker ' + String(a[0]).slice(0, 60)); return new W(...a); };
  const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', { set(v) { log.push('img.src ' + String(v).slice(0, 40)); d.set.call(this, v); }, get() { return d.get.call(this); } });
  const E = window.eval; window.__evalUsed = 0;
});
const page = await ctx.newPage();
const reqs = [], errs = [];
page.on('request', (r) => reqs.push(r.url().slice(0, 70)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
await page.goto(url);
await page.waitForFunction(() => window.DV && document.body.classList.contains('m'), null, { timeout: 60000 });
await page.click('#go'); await page.evaluate(() => { DV.pilot = true; }); await page.waitForTimeout(8000);
await page.evaluate(() => DV.enterRoom()); await page.waitForTimeout(4000);
await page.evaluate(() => DV.exitRoom()); await page.waitForTimeout(1500);
const calls = await page.evaluate(() => window.__calls);
const count = (a) => Object.entries(a.reduce((m, x) => { const k = x.replace(/[0-9a-f-]{20,}/g, '…'); m[k] = (m[k] || 0) + 1; return m; }, {}));
console.log(JSON.stringify({ requests: count(reqs), calls: count(calls), errs }));
await browser.close();
