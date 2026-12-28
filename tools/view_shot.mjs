// One place, the same frame, in one or more builds: for a before/after of a look.
//   node tools/view_shot.mjs <out prefix> <place for DV.go> <wait s> <file> [file ...]
// Each file gives <out>_<n>.png after DV.go(place) and <wait> seconds with no key held, at 1280 x 720.
import { chromium } from 'playwright';
import path from 'node:path';
const [out, place, wait, ...files] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-audio-output'] });
const R = [];
for (const [n, file] of files.entries()) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message.slice(0, 200))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&start=jet&fps=60');
  await page.waitForFunction(() => window.DV && DV.go && document.body.classList.contains('g'), null, { timeout: 90000 }); await page.waitForTimeout(600);
  const said = await page.evaluate((p) => DV.go(p), place);
  await page.waitForTimeout(+wait * 1000);
  await page.screenshot({ path: `${out}_${n}.png` });
  R.push({ file: path.basename(file), said, pos: await page.evaluate(() => DV.P.pos.toArray().map((v) => Math.round(v))), errs });
  await page.close();
}
console.log(JSON.stringify(R));
await browser.close();
