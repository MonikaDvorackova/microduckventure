import { chromium } from './pw_silent.mjs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
const [out, w = 960, h = 540, query = 'play&stats', stepsJson = '[]', cols = 2, file = 'dist/dev.html'] = process.argv.slice(2);
const steps = JSON.parse(stepsJson);
const dir = path.join(path.dirname(out), 'tour_' + path.basename(out, path.extname(out))); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 500)); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message.slice(0, 500)));
await page.goto('file://' + path.resolve(file) + '?' + query);
try { await page.waitForFunction(() => window.DV, null, { timeout: 30000 }); } catch (e) { errs.push('no DV: ' + (await page.textContent('#status'))); }
await page.waitForTimeout(1200);
let i = 0;
for (const s of steps) {
  try { const r = await page.evaluate(s.js || '0'); if (r !== undefined && r !== 0 && r !== null) console.log(`step ${i}:`, JSON.stringify(r)); } catch (e) { errs.push(`step ${i}: ` + e.message); }
  await page.waitForTimeout(s.wait ?? 800);
  if (s.shot !== false) await page.screenshot({ path: path.join(dir, String(i).padStart(2, '0') + '.png') });
  i++;
}
const info = await page.evaluate(() => window.DV ? { perf: DV.perfGet(), res: [DV.gl.st.W, DV.gl.st.H], calls: DV.renderer.info.render.calls, tris: DV.renderer.info.render.triangles, pos: DV.P.pos.toArray().map((v) => +v.toFixed(1)), mode: DV.P.mode, tier: DV.Q.tier, sea: DV.sea.stats(), life: DV.life && DV.life.stats() } : null);
console.log(JSON.stringify(info)); for (const e of [...new Set(errs)].slice(0, 12)) console.log(e);
await browser.close();
const n = fs.readdirSync(dir).filter((f) => f.endsWith('.png')).length;
if (n) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-threads', '2', '-pattern_type', 'glob', '-i', path.join(dir, '*.png'), '-vf', `tile=${cols}x${Math.ceil(n / cols)}`, '-q:v', '3', '-frames:v', '1', out]);
