import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = 'boatfun', file = 'dist/next.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
const errs = []; page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 200)));
await page.goto('file://' + path.resolve(file) + '?play&start=boat&q=1&duck=plain');
await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 60000 });
await page.waitForTimeout(800);
const R = {};
R.trails = await page.evaluate(() => DV.rings.trails.filter((t) => t.f.sky === 3).map((t) => ({ on: t.on, left: t.left, at: [Math.round(t.cx), +t.cy.toFixed(1), Math.round(t.cz)], d: Math.round(Math.hypot(t.cx - DV.P.pos.x, t.cz - DV.P.pos.z)) })));
await page.screenshot({ path: `${out}_start.png` });
// 1. a hop, then a second one in the air: how high
const peak = async (ms) => page.evaluate((ms) => new Promise((res) => { let m = -1e9; const t0 = performance.now(); (function f() { m = Math.max(m, DV.P.pos.y); if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(+m.toFixed(2)); })(); }), ms);
await page.keyboard.down('Shift'); await page.waitForTimeout(1200);
await page.keyboard.press('Space'); R.oneHop = await peak(1300);
await page.keyboard.press('Space'); await page.waitForTimeout(330); await page.keyboard.press('Space'); R.twoHops = await peak(1600);
// 2. a spin: hop twice, hold Left in the air
const tr0 = await page.evaluate(() => DV.save.tricks | 0);
await page.keyboard.press('Space'); await page.waitForTimeout(300); await page.keyboard.press('Space'); await page.keyboard.down('ArrowLeft');
await page.waitForTimeout(450); await page.screenshot({ path: `${out}_spin.png` });
await page.waitForFunction(() => DV.P.pos.y < 0.75, null, { timeout: 5000 }); await page.keyboard.up('ArrowLeft'); await page.waitForTimeout(200);
R.spin = await page.evaluate((tr0) => ({ tricks: (DV.save.tricks | 0) - tr0, toast: document.getElementById('toast').textContent.slice(0, 40), kmh: Math.round(DV.P.speed * 3.6) }), tr0);
await page.keyboard.up('Shift');
// 3. the autopilot sails the rings: how many it threads in 25 s
const r0 = await page.evaluate(() => DV.rings.total);
await page.evaluate(() => { DV.pilot = true; });
await page.waitForTimeout(25000);
R.pilot = await page.evaluate((r0) => ({ rings: DV.rings.total - r0, mode: DV.P.mode, goal: DV.quest.state.goal && DV.quest.state.goal.id }), r0);
await page.screenshot({ path: `${out}_rings.png` });
console.log(JSON.stringify({ ...R, errs }));
await browser.close();
