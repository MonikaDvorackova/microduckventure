import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = 'rules', file = 'dist/next.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errs = [], R = {};
const open = async (q) => {
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 200)));
  await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&' + q);
  await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 60000 });
  await page.waitForTimeout(600);
  return page;
};
// samples in the page, every frame for ms: what fn returns
const watch = (page, ms, body) => page.evaluate(([ms, body]) => new Promise((res) => { const f = new Function('return (' + body + ')')(), a = [], t0 = performance.now(); (function tick() { a.push(f()); if (performance.now() - t0 < ms) requestAnimationFrame(tick); else res(a); })(); }), [ms, body]);

// 1. the arrow on the swim to the boat: always there until the chain is close, and it does not jump about
{
  const page = await open('start=sea&pilot');
  await page.waitForFunction(() => DV.quest.state.goal && DV.quest.state.goal.id === 'boat', null, { timeout: 30000 });
  const a = await watch(page, 9000, `() => { const e = document.getElementById('arrow'), m = /translate\\(([-\\d.]+)px,\\s*([-\\d.]+)px\\)/.exec(e.style.transform) || [0, 0, 0]; return [DV.quest.state.goal ? DV.quest.state.goal.id : '', Math.round(DV.quest.state.dist), +e.style.opacity, +m[1], +m[2], document.getElementById('arrowD').textContent, DV.P.under ? 1 : 0, DV.quest.state.goal ? DV.quest.state.goal.pos.clone().applyMatrix4(DV.camera.matrixWorldInverse).toArray().map(Math.round) : 0]; }`);
  // (the first half second is left out: the arrow has just swung from the feet to the boat)
  // and only frames that follow each other count: the swimmer leaps out of the water now and then, and those frames are left out)
  a.forEach((x, i) => { x.i = i; });
  const s = a.filter((x) => x[0] === 'boat' && x[6] === 1 && x[1] > 16).slice(30); let hidden = 0, jump = 0, at = 0; const jumps = [];
  for (let i = 0; i < s.length; i++) { if (s[i][2] < 0.5) hidden++; if (i && s[i].i === s[i - 1].i + 1 && s[i][2] > 0.5 && s[i - 1][2] > 0.5) { const d = Math.hypot(s[i][3] - s[i - 1][3], s[i][4] - s[i - 1][4]); if (d > 120) jumps.push([s[i][1], Math.round(d), s[i - 1].slice(3, 5), s[i].slice(3, 5), s[i - 1][7], s[i][7]]); if (d > jump) { jump = d; at = s[i][1]; } } }
  R.arrowSwim = { frames: s.length, hiddenFrames: hidden, biggestJumpPx: Math.round(jump), atDist: at, jumpsOver120px: jumps.slice(0, 8), label: s.length ? s[0][5] + ' -> ' + s[s.length - 1][5] : '' };
  await page.screenshot({ path: `${out}_arrow.png` });
  // the same swim AT THE SURFACE (the camera then sits just over the waves): the arrow must stay too
  await page.evaluate(() => { DV.pilot = false; const b = DV.quest.spots.boat; DV.player.place(b.x - 130, b.z, -2.5); DV.player.setMode('swim'); DV.P.yaw = DV.P.cam.yaw = Math.PI / 2; DV.P.pitch = 0; DV.P.vel.set(0, 0, 0); });
  await page.keyboard.down('ArrowRight'); await page.waitForTimeout(60); await page.keyboard.up('ArrowRight');
  await page.keyboard.down('Shift');
  const u = await watch(page, 3500, `() => { const e = document.getElementById('arrow'); return [Math.round(DV.quest.state.dist), +e.style.opacity, +DV.camera.position.y.toFixed(1), +DV.P.pos.y.toFixed(1), DV.P.mode]; }`);
  await page.keyboard.up('Shift');
  const uu = u.filter((x) => x[0] > 16 && x[4] === 'swim');
  R.arrowSurface = { frames: uu.length, hiddenFrames: uu.filter((x) => x[1] < 0.5).length, camAboveWaterFrames: uu.filter((x) => x[2] > 0).length, dist: uu.length ? uu[0][0] + ' -> ' + uu[uu.length - 1][0] : '', duckY: uu.length ? [Math.min(...uu.map((x) => x[3])), Math.max(...uu.map((x) => x[3]))] : [] };
  await page.screenshot({ path: `${out}_arrow_surface.png` });
  await page.close();
}
// 2. to 6. with every part
{
  const page = await open('start=giant');
  const set = (fn, arg) => page.evaluate(fn, arg);
  // small duck, jetpack: fly into the hillside of the jetpack's island with the boost held
  await set(() => { if (DV.P.size > 1.5) DV.toggleSize(); });
  await page.waitForTimeout(1500);
  await set(() => { const s = DV.quest.spots.jet; let x = s.x - 400; while (DV.terrain(x, s.z) < 4 && x < s.x) x += 2; x += 6; DV.player.place(x, s.z, DV.terrain(x, s.z) + 5); DV.player.setMode('fly'); DV.P.yaw = DV.P.cam.yaw = Math.PI / 2; DV.P.pitch = -0.3; DV.P.vel.set(40, -6, 0); });
  await page.keyboard.down('Shift'); await page.keyboard.down('ArrowDown');
  const a0 = await watch(page, 2500, `() => [DV.P.mode, +(DV.P.pos.y - DV.terrain(DV.P.pos.x, DV.P.pos.z)).toFixed(2), Math.round(DV.P.speed), DV.terrain(DV.P.pos.x, DV.P.pos.z), document.getElementById('toast').textContent.slice(0, 50)]`);
  await page.keyboard.up('ArrowDown'); await page.keyboard.up('Shift');
  const a = a0.filter((x) => x[3] > 1); // (only while over the land: the flight ends over the sea, where a dive is a swim)
  R.skimLand = { framesOverLand: a.length, modes: [...new Set(a.map((x) => x[0]))], lowest: Math.min(...a.map((x) => x[1])), framesUnder1m: a.filter((x) => x[1] < 1).length, toasts: [...new Set(a0.map((x) => x[4]).filter(Boolean))].slice(0, 3) };
  await page.screenshot({ path: `${out}_skim.png` });
  // landing: the second action held close over the land
  await set(() => { const s = DV.quest.spots.jet; let x = s.x - 400; while (DV.terrain(x, s.z) < 4 && x < s.x) x += 2; x += 6; DV.player.place(x, s.z, DV.terrain(x, s.z) + 1.5); DV.player.setMode('fly'); DV.P.pitch = 0; DV.P.vel.set(6, 0, 0); });
  await page.waitForTimeout(200);
  const before = await set(() => DV.P.mode);
  await page.keyboard.down('Space'); await page.waitForTimeout(1200); await page.keyboard.up('Space'); await page.waitForTimeout(800);
  R.landing = await set((before) => ({ before, mode: DV.P.mode, grounded: DV.P.grounded, over: +(DV.P.pos.y - DV.terrain(DV.P.pos.x, DV.P.pos.z)).toFixed(2) }), before);
  // and high over the land the same button only stops (hover)
  await set(() => { const s = DV.quest.spots.jet; DV.player.place(s.x, s.z, DV.terrain(s.x, s.z) + 60); DV.player.setMode('fly'); DV.P.pitch = 0; DV.P.vel.set(20, 0, 0); });
  await page.keyboard.down('Space'); await page.waitForTimeout(1200); await page.keyboard.up('Space');
  R.hoverHigh = await set(() => ({ mode: DV.P.mode, kmh: Math.round(DV.P.speed * 3.6), over: Math.round(DV.P.pos.y - DV.terrain(DV.P.pos.x, DV.P.pos.z)) }));
  await set(() => { const s = DV.quest.spots.jet; let x = s.x - 400; while (DV.terrain(x, s.z) < 4 && x < s.x) x += 2; x += 30; DV.player.place(x, s.z, DV.terrain(x, s.z) + 15); DV.player.setMode('fly'); DV.P.pitch = 0; DV.P.vel.set(12, 0, 0); });
  await page.waitForTimeout(200);
  await page.keyboard.down('Space'); await page.waitForTimeout(1000); await page.keyboard.up('Space'); await page.waitForTimeout(300);
  const tap15 = await set(() => ({ mode: DV.P.mode, over: +(DV.P.pos.y - DV.terrain(DV.P.pos.x, DV.P.pos.z)).toFixed(1) }));
  await page.keyboard.down('Space');
  const t15 = Date.now(), down15 = await page.waitForFunction(() => DV.P.mode === 'walk' && DV.P.grounded, null, { timeout: 9000 }).then(() => true, () => false);
  await page.keyboard.up('Space');
  R.landFrom15 = { tap: tap15, landed: down15, secs: +((Date.now() - t15) / 1000).toFixed(1), ...(await set(() => ({ mode: DV.P.mode, over: +(DV.P.pos.y - DV.terrain(DV.P.pos.x, DV.P.pos.z)).toFixed(2) }))) };
  // the chooser in the air: wings yes, the boat no
  await set(() => { const s = DV.quest.spots.jet; DV.player.place(s.x - 600, s.z, 300); DV.player.setMode('fly'); DV.P.vel.set(50, 0, 0); DV.P.pitch = 0.1; });
  await page.keyboard.down('ArrowUp'); await page.waitForTimeout(300);
  const ride = () => set(() => ({ ride: DV.save.ride === undefined ? 'top' : DV.save.ride, mode: DV.P.mode, toast: document.getElementById('toast').textContent.slice(0, 60) }));
  await page.keyboard.press('Digit4'); await page.waitForTimeout(250); const q1 = await ride();
  await page.keyboard.press('Digit3'); await page.waitForTimeout(250); const q2 = await ride();
  await page.keyboard.press('Digit5'); await page.waitForTimeout(250); const q3 = await ride();
  await page.keyboard.up('ArrowUp');
  R.chooserAir = { q1, q2, q3 };
  // the chooser in space: the jetpack only
  await set(() => { DV.player.place(0, 0, 60000); DV.player.setMode('jet'); DV.P.pitch = 0.3; });
  await page.waitForTimeout(400); await page.keyboard.press('Digit4'); await page.waitForTimeout(250);
  R.chooserSpace = await ride();
  // the giant rocket dives into the sea with the boost held
  await set(() => { if (DV.P.size < 1.5) DV.toggleSize(); });
  await page.waitForTimeout(2500);
  await set(() => { let x = 1500, z = 1500; for (let i = 0; i < 400 && DV.terrain(x, z) > -25; i++) { x += 97; z += 31; } DV.player.place(x, z, 900); DV.player.setMode('jet'); DV.P.yaw = DV.P.cam.yaw = 0.4; DV.P.pitch = -0.6; DV.P.vel.set(0, -200, 0); });
  await page.keyboard.down('Shift'); await page.keyboard.down('ArrowDown');
  const g = await watch(page, 1500, `() => [DV.P.mode, +DV.P.pos.y.toFixed(1), Math.round(DV.P.speed)]`);
  await page.keyboard.up('ArrowDown');
  const g2 = await watch(page, 2500, `() => [DV.P.mode, +DV.P.pos.y.toFixed(1), Math.round(DV.P.speed)]`);
  await page.keyboard.up('Shift');
  R.giantSea = { size: await set(() => DV.P.size), modes: [...new Set(g.concat(g2).map((x) => x[0]))], lowest: Math.min(...g.concat(g2).map((x) => x[1])), end: g2[g2.length - 1] };
  await page.screenshot({ path: `${out}_giant.png` });
  // a giant that comes down SLOWLY on the deep sea, no boost: it must not go under
  await set(() => { let x = 1500, z = 1500; for (let i = 0; i < 400 && DV.terrain(x, z) > -40; i++) { x += 97; z += 31; } window.DEEP = [x, z]; DV.player.place(x, z, 60); DV.player.setMode('fly'); DV.P.pitch = -0.5; DV.P.vel.set(0, -8, 0); });
  await page.keyboard.down('ArrowDown');
  const gs = await watch(page, 3500, `() => [DV.P.mode, +DV.P.pos.y.toFixed(1)]`);
  await page.keyboard.up('ArrowDown');
  R.giantSlowSea = { depth: await set(() => +DV.terrain(DEEP[0], DEEP[1]).toFixed(0)), modes: [...new Set(gs.map((x) => x[0]))], lowest: Math.min(...gs.map((x) => x[1])) };
  // a giant standing in the deep sea: the camera stays above the water, and Shift + up takes off
  await set(() => { DV.player.place(DEEP[0], DEEP[1]); DV.player.setMode('walk'); DV.P.grounded = true; DV.P.vel.set(0, 0, 0); });
  await page.waitForTimeout(1500);
  const wade = await set(() => ({ mode: DV.P.mode, duckY: +DV.P.pos.y.toFixed(1), camY: +DV.camera.position.y.toFixed(1), under: DV.P.under }));
  await page.screenshot({ path: `${out}_wade.png` });
  await page.keyboard.down('Shift'); await page.keyboard.down('ArrowUp'); await page.waitForTimeout(3000); await page.keyboard.up('ArrowUp'); await page.keyboard.up('Shift');
  R.giantDeep = { wade, after: await set(() => ({ mode: DV.P.mode, y: Math.round(DV.P.pos.y) })) };
  // a flying giant holds Space low over the sea: where it can wade (20 m deep) it lands; where it cannot (44 m) it hovers and is told why
  const brakeOver = async (pt) => {
    await set((pt) => { DV.player.place(pt[0], pt[1], 14); DV.player.setMode('fly'); DV.P.pitch = 0; DV.P.vel.set(0, 0, 0); }, pt);
    await page.keyboard.down('Space');
    const w = await watch(page, 2600, `() => [DV.P.mode, +DV.P.pos.y.toFixed(1), document.getElementById('toast').textContent.slice(0, 40)]`);
    await page.keyboard.up('Space');
    return { depth: await set((pt) => +DV.terrain(pt[0], pt[1]).toFixed(0), pt), modes: [...new Set(w.map((x) => x[0]))], endY: w[w.length - 1][1], toasts: [...new Set(w.map((x) => x[2]))].slice(-2) };
  };
  const wadePt = await set(() => { let x = DEEP[0], z = DEEP[1]; for (let i = 0; i < 4000; i++) { const h = DV.terrain(x, z); if (h < -16 && h > -28) break; x -= 13; z -= 4; } return [x, z]; });
  R.giantBrakeWading = await brakeOver(wadePt);
  R.giantBrakeDeep = await brakeOver(await set(() => DEEP));
  // the boat against a shore
  await set(() => { if (DV.P.size > 1.5) DV.toggleSize(); });
  await page.waitForTimeout(2500);
  await set(() => { DV.save.ride = 2; });
  R.rideForBoat = await set(() => { const s = DV.quest.spots.jet; let x = s.x - 900; while (DV.terrain(x, s.z) < -0.5 && x < s.x) x += 2; const save = DV.save; save.ride = 2; DV.P.can.boat = true; DV.P.can.fly = false; DV.P.can.jet = false; DV.player.place(x - 45, s.z, 0.7); DV.player.setMode('boat'); DV.P.yaw = DV.P.cam.yaw = Math.PI / 2; DV.P.vel.set(0, 0, 0); return { ride: save.ride, shoreX: Math.round(x), depthAtStart: +DV.terrain(x - 45, s.z).toFixed(1) }; });
  await page.keyboard.down('Shift');
  const b = await watch(page, 5000, `() => [DV.P.mode, Math.round(DV.P.speed * 3.6), document.getElementById('toast').textContent.slice(0, 40)]`);
  await page.keyboard.up('Shift');
  R.boatShore = { modes: [...new Set(b.map((x) => x[0]))], kmhEnd: b[b.length - 1][1], toasts: [...new Set(b.map((x) => x[2]).filter(Boolean))].slice(0, 3) };
  await page.screenshot({ path: `${out}_shore.png` });
  R.stamp = await set(() => { const e = document.getElementById('verHud'), r = e.getBoundingClientRect(); return { text: e.textContent, y: Math.round(r.top), w: Math.round(r.width), shown: getComputedStyle(e).opacity }; });
  await page.close();
}
console.log(JSON.stringify({ ...R, errs: errs.slice(0, 6) }));
await browser.close();
