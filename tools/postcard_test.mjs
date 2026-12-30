// The postcard: the button, the card (saved to disk to look at), the download, a phone's share sheet (stubbed) and its refusal.
//   node tools/postcard_test.mjs <out folder> [file] [part: wide|phone|all]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
import { writeFileSync } from 'node:fs';
const [out = '.', file = 'dist/postcard_test.html', part = 'all'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const errs = [], R = {}, p = (n) => path.join(out, n);
const open = async (opts, query, init) => {
  const page = await (await browser.newContext(opts)).newPage();
  page.on('console', (m) => { if (m.type() === 'error' || /postcard/.test(m.text())) errs.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
  if (init) await page.addInitScript(init);
  await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&' + query);
  await page.waitForFunction(() => window.DV && DV.P && document.body.classList.contains('g'), null, { timeout: 90000 });
  await page.waitForTimeout(2500);
  return page;
};
// (the card comes a frame or two after the click: it is encoded away from the game's frames)
const cardOf = async (page) => { await page.waitForSelector('#postcard.on img[src]', { timeout: 3000 }).catch(() => {}); return page.evaluate(async () => { const i = document.querySelector('#postcard.on img'); if (!i) return null; await i.decode(); const b = new Uint8Array(await (await fetch(i.src)).arrayBuffer()); let s = ''; for (const x of b) s += String.fromCharCode(x); return { w: i.naturalWidth, h: i.naturalHeight, alt: i.alt, bytes: b.length, hud: document.getElementById('spd').textContent, b64: btoa(s) }; }); };
const keep = (name, c) => { if (!c) { R[name] = 'NO CARD'; return; } writeFileSync(p(name + '.jpg'), Buffer.from(c.b64, 'base64')); delete c.b64; R[name] = c; };
const overlaps = (page) => page.evaluate(() => { const el = (i) => document.getElementById(i), box = (e) => e.getBoundingClientRect(), a = box(el('shot')); return ['snd', 'menuBtn', 'nest', 'goal', 'gems', 'ride', 'sizeBtn', 'savedTick', 'spd', 'boost', 'jump'].filter((i) => { const b = box(el(i)); return b.width && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }); });
const wide = { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 }, phone = { viewport: { width: 390, height: 664 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };

if (part !== 'phone') {
  let page = await open(wide, 'start=jet');
  R.overlapWide = await overlaps(page); await page.screenshot({ path: p('hud_wide.png') });
  const size0 = await page.evaluate(() => [DV.gl.st.W, DV.gl.st.H]);
  await page.click('#shot'); keep('card_air', await cardOf(page)); await page.screenshot({ path: p('panel_wide.png') });
  R.sizeKept = JSON.stringify(size0) === JSON.stringify(await page.evaluate(() => [DV.gl.st.W, DV.gl.st.H]));
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.click('#postcard button:first-child')]);
  R.download = d.suggestedFilename(); await d.saveAs(p('downloaded.jpg'));
  await page.keyboard.press('Escape'); R.escape = await page.evaluate(() => [document.querySelector('#postcard').classList.contains('on'), document.body.className]);
  await page.keyboard.press('c'); R.keyC = !!(await cardOf(page)); await page.click('#postcard button:last-child'); R.closed = !(await cardOf(page));
  await page.context().close();
  for (const s of ['swim', 'boat', 'space']) {
    page = await open(wide, 'start=' + s); if (s === 'space') await page.evaluate(() => { DV.rings.total = 1234; DV.save.gems.mass = 1; });
    await page.click('#shot'); keep('card_' + s, await cardOf(page)); await page.context().close();
  }
  // on foot beside a vehicle of another world, with 3 gems (placed as drive_test.mjs does)
  page = await open(wide, 'start=space');
  await page.evaluate(() => { const s = DV.space, v = s.vehicles[0], wd = s.worlds.find((x) => x.id === v.world), star = DV.quest.items.find((q) => q.id === 'giant'); if (star) { star.r = 2; star.mag = 0; }
    const n = wd.c.clone().multiplyScalar(-1).normalize(), q = s.toLocal(wd.c.clone().addScaledVector(n, wd.r + 300)); DV.player.place(q.x, q.z, q.y); DV.player.setMode('jet'); DV.P.vel.set(0, 0, 0); });
  await page.waitForFunction(() => DV.space.world && DV.space.world.id === DV.space.vehicles[0].world, null, { timeout: 20000 }); await page.waitForTimeout(500);
  await page.evaluate(() => { const P = DV.P, v = DV.space.vehicles[0], V3 = P.pos.constructor, q = v.pos.clone().add(new V3(3, 1.2, 0).applyQuaternion(v.group.quaternion)); DV.player.place(q.x, q.z, q.y); DV.player.setMode('walk'); P.vel.set(0, 0, 0); for (const g of ['mass', 'time', 'energy']) DV.gems.give(g); });
  await page.waitForTimeout(2000); await page.keyboard.down('ArrowUp'); await page.waitForTimeout(900);
  await page.click('#shot'); keep('card_world', await cardOf(page)); await page.context().close();
}
if (part !== 'wide') {
  const stub = (ok) => `window.__shared = []; navigator.canShare = (d) => !!(d && d.files && d.files.length); navigator.share = (d) => { __shared.push({ url: d.url, text: d.text, name: d.files[0].name, type: d.files[0].type, size: d.files[0].size, active: navigator.userActivation.isActive }); window.__file = d.files[0]; return ${ok ? 'Promise.resolve()' : "Promise.reject(new DOMException('blocked', 'NotAllowedError'))"}; };`;
  let page = await open(phone, 'start=jet', stub(true));
  R.overlapPhone = await overlaps(page); await page.screenshot({ path: p('hud_phone.png') });
  await page.tap('#shot'); await page.waitForTimeout(500);
  R.share = await page.evaluate(() => [__shared, !!document.querySelector('#postcard.on')]); await page.context().close();
  page = await open(phone, 'start=boat', stub(false)); await page.tap('#shot'); await page.waitForTimeout(500);
  R.refused = await page.evaluate(() => __shared.length); keep('card_phone', await cardOf(page)); await page.screenshot({ path: p('panel_phone.png') }); await page.context().close();
  page = await open(phone, 'start=swim', 'navigator.canShare = undefined;'); await page.tap('#shot'); await page.waitForTimeout(300); keep('card_phone_noshare', await cardOf(page)); await page.context().close();
  page = await open({ ...phone, viewport: { width: 844, height: 390 } }, 'start=jet', 'navigator.canShare = undefined;');
  R.overlapLying = await overlaps(page); await page.screenshot({ path: p('hud_lying.png') }); await page.tap('#shot'); await page.waitForTimeout(300); await page.screenshot({ path: p('panel_lying.png') });
}
console.log(JSON.stringify({ ...R, errs }, null, 1));
await browser.close();
