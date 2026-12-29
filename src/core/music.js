export const THEMES = {
  water: {
    name: 'Kelp Lullaby', key: 'D major', scale: 'D E F# G A B C#', bpm: 86, bar: 12, beat: 3, vol: 1,
    chords: 'D Bm G A  D F#m G A/D  G D Em A  D Bm G/A D',
    lead: ['A4:2 B4:1 F#5:3 E5:2 D5:1 -:3', 'B4:2 D5:1 F#5:2 E5:1 B4:3 -:3', 'B4:2 D5:1 G5:3 F#5:2 D5:1 B4:3', 'C#5:2 E5:1 A5:5 -:4',
      'A5:2 F#5:1 E5:3 F#5:2 D5:1 -:3', 'C#5:2 E5:1 F#5:2 E5:1 C#5:3 -:3', 'B4:2 D5:1 G5:3 F#5:2 E5:1 D5:3', 'E5:2 C#5:1 D5:6 -:3',
      'B5:5 A5:1 G5:3 D5:3', 'A5:5 G5:1 F#5:3 -:3', 'G5:5 F#5:1 E5:3 B4:3', 'C#5:2 E5:1 G5:3 F#5:2 E5:1 -:3',
      'A4:2 B4:1 F#5:3 E5:2 D5:1 -:3', 'B4:2 D5:1 F#5:2 A5:1 B5:3 -:3', 'B4:2 D5:1 G5:3 F#5:2 C#5:1 E5:3', 'D5:6 -:6'],
    bass: '0:3 -:2 2:1 3:3 2:3', arp: '-:2 1:1 -:2 2:1 -:2 4:1 -:2 2:1', tick: '.....x.....x',
    L: { wave: 'soft', vol: 0.085, att: 0.012, sus: 0.45, tau: 0.22, rel: 0.05, gate: 0.96, lp: 2400 }, B: { vol: 0.085, gate: 0.85, lp: 900 }, A: { wave: 'soft', vol: 0.026, gate: 1.6, lp: 2000 }, T: 0.010, echo: 0.3, echoSteps: 2, wet: 0.5,
  },
  boat: {
    name: 'Barnacle Skip', key: 'C major', scale: 'C D E F G A B', bpm: 126, bar: 16, beat: 4, vol: 1.8,
    chords: 'C F C/G G  C F Dm/G C  Am F C/G G  C F Dm/G C',
    lead: ['G4:3 E5:1 C5:3 G4:1 C5:3 D5:1 E5:4', 'F5:3 E5:1 D5:3 C5:1 A4:4 -:4', 'G4:3 C5:1 E5:3 G5:1 D5:3 B4:1 D5:4', 'B4:3 D5:1 F5:3 D5:1 G5:4 -:4',
      'G4:3 E5:1 C5:3 G4:1 C5:3 D5:1 E5:4', 'A5:3 G5:1 F5:3 D5:1 C5:4 -:4', 'D5:3 F5:1 A5:3 F5:1 G5:3 D5:1 B4:4', 'C5:3 G4:1 C5:4 -:8',
      'A5:4 E5:2 A5:2 G5:3 E5:1 C5:4', 'F5:4 C5:2 F5:2 E5:3 D5:1 C5:4', 'G5:4 E5:2 G5:2 F5:3 D5:1 B4:4', 'D5:3 E5:1 F5:3 G5:1 A5:3 B5:1 G5:4',
      'G4:3 E5:1 C5:3 G4:1 C5:3 D5:1 E5:4', 'A5:3 G5:1 F5:3 D5:1 C5:4 -:4', 'D5:3 F5:1 A5:3 F5:1 G5:3 D5:1 B4:4', 'C5:3 E5:1 G5:3 E5:1 C5:4 -:4'],
    bass: '0:3 -:5 2:3 -:5', arp: '-:4 4:2 -:6 4:2 -:2', tick: '....x..x....x..x',
    L: { wave: 'pulse', vol: 0.066, att: 0.006, sus: 0.4, tau: 0.09, rel: 0.03, gate: 0.8, lp: 2600 }, B: { vol: 0.095, gate: 0.9, lp: 900 }, A: { wave: 'pulse', vol: 0.028, gate: 0.8, lp: 1800 }, T: 0.016, echo: 0.12, echoSteps: 3, wet: 0.25,
  },
  sky: {
    name: 'Open Wings', key: 'C Lydian', scale: 'C D E F# G A B', bpm: 132, bar: 8, beat: 2, vol: 1.3,
    chords: 'C D Em D  C D G G  Am Em C D  Am Em D D',
    lead: ['E5:2 G5:1 B5:5', 'F#5:2 A5:1 D6:5', 'B5:3 A5:1 G5:4', 'A5:2 F#5:2 D5:4', 'E5:2 G5:1 B5:5', 'A5:2 B5:1 D6:5', 'B5:3 A5:1 G5:2 D5:2', 'E5:2 G5:4 -:2',
      'C6:4 B5:2 A5:2', 'B5:4 G5:2 E5:2', 'G5:2 A5:2 G5:2 E5:2', 'F#5:4 A5:2 -:2', 'C6:4 B5:2 A5:2', 'B5:4 G5:2 B5:2', 'A5:2 B5:2 A5:2 F#5:2', 'D5:4 E5:2 D5:2'],
    bass: '0:5 2:1 3:2', arp: '0:1 2:1 3:1 4:1 3:1 4:1 2:1 3:1', tick: '..x...x.',
    L: { wave: 'pulse', vol: 0.06, att: 0.014, sus: 0.6, tau: 0.25, rel: 0.05, gate: 0.97, lp: 2300 }, B: { vol: 0.085, gate: 0.95, lp: 800 }, A: { wave: 'pulse', vol: 0.02, gate: 0.7, lp: 1700 }, T: 0.012, echo: 0.25, echoSteps: 3, wet: 0.45,
  },
  land: {
    name: 'Pebble Walk', key: 'G Mixolydian', scale: 'G A B C D E F', bpm: 104, bar: 8, beat: 2, swing: 0.24, vol: 1.65,
    chords: 'G F G C  G F C/F G  C G F G',
    lead: ['D5:1 -:1 G4:1 B4:1 D5:1 -:1 E5:1 D5:1', 'C5:1 -:1 A4:1 C5:1 F5:2 -:2', 'D5:1 -:1 G4:1 B4:1 D5:1 -:1 G5:1 F5:1', 'E5:1 D5:1 C5:1 E5:1 G4:2 -:2',
      'D5:1 -:1 G4:1 B4:1 D5:1 -:1 E5:1 D5:1', 'C5:1 -:1 A4:1 C5:1 A5:2 -:1 G5:1', 'E5:1 G5:1 E5:1 C5:1 F5:1 C5:1 A4:1 C5:1', 'B4:1 A4:1 G4:2 -:4',
      'E5:2 G5:1 E5:1 C5:2 -:2', 'D5:2 F5:1 D5:1 B4:2 -:2', 'A4:1 C5:1 F5:1 A5:1 G5:1 F5:1 C5:2', 'D5:1 -:1 B4:1 -:1 G4:1 A4:1 B4:1 C5:1'],
    bass: '0:2 2:2 3:2 2:2', arp: '-:3 1:1 -:3 2:1', tick: '..x...x.',
    L: { wave: 'square', vol: 0.056, att: 0.006, sus: 0.35, tau: 0.1, rel: 0.035, gate: 0.78, lp: 2200 }, B: { vol: 0.095, gate: 0.6, lp: 900 }, A: { wave: 'pulse', vol: 0.03, gate: 0.6, lp: 1800 }, T: 0.018, echo: 0.1, echoSteps: 2, wet: 0.2,
  },
  space: {
    name: 'Far Lanterns', key: 'D major', scale: 'D E F# G A B C#', bpm: 66, bar: 8, beat: 2, vol: 0.8,
    chords: 'D G Bm A  D G Em A',
    lead: ['D5:3 A5:5', 'B5:3 D5:5', 'F#5:3 B4:3 -:2', 'E5:6 -:2', 'D5:3 A5:3 F#5:2', 'B5:3 D6:5', 'B5:3 E5:5', 'E5:3 A4:3 -:2'],
    bass: '0:7 -:1', arp: '-:2 2:1 -:2 4:1 -:2',
    L: { wave: 'soft', vol: 0.075, att: 0.04, sus: 0.5, tau: 0.6, rel: 0.2, gate: 0.98, lp: 2000 }, B: { vol: 0.07, gate: 1, lp: 600 }, A: { wave: 'soft', vol: 0.024, gate: 2, lp: 2200 }, T: 0, echo: 0.4, echoSteps: 1.5, wet: 0.9,
  },
  drive: {
    name: 'Crater Dash', key: 'D Mixolydian', scale: 'D E F# G A B C', bpm: 144, bar: 8, beat: 2, vol: 1.4,
    chords: 'D C G D  D C G/C D',
    lead: ['D5:1 -:1 F#5:1 D5:1 A5:2 G5:1 F#5:1', 'E5:1 -:1 G5:1 E5:1 C5:2 -:2', 'D5:1 -:1 G5:1 D5:1 B5:2 A5:1 G5:1', 'A5:3 F#5:1 D5:2 -:2',
      'D5:1 -:1 F#5:1 D5:1 A5:2 G5:1 F#5:1', 'E5:1 -:1 G5:1 E5:1 C6:2 B5:1 G5:1', 'B5:1 A5:1 G5:1 D5:1 E5:1 G5:1 E5:1 C5:1', 'D5:3 A4:1 D5:2 -:2'],
    bass: '0:1 0:1 3:1 0:1 2:1 0:1 3:1 2:1', arp: '-:2 4:1 -:3 4:1 -:1', tick: '..x...xx',
    L: { wave: 'square', vol: 0.054, att: 0.006, sus: 0.45, tau: 0.1, rel: 0.03, gate: 0.85, lp: 2300 }, B: { vol: 0.09, gate: 0.75, lp: 1000 }, A: { wave: 'pulse', vol: 0.026, gate: 0.8, lp: 1800 }, T: 0.016, echo: 0.12, echoSteps: 3, wet: 0.2,
  },
};

const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const midi = (n) => { const m = /^([A-G])(#?)(\d)$/.exec(n); if (!m) throw new Error('music: bad note ' + n); return SEMI[m[1]] + (m[2] ? 1 : 0) + 12 * (+m[3] + 1); };
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const LOW = 41, MID = 57; // lowest root of the bass (F2) and of the second voice (A3)
// chord tones: degree 0, 1, 2 = root, third, fifth; 3, 4, 5 the same an octave up
const degree = (chord, d, low) => { const m = /^([A-G]#?)(m?)$/.exec(chord); let r = midi(m[1] + '2'); while (r < low) r += 12; while (r >= low + 12) r -= 12; return r + [0, m[2] ? 3 : 4, 7][d % 3] + 12 * Math.floor(d / 3); };

// the score as a list of notes in time order: { at, end (steps), v: 'L' | 'B' | 'A' | 'T', m: midi note }; `end` never passes the voice's next note
export function score(th) {
  const chords = th.chords.trim().split(/\s+/), bars = th.lead.length, len = bars * th.bar, out = [];
  if (chords.length !== bars) throw new Error('music: ' + th.name + ' has ' + chords.length + ' chords for ' + bars + ' bars');
  const chordAt = (s) => { const c = chords[Math.floor(s / th.bar)].split('/'); return c[Math.floor((s % th.bar) / th.bar * c.length)]; };
  const lane = (v, bar, text, pitch) => {
    let s = bar * th.bar;
    for (const w of text.split(' ')) { const [n, d] = w.split(':'); if (n !== '-') out.push({ at: s, end: s + +d, v, m: pitch(n, s) }); s += +d; }
    if (s !== (bar + 1) * th.bar) throw new Error(`music: ${th.name}, bar ${bar + 1}, voice ${v}: ${s - bar * th.bar} steps for ${th.bar}`);
  };
  for (let b = 0; b < bars; b++) {
    lane('L', b, th.lead[b], midi); lane('B', b, th.bass, (n, s) => degree(chordAt(s), +n, LOW)); lane('A', b, th.arp, (n, s) => degree(chordAt(s), +n, MID));
    if (th.tick) for (let i = 0; i < th.bar; i++) if (th.tick[i] === 'x') out.push({ at: b * th.bar + i, end: b * th.bar + i + 1, v: 'T', m: 0 });
  }
  out.sort((a, b) => a.at - b.at);
  // gates (a gate over 1 rings on into the rest that follows), cut at the voice's next note, which may be the first of the next loop
  for (const v of 'LBA') { const l = out.filter((n) => n.v === v); l.forEach((n, i) => { n.end = Math.min(n.at + (n.end - n.at) * th[v].gate, i + 1 < l.length ? l[i + 1].at : len + l[0].at); }); }
  return { notes: out, len, chordAt };
}

// which theme belongs to a state: a name, null for silence, undefined for "keep what is playing"
export function themeFor(s) {
  const m = s.mode;
  if (m === 'room') return null;
  if (m === 'drive' || m === 'boat') return m;
  if (m === 'climb') return undefined;                    // the ladder, a second or two
  if (s.medium === 'space') return 'space';
  if (s.medium === 'air') return m === 'walk' ? 'land' : m === 'swim' ? undefined : 'sky'; // (swim in the air: a leap out of the water)
  return 'water';
}

const AHEAD = 0.35;  // notes are placed this far ahead, so a hitch of the page is not heard
const IN = 1, OUT = 1.5, STOP = 0.5; // fades in s: a theme coming in, going out for another, going out for silence
const LEVEL = 0.8;   // the music as a whole
const HOLD = 0.8;    // a new place must last this long: skimming the waves does not flip the music
const HUSH = 0.3;    // the theme under a jingle (-10.5 dB)

// createMusic(ac, { out, wet, noise }): out = dry destination, wet = reverb input, noise = a looping white noise buffer
export function createMusic(ac, { out, wet, noise }) {
  const N = (C, o, ...to) => { const n = new C(ac, o); for (const d of to) n.connect(d); if (n.start) n.start(); return n; };
  const G = (gain, ...to) => N(GainNode, { gain }, ...to);
  // band-limited waves: 24 harmonics of a pulse, and a soft flute-like one
  const pulse = (duty) => { const imag = new Float32Array(25), real = new Float32Array(25); for (let i = 1; i < 25; i++) real[i] = 2 / (i * Math.PI) * Math.sin(i * Math.PI * duty); return new PeriodicWave(ac, { real, imag }); };
  const WAVES = { pulse: pulse(0.25), square: pulse(0.5), soft: new PeriodicWave(ac, { real: [0, 0, 0, 0, 0, 0], imag: [0, 1, 0.18, 0.16, 0.03, 0.05] }) };
  const bus = G(LEVEL, out), send = G(LEVEL, wet); // dry and reverb: `duck` turns them down together

  const makeDeck = () => {
    const fade = G(0, bus), room = G(0, send); fade.connect(room);
    const echoOut = G(0, N(StereoPannerNode, { pan: 0.45 }, fade)), echo = N(DelayNode, { maxDelayTime: 1, delayTime: 0.3 }, echoOut);
    const voice = (pan, ...more) => { const p = N(StereoPannerNode, { pan }, fade, ...more), f = N(BiquadFilterNode, { type: 'lowpass', frequency: 1000, Q: 0.5 }, p), g = G(0, f); return { f, g, o: N(OscillatorNode, { type: 'triangle' }, g) }; };
    const L = voice(-0.12, echo), B = voice(0), A = voice(0.3, echo);
    N(OscillatorNode, { frequency: 5.2 }, G(4, L.o.detune)); // a slight vibrato, 4 cents
    const t = G(0, N(StereoPannerNode, { pan: -0.3 }, fade)); N(AudioBufferSourceNode, { buffer: noise, loop: true }, N(BiquadFilterNode, { type: 'bandpass', frequency: 5200, Q: 0.7 }, t));
    return { fade: fade.gain, room: room.gain, echo, echoOut, V: { L, B, A, T: { g: t } }, id: null, going: false, freeAt: 0, quietAt: 0, ramp: [0, 0, 0, 0] };
  };
  const decks = [makeDeck(), makeDeck()], cache = {}, place = {};
  let cur = null, want = null, since = 0;

  const level = (d, t) => { const [v0, v1, t0, t1] = d.ramp; return t >= t1 ? v1 : t <= t0 ? v0 : v0 + (v1 - v0) * (t - t0) / (t1 - t0); };
  // (from the level it has right now: cancelling a ramp under way would otherwise throw it back to where it began)
  const fadeTo = (d, v, secs) => { const t = ac.currentTime, from = level(d, t); d.fade.cancelScheduledValues(0); d.fade.setValueAtTime(from, t); d.fade.linearRampToValueAtTime(v, t + secs); d.ramp = [from, v, t, t + secs]; };
  // a note: up in `att`, down towards `sus` of its level, and to zero in `rel` before `end`, so nothing ever starts or stops at once
  const env = (p, t, end, vol, att, sus, tau, rel) => {
    end = Math.max(end, t + att + rel + 0.01); const off = end - rel;
    p.setValueAtTime(0, t); p.linearRampToValueAtTime(vol, t + att); p.setTargetAtTime(vol * sus, t + att, tau);
    p.setValueAtTime(vol * (sus + (1 - sus) * Math.exp(-(off - t - att) / tau)), off); p.linearRampToValueAtTime(0, end);
  };

  const begin = (d, id, now) => {
    const th = THEMES[id], c = cache[id] || (cache[id] = { ...score(th), step: 60 / th.bpm / th.beat }), t = now + 0.06;
    d.id = id; d.th = th; d.c = c; d.going = false;
    for (const v of ['L', 'B', 'A']) { const V = d.V[v]; V.g.gain.cancelScheduledValues(0); V.g.gain.setValueAtTime(0, now); V.f.frequency.setValueAtTime(th[v].lp, now); if (th[v].wave) V.o.setPeriodicWave(WAVES[th[v].wave]); }
    d.V.T.g.gain.cancelScheduledValues(0); d.V.T.g.gain.setValueAtTime(0, now);
    d.echo.delayTime.setValueAtTime(Math.min(0.99, th.echoSteps * c.step), now); d.echoOut.gain.setValueAtTime(th.echo, now); d.room.setValueAtTime(th.wet, now);
    // back in a place: go on from the start of the four bars where it was left
    const from = place[id] || 0; d.t0 = t + 0.4 - from * c.step; d.i = c.notes.findIndex((n) => n.at >= from); d.loop = 0;
    fadeTo(d, 1, IN);
  };
  const end = (d, now, secs) => {
    d.going = true; fadeTo(d, 0, secs); d.quietAt = now + secs; d.freeAt = d.quietAt + 0.3;
    const four = 4 * d.th.bar; place[d.id] = Math.floor((((now - d.t0) / d.c.step % d.c.len) + d.c.len) % d.c.len / four) * four;
  };
  const run = (d, now) => {
    const { th, c } = d, until = d.going ? Math.min(now + AHEAD, d.quietAt) : now + AHEAD, sw = th.swing || 0;
    const when = (s, loop) => d.t0 + (loop * c.len + s + (sw && Math.floor(s) % 2 ? sw : 0)) * c.step; // swing: the second half of the beat comes late
    for (;;) {
      const n = c.notes[d.i], t = when(n.at, d.loop); if (t > until) return;
      if (t > now) { // (a note that is already late is left out, the beat goes on)
        const V = d.V[n.v], p = V.g.gain;
        if (n.v === 'T') { env(p, t, t + 0.07, th.T * th.vol, 0.003, 0.05, 0.016, 0.02); }
        else {
          const x = th[n.v], end = when(n.end, d.loop) - 0.004;
          V.o.frequency.setValueAtTime(hz(n.m), t);
          env(p, t, end, x.vol * th.vol, x.att || 0.01, x.sus || 0.5, x.tau || 0.16, x.rel || 0.03);
        }
      }
      if (++d.i >= c.notes.length) { d.i = 0; d.loop++; }
    }
  };

  // called ten times a second; `on` false = fade out and stay silent
  const update = (state, on) => {
    const now = ac.currentTime; let id = on ? themeFor(state) : null;
    if (id === undefined) id = cur ? cur.id : want || (state.medium === 'air' ? 'sky' : 'water');
    if (id !== want) { want = id; since = now; }
    const playing = cur ? cur.id : null;
    if (want !== playing) {
      if (want === null) { end(cur, now, STOP); cur = null; }
      else if (!cur || now - since >= HOLD) {
        const free = decks.find((d) => d !== cur && now >= d.freeAt);
        if (free) { if (cur) end(cur, now, OUT); begin(free, want, now); cur = free; }
      }
    }
    for (const d of decks) if (d.id) { run(d, now); if (d.going && now >= d.quietAt) { d.id = null; for (const v of 'LBAT') { d.V[v].g.gain.cancelScheduledValues(0); d.V[v].g.gain.setValueAtTime(0, now); } } }
  };
  // an effect that matters (a ring, a pickup): the music steps back 4.4 dB at once and returns after `secs`
  // (while a jingle sings the music is already further down: a ring then leaves it there)
  const duck = (secs) => { const t = ac.currentTime; if (t < jingleEnd) return; for (const { gain } of [bus, send]) { gain.cancelScheduledValues(t); gain.setTargetAtTime(0.6 * LEVEL, t, 0.02); gain.setTargetAtTime(LEVEL, t + secs, 0.2); } };
  // the jingle of leaving the Earth (LEAVE_EARTH, below): one at a time, a call while one sings is ignored and returns 0;
  // otherwise it returns the seconds until its melody ends. The theme steps back HUSH while it sings, then comes back.
  let jingleEnd = 0;
  const jingle = (id = 'a') => {
    const now = ac.currentTime; if (now < jingleEnd || !LEAVE_EARTH[id]) return 0;
    const j = playJingle(ac, { out, wet }, id, now + 0.03); jingleEnd = j.sung;
    for (const { gain } of [bus, send]) { gain.cancelScheduledValues(now); gain.setTargetAtTime(HUSH * LEVEL, now, 0.08); gain.setTargetAtTime(LEVEL, j.sung, 0.5); }
    return j.sung - now;
  };
  return { update, duck, jingle, get jingling() { return ac.currentTime < jingleEnd; }, get id() { return cur ? cur.id : null; }, get name() { return cur ? cur.th.name : null; } };
}
