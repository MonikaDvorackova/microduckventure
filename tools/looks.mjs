// Several looks in one browser: node tools/looks.mjs <out dir> <file> "name|query|js|wait" ...
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [dir, file, ...shots] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
for (const sh of shots) {
  const [name, query, js = '', wait = 2500] = sh.split('|');
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 200)));
  await page.goto('file://' + path.resolve(file) + '?' + query);
  try { await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 45000 }); } catch (e) { errs.push('did not start'); }
  if (js) { try { await page.evaluate(js); } catch (e) { errs.push('eval ' + e.message.slice(0, 200)); } }
  await page.waitForTimeout(+wait);
  await page.screenshot({ path: path.join(dir, name + '.jpg'), type: 'jpeg', quality: 86 });
  const info = await page.evaluate(() => window.DV ? { pos: DV.P.pos.toArray().map((v) => Math.round(v)), mode: DV.P.mode, ground: Math.round(DV.terrain(DV.P.pos.x, DV.P.pos.z)) } : null);
  console.log(name, JSON.stringify(info), errs.slice(0, 3).join(' | '));
  await page.close();
}
await browser.close();
