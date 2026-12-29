// Headless look at the game: node tools/shot.mjs <out.png> [w h] [query] [js to eval before the shot] [wait ms]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = 'shot.png', w = 1280, h = 720, query = 'play&stats', js = '', wait = 2500, file = 'dist/dev.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--enable-unsafe-webgpu'] });
const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 600)); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message.slice(0, 600)));
await page.goto('file://' + path.resolve(file) + '?' + query);
try { await page.waitForFunction(() => window.DV, null, { timeout: 30000 }); } catch (e) { errs.push('no DV: ' + (await page.textContent('#status'))); }
if (js) { try { const r = await page.evaluate(js); if (r !== undefined) console.log('eval:', JSON.stringify(r)); } catch (e) { errs.push('eval: ' + e.message); } }
await page.waitForTimeout(+wait);
await page.screenshot({ path: out });
const info = await page.evaluate(() => window.DV ? { perf: DV.perfGet(), res: [DV.gl.st.W, DV.gl.st.H], calls: DV.renderer.info.render.calls, tris: DV.renderer.info.render.triangles, pos: DV.P.pos.toArray().map((v) => +v.toFixed(1)), mode: DV.P.mode, tier: DV.Q.tier } : null);
console.log(JSON.stringify(info)); for (const e of errs.slice(0, 12)) console.log(e);
await browser.close();
