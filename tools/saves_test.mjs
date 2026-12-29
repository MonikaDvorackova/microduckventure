import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const url = process.argv[2] || 'http://127.0.0.1:8797/saves_helper.html', pics = process.argv[3] || '';
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
let bad = 0;
const ok = (name, v, more = '') => { if (!v) bad++; console.log(`${v ? 'ok  ' : 'FAIL'} ${name}${more !== '' ? '  ' + JSON.stringify(more) : ''}`); };
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }), errs = [];
async function tab() {
  const page = await ctx.newPage();
  page.on('console', (m) => { if ((m.type() === 'error' && !/status of 404/.test(m.text())) || /no random duck|look not applied|no picture/.test(m.text())) errs.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
  const ready = async () => { await page.waitForFunction(() => window.DV && !window.__old && /\b[mg]\b/.test(document.body.className), null, { timeout: 60000 }); await page.waitForTimeout(400); };
  const by = async (fn, arg) => { await page.evaluate(() => { window.__old = 1; }); await page.evaluate(fn, arg).catch(() => {}); await ready(); };
  const S = () => page.evaluate(() => ({ cls: document.body.className, got: Object.keys(DV.save.got), rings: DV.rings.total, now: DV.saves.current(), list: DV.saves.list(), look: localStorage['duckventure.look.v1'] || '', say: document.getElementById('slotsSay').textContent, cards: [...document.querySelectorAll('#slots .game')].map((e) => e.innerText.replace(/\s+/g, ' ')), panel: document.getElementById('games').classList.contains('on') ? document.getElementById('gamesSay').textContent : '' }));
  await page.goto(url); await ready();
  return { page, ready, by, S };
}
const shoot = async (page, name) => { if (pics) await page.screenshot({ path: path.join(pics, name + '.png') }); };
const T = await tab(), { page, by, S } = T;
let s = await S(); ok('a first visit: no card, no Save', !s.now && !s.cards.length && !(await page.isVisible('#saveBtn')));
await shoot(page, 'first_visit');
await page.click('#go'); await page.waitForTimeout(700);
await page.evaluate(() => { DV.give('palms'); DV.rings.total = 12; DV.save.rings = 12; DV.save.trails = 2; });
ok('a find: the quiet "Saved"', await page.evaluate(() => document.getElementById('savedTick').classList.contains('on')));
await page.waitForTimeout(500); await shoot(page, 'tick');
await page.evaluate(() => DV.player.place(40, -60, -15)); await page.waitForTimeout(2500);
const cost = await page.evaluate(() => { const t = performance.now(); DV.snap(); return +(performance.now() - t).toFixed(1); });
await page.click('#menuBtn'); await page.waitForTimeout(700); s = await S();
ok('the menu in play shows the game, marked, with its picture', s.cards.length === 1 && /THIS GAME 1 of \d found 12 rings · 2 feathers last played today \d\d:\d\d/i.test(s.cards[0]) && !!s.now.pic, s.cards);
console.log('     the picture takes', cost, 'ms and', s.now.pic && s.now.pic.length, 'characters');
await page.evaluate(() => localStorage.setItem('duckventure.save.v1', '{}'));
await page.click('#saveBtn'); s = await S();
ok('Save writes and says so', /^Saved today \d\d:\d\d$/.test(s.say) && (await page.evaluate(() => JSON.parse(localStorage['duckventure.save.v1']).rings)) === 12, s.say);
await page.waitForTimeout(400); await shoot(page, 'saved_1');
// a look of its own, then a new game
await by(() => { const l = JSON.parse(localStorage['duckventure.look.v1'] || 'null') || { v: 1, colors: {}, accessories: [], paintRev: 0 }; l.coat = { kind: 'plush', length: .5, fluff: .5, color: '#b36bff', pattern: 'spots', color2: '#ffffff' }; l.mine = true; localStorage['duckventure.look.v1'] = JSON.stringify(l); location.reload(); });
await page.click('#go'); await page.waitForTimeout(600); await page.evaluate(() => DV.ui(true)); await page.waitForTimeout(300);
const one = await S();
await by(() => document.getElementById('newBtn').click()); s = await S();
ok('New game: a second slot, the first is kept', s.list.length === 1 && s.list[0].id === one.now.id && s.list[0].rings === 12 && s.got.length === 0 && s.list[0].pic === one.now.pic, s.list.map((g) => [g.id, g.rings]));
await page.waitForTimeout(500); await page.evaluate(() => { DV.ui(true); }); await page.waitForTimeout(700); ok('a game just started shows as this game', /THIS GAME Nothing found yet/i.test((await S()).cards[0])); await page.click('#saveBtn'); await page.waitForTimeout(700); s = await S();
ok('a game saved by hand has its slot, even when nothing has happened in it', s.now && s.cards.length === 2 && /THIS GAME Nothing found yet/i.test(s.cards[0]), s.cards);
ok('every slot has its picture, under 6 kB', [s.now, ...s.list].every((g) => g.pic && g.pic.length < 6000), [s.now, ...s.list].map((g) => g.pic && g.pic.length));
const second = s.now.id, look2 = s.look;
await shoot(page, 'two');
await by(() => [...document.querySelectorAll('#slots .game:not(.now) button')].find((b) => b.textContent === 'Continue').click()); s = await S();
ok('Continue: its parts, rings and duck are back, the other one waits', s.now.id === one.now.id && s.got.join() === 'palms' && s.rings === 12 && /b36bff/.test(s.look) && s.list.length === 1 && s.list[0].id === second && /\bg\b/.test(s.cls));
// bytes: what a slot takes
const bytes = await page.evaluate(() => { const g = JSON.parse(localStorage['duckventure.games.v1']); return g.map((x) => ({ all: JSON.stringify(x).length, pic: (x.pic || '').length, paint: x.data['duckventure.paint.v1'].length })); });
console.log('     a slot takes', JSON.stringify(bytes));
// the room: the picture follows the look
const p0 = s.now.pic; await page.evaluate(() => DV.enterRoom()); await page.waitForTimeout(2500); await page.evaluate(() => DV.exitRoom()); await page.waitForTimeout(900);
s = await S(); ok('back from the room: a new picture', s.now.pic && s.now.pic !== p0); await shoot(page, 'after_room');
// other places
const seen = [one.now.pic, s.now.pic];
for (const st of ['swim', 'boat', 'sky', 'space', 'giant']) { await page.evaluate((st) => DV.start(st), st); await page.waitForTimeout(1500); await page.evaluate(() => DV.ui(true)); seen.push((await S()).now.pic); await page.evaluate(() => DV.ui(false)); }
ok('a picture in every world', seen.every(Boolean), seen.map((x) => x && x.length));
if (pics) { const q = await ctx.newPage(); await q.setViewportSize({ width: 1400, height: 210 }); await q.setContent('<body style="margin:4px;background:#234">' + seen.map((x) => `<img src="${x}" width="192" style="margin:2px">`).join('')); await shoot(q, 'pictures'); await q.close(); }
// this game from before the pictures: one is taken on the first screen; ?duck=plain still makes a plain duck
await by(() => { addEventListener('pagehide', () => localStorage.removeItem('duckventure.pic.v1')); location.reload(); });
const without = (await S()).now.pic; await page.waitForTimeout(2200); s = await S(); ok('a game without a picture gets one on the first screen', !without && !!s.now.pic && (await page.evaluate(() => !!document.querySelector('#slots .now img'))));
const V = await tab(); await V.page.goto(url + '?duck=plain'); await V.ready(); await V.by(() => document.getElementById('newBtn').click()); const pl = await V.S(); ok('?duck=plain: a new game, no random duck', pl.got.length === 0 && /b36bff/.test(pl.look), pl.look.slice(0, 120));
await V.page.evaluate(() => DV.ui(true)); await V.by(() => [...document.querySelectorAll('#slots .game:not(.now) button')].find((b) => b.textContent === 'Continue').click()); await V.page.close(); await by(() => location.reload());
// two tabs: this one changes game behind the other's back
const U = await tab(); await U.by(() => document.getElementById('newBtn').click()); await U.page.evaluate(() => DV.give('wings'));
await page.evaluate(() => DV.ui(true)); await page.click('#saveBtn'); s = await S();
ok('two tabs: the one left behind says it does not save', /another tab/.test(s.say) && /another tab/i.test(s.cards[0]), [s.say, s.cards[0]]);
await page.waitForTimeout(300); const got = await U.S(); ok('and does not write over the other', !got.got.includes('palms') && got.now.got.wings && !got.now.got.palms);
await U.page.close(); await by(() => location.reload());
// a game from before the pictures, then a full list
await page.evaluate(() => { const g = JSON.parse(localStorage['duckventure.games.v1']), l = []; for (let i = 0; i < DV.saves.MAX; i++) { const o = structuredClone(g[i % g.length]); o.id = 'old' + i; o.played = new Date(Date.now() - i * 5e6).toISOString(); if (i % 3 === 1) delete o.pic; l.push(o); } localStorage['duckventure.games.v1'] = JSON.stringify(l); DV.give('palms'); DV.save.rings = 3; DV.ui(false); DV.ui(true); });
s = await S(); const kb = await page.evaluate(() => Math.round(localStorage['duckventure.games.v1'].length / 1000));
ok('full list: all shown', s.cards.length === s.list.length + 1, [s.list.length, kb + ' kB']);
ok('no picture: the coat colours', (await page.evaluate(() => document.querySelectorAll('#slots .game > i').length)) > 0);
for (const [w, h, n] of [[1280, 720, 'desk'], [390, 844, 'tall'], [740, 360, 'wide']]) {
  await page.setViewportSize({ width: w, height: h }); await page.evaluate((t) => document.body.classList.toggle('t', t), w < 1000); await page.waitForTimeout(700); await shoot(page, n);
  const r = await page.evaluate(() => { const box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); }, sl = document.getElementById('slots'); return { slots: box(sl), scrolls: sl.scrollHeight > sl.clientHeight, wide: sl.scrollWidth <= sl.clientWidth, h1: box(document.querySelector('h1')), ver: box(document.getElementById('ver')), go: box(document.getElementById('go')) }; });
  ok(`${n}: inside the screen, the list scrolls, nothing under the build line`, r.scrolls && r.wide && r.h1[1] >= 0 && r.slots[3] <= r.ver[1] && r.slots[0] >= 0 && r.slots[2] <= w, r);
}
await page.click('#newBtn'); await page.waitForTimeout(300); s = await S(); ok('one more: which one to replace', /Which one/.test(s.panel), s.panel); await shoot(page, 'replace_wide');
await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(500); await shoot(page, 'replace_tall');
await by(() => { const b = document.querySelector('#gamesList .game:last-child button'); b.click(); b.click(); }); s = await S();
ok('it is replaced, the game in play is kept', s.list.length === 60 && !s.list.some((g) => g.id === 'old59') && s.list.some((g) => g.rings === 3) && !s.got.length);
await page.evaluate(() => DV.ui(true)); await page.waitForTimeout(500); await page.click('#slots .game:not(.now) .del'); await page.waitForTimeout(200); const n0 = (await S()).list.length; await shoot(page, 'delete_tall'); const tk = await page.evaluate(() => { const r = (e) => e.getBoundingClientRect(), t = r(document.getElementById('savedTick')); const hit = ['menuBtn', 'snd', 'shot', 'nest', 'sizeBtn', 'look', 'jump', 'boost', 'spd', 'verHud', 'goal', 'gems', 'ride'].map((id) => document.getElementById(id)).filter((e) => e && e.offsetParent && getComputedStyle(e).display !== 'none').filter((e) => { const q = r(e); return q.width && q.left < t.right && q.right > t.left && q.top < t.bottom && q.bottom > t.top; }).map((e) => e.id); return { at: [t.left, t.top, t.right, t.bottom].map(Math.round), inside: t.left >= 0 && t.right <= innerWidth && t.top >= 0 && t.bottom <= innerHeight, hit }; }); ok('on a phone the quiet "Saved" covers no button and stays on screen', tk.inside && !tk.hit.length, tk);
await page.click('#slots .game:not(.now) .del'); ok('delete asks once, then deletes', n0 === 60 && (await S()).list.length === 59);
// not a byte left: a word, and a way out
await page.evaluate(() => { DV.give('palms'); let i = 0, n = 1 << 22; while (n >= 1) { try { localStorage.setItem('fill' + i, 'x'.repeat(n)); i++; } catch { n >>= 1; } } DV.ui(true); document.getElementById('newBtn').click(); });
await page.waitForTimeout(300); s = await S(); ok('storage full: says so and offers a game to replace', /full/.test(s.panel) && (await page.evaluate(() => document.querySelector('#gamesList button').textContent)) === 'Replace', s.panel);
await by(() => { const b = document.querySelector('#gamesList .game:last-child button'); b.click(); b.click(); }); s = await S();
ok('and replacing works', /\bg\b/.test(s.cls) && !s.got.length && s.list.length === 59 && s.list.some((g) => g.got.palms), [s.cls, s.list.length, s.panel]);
ok('no console error', !errs.length, errs);
console.log(bad ? `\n${bad} FAILED` : '\nall passed'); await browser.close(); process.exit(bad ? 1 : 0);
