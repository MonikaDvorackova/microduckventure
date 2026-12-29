// Plays the whole quest with the game's autopilot (it moves the same thumb a player has) and reports when each part
// was found. One headless browser; real time.
//   node tools/playthrough.mjs <out.jpg> [w h] [file] [extra query] [max seconds]
import { chromium } from './pw_silent.mjs';
import { execFileSync } from 'node:child_process';
import path from 'node:path'; import fs from 'node:fs';
const [out = 'play.jpg', w = 1280, h = 720, file = 'dist/dev.html', query = 'q=0', maxS = 420] = process.argv.slice(2);
const dir = out.replace(/\.jpg$/, '_frames'); fs.mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 })).newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
await page.goto('file://' + path.resolve(file) + '?play&stats&pilot&start=sea&' + query);
await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 60000 });
const t0 = Date.now(); let last = '', n = 0, lastChange = Date.now(); const log = [];
for (;;) {
  await page.waitForTimeout(1000);
  const s = await page.evaluate(() => ({ goal: DV.quest.state.goal ? DV.quest.state.goal.id : 'done', dist: Math.round(DV.quest.state.dist), mode: DV.P.mode, size: +DV.P.size.toFixed(1), pos: DV.P.pos.toArray().map((v) => Math.round(v)), kmh: Math.round(DV.P.speed * 3.6), rings: DV.rings.total, perf: DV.perfGet() }));
  const t = (Date.now() - t0) / 1000;
  if (s.goal !== last) { log.push({ t: +t.toFixed(0), goal: s.goal, mode: s.mode, rings: s.rings, pos: s.pos }); console.log(`t=${t.toFixed(0)}s goal ${last || '-'} -> ${s.goal}`, JSON.stringify(s)); last = s.goal; lastChange = Date.now(); await page.waitForTimeout(600); await page.screenshot({ path: path.join(dir, String(n++).padStart(2, '0') + '.jpg'), type: 'jpeg', quality: 88 }); }
  else if (Math.round(t) % 10 === 0) console.log(`t=${t.toFixed(0)}s`, JSON.stringify(s));
  if (s.goal === 'done') { await page.waitForTimeout(3000); await page.screenshot({ path: path.join(dir, String(n++).padStart(2, '0') + '.jpg'), type: 'jpeg', quality: 88 }); break; }
  if (t > +maxS) { console.log('TIMEOUT at goal', s.goal); await page.screenshot({ path: path.join(dir, String(n++).padStart(2, '0') + '.jpg'), type: 'jpeg', quality: 88 }); break; }
}
const perf = await page.evaluate(() => DV.perfGet());
await browser.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-threads', '2', '-i', path.join(dir, '%02d.jpg'), '-vf', `scale=${Math.round(w / 2)}:-1,tile=${Math.min(n, 4)}x${Math.ceil(n / 4)}`, '-frames:v', '1', '-q:v', '4', out]);
console.log(JSON.stringify({ log, perf, errs: errs.slice(0, 5) }));
