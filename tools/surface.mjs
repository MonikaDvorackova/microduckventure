import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [file = 'dist/dev.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
await page.goto('file://' + path.resolve(file) + '?play&start=sky&q=2');
await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 60000 });
const st = () => page.evaluate(() => ({ m: DV.P.mode, y: +DV.P.pos.y.toFixed(1), kmh: Math.round(DV.P.speed * 3.6), pitch: +DV.P.pitch.toFixed(2) }));
const R = {};
const atSurface = () => page.evaluate(() => { DV.player.place(300, 300, -0.7); DV.player.setMode('swim'); DV.P.pitch = 0; DV.P.vel.set(0, 0, -14); });
await atSurface(); await page.waitForTimeout(300);
await page.keyboard.down('ArrowUp'); await page.waitForTimeout(2000); R.upAtSurface = await st(); await page.keyboard.up('ArrowUp');
await atSurface(); await page.waitForTimeout(300);
await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(1500); R.leftAtSurface = await st(); await page.keyboard.up('ArrowLeft');
// from 8 m down, Up alone
await page.evaluate(() => { DV.player.place(300, 300, -8); DV.player.setMode('swim'); DV.P.pitch = 0; DV.P.vel.set(0, 0, 0); });
await page.keyboard.down('ArrowUp'); await page.waitForTimeout(2500); R.upFrom8m = await st(); await page.keyboard.up('ArrowUp');
// a boosting dive from 60 m up: must end under water, swimming
await page.evaluate(() => { DV.player.place(300, 300, 60); DV.player.setMode('fly'); DV.P.pitch = -0.7; DV.P.vel.set(0, -30, -30); });
await page.keyboard.down('Shift'); await page.keyboard.down('ArrowDown'); await page.waitForTimeout(1200); R.boostDive = await st();
await page.keyboard.up('ArrowDown'); await page.keyboard.up('Shift');
console.log(JSON.stringify({ ...R, errs }));
await browser.close();
