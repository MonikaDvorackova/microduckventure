// Checks the scores of src/core/music.js as data (no browser, no sound): bars that add up, notes in key, chord tones on the beats, leaps, the seam.
//   node tools/music_check.mjs
import { THEMES, score, midi, themeFor } from '../src/core/music.js';
const NAME = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], nm = (m) => NAME[m % 12] + (Math.floor(m / 12) - 1);
let bad = 0;
for (const [id, th] of Object.entries(THEMES)) {
  const c = score(th), step = 60 / th.bpm / th.beat, scale = new Set(th.scale.split(' ').map((n) => midi(n + '4') % 12));
  const by = (v) => c.notes.filter((n) => n.v === v), L = by('L');
  const off = c.notes.filter((n) => n.v !== 'T' && !scale.has(n.m % 12));
  const tones = (s) => { const [, r, q] = /^([A-G]#?)(m?)$/.exec(c.chordAt(s)), b = midi(r + '4'); return [b, b + (q ? 3 : 4), b + 7].map((x) => x % 12); };
  const beats = L.filter((n) => n.at % th.beat === 0), inChord = beats.filter((n) => tones(n.at).includes(n.m % 12));
  // long lead notes a semitone or a tritone away from the bass note under them
  const rub = L.filter((n) => n.end - n.at >= th.beat * 0.7).map((n) => ({ n, b: by('B').filter((b) => b.at < n.end && b.end > n.at) })).filter(({ n, b }) => b.some((x) => [1, 6].includes(((n.m - x.m) % 12 + 12) % 12)));
  const leaps = L.slice(1).map((n, i) => n.m - L[i].m), big = leaps.filter((x) => Math.abs(x) > 12 || [6, 10, 11].includes(Math.abs(x)));
  const overlap = ['L', 'B', 'A'].some((v) => by(v).some((n, i, l) => l[i + 1] && n.end > l[i + 1].at + 1e-9));
  if (off.length || overlap) bad++;
  console.log(`${id}: ${th.name}, ${th.key}, ${th.bpm} bpm, ${th.lead.length} bars, loop ${(c.len * step).toFixed(2)} s; notes ${['L', 'B', 'A', 'T'].map((v) => v + by(v).length).join(' ')}; lead ${nm(Math.min(...L.map((n) => n.m)))}..${nm(Math.max(...L.map((n) => n.m)))}, bass ${nm(Math.min(...by('B').map((n) => n.m)))}..${nm(Math.max(...by('B').map((n) => n.m)))}`);
  console.log(`   out of key ${off.length}; chord tones on beats ${inChord.length}/${beats.length}; long notes rubbing on the bass: ${rub.map(({ n }) => nm(n.m) + ' bar ' + (1 + Math.floor(n.at / th.bar))).join(', ') || 'none'}`);
  console.log(`   leaps of 6, 10, 11 or over 12 semitones: ${big.join(' ') || 'none'}; over the seam ${nm(L.at(-1).m)} -> ${nm(L[0].m)}, silence before it ${((c.len - L.at(-1).end) * step).toFixed(2)} s; overlaps ${overlap}`);
}
const S = (medium, mode) => String(themeFor({ medium, mode }));
console.log('states: ' + [['water', 'walk'], ['water', 'swim'], ['water', 'boat'], ['air', 'boat'], ['air', 'climb'], ['air', 'swim'], ['air', 'walk'], ['air', 'fly'], ['air', 'jet'], ['space', 'jet'], ['space', 'walk'], ['space', 'drive'], ['air', 'room']].map(([a, b]) => `${a}/${b}=${S(a, b)}`).join('  '));
console.log(bad ? 'FAIL' : 'PASS'); process.exit(bad ? 1 : 0);
