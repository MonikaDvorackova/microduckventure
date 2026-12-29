// What freezes the first frame after "Dive in": times the click handler's parts and the frames that follow.
//   node tools/first_frame.mjs [file] [query]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [file = 'dist/rc4.html', query = 'q=0&duck=plain', wait = 2500, click = 1] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
await page.addInitScript(() => { window.LT = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.LT.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] }); } catch (e) {} });
await page.goto('file://' + path.resolve(file) + '?' + query);
await page.waitForFunction(() => window.DV && document.body.classList.contains('m'), null, { timeout: 90000 });
const ready = await page.evaluate(() => Math.round(performance.now()));
await page.waitForTimeout(+wait);
await page.evaluate(() => {
  window.T = { marks: [], frames: [] };
  const a = DV.audio, s0 = a.start.bind(a);
  a.start = (...x) => { const t = performance.now(); const r = s0(...x); T.marks.push(['audio.start', +(performance.now() - t).toFixed(1)]); return r; };
  const u0 = a.update && a.update.bind(a); let n = 0;
  if (u0) a.update = (...x) => { const t = performance.now(); const r = u0(...x); const d = performance.now() - t; if (n++ < 400 && d > 4) T.marks.push(['audio.update #' + n, +d.toFixed(1)]); return r; };
  const go = document.getElementById('go'), h = go.onclick;
  go.onclick = (e) => { const t = performance.now(); h(e); T.marks.push(['click handler', +(performance.now() - t).toFixed(1)]); T.t0 = performance.now(); let last = T.t0; (function f() { const now = performance.now(); T.frames.push(+(now - last).toFixed(1)); last = now; if (now - T.t0 < 4000) requestAnimationFrame(f); })(); };
  // long tasks, with what the browser says about them
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) T.marks.push(['longtask', Math.round(e.startTime - (T.t0 || e.startTime)), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] }); } catch (e) {}
});
const clickAt = await page.evaluate(() => Math.round(performance.now()));
if (+click) await page.click('#go');
await page.waitForTimeout(6000);
const r = await page.evaluate(() => ({ longTasksSinceLoad: window.LT.filter((x) => x[1] > 80), marks: T.marks, long: T.frames.map((d, i) => [i, d]).filter((x) => x[1] > 40), n: T.frames.length }));
console.log(JSON.stringify({ ready, clickAt, ...r, errs }));
await browser.close();
