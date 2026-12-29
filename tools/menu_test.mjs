import { chromium } from './pw_silent.mjs';
import fs from 'node:fs'; import path from 'node:path';
const url = process.argv[2] || 'http://127.0.0.1:8793/menu_dev.html', pics = process.argv[3] || '';
const LOOK = 'duckventure.look.v1', PAINT = 'duckventure.paint.v1';
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
let bad = 0;
const ok = (name, v, more = '') => { if (!v) bad++; console.log(`${v ? 'ok  ' : 'FAIL'} ${name}${more !== '' ? '  ' + JSON.stringify(more) : ''}`); };
async function open(framed, view = { width: 1280, height: 720 }) {
  const ctx = await browser.newContext({ viewport: view }), page = await ctx.newPage(), errs = [];
  page.on('console', (m) => { if ((m.type() === 'error' && !/status of 404|version\.txt|Failed to load resource/.test(m.text())) || /no random duck|look not applied/.test(m.text())) errs.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
  if (framed) {
    await page.route('**/wrap.html', (r) => r.fulfill({ contentType: 'text/html', body: `<!doctype html><title>frame</title><body style="margin:0"><iframe sandbox="allow-scripts" src="${url}" style="width:100vw;height:100vh;border:0"></iframe>` }));
    await page.goto(new URL('wrap.html', url).href);
  } else await page.goto(url);
  const f = () => (framed ? page.frames().find((x) => x !== page.mainFrame()) : page);
  const ready = async () => { for (let i = 0; i < 300; i++) { try { if (await f().evaluate(() => !!window.DV && /\b[mg]\b/.test(document.body.className) && !window.__old)) { await page.waitForTimeout(500); return; } } catch {} await page.waitForTimeout(200); } throw new Error('not ready'); };
  const reloadBy = async (fn, arg) => { await f().evaluate(() => { window.__old = 1; }); await f().evaluate(fn, arg).catch(() => {}); await ready(); };
  // the live keys as the game sees them: localStorage, or the window's name in a frame without storage
  const get = (k) => f().evaluate((k) => { try { return localStorage.getItem(k); } catch { return (JSON.parse(window.name || '{}').dv || {})[k] ?? null; } }, k);
  const state = () => f().evaluate(() => ({ cls: document.body.className, got: Object.keys(DV.save.got), rings: DV.rings.total, inv: DV.save.invY | 0, at: DV.P.pos.toArray().map(Math.round), list: DV.saves.list().map((g) => ({ id: g.id, got: Object.keys(g.got), rings: g.rings, noPaint: g.noPaint })) }));
  const shown = (sel) => f().evaluate((s) => [...document.querySelectorAll(s)].filter((b) => b.checkVisibility({ visibilityProperty: true })).map((b) => b.textContent), sel);
  await ready();
  return { ctx, page, f, errs, ready, reloadBy, get, state, shown };
}
for (const framed of [false, true]) {
  console.log(framed ? '\n--- inside <iframe sandbox="allow-scripts"> (no localStorage)' : '--- over http');
  const T = await open(framed), { page, f, errs, reloadBy, get, state, shown } = T;
  const click = (id) => f().click(id);
  ok('storage is what this run is about', (await f().evaluate(() => DV.saves.hasStorage)) === !framed);
  const first = await shown('#menu button'); ok('first screen: one big button, New game, Options', first.join() === 'Dive in,New game,Options', first);
  await click('#optBtn'); await click('#gfxMore summary'); const opt = await shown('#opts button'); ok('options hold the quality (Auto, and Low, Medium, High behind Change)', ['Auto', 'Low', 'Medium', 'High', 'Normal', 'Reversed', 'About'].every((t) => opt.includes(t)), opt); await click('#gfxMore summary');
  await click('#invYes'); ok('reversed', (await state()).inv === 1); await page.keyboard.press('i'); ok('the I key switches it back', (await state()).inv === 0); await click('#invYes');
  await click('#aboutBtn'); ok('About opens over the options', (await shown('#aboutClose')).length === 1); await page.keyboard.press('Escape'); ok('Escape closes About, then Options', (await shown('#aboutClose')).length === 0 && (await shown('#optClose')).length === 1); await click('#optClose');

  await click('#go'); await page.waitForTimeout(600);
  await f().evaluate(() => { DV.give('palms'); DV.rings.total = 12; DV.save.rings = 12; DV.player.place(40, -60, -15); });
  await page.waitForTimeout(4500);
  const paint = JSON.stringify({ v: 2, strips: [], note: 'x'.repeat(5000) });
  // a look of the player's own, and some paint (its bytes are only compared, so they need not be a picture)
  await f().evaluate(([L, P, p]) => { const look = { v: 1, colors: {}, coat: { kind: 'plush', length: 0.5, fluff: 0.5, color: '#b36bff', pattern: 'spots', color2: '#ffffff' }, accessories: [], paintRev: 0, mine: true }; const put = (k, v) => { try { localStorage.setItem(k, v); } catch { const o = JSON.parse(window.name || '{}'); (o.dv ||= {})[k] = v; window.name = JSON.stringify(o); } }; put(L, JSON.stringify(look)); put(P, p); }, [LOOK, PAINT, paint]);
  // in the frame the game holds its values in memory too: reload so that it reads the ones just written
  if (framed) { const nm = await f().evaluate(() => window.name); await reloadBy((n) => { addEventListener('pagehide', () => { window.name = n; }); location.reload(); }, nm); }
  else await reloadBy(() => location.reload());
  let s = await state(); ok('plain reload: the game goes on, on the menu, big button says Resume', s.got.join() === 'palms' && /m/.test(s.cls) && (await shown('#go'))[0] === 'Resume', s);
  const look1 = await get(LOOK); ok('plain reload keeps the duck', /b36bff/.test(look1 || ''));

  await reloadBy(() => document.getElementById('newBtn').click()); s = await state();
  const look2 = await get(LOOK), hasRnd = !!look2;
  ok('New game: starts at once with nothing', /g/.test(s.cls) && s.got.length === 0 && s.rings === 0 && Math.hypot(s.at[0], s.at[2]) < 5, s);
  ok('the old game is in the list with its parts and rings', s.list.length === 1 && s.list[0].got.join() === 'palms' && s.list[0].rings === 12);
  ok('the duck is another one (random)', hasRnd && look2 !== look1 && !JSON.parse(look2).mine, hasRnd ? JSON.parse(look2).coat : 'no randomize');
  ok('its paint is wiped', !(await get(PAINT)));
  ok('up/down reversed is kept from game to game', s.inv === 1);

  await f().evaluate(() => { DV.give('palms'); DV.give('wings'); }); await page.waitForTimeout(300); await f().evaluate(() => DV.ui(true));
  // quality
  await click('#optBtn'); const tier = await f().evaluate(() => DV.Q.tier);
  await reloadBy((t) => document.getElementById(t === 1 ? 'qLow' : 'qMed').click(), tier);
  const tier2 = await f().evaluate(() => DV.Q.tier); ok('quality change works, same duck, same game', tier2 !== tier && (await get(LOOK)) === look2 && /^palms,wings(,boat)?$/.test((await state()).got.join()), [tier, tier2]); // (a duck with wings owns the boat: main.js)

  const row = await shown('#slots .game:not(.now)'); ok('the slot says what it holds and the day', /1 of \d found.*12 rings.*today \d\d:\d\d.*Continue/.test(row[0]), row);
  if (pics) await page.screenshot({ path: path.join(pics, framed ? 'framed_games.png' : 'test_games.png') });
  await reloadBy(() => [...document.querySelectorAll('#slots .game:not(.now) button')].find((b) => b.textContent === 'Continue').click()); s = await state();
  ok('Resume: its parts, rings and place are back, it starts at once', /g/.test(s.cls) && s.got.join() === 'palms' && s.rings === 12 && Math.hypot(s.at[0], s.at[2]) > 30, s);
  ok('its look and paint are back', (await get(LOOK)) === look1 && (await get(PAINT)) === paint);
  ok('the other game took its place in the list', s.list.length === 1 && /^palms,wings(,boat)?$/.test(s.list[0].got.join()));
  await f().evaluate(() => DV.ui(true)); await page.waitForTimeout(600);
  await f().click('#slots .game:not(.now) .del'); ok('Delete asks once', (await shown('#slots .game:not(.now) .del'))[0] === 'Delete?' && (await state()).list.length === 1);
  await page.waitForTimeout(4300); ok('and forgets after 4 s', (await shown('#slots .game:not(.now) .del'))[0] === '×');
  await f().click('#slots .game:not(.now) .del'); await f().click('#slots .game:not(.now) .del'); await page.waitForTimeout(200);
  ok('Delete removes it, only this game is left', (await state()).list.length === 0 && (await shown('#slots .game')).length === 1);

  if (!framed) {
    // big paint: the game is kept without it, the duck with its paint waits behind "My duck" in the room
    await f().evaluate((P) => localStorage.setItem(P, JSON.stringify({ v: 2, strips: [], note: 'x'.repeat(400000) })), PAINT);
    await reloadBy(() => document.getElementById('newBtn').click()); s = await state();
    const kept = await f().evaluate(() => [(localStorage.getItem('duckventure.kept.look.v1') || '').includes('b36bff'), (localStorage.getItem('duckventure.kept.paint.v1') || '').length]);
    ok('400 kB of paint: game kept without it, painted duck kept aside', s.list[0].noPaint && kept[0] && kept[1] > 400000, kept);
    // (the full list and what replaces what: saves_test.mjs)
    for (let i = 0; i < 2; i++) { await f().evaluate(() => DV.give('palms')); await reloadBy(() => document.getElementById('newBtn').click()); }
    s = await state(); const nGames = s.list.length;
    // storage full to the last byte, then with a little room (the swap starts and is taken back): nothing is lost, the menu says so
    await f().evaluate((id) => DV.saves.remove(id), s.list[nGames - 1].id);
    await f().evaluate(() => { DV.give('palms'); DV.save.pad = 'y'.repeat(20000); localStorage.setItem('duckventure.save.v1', JSON.stringify(DV.save)); DV.ui(true); }); await page.waitForTimeout(300);
    for (const room of [0, 1500]) {
      await f().evaluate((room) => { let i = 0, n = 1 << 22; while (n >= 1) { try { localStorage.setItem('fill' + i, 'x'.repeat(n)); i++; } catch { n >>= 1; } } if (room) { const k = Object.keys(localStorage).filter((k) => k.startsWith('fill')).sort((a, b) => localStorage[b].length - localStorage[a].length)[0]; localStorage.setItem(k, localStorage[k].slice(room)); } }, room);
      const keys = ['games.v1', 'look.v1', 'paint.v1', 'game.v1'].map((k) => 'duckventure.' + k), grab = () => Promise.all(keys.map(get)), g0 = await grab(); g0[3] = JSON.parse(g0[3]).id;
      if (room) await reloadBy(() => document.getElementById('newBtn').click()); else { await click('#newBtn'); await page.waitForTimeout(500); }
      s = await state(); const note = await shown('#gamesSay'), g1 = (await grab()).map((v, i) => (i === 3 ? JSON.parse(v).id : v)), changed = keys.filter((k, i) => (g0[i] || '') !== (g1[i] || '')); // '' is the same as absent
      if (JSON.stringify(g0) !== JSON.stringify(g1)) console.log('     raw differences:', keys.map((k, i) => (g0[i] === g1[i] ? '' : `${k}: ${String(g0[i]).slice(0, 80) || "''"} -> ${String(g1[i]).slice(0, 80) || "''"}`)).filter(Boolean).join(' | '));
      ok(`storage full (${room} free): refused with a word, nothing lost`, s.got.join() === 'palms' && !changed.length && /full/.test(note[0]), { got: s.got, n: s.list.length, note });
      await f().evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('fill')) localStorage.removeItem(k); }); await click('#gamesClose');
    }
    await reloadBy(() => document.getElementById('newBtn').click()); s = await state(); ok('with room again, New game works', s.list.length === nGames && !s.got.length);
  }
  ok('no console error', errs.length === 0, errs); await T.ctx.close();
}
console.log(bad ? `\n${bad} FAILED` : '\nall passed'); await browser.close(); process.exit(bad ? 1 : 0);
