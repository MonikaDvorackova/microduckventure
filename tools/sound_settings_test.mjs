// The two sound settings (Music, Background sounds) in a running game, without making a sound (--mute-audio).
// The level is read with an AnalyserNode on the game's last node before the speakers: mean power over 4 s, in dB.
//   node tools/sound_settings_test.mjs [file]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [file = 'dist/next.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-audio-output', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&start=sea');
await page.waitForFunction(() => window.DV && DV.P && document.body.classList.contains('g'), null, { timeout: 90000 });
await page.mouse.click(640, 400); await page.keyboard.press('ArrowUp'); // a gesture: the sound starts
await page.waitForFunction(() => DV.audio.master, null, { timeout: 20000 });
await page.evaluate(() => {
  const m = DV.audio.master, c = m.context, an = c.createAnalyser(); an.fftSize = 2048; m.connect(an);
  const buf = new Float32Array(an.fftSize);
  window.__level = (secs) => new Promise((res) => {
    let sum = 0, n = 0; const t0 = performance.now();
    const id = setInterval(() => { an.getFloatTimeDomainData(buf); for (let i = 0; i < buf.length; i++) { sum += buf[i] * buf[i]; n++; } if (performance.now() - t0 > secs * 1000) { clearInterval(id); res(+(10 * Math.log10(sum / n + 1e-12)).toFixed(1)); } }, 40);
  });
});
const state = () => page.evaluate(() => ({ music: DV.audio.musicOn, bed: DV.audio.ambienceOn, theme: DV.audio.theme ? DV.audio.theme() : null, ctx: DV.audio.master.context.state, ls: [localStorage.getItem('duckventure.music'), localStorage.getItem('duckventure.bed')], btn: ['musOn', 'musOff', 'bedOn', 'bedOff'].filter((i) => document.getElementById(i).className === 'on') }));
// the player's own path: Escape opens the menu, Options, the switch, Close, then the big button resumes
const set = async (id) => { await page.keyboard.press('Escape'); await page.click('#optBtn'); await page.click('#' + id); await page.click('#optClose'); await page.click('#go'); await page.waitForTimeout(3500); };
const R = {};
await page.waitForTimeout(5000);
R.bothOn = { ...(await state()), dB: await page.evaluate(() => __level(4)) };
await set('musOff'); R.musicOff = { ...(await state()), dB: await page.evaluate(() => __level(4)) };
await set('bedOff'); R.bothOff = { ...(await state()), dB: await page.evaluate(() => __level(4)) };
await set('musOn'); R.bedOffOnly = { ...(await state()), dB: await page.evaluate(() => __level(4)) };
// a step with both beds off: the effects still sound
await page.keyboard.down('Shift'); await page.keyboard.down('ArrowUp');
R.bedOffMoving = { ...(await state()), dB: await page.evaluate(() => __level(3)) };
await page.keyboard.up('Shift'); await page.keyboard.up('ArrowUp');
// kept after a reload
await set('musOff');
await page.reload(); await page.waitForFunction(() => window.DV && DV.P && document.body.classList.contains('g'), null, { timeout: 90000 });
R.reload = await page.evaluate(() => ({ music: DV.audio.musicOn, bed: DV.audio.ambienceOn, btn: ['musOn', 'musOff', 'bedOn', 'bedOff'].filter((i) => document.getElementById(i).className === 'on') }));
console.log(JSON.stringify({ ...R, errs }));
await browser.close();
