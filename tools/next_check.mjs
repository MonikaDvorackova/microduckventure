import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = '/tmp/next', file = 'dist/next.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-audio-output'] });
const R = { errs: [] };
const open = async (query) => {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
  page.on('console', (m) => { if (m.type() === 'error') R.errs.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => R.errs.push('pageerror: ' + e.message.slice(0, 300)));
  await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&' + query);
  await page.waitForFunction(() => window.DV && DV.P && DV.gems && document.body.classList.contains('g'), null, { timeout: 90000 });
  return page;
};
const st = (page) => page.evaluate(() => { const P = DV.P, g = DV.gems.by('temperature'); return { mode: P.mode, veh: P.veh ? P.veh.id || true : null, world: DV.space.world ? DV.space.world.id : 'earth', y: Math.round(P.pos.y), kmh: Math.round(P.speed * 3.6), toSummit: g && g.placed ? Math.round(Math.hypot(P.pos.x - g.home.x, P.pos.z - g.home.z)) : null }; });
try {
  const only = process.argv[4] || '';
  let page = await open('start=jet');
  if (!only) {
  // 1. shortcuts taken at a wheel
  await page.waitForFunction(() => DV.space && DV.space.vehicles && DV.space.vehicles.length, null, { timeout: 30000 });
  R.wheel = {};
  for (const [veh, to] of [['train', 'start'], ['rover', 'home'], ['train', 'far']]) {
    await page.evaluate((v) => DV.go(v), veh); await page.waitForTimeout(3500);
    await page.keyboard.press('Space'); await page.waitForTimeout(1200);
    await page.keyboard.down('ArrowUp'); await page.waitForTimeout(2500); const driving = await st(page);
    await page.evaluate((t) => DV.go(t), to); await page.keyboard.up('ArrowUp'); await page.waitForTimeout(9000);
    R.wheel[veh + '>' + to] = { driving, after: await st(page) };
  }
  await page.close();
  page = await open('start=jet&goto=cheese');
  await page.waitForTimeout(4000); const onMoon = await st(page);
  const said = await page.evaluate(() => DV.go('summit')); await page.waitForTimeout(1200);
  const toast = await page.evaluate(() => document.querySelector('#toast.on') ? document.querySelector('#toast.on').innerText.replace(/\n+/g, ' | ') : '');
  await page.waitForTimeout(9000);
  R.summit = { onMoon, said, toast, after: await st(page) };
  }
  // 3. the solar sail: gold foil in space, canvas again on the sea
  await page.evaluate(() => DV.go('space')); await page.waitForTimeout(2500);
  await page.keyboard.press('KeyQ'); await page.waitForTimeout(1500); await page.screenshot({ path: out + '_gold_still.png' });
  await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(900); await page.keyboard.up('ArrowLeft'); await page.waitForTimeout(300); await page.screenshot({ path: out + '_gold_turn.png' });
  R.sail = await st(page);
  await page.evaluate(() => DV.go('ramp')); await page.waitForTimeout(4000); await page.screenshot({ path: out + '_canvas_sea.png' });
  R.sea = await st(page);
  // 4. the rain under the storm cloud
  await page.evaluate(() => DV.go('storm')); await page.waitForTimeout(5000); await page.screenshot({ path: out + '_rain.png' });
  R.storm = await st(page);
} catch (e) { R.errs.push('test: ' + e.message.slice(0, 300)); }
console.log(JSON.stringify(R));
await browser.close();
