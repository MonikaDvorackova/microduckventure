// The public copy, opened from outside like a visitor (no login, a fresh browser): the first screen with its build
// stamp, then the autopilot plays for a while. Lists every request made and every console error.
//   node tools/online_check.mjs <url> <out prefix> [seconds]
import { chromium } from './pw_silent.mjs';
const [url, out = 'online', secs = 45] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
const errs = [], reqs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 200)));
page.on('request', (r) => { if (!r.url().startsWith('data:') && !r.url().startsWith('blob:')) reqs.push(r.method() + ' ' + r.url().slice(0, 120)); });
const resp = await page.goto(url, { waitUntil: 'load', timeout: 90000 });
await page.waitForFunction(() => document.getElementById('status') && /ready/i.test(document.getElementById('status').textContent), null, { timeout: 90000 }).catch(() => errs.push('never said Ready'));
const first = await page.evaluate(() => ({ title: document.title, status: document.getElementById('status').textContent, stamp: (document.getElementById('ver') || {}).textContent, go: document.getElementById('go').textContent, talk: (document.getElementById('talk') || {}).innerHTML, bytes: document.documentElement.outerHTML.length }));
await page.screenshot({ path: `${out}_menu.png` });
await page.goto(url + (url.includes('?') ? '&' : '?') + 'play&pilot&start=sea&q=0', { waitUntil: 'load', timeout: 90000 });
await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 90000 });
const t0 = Date.now(), log = []; let last = '';
while ((Date.now() - t0) / 1000 < +secs) {
  await page.waitForTimeout(1000);
  const g = await page.evaluate(() => (DV.quest.state.goal ? DV.quest.state.goal.id : 'done'));
  if (g !== last) { log.push([Math.round((Date.now() - t0) / 1000), g]); last = g; }
}
await page.screenshot({ path: `${out}_play.png` });
console.log(JSON.stringify({ http: resp.status(), first, log, reqs: [...new Set(reqs)], errs: errs.slice(0, 6) }));
await browser.close();
