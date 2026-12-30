// The end of the gems: the "all but Pressure" test shortcut, then the last one (Pressure, in the pit) taken with the
// real keys. Expects the gem's card, then the "All gems" card, the save flag and one more gear.
//   node tools/allgems_test.mjs <out prefix> [file]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out, file = 'dist/next.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&start=jet');
await page.waitForFunction(() => window.DV && DV.P && document.body.classList.contains('g'), null, { timeout: 90000 });
await page.waitForTimeout(1500);
const R = {};
const st = () => page.evaluate(() => ({ row: document.getElementById('gems').textContent.trim(), gearMax: DV.P.gearMax, all: !!DV.save.allGems, n: Object.keys(DV.save.gems || {}).length, card: document.getElementById('gemCard').classList.contains('on') ? document.getElementById('gemCard').innerText.replace(/\s*\n\s*/g, ' | ') : '' }));
R.start = await st();
// the test panel, by its key, then two of its buttons
await page.keyboard.press('t'); await page.waitForTimeout(400);
R.panel = await page.evaluate(() => document.getElementById('tests').classList.contains('on'));
await page.evaluate(() => [...document.querySelectorAll('#tUnlock button')].find((b) => /all but Pressure/.test(b.textContent)).click());
await page.waitForTimeout(300); R.seven = await st();
await page.evaluate(() => [...document.querySelectorAll('#tEarth button')].find((b) => /pit/i.test(b.textContent)).click());
await page.waitForTimeout(1500); R.atPit = await page.evaluate(() => ({ mode: DV.P.mode, pos: DV.P.pos.toArray().map(Math.round), panel: document.getElementById('tests').classList.contains('on') }));
// head down into the pit, flat out
await page.evaluate(() => { DV.P.pitch = -1.35; });
await page.keyboard.down('ArrowDown'); await page.keyboard.down('Shift');
R.got = await page.waitForFunction(() => DV.gems.by('pressure').got, null, { timeout: 30000 }).then(() => true, () => false);
await page.keyboard.up('ArrowDown'); await page.keyboard.up('Shift');
await page.waitForTimeout(900); R.last = await st(); await page.screenshot({ path: `${out}_1_last.png` });
await page.waitForFunction(() => DV.save.allGems, null, { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(700); R.end = await st(); await page.screenshot({ path: `${out}_2_all.png` });
// the crown arrives in 5 s; then out of the pit, in the light
await page.waitForTimeout(6000); await page.screenshot({ path: `${out}_3_crown_pit.png` });
await page.evaluate(() => DV.go('home')); await page.waitForTimeout(2500); await page.screenshot({ path: `${out}_4_crown_air.png` });
// kept after a reload
await page.reload(); await page.waitForFunction(() => window.DV && DV.P && document.body.classList.contains('g'), null, { timeout: 90000 });
await page.waitForTimeout(1200); R.reload = await st(); await page.screenshot({ path: `${out}_5_reload.png` });
console.log(JSON.stringify({ ...R, errs }));
await browser.close();
