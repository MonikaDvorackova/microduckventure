// Builds every mesh of src/sea/meshes.js and checks it. Run: node tools/test_meshes.mjs
import assert from 'node:assert/strict';
import * as M from '../src/sea/meshes.js';

const list = [];
for (const s of [1, 7, 13, 22]) list.push([`rockChunk(${s}, 3)`, () => M.rockChunk(s, 3)]);
for (const s of [3, 11, 29]) list.push([`rockChunk(${s})`, () => M.rockChunk(s)]);
for (const [n, p] of Object.entries(M.SPONGE_PROFILES)) list.push([`lathe ${n}`, () => M.lathe(p.profile, p.seg, p.lump, p.ribs)]);
list.push(['coral(0)', () => M.coral(0)], ['coral(1)', () => M.coral(1)], ['coral(0, true)', () => M.coral(0, true)],
  ['tubes', M.tubes], ['fluke', () => M.fluke()], ['ship', M.ship], ['manta', M.manta], ['fish', M.fish]);

let failed = 0;
for (const [name, make] of list) {
  const b = make(), g = M.toGeometry(b), { min, max } = g.boundingBox, f = (v) => v.toArray().map((c) => c.toFixed(2)).join(', ');
  // signed volume > 0: triangles are counter-clockwise seen from outside (three.js FrontSide)
  let vol = 0, agree = 0, faces = 0, aLo = Infinity, aHi = -Infinity;
  const P = b.position, N = b.normal;
  for (let t = 0; t < b.index.length; t += 3) {
    const [i, j, k] = [b.index[t] * 3, b.index[t + 1] * 3, b.index[t + 2] * 3];
    const u = [0, 1, 2].map((c) => P[j + c] - P[i + c]), v = [0, 1, 2].map((c) => P[k + c] - P[i + c]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    vol += (n[0] * P[i] + n[1] * P[i + 1] + n[2] * P[i + 2]) / 6;
    const d = [0, 1, 2].reduce((s, c) => s + n[c] * (N[i + c] + N[j + c] + N[k + c]), 0);
    if (Math.hypot(...n) > 1e-12) { faces++; if (d > 0) agree++; }
  }
  for (const a of b.aux) { aLo = Math.min(aLo, a); aHi = Math.max(aHi, a); }
  console.log(`${name.padEnd(16)} ${String(b.nv).padStart(6)} v ${String(b.index.length / 3).padStart(6)} t  [${f(min)}] .. [${f(max)}]  aux ${aLo.toFixed(2)}..${aHi.toFixed(2)}  vol ${vol.toFixed(3)}  faces agreeing with normals ${(100 * agree / faces).toFixed(1)}%`);
  try {
    assert.equal(P.length, b.nv * 3); assert.equal(N.length, b.nv * 3); assert.equal(b.aux.length, b.nv);
    assert.ok(P.every(Number.isFinite), 'non-finite position');
    assert.ok(N.every(Number.isFinite), 'non-finite normal');
    assert.ok(aLo >= -1 && aHi <= 1, 'aux out of range');
    assert.ok(b.index.every((i) => i < b.nv), 'index out of range');
    const used = new Set(b.index);
    let bad = 0, badUsed = 0;
    for (let k = 0; k < b.nv; k++) if (Math.abs(Math.hypot(N[k * 3], N[k * 3 + 1], N[k * 3 + 2]) - 1) > 0.02) { bad++; if (used.has(k)) badUsed++; }
    assert.equal(bad, 0, `${bad} normals not unit length (${badUsed} of them used by a triangle)`);
  } catch (e) { failed++; console.log(`  FAIL ${name}: ${e.message.split('\n')[0]}`); }
}
console.log(failed ? `${failed} mesh(es) failed` : 'all meshes ok');
process.exit(failed ? 1 : 0);
