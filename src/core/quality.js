import { sget, sset } from './store.js';

// ---------------------------------------------------------------- the graphics chip
// Its name (WEBGL_debug_renderer_info, or the plain RENDERER where the browser already gives a real one) from a
// throwaway context, before anything is built.
export function gpuName() {
  let name = '';
  try {
    const c = document.createElement('canvas'), g = c.getContext('webgl2') || c.getContext('webgl');
    if (g) {
      name = String(g.getParameter(g.RENDERER) || '');
      if (!name || /^(webkit webgl|mozilla|webgl)/i.test(name)) {
        const d = g.getExtension('WEBGL_debug_renderer_info');
        if (d) name = String(g.getParameter(d.UNMASKED_RENDERER_WEBGL) || name);
      }
    }
  } catch (e) { /* no name: guessed from the device */ }
  return name.slice(0, 160);
}
export function softByCaveat() {
  try { const c = document.createElement('canvas'); return !c.getContext('webgl2', { failIfMajorPerformanceCaveat: true }) && !!document.createElement('canvas').getContext('webgl2'); }
  catch (e) { return false; }
}

// A class from 0 (the strongest) to 6 (a software renderer), from the chip's name. Laptop parts one class lower.
// Unknown names: 2 on a computer, 3 on a phone ("Apple GPU", Safari's only answer, is 2).
export function gpuClass(name, mob) {
  const s = (name || '').toLowerCase(); let m, c = -1;
  if (/swiftshader|llvmpipe|softpipe|basic render|microsoft basic|software/.test(s)) return 6;
  if ((m = s.match(/apple m(\d+)( pro| max| ultra)?/))) c = m[2] === ' max' || m[2] === ' ultra' ? 0 : m[2] === ' pro' ? 1 : +m[1] >= 3 ? 2 : 3;
  else if (/apple gpu/.test(s)) c = 2;
  else if ((m = s.match(/rtx\s*a?(\d{2})(\d{2})/))) { const g = +m[1], n = +m[2]; c = n >= 70 ? 0 : n >= 60 ? (g >= 30 ? 0 : 1) : n >= 50 ? 2 : 1; }
  else if ((m = s.match(/gtx\s*(\d{2})(\d{2})/))) { const g = +m[1], n = +m[2]; c = g === 16 ? (n >= 60 ? 1 : 2) : g === 10 ? (n >= 70 ? 1 : n >= 60 ? 2 : 3) : g >= 9 ? 3 : 4; }
  else if (/nvidia.*\b(mx|gt)\s*\d|geforce\s*(mx|gt)\s*\d/.test(s)) c = 4;
  else if ((m = s.match(/rx\s*(\d)(\d)(\d)(\d)/))) { const g = +m[1], n = +m[2]; c = g >= 7 ? (n >= 6 ? 0 : 1) : g === 6 ? (n >= 7 ? 0 : n >= 6 ? 1 : 2) : g === 5 ? (n >= 6 ? 1 : 2) : 3; }
  else if (/rx\s*(5[789]0|vega\s*(56|64))|radeon vii/.test(s)) c = 2;
  else if (/radeon.*\b(8[89]0m|7[68]0m|680m)\b/.test(s)) c = 2;
  else if (/radeon.*vega\s*\d|radeon.*graphics|radeon\(tm\)\s*graphics/.test(s)) c = 4;
  else if (/radeon|amd/.test(s)) c = 3;
  else if (/intel.*\barc\b|\barc\(tm\)/.test(s)) c = 1;
  else if (/iris.*xe|xe graphics/.test(s)) c = 3;
  else if (/iris/.test(s)) c = 4;
  else if (/intel.*uhd|uhd graphics/.test(s)) c = 4;
  else if (/intel/.test(s)) c = 5;
  else if ((m = s.match(/adreno[^\d]*(\d)(\d)\d/))) c = +m[1] >= 7 ? 2 : +m[1] === 6 ? (+m[2] >= 4 ? 3 : 4) : 5;
  else if (/immortalis|mali-g7[1-9]\d|mali-g[6-9]\d\d/.test(s)) c = 2;
  else if (/mali-g7\d|mali-g6\d|xclipse/.test(s)) c = 3;
  else if (/mali|powervr/.test(s)) c = 5;
  if (c >= 0 && /laptop|mobile|max-q|\d{3,4}m\b/.test(s) && c < 4 && !/apple/.test(s)) c++;
  if (c > 2 && /or similar/.test(s)) c = 2;
  return c >= 0 ? c : mob ? 3 : 2;
}

export const RUNGS = [
  { px: 1.00, aa: 4, rays: 28, bloom: 5, det: 1.00, water: 2 },
  { px: 1.00, aa: 2, rays: 24, bloom: 5, det: 1.00, water: 2 },
  { px: 0.82, aa: 2, rays: 20, bloom: 5, det: 1.00, water: 2 },
  { px: 0.68, aa: 2, rays: 16, bloom: 5, det: 0.92, water: 2 },
  { px: 0.56, aa: 2, rays: 14, bloom: 4, det: 0.84, water: 2 },
  { px: 0.56, aa: 0, rays: 12, bloom: 4, det: 0.78, water: 3 },
  { px: 0.46, aa: 0, rays: 10, bloom: 4, det: 0.68, water: 3 },
  { px: 0.38, aa: 0, rays: 10, bloom: 4, det: 0.58, water: 3 },
  { px: 0.30, aa: 0, rays: 8, bloom: 4, det: 0.50, water: 4 },
  { px: 0.24, aa: 0, rays: 8, bloom: 4, det: 0.45, water: 4 },
  { px: 0.18, aa: 0, rays: 6, bloom: 4, det: 0.45, water: 4 },
  // (below the floor of every graphics card: only a browser drawing without one gets this far)
  { px: 0.12, aa: 0, rays: 6, bloom: 4, det: 0.38, water: 4 },
  { px: 0.08, aa: 0, rays: 6, bloom: 4, det: 0.32, water: 4 },
];
const LAST = RUNGS.length - 1;
// what each rung costs the GPU, as a share of rung 0 (pixels x the MSAA's share: 4x adds about 55 %, 2x about 25 %,
// plus a fixed part): used only to guess which rung fits a measured GPU time
const AAK = { 0: 1, 2: 1.25, 4: 1.55 };
const cost = (r) => 0.1 + 0.9 * RUNGS[r].px * AAK[RUNGS[r].aa] / 1.55;

// the manual levels keep their own effects; only the pixels and the draw distance still follow the frame times
const MANUAL = [{ aa: 4, rays: 28, bloom: 5 }, { aa: 2, rays: 16, bloom: 5 }, { aa: 0, rays: 10, bloom: 4 }];
export const LEVEL_NAMES = ['High', 'Medium', 'Low'];

export function pickQuality() {
  const mob = matchMedia('(pointer:coarse)').matches, mem = navigator.deviceMemory, cores = navigator.hardwareConcurrency || 8;
  const keep = (k, v) => sset('duckventure.' + k, v);
  const params = new URLSearchParams(location.search);
  const forced = params.get('q'), bad = sget('duckventure.load');
  const choice = forced !== null ? forced : sget('duckventure.gfx') || 'auto';
  const auto = !/^[012]$/.test(choice);
  const gpu = gpuName(), named = gpuClass(gpu, mob), soft = named === 6 || (!/nvidia|geforce|radeon|amd|intel|apple|adreno|mali|powervr|xclipse|arc/i.test(gpu) && softByCaveat()), cls = soft ? 6 : named;
  let learnt = null; try { learnt = JSON.parse(sget('duckventure.auto.v1') || 'null'); } catch (e) { learnt = null; }
  if (learnt && learnt.g !== gpu) learnt = null;   // another chip (or browser): start again from the guess
  let tier, start;
  if (auto) {
    tier = cls <= 1 ? 0 : cls <= 3 ? 1 : 2;
    if (mob && tier < 1) tier = 1;
    if ((mem && mem <= 4) || cores <= 4) tier = Math.max(tier, 1);
    if (mem && mem <= 2) tier = 2;
    if (learnt && learnt.t >= 0 && learnt.t <= 2) tier = learnt.t;
    start = Math.min(LAST, [1, 2, 4, 6, 7, 9, 11][cls] + (mob ? 1 : 0));
    if (bad && forced === null) { tier = Math.min(2, tier + 1); start = Math.min(LAST, start + 2); }
  } else {
    tier = +choice;
    if (bad && tier < 2 && forced === null) { tier++; keep('gfx', tier); }
    start = tier === 2 ? 6 : tier === 1 ? 2 : 0;
  }
  const look = auto ? null : MANUAL[tier];
  const pin = params.has('rung') ? Math.min(LAST, Math.max(0, +params.get('rung') | 0)) : -1;
  return {
    tier, mob, keep, auto, gpu, cls, start, learnt, pin, look,
    // no graphics card in use (hardware acceleration off, or a blocked driver): the browser draws on the CPU, 20 to 40
    // times slower; the picture starts at its lightest, may go lower than anywhere else, and the first screen says why
    soft,
    // a chip built into the processor (Intel, AMD's Radeon Graphics and Vega): on a gaming laptop the browser may be
    // drawing on it instead of the gaming card
    igpu: /intel|radeon\(tm\) graphics|radeon graphics|vega \d/i.test(gpu) && !/\barc\b/i.test(gpu),
    // the most MSAA samples this visit may use (the targets are built for it); water and rock textures by tier
    AA: auto ? (cls <= 4 ? 4 : 2) : look.aa, WATER: tier > 1 ? 256 : 512, RAYN: 28, DETAIL: tier > 1 ? 512 : 1024,
    // the petting room is one duck on a cushion: it starts at its best picture on every chip that is not a weak one
    roomTier: cls <= 3 ? 0 : cls <= 4 ? 1 : 2,
  };
}

// ---------------------------------------------------------------- the last minute of frames (for the report and Auto)
export function createFrameLog(n = 16384) {
  const t = new Float64Array(n), d = new Float32Array(n); let i = 0, count = 0;
  return {
    add(now, dt) { t[i] = now; d[i] = dt; i = (i + 1) % n; if (count < n) count++; },
    stats(now, ms = 60000, step = 1000 / 60) {
      const a = []; let slow = 0, h50 = 0, h100 = 0, worst = 0;
      for (let k = 0; k < count; k++) {
        const j = (i - 1 - k + n) % n; if (now - t[j] > ms) break;
        const v = d[j]; a.push(v); if (v > step * 1.5) slow++; if (v > 50) h50++; if (v > 100) h100++; if (v > worst) worst = v;
      }
      a.sort((x, y) => x - y);
      const q = (p) => (a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : 0);
      return { n: a.length, p50: q(0.5), p99: q(0.99), worst, slow, h50, h100 };
    },
  };
}

export function createGovernor({ start = 3, pin = -1, learnt = null, onRung = () => {} } = {}) {
  const g = {
    r: pin >= 0 ? pin : start, pinned: pin >= 0, key: '', mem: Object.assign({}, learnt && learnt.r), waits: {},
    settle: 1500, win: { t: 0, n: 0, miss: 0, run: 0, last: false, hitch: 0, gpu: [] }, bad: 0, calm: 0, probe: null, lock: 0,
    downs: [], moves: { up: 0, down: 0, back: 0 }, gpuMs: -1, cpuBound: 0,
  };
  const waitFor = (r) => ((g.waits[g.key] ||= {})[r] || 1500);
  const set = (r, why) => {
    r = Math.max(0, Math.min(LAST, r)); if (r === g.r) return;
    if (why !== 'back' && why !== 'place') { if (r > g.r) g.moves.down++; else g.moves.up++; }
    g.r = r; g.settle = 500; g.calm = 0; g.bad = 0; onRung(r, why);
  };
  const reset = () => { const w = g.win; w.t = w.n = w.miss = w.run = w.hitch = 0; w.last = false; w.gpu.length = 0; };
  return {
    get rung() { return g.r; }, get key() { return g.key; }, get moves() { return g.moves; }, get gpuMs() { return g.gpuMs; },
    get mem() { return g.mem; }, get pinned() { return g.pinned; }, get cpuBound() { return g.cpuBound; },
    // a new phase (the menu, play): the next 1.5 s do not count
    phase() { reset(); g.settle = 1500; g.probe = null; g.bad = 0; },
    // a new place: its own rung (or the current one) and its own waits
    place(key) {
      if (key === g.key) return; if (g.key) g.mem[g.key] = g.probe ? g.probe.from : g.r;
      g.key = key; g.probe = null; reset();
      if (!g.pinned && g.mem[key] !== undefined && g.mem[key] !== g.r) set(g.mem[key], 'place');
      g.settle = Math.max(g.settle, 700);
    },
    frame(dtr, step, gpu = -1, built = false) {
      if (g.pinned || !(dtr > 0) || dtr >= 1000) return g.r;
      if (g.lock > 0) g.lock -= dtr;
      if (g.settle > 0) { g.settle -= dtr; return g.r; }
      const w = g.win, S = step > 0 ? step : 1000 / 60;
      if (built || dtr > Math.max(3 * S, 50)) { w.hitch++; if (w.hitch <= 3) return g.r; }
      w.n++; w.t += dtr; const m = dtr > 1.4 * S; if (m) { w.miss++; if (w.last) w.run++; } w.last = m; if (gpu > 0) w.gpu.push(gpu);
      if (w.t < (g.probe ? 500 : 1000)) return g.r;
      // a window: judge it
      const n = w.n, miss = w.miss / Math.max(n, 1), gs = w.gpu.length >= 4 ? w.gpu.sort((a, b) => a - b)[w.gpu.length >> 1] : -1, span = w.t;
      g.gpuMs = gs;
      const gpuLight = gs > 0 && gs < 0.55 * S;
      // a GPU that cannot keep up misses frames in runs (one late frame makes the next late); lone late frames scattered
      // through a second are the CPU or the browser (a busy computer), which fewer pixels do not cure
      const runs = w.miss ? w.run / w.miss : 0;
      const heavy = !gpuLight && (miss > 0.25 || (miss > 0.06 && runs > 0.25)), light = miss <= 0.02;
      reset();
      if (miss > 0.05 && gpuLight) g.cpuBound++;
      if (g.probe) {
        if (heavy) { const p = g.probe; g.probe = null; (g.waits[g.key] ||= {})[p.to] = Math.min(120000, waitFor(p.to) * 2); g.moves.back++; set(p.from, 'back'); return g.r; }
        if ((g.probe.age += span) >= 1000) g.probe = null;   // kept
        return g.r;
      }
      if (heavy) {
        g.calm = 0;
        if (g.lock > 0) return g.r;
        if (++g.bad >= 2 || miss > 0.25) {
          // far too slow: towards the rung whose guessed cost fits the step, from the frames' own mean, 2 rungs at a time
          // (an arrival or a world being made comes as one burst: 4 at once took the picture down for 18 s after a
          // teleport to the waterspout); a second as bad after the half-second settle takes 2 more
          let to = g.r + 1;
          if (miss > 0.25) { const need = cost(g.r) * 0.85 * S / (span / Math.max(n, 1)); while (to < Math.min(LAST, g.r + 2) && cost(to) > need) to++; }
          // two steps down that changed nothing: not the picture's fault
          g.downs.push(miss); if (g.downs.length > 3) g.downs.shift();
          const d = g.downs;
          if (d.length >= 3 && d[2] > 0.8 * d[0] && d[1] > 0.8 * d[0]) { g.downs.length = 0; g.lock = 30000; set(g.r - 2, 'back'); return g.r; }
          set(to, 'down');
        }
        return g.r;
      }
      g.bad = 0;
      if (!light || g.r === 0) { g.calm = 0; return g.r; }
      g.calm += span; if (g.calm > 20000) g.downs.length = 0;
      const next = g.r - 1, roomy = gs > 0 && (gs / cost(g.r)) * cost(next) < 0.7 * S;
      if (g.calm >= (roomy ? Math.max(2000, waitFor(next) / 2) : waitFor(next))) { g.probe = { from: g.r, to: next, age: 0 }; set(next, 'up'); }
      return g.r;
    },
  };
}

// ---------------------------------------------------------------- the screen's refresh
// Measured once at boot, before anything heavy runs: the median gap of 12 animation callbacks with nothing drawn,
// snapped to the common rates. Later the gaps between callbacks say how long frames take, not how often the screen
// refreshes (a software renderer at 4 frames a second gave 200 ms "refreshes", and every frame looked on time); a
// phone in low-power mode really refreshes at 30. Half a second at most (a hidden tab: 60 is assumed).
const RATES = [30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 240];
export function snapRefresh(ms) {
  const hz = 1000 / ms; let best = hz, d = 0.08;   // (the closest common rate within 8 %: WebKit's clock counts whole milliseconds)
  for (const r of RATES) { const e = Math.abs(hz - r) / r; if (e < d) { d = e; best = r; } }
  return 1000 / best;
}
export function measureRefresh() {
  return new Promise((done) => {
    const gaps = []; let last = 0, over = false;
    const end = () => { if (over) return; over = true; gaps.sort((a, b) => a - b); done(gaps.length >= 6 ? snapRefresh(gaps[gaps.length >> 1]) : 1000 / 60); };
    const tick = (now) => { if (over) return; if (last) gaps.push(now - last); last = now; if (gaps.length >= 12) end(); else requestAnimationFrame(tick); };
    requestAnimationFrame(tick); setTimeout(end, 500);
  });
}

// A second look during play, every 90 drawn frames: frames that come in a tight, even cadence that is not a whole
// number of refreshes mean the boot measure was wrong (a headless WebKit gave 100 Hz callbacks at boot and drew at 60:
// every frame looked late, and Auto fell to its floor). Then that cadence is the refresh, if it is a common rate. A
// slow GPU on a fixed screen makes whole refreshes (2, 3...); on a variable-refresh screen its odd rates (52 Hz) are
// not common rates, and are left alone.
export function recheckRefresh(gaps, hz) {
  const a = Array.from(gaps).sort((x, y) => x - y), n = a.length, lo = a[Math.floor(n * 0.1)], hi = a[Math.floor(n * 0.9)], mid = a[n >> 1];
  if (!(mid > hz * 1.3) || !(lo > 0) || hi / lo > 1.2) return hz;
  const k = mid / hz; if (Math.abs(k - Math.round(k)) < 0.2) return hz;
  const s = snapRefresh(mid), r = Math.round(1000 / s);
  return RATES.includes(r) && Math.abs(1000 / s - r) < 0.01 ? s : hz;
}

// ---------------------------------------------------------------- the report a player can paste to us
// Nothing personal and nothing sent: the chip's name, the browser and system by family, the screen's size and
// refresh, the quality, and the last minute's frame times.
export function browserName() {
  const u = navigator.userAgent; let m;
  const os = /Windows/.test(u) ? 'Windows' : /iPhone|iPad/.test(u) ? 'iOS' : /Mac OS X/.test(u) ? ((navigator.maxTouchPoints > 1) ? 'iPadOS' : 'macOS') : /Android/.test(u) ? 'Android' : /CrOS/.test(u) ? 'ChromeOS' : /Linux/.test(u) ? 'Linux' : 'another system';
  const b = (m = u.match(/Edg\/(\d+)/)) ? 'Edge ' + m[1] : (m = u.match(/OPR\/(\d+)/)) ? 'Opera ' + m[1] : (m = u.match(/Firefox\/(\d+)/)) ? 'Firefox ' + m[1]
    : (m = u.match(/Chrome\/(\d+)/)) ? 'Chrome ' + m[1] : (m = u.match(/Version\/([\d.]+).*Safari/)) ? 'Safari ' + m[1] : 'a browser';
  return b + ' on ' + os;
}
