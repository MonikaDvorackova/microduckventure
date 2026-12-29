// Walks by the thousand without a browser: the real player.js, terrain and worlds' ground, the "go" key held.
// A walk is stuck when the duck covers under 1 m in 2 s.   node tools/walk_sim.mjs [another player.js to compare]
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), alt = process.argv[2];
const entry = `
import * as THREE from 'three';
import { createPlayer } from './src/game/player.js';
import { terrain, O, setGround, chooseOrigin, PIT } from './src/world/terrain.js';
import { layout, createFrame } from './src/world/space/common.js';
import { createGround } from './src/world/space/surface.js';
export { THREE, createPlayer, terrain, O, setGround, chooseOrigin, PIT, layout, createFrame, createGround };`;
const res = await build({ stdin: { contents: entry, resolveDir: root }, bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'error',
  plugins: alt ? [{ name: 'alt', setup(b) { b.onLoad({ filter: /game\/player\.js$/ }, () => ({ contents: readFileSync(alt, 'utf8'), resolveDir: path.join(root, 'src/game'), loader: 'js' })); } }] : [] });
const M = await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].contents).toString('base64'));
const { THREE, terrain, O, PIT } = M; M.chooseOrigin();
let solids = null, sd = 7; const rnd = () => (sd = (sd * 1664525 + 1013904223) % 4294967296) / 4294967296;
const pl = M.createPlayer({ duck: { root: new THREE.Object3D(), model: new THREE.Object3D() }, camera: new THREE.PerspectiveCamera(), solids: () => solids }), P = pl.P;
const S = (x) => +x.toFixed(2), dt = 1 / 60;
function walk(x, z, a, T, o = {}) {
  P.mode = 'walk'; P.grounded = true; P.size = P.sizeT = o.size || 1; P.grav = o.grav || 1; P.dry = !!o.dry; P.shutT = P.ghostT = P.sideT = 0; P.yawRate = 0; P.pitch = 0;
  pl.place(x, z); P.yaw = a;
  const I = { x: 0, y: 1, go: 1, boost: o.boost ? 1 : 0, jump: 0 }, ring = []; let len = 0, stuck = null, px = P.pos.x, py = P.pos.y, pz = P.pos.z, minStep = 1e9, ghost = 0, worstV = 0;
  for (let i = 1; i <= T * 60; i++) {
    pl.update(dt, I); worstV = Math.max(worstV, Math.abs(P.pos.y - py) / dt);
    if (P.ghostT > 0) ghost = 1; ring.push([P.pos.x, P.pos.y, P.pos.z]);
    if (i > 120) { const q = ring[i - 121], d = Math.hypot(P.pos.x - q[0], P.pos.y - q[1], P.pos.z - q[2]); minStep = Math.min(minStep, d); if (d < 1 && !stuck) { terrain(P.pos.x, P.pos.z); stuck = { t: S(i / 60), x: S(P.pos.x), y: S(P.pos.y), z: S(P.pos.z), slope: S(Math.hypot(O[1], O[2])), dir: Math.round(a * 57.3) }; } }
    len += Math.hypot(P.pos.x - px, P.pos.z - pz); px = P.pos.x; py = P.pos.y; pz = P.pos.z; if (o.until && o.until()) { T = i / 60; break; }
  }
  return { stuck, len, T, minStep, ghost, worstV, along: (P.pos.x - x) * Math.sin(a) - (P.pos.z - z) * Math.cos(a), mode: P.mode };
}
function many(name, starts, dirs, T, o) {
  let n = 0, st = 0, gh = 0, mn = 1e9, vy = 0, ex = null, along = 0; const err = new Set();
  for (const [x, z] of starts) for (let k = 0; k < dirs; k++) { const r = walk(x, z, k / dirs * 2 * Math.PI, T, o); n++; if (r.stuck) { st++; ex = ex || r.stuck; } gh += r.ghost; mn = Math.min(mn, r.minStep); vy = Math.max(vy, r.worstV); along += r.along; if (r.mode !== 'walk' || !isFinite(r.len)) err.add(r.mode + r.len); }
  console.log(name.padEnd(34), 'walks', n, 'stuck', st, 'walked through', gh, 'least in 2 s', S(mn), 'm, mean ahead', S(along / n), 'm, fastest up/down', S(vy), 'm/s', [...err].join(), ex ? JSON.stringify(ex) : '');
}
const around = (x, z, R, n) => Array.from({ length: n }, () => { const a = rnd() * 6.283, r = R * Math.sqrt(rnd()); return [x + Math.cos(a) * r, z + Math.sin(a) * r]; });
const find = (R0, R1, ok) => { for (let i = 0; i < 400000; i++) { const a = rnd() * 6.283, r = R0 + (R1 - R0) * Math.sqrt(rnd()), x = Math.cos(a) * r, z = Math.sin(a) * r, y = terrain(x, z); if (ok(y, Math.hypot(O[1], O[2]))) return [x, z]; } };
const some = (n, ...a) => Array.from({ length: n }, () => find(...a)).filter(Boolean);
// ---- the Earth
{ let b = [0, 0, -1e9]; for (let i = 0; i < 300000; i++) { const x = (rnd() - 0.5) * 24000, z = (rnd() - 0.5) * 24000, y = terrain(x, z); if (y > b[2]) b = [x, z, y]; }
  console.log('high summit', b.map(S).join(' ')); many('round a high summit (300 m)', around(b[0], b[1], 300, 60), 16, 8); many('the same, running', around(b[0], b[1], 300, 60), 16, 8, { boost: 1 }); many('the same, a giant', around(b[0], b[1], 300, 20), 16, 8, { size: 40 }); }
many('the steepest land', some(40, 0, 20000, (y, g) => y > 2 && g > 1.25), 16, 8);
many('beaches', some(40, 0, 9000, (y) => y > -0.5 && y < 0.8), 16, 8);
many('sea floor, near rock walls', some(40, 0, 6000, (y, g) => y < -5 && g > 1.25), 16, 8);
many('from the bottom of the pit', around(PIT.x, PIT.z, 4, 6), 16, 20);
for (const boost of [0, 1]) { const f = some(20, 0, 9000, (y, g) => y > 2 && g < 0.03); let v = 0, n = 0; for (const [x, z] of f) for (let k = 0; k < 8; k++) { const r = walk(x, z, k * 0.785, 3, { boost }); v += r.len / r.T; n++; } console.log('flat ground,', boost ? 'running' : 'walking', S(v / n * 1000) / 1000, 'm/s'); }
// ---- solid things: spheres on flat ground (the wreck's row, a pocket of three, a closed ring, lone rocks), met dead centre and off it
{ M.setGround((x, z) => { O[0] = 10; O[1] = O[2] = 0; O[3] = 1; O[4] = 0; return 10; });
  const y = 10.6, set = { 'a lone rock': [[0, 0, 2]], 'the wreck\'s hull': [-13, -6, 1, 8, 15, 21].map((x) => [x, 0, x > 18 ? 3.2 : 5.2]), 'a pocket of three': [[-4, 1, 3], [4, 1, 3], [0, -4, 3]], 'shut in a ring': Array.from({ length: 12 }, (_, i) => [Math.sin(i * 0.5236) * 7, Math.cos(i * 0.5236) * 7 + 12, 2.4]) };
  for (const [k, l] of Object.entries(set)) { solids = l.map(([x, z, r]) => ({ x, y, z, r })); let st = 0, back = 0, gh = 0, n = 0; for (let i = -30; i <= 30; i++) { const r = walk(i * 0.4 * (k[0] === 's' ? 0.1 : 1), 12, (i % 3) * 0.15, 12); n++; if (r.stuck) st++; if (r.along < 20) back++; gh += r.ghost; } console.log('solid:', k.padEnd(20), 'walks', n, 'stuck', st, 'not past it after 12 s', back, 'walked through', gh); }
  solids = null; }
// ---- the other worlds: their ground as the game has it, a crater's bottom put at the top of the ball (x = z = 0) as the game's re-basing does
const UP = new THREE.Vector3(0, 1, 0);
for (const id of ['cheese', 'moon', 'moon2', 'pebble', 'snow', 'ember', 'bonbon', 'nest']) {
  const B = M.layout().worlds.find((w) => w.id === id), Y0 = 0; if (!B) { console.log(id, 'not found'); continue; }
  const F = M.createFrame(), wd = { ...B, cg: new THREE.Vector3() }, gr = M.createGround(wd, F, THREE.Vector3); M.setGround(gr);
  const q = new THREE.Quaternion(), t = new THREE.Vector3(), base = (n) => { F.q.set(0, 0, 0, 1); F.qi.set(0, 0, 0, 1); F.t.set(0, 0, 0); F.turned = false; q.setFromUnitVectors(n, UP); t.copy(B.c).applyQuaternion(q).multiplyScalar(-1); t.y += Y0 - B.r; F.warped(q, t); wd.cg.set(0, Y0 - B.r, 0); };
  const deps = []; let tries = 0;
  while (deps.length < 12 && tries++ < 4000) { const n = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(); base(n); const y0 = gr(0, 0); if (y0 > -3) continue;
    let x = 0, z = 0; for (let k = 0; k < 4000; k++) { gr(x, z); const g = Math.hypot(O[1], O[2]); if (g < 0.02) break; const s = Math.min(1, g); x -= O[1] / g * s; z -= O[2] / g * s; } // down to its bottom
    const d = Y0 - gr(x, z); n.set(x, B.r, z).normalize().applyQuaternion(F.qi).normalize(); deps.push([n, d]); }
  let walks = 0, st = 0, out = 0, tm = 0, sl = 0, ex = null;
  for (const [n] of deps) { base(n); for (let k = 0; k < 8; k++) { const o = { dry: 1, grav: B.g, until: () => { gr(P.pos.x, P.pos.z); sl = Math.max(sl, Math.hypot(O[1], O[2])); return P.pos.y - 0.585 - (wd.cg.y + Math.sqrt(Math.max(0, B.r ** 2 - P.pos.x ** 2 - P.pos.z ** 2))) > -0.05; } }, r = walk(0, 0, k * Math.PI / 4, 120, o); walks++; if (r.stuck) { st++; ex = ex || r.stuck; } if (o.until()) { out++; tm = Math.max(tm, r.T); } } }
  console.log(('craters, ' + id).padEnd(20), deps.length, 'craters', deps.length ? S(Math.min(...deps.map((d) => d[1]))) + ' to ' + S(Math.max(...deps.map((d) => d[1]))) + ' m deep, steepest wall ' + S(sl) : '', 'walks', walks, 'stuck', st, 'out', out, 'slowest', S(tm), 's', ex ? JSON.stringify(ex) : '');
}
