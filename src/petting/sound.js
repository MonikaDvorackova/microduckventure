// The room's sound, all synthesised live (no sample files). Same roles as the cat's two loops (NOTES.md, point 9):
// a brushing sound whose level and pitch follow the stroke, and a purr whose level follows the pressure and the
// breath. Plus a happy peep, a two-note quack for the dance, and a pop for the controls.
// The graph is built once on any BaseAudioContext, so it can also be rendered offline and measured (tools/test_sound).
const REF = 0.15;                         // metres per "body width" (as in pet.js)
const COAT_LIMIT = 0.154;                 // the cat's ceiling for the brushing loop

export function buildVoices(ac, dest) {
  const sr = ac.sampleRate;
  const noiseBuf = ac.createBuffer(1, Math.floor(sr * 2.3), sr);
  { const d = noiseBuf.getChannelData(0); let s = 0x2F6E2B1; for (let i = 0; i < d.length; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; d[i] = ((s >>> 0) / 4294967296) * 2 - 1; } }
  const loop = (rate = 1) => { const n = ac.createBufferSource(); n.buffer = noiseBuf; n.loop = true; n.playbackRate.value = rate; n.start(); return n; };
  const gain = (v, to) => { const g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const biquad = (type, f, q, to) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (to) b.connect(to); return b; };
  const master = gain(1, dest);

  // ---- brushing: noise through a band that opens with speed
  const brushGain = gain(0, master), brushHi = biquad('lowpass', 4400, 0.5, brushGain), brushBand = biquad('bandpass', 2200, 0.8, brushHi);
  const brushSrc = loop(0.89); brushSrc.connect(brushBand);
  // a softer, lower layer: the pile itself moving
  const pileGain = gain(0, master), pile = biquad('bandpass', 620, 0.6, pileGain); loop(0.7).connect(pile);

  // ---- purr: a 26 Hz pulse on low noise and a low tone, breathing
  const purrGain = gain(0, master);
  const body1 = biquad('bandpass', 128, 2.2, purrGain), body2 = biquad('bandpass', 262, 2.6, purrGain);
  // a phone's speaker gives almost nothing under 300 Hz: the purr's rattle also lives around 560 and 900 Hz
  const body3 = biquad('bandpass', 560, 2.0, gain(0.8, purrGain)), body4 = biquad('bandpass', 900, 2.4, gain(0.4, purrGain));
  const am = gain(0); am.connect(body1); am.connect(body2); am.connect(body3); am.connect(body4);
  const lfo = ac.createOscillator(); lfo.type = 'sawtooth'; lfo.frequency.value = 26; lfo.start();
  const lfoDepth = gain(0.5, am.gain); lfo.connect(lfoDepth);
  const offset = ac.createConstantSource(); offset.offset.value = 0.5; offset.connect(am.gain); offset.start();
  const rumble = biquad('lowpass', 1100, 0.6, am); loop(0.5).connect(rumble);
  const hum = ac.createOscillator(); hum.type = 'triangle'; hum.frequency.value = 54; hum.start(); hum.connect(gain(0.35, am));

  function tone(type, f0, f1, t0, dur, level, to = master) {
    const o = ac.createOscillator(), g = gain(0, to); o.type = type;
    o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(level, t0 + Math.min(0.012, dur * 0.3)); g.gain.setTargetAtTime(0, t0 + dur * 0.55, dur * 0.18);
    o.connect(g); o.start(t0); o.stop(t0 + dur + 0.25); return o;
  }
  return {
    master,
    /** Per frame. slip: stroke speed in body widths per second; pressure 0..1; soft: 1 on the coat, 0 on plastic. */
    brush(slip, pressure, soft) {
      const t = ac.currentTime;
      if (!(slip > 0.022) || pressure < 0.025) { brushGain.gain.setTargetAtTime(0, t, 0.014); pileGain.gain.setTargetAtTime(0, t, 0.03); return; }
      const speed = Math.sqrt(1 - Math.exp(-2.8 * (slip - 0.022)));
      const level = COAT_LIMIT * Math.min(1, pressure) * speed;
      brushGain.gain.setTargetAtTime(level * (0.45 + 0.55 * soft), t, 0.03); brushGain.gain.setTargetAtTime(0, t + 0.115, 0.026);
      pileGain.gain.setTargetAtTime(level * 0.9 * soft, t, 0.04); pileGain.gain.setTargetAtTime(0, t + 0.13, 0.04);
      brushSrc.playbackRate.setTargetAtTime(0.89 + 0.15 * speed, t, 0.068);
      brushBand.frequency.setTargetAtTime((soft > 0.5 ? 1700 : 3600) + 1100 * speed, t, 0.05);
    },
    /** Per frame. pressure 0..1, joy 0..1, airflow -1..1 (the breath). */
    purr(pressure, joy, airflow, immediate = false) {
      const breath = 0.91 + 0.1 * Math.abs(airflow) + 0.034 * airflow;
      const target = (0.043 + 0.49 * pressure) * breath * (0.12 + 0.88 * joy) * 0.55;
      purrGain.gain.setTargetAtTime(target, ac.currentTime, immediate ? 0.022 : 0.15);
      lfo.frequency.setTargetAtTime(25 + 3 * airflow + 2 * joy, ac.currentTime, 0.2);
    },
    silence() { const t = ac.currentTime; for (const g of [brushGain, pileGain, purrGain]) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.03); } },
    /** A short happy peep; joy lifts its pitch. */
    chirp(joy = 0.7, at = ac.currentTime) { const f = 1250 + 500 * joy; tone('sine', f, f * 1.55, at, 0.085, 0.09); tone('sine', f * 2, f * 3.1, at, 0.07, 0.02); },
    pop(at = ac.currentTime) { tone('sine', 520, 790, at, 0.07, 0.07); },
    /** Two quacks: a rasped sawtooth through three formants, each note falling. pitch scales everything. */
    quack(pitch = 1, at = ac.currentTime, notes = 2) {
      const bus = gain(0.5, master);
      const f1 = biquad('bandpass', 950 * pitch, 3.2, bus), f2 = biquad('bandpass', 1750 * pitch, 5, bus), f3 = biquad('bandpass', 2750 * pitch, 6, gain(0.6, bus));
      const pre = gain(1); pre.connect(f1); pre.connect(f2); pre.connect(f3);
      for (const [dt, dur, lvl, f] of [[0, 0.15, 0.9, 330], [0.19, 0.21, 1.0, 300]].slice(0, notes)) {
        const t0 = at + dt, o = ac.createOscillator(), env = gain(0, pre), rasp = ac.createOscillator(), raspG = gain(0.42, env.gain);
        o.type = 'sawtooth'; o.frequency.setValueAtTime(f * pitch * 1.08, t0); o.frequency.linearRampToValueAtTime(f * pitch * 1.16, t0 + dur * 0.25); o.frequency.exponentialRampToValueAtTime(f * pitch * 0.72, t0 + dur);
        rasp.type = 'square'; rasp.frequency.value = 64 * pitch; rasp.connect(raspG);
        env.gain.setValueAtTime(0, t0); env.gain.linearRampToValueAtTime(lvl, t0 + 0.014); env.gain.setValueAtTime(lvl, t0 + dur * 0.6); env.gain.linearRampToValueAtTime(0, t0 + dur);
        raspG.gain.setValueAtTime(0, t0); raspG.gain.linearRampToValueAtTime(0.42 * lvl, t0 + 0.014); raspG.gain.linearRampToValueAtTime(0, t0 + dur);
        o.connect(env); o.start(t0); o.stop(t0 + dur + 0.05); rasp.start(t0); rasp.stop(t0 + dur + 0.05);
        const n = ac.createBufferSource(); n.buffer = noiseBuf; const ng = gain(0, pre); ng.gain.setValueAtTime(0, t0); ng.gain.linearRampToValueAtTime(0.16 * lvl, t0 + 0.01); ng.gain.linearRampToValueAtTime(0, t0 + dur); n.connect(ng); n.start(t0, 0.3); n.stop(t0 + dur + 0.05);
      }
    },
  };
}

/** The room's sound, driven each frame from the contacts and the duck's mind. */
export class RoomSound {
  /** audio: null, or { context(): AudioContext | null, out: AudioNode } from the game. */
  constructor(audio) { this.audio = audio; this.v = null; this.on = false; this.own = null; this.slip = 0; }
  _voices() {
    if (this.v) return this.v;
    let ac = this.audio && this.audio.context ? this.audio.context() : null, dest = this.audio ? this.audio.out : null;
    if (!ac) {
      if (this.audio && this.audio.context) return null;                   // the game has not opened its sound yet
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
      ac = this.own = new AC(); dest = ac.destination;
      // (a test robot's browser plays nothing: see core/audio.js)
      if (navigator.webdriver) { const z = ac.createGain(); z.gain.value = 0; z.connect(ac.destination); dest = z; }
    }
    this.ac = ac; this.v = buildVoices(ac, dest || ac.destination); this.v.master.gain.value = this.on ? 1 : 0;
    return this.v;
  }
  /** Sound follows the game's own switch when there is one; the room's button can still turn it off. */
  enable(on) { this.on = on; const v = on ? this._voices() : this.v; if (!v) return; if (on && this.ac.state === 'suspended') this.ac.resume(); v.master.gain.setTargetAtTime(on ? 1 : 0, this.ac.currentTime, 0.03); }
  update(dt, contacts, brain) {
    if (!this.on) return; const v = this._voices(); if (!v) return;
    let slip = 0, pressure = 0, soft = 0, held = 0;
    for (const c of contacts) { if (!c.touching) continue; const s = c.speed / REF; if (s * c.pressure >= slip * pressure) { slip = s; pressure = c.pressure; soft = c.zone === 'shell' ? 1 : 0; } held = Math.max(held, c.pressure); }
    v.brush(slip, pressure, soft);
    v.purr(held, brain.joy, Math.cos((brain.t || 0) * 1.66));
  }
  chirp(joy) { if (this.on && this.v) this.v.chirp(joy); }
  pop() { if (this.on && this.v) this.v.pop(); }
  quack(pitch, notes = 2) { if (this.on && this.v) this.v.quack(pitch, undefined, notes); }
  silence() { if (this.v) this.v.silence(); }
  dispose() { this.silence(); if (this.own) this.own.close(); this.v = null; }
}
