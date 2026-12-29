// Gears in space, the magnets, the run-not-fly rule, with the real keyboard.  node tools/gears.mjs <out prefix> [file]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = 'gears', file = 'dist/next.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
const errs = []; page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 200)));
const st = () => page.evaluate(() => ({ m: DV.P.mode, alt: Math.round(DV.P.pos.y), kms: +(DV.P.speed / 1000).toFixed(1), gear: DV.P.gear, spd: document.getElementById('spd').textContent.trim() }));
const R = {};
await page.goto('file://' + path.resolve(file) + '?play&start=space&q=1&duck=plain');
await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 60000 });
// aim away from everything: straight up from 40 km
await page.evaluate(() => { DV.P.pitch = 1.2; });
await page.keyboard.down('Shift'); await page.waitForTimeout(2500); R.gear1 = await st();
await page.keyboard.up('Shift'); await page.waitForTimeout(150); await page.keyboard.down('Shift'); await page.waitForTimeout(2000); R.gear2 = await st();
await page.keyboard.up('Shift'); await page.waitForTimeout(150); await page.keyboard.down('Shift'); await page.waitForTimeout(2000); R.gear3 = await st();
await page.screenshot({ path: `${out}_gear3.png` });
await page.keyboard.up('Shift'); await page.waitForTimeout(150); await page.keyboard.down('Shift'); await page.waitForTimeout(1500); R.gear3again = await st();
await page.keyboard.up('Shift'); await page.waitForTimeout(2000); R.letGo2s = await st();
await page.keyboard.down('Shift'); await page.waitForTimeout(1500); R.pressAfterPause = await st(); await page.keyboard.up('Shift');
await page.keyboard.down('Space'); await page.waitForTimeout(1800); R.brake = await st(); await page.keyboard.up('Space');
// the star's magnet: stop 9 km beside the star and wait
await page.evaluate(() => { const g = DV.quest.items.find((q) => q.id === 'giant'); DV.P.pos.set(g.pos.x + 9000, g.pos.y, g.pos.z + 2000); DV.P.vel.set(0, 0, 0); DV.P.hover = true; });
await page.waitForFunction(() => DV.save.got.giant, null, { timeout: 15000 }).then(() => { R.starMagnet = 'caught'; }).catch(() => { R.starMagnet = 'NOT caught in 15 s'; });
// on the ground with wings: Shift alone runs, Shift + Up takes off
await page.goto('file://' + path.resolve(file) + '?play&start=sky&q=1&duck=plain');
await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 60000 });
await page.evaluate(() => { const j = DV.quest.spots.jet; DV.player.place(j.x + 60, j.z + 40); DV.player.setMode('walk'); DV.P.grounded = true; });
await page.waitForTimeout(500);
await page.keyboard.down('Shift'); await page.waitForTimeout(1600); R.shiftOnGround = await page.evaluate(() => ({ m: DV.P.mode, kmh: Math.round(DV.P.speed * 3.6) }));
await page.keyboard.down('ArrowUp'); await page.waitForTimeout(1200); R.shiftUp = await page.evaluate(() => ({ m: DV.P.mode, kmh: Math.round(DV.P.speed * 3.6), y: Math.round(DV.P.pos.y) }));
await page.keyboard.up('ArrowUp'); await page.keyboard.up('Shift'); await page.waitForTimeout(600); // (the key's axis eases out: wait before aiming)
// the jetpack's magnet: fly past 40 m beside it
await page.evaluate(() => { const g = DV.quest.items.find((q) => q.id === 'jet'); DV.P.pos.set(g.pos.x + 40, g.pos.y + 25, g.pos.z - 300); DV.P.yaw = Math.PI; DV.P.pitch = 0; DV.P.pitchRate = 0; DV.P.yawRate = 0; DV.P.vel.set(0, 0, 100); DV.player.setMode('fly'); });
await page.keyboard.down('Shift');
await page.waitForFunction(() => DV.save.got.jet, null, { timeout: 8000 }).then(() => { R.jetMagnet = 'caught'; }).catch(() => { R.jetMagnet = 'NOT caught'; });
await page.keyboard.up('Shift');
console.log(JSON.stringify({ ...R, errs }));
await browser.close();
