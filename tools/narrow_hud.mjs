// The bottom of the screen on an upright phone: do the build date and the speed line overlap?
//   node tools/narrow_hud.mjs <out.png> [file]
import { chromium, devices } from './pw_silent.mjs';
import path from 'node:path';
const [out = 'narrow.png', file = 'dist/next.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const { defaultBrowserType, ...dev } = devices['iPhone 14'];
const page = await (await browser.newContext({ ...dev })).newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
await page.goto('file://' + path.resolve(file) + '?play&pilot&start=air&q=0&duck=plain');
await page.waitForFunction(() => window.DV && DV.P && document.body.classList.contains('g'), null, { timeout: 90000 });
await page.waitForTimeout(2500);
const box = (id) => page.evaluate((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; }, id);
const R = { view: await page.evaluate(() => [innerWidth, innerHeight]), spd: await box('spd'), ver: await box('verHud'), spdText: await page.evaluate(() => document.getElementById('spd').textContent), verText: await page.evaluate(() => document.getElementById('verHud').textContent) };
const over = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
R.overlap = over(R.spd, R.ver);
await page.screenshot({ path: out });
// the "new version" state too
await page.evaluate(() => { const e = document.getElementById('verHud'); e.classList.add('new'); e.textContent = 'New version (28 Dec 17:00): tap to load it'; });
R.verNew = await box('verHud'); R.overlapNew = over(R.spd, R.verNew); R.newFits = R.verNew[2] <= R.view[0];
await page.screenshot({ path: out.replace(/\.png$/, '_new.png') });
console.log(JSON.stringify({ ...R, errs }));
await browser.close();
