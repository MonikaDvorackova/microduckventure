// A newcomer's first minute, as a friend opening the link sees it: the first screen, Dive in, then pictures at
// 2, 8, 20 and 40 s with the keys a newcomer is told to use (Up held from 4 s; nothing else). No test shortcut.
//   node tools/first_minute.mjs <out prefix> [file or url] [width height] [mobile]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = '/tmp/first', file = 'dist/next.html', W = '1440', H = '900', MOB = ''] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-audio-output'] });
const page = await (await browser.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: MOB ? 2 : 1, isMobile: !!MOB, hasTouch: !!MOB })).newPage();
const errs = []; page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
const url = /^https?:/.test(file) ? file : 'file://' + path.resolve(file);
const t0 = Date.now();
await page.goto(url);
await page.waitForFunction(() => { const b = document.getElementById('go'); return b && !b.disabled && getComputedStyle(b).display !== 'none' && b.offsetParent; }, null, { timeout: 120000 });
const R = { errs, readyS: +((Date.now() - t0) / 1000).toFixed(1) };
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}_0_menu.png` });
const say = () => page.evaluate(() => ({ goal: (document.getElementById('goal') || {}).textContent, toast: (document.getElementById('toast') || {}).textContent, mode: window.DV && DV.P.mode, kmh: window.DV && Math.round(DV.P.speed * 3.6) }));
await page.click('#go');
const shots = [[2, 'a'], [8, 'b'], [20, 'c'], [40, 'd']]; const s0 = Date.now(); R.at = [];
for (const [t, k] of shots) {
  if (t === 8 && !MOB) await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(Math.max(0, t * 1000 - (Date.now() - s0)));
  await page.screenshot({ path: `${out}_${k}_${t}s.png` }); R.at.push({ t, ...(await say()) });
}
if (!MOB) await page.keyboard.up('ArrowUp');
console.log(JSON.stringify(R));
await browser.close();
