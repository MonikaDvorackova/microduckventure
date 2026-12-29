// The speed lines and the written gear hint, to look at: space in gears 1, 2, 3, then the air and the sea with a boost.
//   node tools/rush_look.mjs <out prefix> [file]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = 'rush', file = 'dist/next.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const errs = [];
const open = async (query, vp = { width: 1280, height: 720 }) => {
  const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 1 })).newPage();
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
  await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&' + query);
  await page.waitForFunction(() => window.DV && DV.P && document.body.classList.contains('g'), null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  return page;
};
const tip = (page) => page.evaluate(() => { const e = document.getElementById('gearTip'); return { on: e.classList.contains('on'), text: e.textContent, gear: DV.P.gear, kms: +(DV.P.speed / 1000).toFixed(1), mode: DV.P.mode, y: Math.round(DV.P.pos.y) }; });
const R = {};
{
  const page = await open('start=space');
  await page.waitForFunction(() => DV.P.pos.y > 30000, null, { timeout: 30000 });
  await page.keyboard.down('Shift'); await page.waitForTimeout(2200);
  R.gear1 = await tip(page); await page.screenshot({ path: `${out}_space_gear1.png` });
  for (const g of [2, 3]) {
    await page.keyboard.up('Shift'); await page.waitForTimeout(120); await page.keyboard.down('Shift'); await page.waitForTimeout(2200);
    R['gear' + g] = await tip(page); await page.screenshot({ path: `${out}_space_gear${g}.png` });
  }
  await page.keyboard.up('Shift'); await page.waitForTimeout(2500);
  R.after = await tip(page);
  await page.close();
}
{
  const page = await open('start=jet');
  await page.keyboard.down('Shift'); await page.keyboard.down('ArrowUp'); await page.waitForTimeout(600); await page.keyboard.up('ArrowUp'); await page.waitForTimeout(2600);
  R.air = await tip(page); await page.screenshot({ path: `${out}_air_boost.png` });
  await page.keyboard.up('Shift'); await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}_air_cruise.png` });
  await page.close();
}
{
  const page = await open('start=swim');
  await page.keyboard.down('Shift'); await page.waitForTimeout(2500);
  R.swim = await tip(page); await page.screenshot({ path: `${out}_swim_boost.png` });
  await page.close();
}
{
  const page = await open('start=space', { width: 390, height: 664 });
  await page.waitForFunction(() => DV.P.pos.y > 30000, null, { timeout: 30000 });
  await page.keyboard.down('Shift'); await page.waitForTimeout(2200);
  R.narrow = await tip(page); await page.screenshot({ path: `${out}_narrow_gear1.png` });
  await page.close();
}
console.log(JSON.stringify({ ...R, errs: errs.slice(0, 6) }));
await browser.close();
