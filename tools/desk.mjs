// Desktop inputs: mouse click on the menu, keyboard walk, keyboard swim + boost, mouse drag, a (mocked) gamepad.
//   node tools/desk.mjs [file]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const file = process.argv[2] || 'dist/dev.html';
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
await page.goto('file://' + path.resolve(file) + '?stats');
await page.waitForFunction(() => window.DV && document.body.classList.contains('m'), null, { timeout: 60000 });
const st = () => page.evaluate(() => ({ mode: DV.P.mode, pos: DV.P.pos.toArray().map((v) => +v.toFixed(1)), speed: +DV.P.speed.toFixed(1), boost: +DV.P.boost.toFixed(2), yaw: +DV.P.yaw.toFixed(2), menu: document.body.className }));
const out = {};
await page.click('#go'); await page.waitForTimeout(500); out.afterClick = await st();
await page.keyboard.down('ArrowUp'); await page.waitForTimeout(1500); out.walkKeys = await st(); await page.keyboard.up('ArrowUp');
await page.evaluate(() => DV.give('palms')); await page.waitForTimeout(1200);
await page.keyboard.down('KeyW'); await page.keyboard.down('ShiftLeft'); await page.waitForTimeout(1500); out.swimBoostKeys = await st();
await page.keyboard.down('KeyD'); await page.waitForTimeout(800); out.turnKeys = await st();
await page.keyboard.up('KeyD'); await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft'); await page.waitForTimeout(600);
// mouse drag like a thumb
await page.mouse.move(400, 500); await page.mouse.down(); await page.mouse.move(470, 440, { steps: 6 }); await page.waitForTimeout(1200); out.mouseDrag = await st(); await page.mouse.up(); await page.waitForTimeout(500);
// a gamepad: left stick up and to the right, A held
await page.evaluate(() => { const pad = { connected: true, mapping: 'standard', axes: [0.6, -0.9, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 0, value: i === 0 ? 1 : 0 })) }; navigator.getGamepads = () => [pad]; });
await page.waitForTimeout(1500); out.gamepad = await st();
await page.evaluate(() => { navigator.getGamepads = () => []; });
await page.keyboard.press('Escape'); await page.waitForTimeout(300); out.escape = await st();
await browser.close();
console.log(JSON.stringify(out, null, 1), JSON.stringify(errs));
