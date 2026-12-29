import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = '/tmp/batch', file = 'dist/next.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-audio-output'] });
const R = { errs: [] };
const st = (page) => page.evaluate(() => { const P = DV.P; return { mode: P.mode, grounded: !!P.grounded, world: DV.space.world ? DV.space.world.id : 'earth', y: Math.round(P.pos.y), kmh: Math.round(P.speed * 3.6), ride: document.querySelector('#ride b, #rideName') ? (document.querySelector('#ride b, #rideName').textContent || '') : '' }; });
const toastOf = (page) => page.evaluate(() => document.querySelector('#toast.on') ? document.querySelector('#toast.on').innerText.replace(/\n+/g, ' | ') : '');
const until = async (page, fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(fn)) return +((Date.now() - t0) / 1000).toFixed(1); await page.waitForTimeout(200); } return -1; };
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
  page.on('console', (m) => { if (m.type() === 'error') R.errs.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => R.errs.push('pageerror: ' + e.message.slice(0, 300)));
  await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&start=jet');
  await page.waitForFunction(() => window.DV && DV.P && DV.gems && document.body.classList.contains('g'), null, { timeout: 90000 });
  await page.waitForTimeout(3000);
  // 1. over land, in the air: key 1 = on foot: it falls and lands on its feet; then the wings, one jump takes off
  await page.evaluate(() => DV.go('summit')); await page.waitForTimeout(3500); const a0 = await st(page);
  await page.keyboard.press('Digit1'); await page.waitForTimeout(400); const t1 = await toastOf(page), a1 = await st(page);
  const landed = await until(page, () => DV.P.mode === 'walk' && DV.P.grounded, 20000); const a2 = await st(page);
  await page.screenshot({ path: out + '_foot_landed.png' });
  await page.keyboard.press('Digit4'); await page.waitForTimeout(600); const t4 = await toastOf(page), a3 = await st(page);
  await page.keyboard.press('Space'); const up = await until(page, () => DV.P.mode === 'fly', 3000); await page.waitForTimeout(900); const a4 = await st(page);
  R.land = { before: a0, key1: a1, toast: t1, secsToFeet: landed, onFeet: a2, wingsOnGround: a3, toastWings: t4, oneJumpFliesIn: up, after: a4 };
  // 2. over the sea: webbed feet chosen in the air: it falls and swims
  await page.evaluate(() => DV.go('storm')); await page.waitForTimeout(3500);
  await page.keyboard.press('Digit2'); await page.waitForTimeout(300); const tw = await toastOf(page);
  const swam = await until(page, () => DV.P.mode === 'swim' && DV.P.pos.y < 0.5, 20000);
  R.sea = { toast: tw, secsToSea: swam, after: await st(page) };
  // 3. in space, 60 km up: on foot: it falls; the jetpack again stops the fall
  await page.evaluate(() => DV.go('space')); await page.waitForTimeout(3000); const s0 = await st(page);
  await page.keyboard.press('Digit1'); await page.waitForTimeout(3000); const s1 = await st(page), ts = await toastOf(page);
  await page.keyboard.press('Digit5'); await page.waitForTimeout(1500); const s2 = await st(page);
  await page.waitForTimeout(1500); const s3 = await st(page);
  R.space = { before: s0, toast: ts, after3s: s1, jetAgain: s2, jetAfter3s: s3 };
  // 4. on another world: on foot from the air
  await page.evaluate(() => DV.go('cheese')); await page.waitForTimeout(5000); const m0 = await st(page);
  await page.keyboard.press('Digit1'); const mland = await until(page, () => DV.P.mode === 'walk' && DV.P.grounded, 25000);
  R.moon = { before: m0, secsToFeet: mland, after: await st(page) };
  // 5. the gems row is a button; its list; plain words on a card
  await page.evaluate(() => DV.go('start')); await page.waitForTimeout(4000);
  const row = await page.evaluate(() => { const e = document.getElementById('gems'), r = e.getBoundingClientRect(), cs = getComputedStyle(e), af = getComputedStyle(e, '::after'); return { text: e.innerText, box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)], shadow: cs.boxShadow.slice(0, 60), arrow: af.borderRightWidth, title: e.title }; });
  await page.screenshot({ path: out + '_row.png', clip: { x: 340, y: 0, width: 600, height: 120 } });
  await page.click('#gems'); await page.waitForTimeout(300);
  const panel = await page.evaluate(() => { const p = document.getElementById('gemPanel'); return { on: p.classList.contains('on'), head: p.querySelector('h4').textContent, first: p.querySelector('p').innerText.replace(/\n+/g, ' | ') }; });
  await page.screenshot({ path: out + '_panel.png' }); await page.click('#gemPanel'); await page.waitForTimeout(200);
  const powers = await page.evaluate(async () => { const GEMS = DV.gems.items ? DV.gems.items.map((o) => o.def) : []; return GEMS.map((d) => d.id + ': ' + d.power); });
  R.gems = { row, panel, powers };
  // 6. the Time gem: the boost builds up twice as fast
  R.time = await page.evaluate(() => ({ surgeBefore: DV.P.pow.surge }));
  // 7. a postcard: key C; the panel says how
  await page.keyboard.press('KeyC'); await page.waitForTimeout(1500);
  R.card = await page.evaluate(() => { const p = document.getElementById('postcard'); return p ? { on: p.classList.contains('on'), hint: (p.querySelector('p') || {}).textContent || '', title: document.getElementById('shot').title } : null; });
  await page.screenshot({ path: out + '_card.png' }); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  // 8. the train: a gentle start, a far higher top speed, speed effects that build up
  await page.evaluate(() => DV.go('train')); await page.waitForTimeout(4000);
  await page.keyboard.press('Space'); await page.waitForTimeout(1200);
  await page.keyboard.down('Shift'); const tr = [];
  for (let i = 0; i < 16; i++) { await page.waitForTimeout(2000); tr.push(await page.evaluate(() => [Math.round(DV.P.speed), +DV.gl.fx.rush.toFixed(2), +DV.gl.fx.blur.toFixed(3), DV.lap ? DV.lap.pct : -1, DV.gems.by('time').got ? 1 : 0])); if (i === 2) await page.screenshot({ path: out + '_train_6s.png' }); if (i === 9) await page.screenshot({ path: out + '_train_20s.png' }); if (tr[tr.length - 1][4]) break; }
  await page.keyboard.up('Shift');
  R.train = { mode: await page.evaluate(() => DV.P.mode), every2s_speed_rush_blur_lap_gem: tr, boost: await page.evaluate(() => DV.P.veh ? DV.P.veh.boost : null) };
} catch (e) { R.errs.push('test: ' + e.message.slice(0, 300)); }
console.log(JSON.stringify(R));
await browser.close();
