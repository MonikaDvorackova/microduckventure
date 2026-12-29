import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = 'sky', file = 'dist/next.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const errs = [];
const open = async (query) => {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
  await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&' + query);
  await page.waitForFunction(() => window.DV && DV.P && document.body.classList.contains('g'), null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  return page;
};
const st = (page) => page.evaluate(() => { const P = DV.P, b = DV.boat.group, e = document.getElementById('toast'); return { mode: P.mode, sky: !!P.sky, boat: b.visible, hull: +b.position.distanceTo(P.pos).toFixed(2), y: Math.round(P.pos.y), kmh: Math.round(P.speed * 3.6), gear: P.gear, ride: document.getElementById('rideName').textContent, toast: e && e.classList.contains('on') ? e.innerText.replace(/\n+/g, ' | ') : '', prone: +P.prone.toFixed(2) }; });
const R = {};
{
  const page = await open('start=jet');
  // up in the air first, with the real keys
  await page.keyboard.down('Shift'); await page.keyboard.down('ArrowUp'); await page.waitForTimeout(1500); await page.keyboard.up('ArrowUp'); await page.waitForTimeout(1200); await page.keyboard.up('Shift');
  R.before = await st(page);
  await page.keyboard.press('3'); await page.waitForTimeout(900);
  R.chosen = await st(page); await page.screenshot({ path: `${out}_1_chosen.png` });
  await page.keyboard.down('Shift'); await page.waitForTimeout(1500); await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(900);
  R.turning = await st(page); await page.screenshot({ path: `${out}_2_boost_turn.png` });
  await page.keyboard.up('ArrowLeft'); await page.keyboard.up('Shift');
  await page.keyboard.press('3'); await page.waitForTimeout(400); R.again = await st(page);
  // down on the sea: over deep water, nose down, until it floats
  await page.evaluate(() => { const P = DV.P; let best = null; for (let i = 0; i < 400; i++) { const a = i * 2.4, r = 150 + i * 4, x = P.pos.x + Math.sin(a) * r, z = P.pos.z + Math.cos(a) * r; if (DV.terrain(x, z) < -12) { best = [x, z]; break; } } DV.player.place(best[0], best[1], 30); DV.player.setMode('fly'); P.pitch = -0.5; });
  await page.keyboard.down('ArrowDown');
  const down = await page.waitForFunction(() => DV.P.mode === 'boat', null, { timeout: 15000 }).then(() => true, () => false);
  await page.keyboard.up('ArrowDown'); await page.waitForTimeout(1200);
  R.onSea = { down, ...(await st(page)) }; await page.screenshot({ path: `${out}_3_on_sea.png` });
  // key 3 again: it takes off
  await page.keyboard.press('3'); await page.waitForTimeout(300);
  await page.keyboard.down('Shift'); await page.keyboard.down('ArrowUp'); await page.waitForTimeout(1600); await page.keyboard.up('ArrowUp');
  R.takeoff = await st(page); await page.screenshot({ path: `${out}_4_takeoff.png` });
  await page.keyboard.up('Shift');
  // wings chosen in the air: the boat is put away, the duck keeps flying
  await page.keyboard.press('4'); await page.waitForTimeout(700); R.wings = await st(page);
  await page.close();
}
{
  const page = await open('start=space');
  await page.waitForFunction(() => DV.P.pos.y > 30000, null, { timeout: 30000 });
  await page.keyboard.press('3'); await page.waitForTimeout(700);
  R.space = await st(page);
  await page.keyboard.down('Shift'); await page.waitForTimeout(2000); await page.screenshot({ path: `${out}_5_space_gear1.png` });
  await page.keyboard.up('Shift'); await page.waitForTimeout(120); await page.keyboard.down('Shift'); await page.waitForTimeout(2200);
  R.spaceGear2 = await st(page); await page.screenshot({ path: `${out}_6_space_gear2.png` });
  await page.keyboard.up('Shift');
  // over the Ring Moon: the frame is the moon's, the boat still sails; then down on foot, and up again
  await page.evaluate(() => { const s = DV.space, P = DV.P, wd = s.worlds.find((x) => x.id === 'moon') || s.worlds[0]; const star = DV.quest.items.find((q) => q.id === 'giant'); if (star) { star.r = 2; star.mag = 0; } const n = wd.c.clone().multiplyScalar(-1).normalize(), p = s.toLocal(wd.c.clone().addScaledVector(n, wd.r + 260)); DV.player.place(p.x, p.z, p.y); DV.player.setMode('jet'); P.vel.set(0, 0, 0); });
  const near = await page.waitForFunction(() => !!DV.space.world, null, { timeout: 20000 }).then(() => true, () => false);
  await page.waitForTimeout(1500);
  R.moon = { near, world: await page.evaluate(() => DV.space.world && DV.space.world.id), ...(await st(page)) }; await page.screenshot({ path: `${out}_7_moon.png` });
  // down to the ground first (Space held high up only stops the duck), then Space held close to the ground lands it
  await page.evaluate(() => { DV.P.hover = false; DV.P.pitch = -1.2; });
  await page.keyboard.down('ArrowDown');
  await page.waitForFunction(() => DV.P.pos.y - DV.terrain(DV.P.pos.x, DV.P.pos.z) < 6, null, { timeout: 25000 }).catch(() => {});
  await page.keyboard.up('ArrowDown'); await page.keyboard.down('Space');
  const landed = await page.waitForFunction(() => DV.P.mode === 'walk', null, { timeout: 15000 }).then(() => true, () => false);
  await page.keyboard.up('Space'); await page.waitForTimeout(1000);
  R.landed = { landed, ...(await st(page)) }; await page.screenshot({ path: `${out}_8_landed.png` });
  await page.keyboard.down('Shift'); await page.keyboard.down('ArrowUp'); await page.waitForTimeout(2200);
  R.upAgain = await st(page); await page.screenshot({ path: `${out}_9_up_again.png` });
  await page.keyboard.up('Shift'); await page.keyboard.up('ArrowUp');
  await page.close();
}
console.log(JSON.stringify({ ...R, errs: errs.slice(0, 8) }));
await browser.close();
