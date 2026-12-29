import { chromium } from 'playwright';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { join, dirname, resolve } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { LEAVE_EARTH } from '../src/core/music.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), SR = 48000;
const outDir = resolve(process.argv[2] || join(root, 'music/leave_earth/raw')), tmp = process.env.TEST_TMP || join(outDir, '.build');
mkdirSync(outDir, { recursive: true }); mkdirSync(tmp, { recursive: true });
const bundle = join(tmp, 'music_bundle.js');
await build({ entryPoints: [join(root, 'src/core/music.js')], bundle: true, format: 'iife', globalName: 'DuckMusic', outfile: bundle, logLevel: 'error' });

const wav32 = (chs) => { // stereo float WAV (format 3)
  const n = chs[0].length, o = Buffer.alloc(44 + n * 8);
  o.write('RIFF', 0); o.writeUInt32LE(36 + n * 8, 4); o.write('WAVEfmt ', 8); o.writeUInt32LE(16, 16); o.writeUInt16LE(3, 20); o.writeUInt16LE(2, 22);
  o.writeUInt32LE(SR, 24); o.writeUInt32LE(SR * 8, 28); o.writeUInt16LE(8, 32); o.writeUInt16LE(32, 34); o.write('data', 36); o.writeUInt32LE(n * 8, 40);
  for (let i = 0; i < n; i++) { o.writeFloatLE(chs[0][i], 44 + i * 8); o.writeFloatLE(chs[1][i], 48 + i * 8); }
  return o;
};
const floats = (r) => r.map((x) => { const u = new Uint8Array(Buffer.from(x, 'base64')); return new Float32Array(u.buffer); });
const peak = (b) => { let m = 0; for (const d of b) for (const v of d) m = Math.max(m, Math.abs(v)); return m; };
const jump = (b) => { let m = 0; for (const d of b) for (let i = 1; i < d.length; i++) m = Math.max(m, Math.abs(d[i] - d[i - 1])); return m; };

const browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-audio-output'] }), errs = [];
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.text()); });
  await page.setContent('<!doctype html><body></body>'); await page.addScriptTag({ path: bundle });
  await page.evaluate(() => {
    // the game's reverb (src/core/audio.js: 5 s of noise that fades out and gets darker) and a plain dry out
    const graph = (ac) => {
      const sr = ac.sampleRate, n = 5 * sr, ir = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: sr });
      let s = 0x5EA5011D; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 0) / 4294967296; };
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0, b = 0; i < n; i++) { const t = i / sr; b += (rnd() * 2 - 1 - b) * (0.04 + 0.5 * Math.exp(-t * 2)); d[i] = b * (1 - Math.exp(-t * 30)) * Math.exp(-t * 1.5) * (1 - i / n); } }
      const out = new GainNode(ac, { gain: 1 }); out.connect(ac.destination);
      const wet = new ConvolverNode(ac, { buffer: ir }); wet.connect(out);
      const noise = new AudioBuffer({ length: 5 * sr, sampleRate: sr }), d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
      return { out, wet, noise };
    };
    const pack = (b) => [0, 1].map((c) => { const d = b.getChannelData(c), u = new Uint8Array(d.buffer, d.byteOffset, d.byteLength); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(t); });
    window.solo = async (id) => {
      const probe = new OfflineAudioContext(2, SR_ * 1, SR_), j0 = DuckMusic.playJingle(probe, graph(probe), id, 0.05), secs = Math.ceil((j0.end + 0.5) * 10) / 10;
      const ac = new OfflineAudioContext(2, Math.round(SR_ * secs), SR_), j = DuckMusic.playJingle(ac, graph(ac), id, 0.05);
      return { j, secs, data: pack(await ac.startRendering()) };
    };
    // a theme alone, or the sky theme with the jingle called at 4 s and again at 5 s
    window.inGame = async (theme, id, secs) => {
      const ac = new OfflineAudioContext(2, SR_ * secs, SR_), g = graph(ac), m = DuckMusic.createMusic(ac, g);
      const state = theme === 'space' ? { medium: 'space', mode: 'jet' } : { medium: 'air', mode: 'fly' }, calls = [];
      m.update(state, true);
      for (let i = 1; i < secs * 10; i++) ac.suspend(i / 10).then(() => { if (id && i === 40) calls.push(['4 s', m.jingle(id)]); if (id && i === 50) calls.push(['5 s', m.jingle(id), m.jingling]); m.update(state, true); ac.resume(); });
      return { calls, data: pack(await ac.startRendering()) };
    };
  });
  await page.evaluate((sr) => { window.SR_ = sr; }, SR);

  for (const t of ['sky', 'space']) { const r = await page.evaluate((t) => inGame(t, null, 24), t); writeFileSync(join(outDir, `theme_${t}.wav`), wav32(floats(r.data))); }
  console.log('id  length  melody ends  peak dBFS  biggest step | in game: jingle() at 4 s, second call at 5 s');
  for (const id of Object.keys(LEAVE_EARTH)) {
    const r = await page.evaluate((id) => solo(id), id), b = floats(r.data); writeFileSync(join(outDir, `jingle_${id}.wav`), wav32(b));
    const g = await page.evaluate((id) => inGame('sky', id, 16), id); writeFileSync(join(outDir, `game_${id}.wav`), wav32(floats(g.data)));
    console.log(`${id}  ${r.secs.toFixed(1).padStart(5)} s  ${(r.j.sung - r.j.at).toFixed(2).padStart(6)} s  ${(20 * Math.log10(peak(b))).toFixed(1).padStart(8)}  ${jump(b).toFixed(4).padStart(8)}  | ${JSON.stringify(g.calls)}`);
  }
} finally { await browser.close(); }
console.log(errs.length ? '\nERRORS\n- ' + [...new Set(errs)].join('\n- ') : '\nno console or page error'); process.exit(errs.length ? 1 : 0);
