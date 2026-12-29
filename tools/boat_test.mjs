// The boat and the vehicle chooser with the real keyboard.
//   node tools/boat_test.mjs <out prefix> [file]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = 'boat', file = 'dist/next.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
await page.goto('file://' + path.resolve(file) + '?play&start=swim&q=1');
await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 60000 });
const st = () => page.evaluate(() => ({ m: DV.P.mode, y: +DV.P.pos.y.toFixed(2), kmh: Math.round(DV.P.speed * 3.6), goal: DV.quest.state.goal && DV.quest.state.goal.id, ride: document.getElementById('rideName').textContent, can: Object.keys(DV.P.can).filter((k) => DV.P.can[k]).join('+') }));
const R = {};
R.start = await st();
// 1. the autopilot swims to the chain: the duck must end aboard
await page.evaluate(() => { DV.pilot = true; });
await page.waitForFunction(() => DV.save.got.boat, null, { timeout: 60000 });
await page.evaluate(() => { DV.pilot = false; DV.auto.on = false; });
await page.waitForTimeout(700);
R.aboard = await st(); await page.screenshot({ path: `${out}_aboard.png` });
// 2. sail: Shift 2 s, then a hop
await page.keyboard.down('Shift'); await page.waitForTimeout(2000); R.sailShift = await st();
await page.keyboard.press('Space'); await page.waitForTimeout(350); R.hop = await st(); await page.screenshot({ path: `${out}_hop.png` });
await page.waitForTimeout(900); await page.keyboard.up('Shift');
await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(1200); R.turn = await st(); await page.screenshot({ path: `${out}_turn.png` }); await page.keyboard.up('ArrowLeft');
// 3. Q: flippers. The duck is in the water; Shift swims; it must NOT climb back into the boat
await page.keyboard.press('q'); await page.waitForTimeout(600); R.afterQ = await st();
await page.keyboard.down('ArrowDown'); await page.keyboard.down('Shift'); await page.waitForTimeout(1200); await page.keyboard.up('ArrowDown'); await page.keyboard.up('Shift'); R.dived = await st();
// 4. Q again: on foot. The duck sinks to the floor and walks; Shift runs and does not swim
await page.keyboard.press('q'); await page.waitForTimeout(4000); R.onFoot = await st();
await page.keyboard.down('Shift'); await page.waitForTimeout(1500); R.runOnFloor = await st(); await page.keyboard.up('Shift');
// 5. E, E: boat again. Up + Shift swims up; at the surface the duck boards
await page.keyboard.press('e'); await page.waitForTimeout(300); await page.keyboard.press('e'); await page.waitForTimeout(300); R.afterEE = await st();
await page.keyboard.down('ArrowUp'); await page.keyboard.down('Shift'); await page.waitForTimeout(3500); await page.keyboard.up('ArrowUp'); await page.keyboard.up('Shift'); R.surfaced = await st();
// 6. the autopilot sails to the wings: the duck must end flying
await page.evaluate(() => { DV.pilot = true; });
await page.waitForFunction(() => DV.save.got.wings, null, { timeout: 90000 }).catch(() => {});
await page.waitForTimeout(1200);
R.wings = await st(); await page.screenshot({ path: `${out}_wings.png` });
console.log(JSON.stringify({ ...R, errs }, null, 0));
await browser.close();
