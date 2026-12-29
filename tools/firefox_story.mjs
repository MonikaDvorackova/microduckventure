import { firefox } from './pw_silent.mjs';
import path from 'node:path';
const [out = 'ff.png', file = 'dist/index.html', maxS = 150] = process.argv.slice(2);
const browser = await firefox.launch({ firefoxUserPrefs: { 'media.volume_scale': '0.0', 'webgl.force-enabled': true } });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
const errs = [], warns = [];
page.on('console', (m) => { const t = m.text().slice(0, 240); if (m.type() === 'error') errs.push(t); else if (m.type() === 'warning' && !warns.includes(t)) warns.push(t); });
page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 240)));
await page.goto('file://' + path.resolve(file) + '?play&pilot&start=sea&q=0');
await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 90000 });
const t0 = Date.now(), log = []; let last = '';
for (;;) {
  await page.waitForTimeout(1000);
  const s = await page.evaluate(() => ({ goal: DV.quest.state.goal ? DV.quest.state.goal.id : 'done', mode: DV.P.mode, perf: DV.perfGet() }));
  const t = Math.round((Date.now() - t0) / 1000);
  if (s.goal !== last) { log.push([t, s.goal, s.mode]); last = s.goal; if (s.goal === 'wings') await page.screenshot({ path: out }); }
  if (s.goal === 'done' || t > +maxS) { log.push(['end', t, s.goal, { p50: +s.perf.p50.toFixed(1), p99: +s.perf.p99.toFixed(1), max: +s.perf.max.toFixed(0) }]); break; }
}
console.log(JSON.stringify({ log, errs: errs.slice(0, 6), warns: warns.slice(0, 8) }));
await browser.close();
