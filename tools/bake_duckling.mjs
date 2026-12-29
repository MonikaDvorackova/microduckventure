// Bakes the ducklings' mesh: the REAL Microduck (assets/duck/duck.glb, the player's duck), standing in its default
// pose, its hidden triangles removed, simplified to about 2,500 triangles in one mesh (vertex colours, a part number for
// the vertex shader to swing legs, feet and head, a zone number for the look's colours). Writes src/game/ducklings_mesh.js.
//   node tools/bake_duckling.mjs <folder holding node_modules/meshoptimizer> [triangles] [preview.png]
// (meshoptimizer is not a dependency of the game: npm install meshoptimizer@1.3 in a scratch folder)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL, fileURLToPath } from 'node:url';
import * as THREE from 'three';
const [mo, budget = '2500', png] = process.argv.slice(2);
const { MeshoptSimplifier: M } = await import(pathToFileURL(path.resolve(mo, 'node_modules/meshoptimizer/meshopt_simplifier.js')).href);
await M.ready; M.useExperimentalFeatures = true;
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---- the glb, by hand (no loader needed in node)
const b = fs.readFileSync(path.join(root, 'assets/duck/duck.glb')), jl = b.readUInt32LE(12), J = JSON.parse(b.subarray(20, 20 + jl)), bin = b.subarray(28 + jl), rig = J.extras;
const KIND = { 5120: [Int8Array, 127], 5121: [Uint8Array, 255], 5122: [Int16Array, 32767], 5123: [Uint16Array, 65535], 5125: [Uint32Array, 1], 5126: [Float32Array, 1] }, DIM = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
function read(i) {
  const a = J.accessors[i], v = J.bufferViews[a.bufferView], [T, k] = KIND[a.componentType], n = DIM[a.type], st = v.byteStride || n * T.BYTES_PER_ELEMENT, o = (v.byteOffset || 0) + (a.byteOffset || 0), out = new Float64Array(a.count * n);
  for (let e = 0; e < a.count; e++) { const s = bin.subarray(o + e * st, o + e * st + n * T.BYTES_PER_ELEMENT), t = new T(new Uint8Array(s).buffer); for (let c = 0; c < n; c++) out[e * n + c] = a.normalized ? t[c] / k : t[c]; }
  return { out, n, count: a.count };
}
const nodes = J.nodes.map((o) => { const g = new THREE.Group(); g.name = o.name; if (o.matrix) { g.applyMatrix4(new THREE.Matrix4().fromArray(o.matrix)); } if (o.translation) g.position.fromArray(o.translation); if (o.rotation) g.quaternion.fromArray(o.rotation); if (o.scale) g.scale.fromArray(o.scale); return g; });
J.nodes.forEach((o, i) => (o.children || []).forEach((c) => nodes[i].add(nodes[c])));
const by = Object.fromEntries(nodes.map((n) => [n.name, n])), q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);
for (const j of rig.joints) by[j.node].quaternion.multiply(q.setFromAxisAngle(Z, j.default));
const top = new THREE.Group(); nodes.forEach((n) => { if (!n.parent) top.add(n); }); top.updateMatrixWorld(true);
const PART = { upper_leg_left: 1, leg: 1, ankle_left: 2, upper_leg_right: 3, leg_2: 3, ankle_right: 4, neck: 5, neck_pitch: 5, yaw_roll_motion: 5, jaw_soft: 5 }; // 0: the trunk and the hips
const at = (n) => new THREE.Vector3().setFromMatrixPosition(by[n].matrixWorld).toArray();
const pivots = { hipL: at('upper_leg_left'), hipR: at('upper_leg_right'), ankleL: at('ankle_left'), ankleR: at('ankle_right'), neck: at('neck'), wing: at('attach_wing_left') };

// ---- everything in one list of triangles, in the duck's frame (y up, z forward, the origin at the trunk)
const groups = new Map(), tris = [], v = new THREE.Vector3(), nm = new THREE.Matrix3();
J.nodes.forEach((o, i) => { if (o.mesh === undefined) return; const m = nodes[i].matrixWorld; nm.getNormalMatrix(m);
  for (const p of J.meshes[o.mesh].primitives) {
    const P = read(p.attributes.POSITION), N = read(p.attributes.NORMAL), C = read(p.attributes.COLOR_0), I = read(p.indices).out, part = PART[o.name] || 0, key = part + ':' + p.material;
    if (!groups.has(key)) groups.set(key, { part, zone: p.material, pos: [], nor: [], col: [], idx: [] });
    const g = groups.get(key), base = g.pos.length / 3;
    for (let e = 0; e < P.count; e++) { v.fromArray(P.out, e * 3).applyMatrix4(m); g.pos.push(v.x, v.y, v.z); v.fromArray(N.out, e * 3).applyMatrix3(nm).normalize(); g.nor.push(v.x, v.y, v.z); g.col.push(C.out[e * C.n], C.out[e * C.n + 1], C.out[e * C.n + 2]); }
    for (let t = 0; t < I.length; t += 3) { const r = { g, a: base + I[t], b: base + I[t + 1], c: base + I[t + 2], seen: 0 }; tris.push(r); }
  } });

// ---- a small rasteriser: which triangle is in front, seen along a direction
function raster(list, dir, up, W, half, cy) {
  const f = dir.clone().normalize(), r = new THREE.Vector3().crossVectors(f, up).normalize(), u = new THREE.Vector3().crossVectors(r, f), zb = new Float32Array(W * W).fill(1e9), id = new Int32Array(W * W).fill(-1), s = W / 2 / half;
  const pr = (g, i) => { const x = g.pos[i * 3], y = g.pos[i * 3 + 1] - cy, z = g.pos[i * 3 + 2]; return [W / 2 + s * (x * r.x + y * r.y + z * r.z), W / 2 - s * (x * u.x + y * u.y + z * u.z), x * f.x + y * f.y + z * f.z]; };
  list.forEach((t, k) => { const A = pr(t.g, t.a), B = pr(t.g, t.b), C = pr(t.g, t.c), d = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]); if (Math.abs(d) < 1e-9) return;
    const x0 = Math.max(0, Math.ceil(Math.min(A[0], B[0], C[0]))), x1 = Math.min(W - 1, Math.floor(Math.max(A[0], B[0], C[0]))), y0 = Math.max(0, Math.ceil(Math.min(A[1], B[1], C[1]))), y1 = Math.min(W - 1, Math.floor(Math.max(A[1], B[1], C[1])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const w1 = ((x - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (y - A[1])) / d, w2 = ((B[0] - A[0]) * (y - A[1]) - (x - A[0]) * (B[1] - A[1])) / d; if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue; const z = A[2] + w1 * (B[2] - A[2]) + w2 * (C[2] - A[2]), o = y * W + x; if (z < zb[o]) { zb[o] = z; id[o] = k; } } });
  return id;
}
// each moving part is looked at with the others and alone from a few sides less: what no side shows is inside
const DIRS = 90; for (let i = 0; i < DIRS; i++) { const y = 1 - 2 * (i + 0.5) / DIRS, a = i * 2.39996, r = Math.sqrt(1 - y * y), d = new THREE.Vector3(r * Math.cos(a), y, r * Math.sin(a)); for (const k of raster(tris, d, Math.abs(y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), 900, 0.16, 0.02)) if (k >= 0) tris[k].seen++; }
const kept = tris.filter((t) => t.seen > 5); for (const t of kept) t.g.idx.push(t.a, t.b, t.c);

// ---- simplify every group to the same error in metres, found so that the total meets the budget
// (corners at the same place are one corner first: the asset splits them for its normals, and a split edge cannot be
// simplified; the normals are made again below)
for (const g of groups.values()) {
  const m = new Map(), own = g.idx.map((i) => { const k = [0, 1, 2].map((c) => Math.round(g.pos[i * 3 + c] * 2e4)).join(); if (!m.has(k)) m.set(k, i); return m.get(k); }), I = [];
  for (let t = 0; t < own.length; t += 3) if (own[t] !== own[t + 1] && own[t + 1] !== own[t + 2] && own[t] !== own[t + 2]) I.push(own[t], own[t + 1], own[t + 2]);
  g.P = new Float32Array(g.pos); g.A = new Float32Array(g.col); g.I = new Uint32Array(I);
}
const WEIGHT = { eyes: 2.2, beak: 1.25, shell: 1.4, feet: 1, parts: 0.75 }, zoneName = J.materials.map((m) => m.name); // (finer where the eye goes)
const run = (err) => { let n = 0; for (const g of groups.values()) { if (!g.I.length) { g.out = g.I; continue; } const [o] = M.simplifyWithAttributes(g.I, g.P, 3, g.A, 3, [0.004, 0.004, 0.004], null, 0, err / WEIGHT[zoneName[g.zone]], ['ErrorAbsolute', 'Prune', 'Permissive']); g.out = o; n += o.length / 3; } return n; };
let lo = 1e-5, hi = 0.02; for (let i = 0; i < 24; i++) { const m = Math.sqrt(lo * hi); if (run(m) > +budget) lo = m; else hi = m; } const total = run(hi);

// ---- one mesh: flat corners split where two faces meet at more than 40 degrees, smooth elsewhere
const V = [], idx = [], seen = new Map();
for (const g of groups.values()) {
  const faces = [], ring = new Map(), key = (i) => [0, 1, 2].map((c) => Math.round(g.P[i * 3 + c] * 1e5)).join();
  for (let t = 0; t < g.out.length; t += 3) { const c = [g.out[t], g.out[t + 1], g.out[t + 2]], p = c.map((i) => new THREE.Vector3().fromArray(g.P, i * 3)), n = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])), area = n.length(); if (area < 1e-12) continue; const f = { c, n: n.clone().divideScalar(area), w: n }; faces.push(f); for (const i of c) { const k = key(i); if (!ring.has(k)) ring.set(k, []); ring.get(k).push(f); } }
  for (const f of faces) for (const i of f.c) {
    const n = new THREE.Vector3(); for (const o of ring.get(key(i))) if (o.n.dot(f.n) > 0.76) n.add(o.w); n.normalize();
    const k = [g.part, g.zone, key(i), Math.round(n.x * 40), Math.round(n.y * 40), Math.round(n.z * 40)].join('|');
    if (!seen.has(k)) { seen.set(k, V.length); V.push({ p: [...g.P.subarray(i * 3, i * 3 + 3)], n: n.toArray(), c: g.col.slice(i * 3, i * 3 + 3), part: g.part, zone: g.zone }); }
    idx.push(seen.get(k));
  }
}
const nV = V.length, nI = idx.length, buf = Buffer.alloc(nV * 14 + nI * 2), MAX = 0.25; // per vertex: position 3 x int16, normal 3 x int8, colour 3 x uint8 (square root of linear), part, zone
V.forEach((e, i) => { const o = i * 6; for (let c = 0; c < 3; c++) { buf.writeInt16LE(Math.round(e.p[c] / MAX * 32767), o + c * 2); buf.writeInt8(Math.round(e.n[c] * 127), nV * 6 + i * 3 + c); buf.writeUInt8(Math.round(Math.sqrt(Math.min(1, Math.max(0, e.c[c]))) * 255), nV * 9 + i * 3 + c); } buf[nV * 12 + i] = e.part; buf[nV * 13 + i] = e.zone; });
idx.forEach((k, i) => buf.writeUInt16LE(k, nV * 14 + i * 2));
const low = Math.min(...V.map((e) => e.p[1]));
fs.writeFileSync(path.join(root, 'src/game/ducklings_mesh.js'), `// Written by tools/bake_duckling.mjs from assets/duck/duck.glb (the real Microduck, Apache 2.0): do not edit.\nexport const DUCKLING = { vertices: ${nV}, indices: ${nI}, max: ${MAX}, sole: ${low.toFixed(5)}, zones: ${JSON.stringify(zoneName)}, pivots: ${JSON.stringify(pivots, (k, x) => typeof x === 'number' ? +x.toFixed(5) : x)},\n  data: '${buf.toString('base64')}' };\n`);
console.log(JSON.stringify({ from: tris.length, visible: kept.length, simplified: total, triangles: nI / 3, vertices: nV, error_mm: +(hi * 1000).toFixed(3), kB: +(buf.length / 1024).toFixed(1), sole: low, stand: rig.trunk_height_above_soles, pivots, groups: [...groups.values()].map((g) => `${g.part}:${zoneName[g.zone]} ${g.idx.length / 3}>${g.out.length / 3}`) }));

if (png) { // the full duck above, the baked one below, from four sides
  const W = 480, B = { pos: V.flatMap((e) => e.p) }, small = []; for (let i = 0; i < nI; i += 3) small.push({ g: B, a: idx[i], b: idx[i + 1], c: idx[i + 2] });
  const views = [[1, -0.35, -1], [-1, -0.3, 1], [0, -0.05, -1], [1, 0, 0]], out = Buffer.alloc(W * 4 * W * 2 * 3, 200), L = new THREE.Vector3(0.4, 0.8, 0.45).normalize();
  [tris, small].forEach((list, row) => views.forEach((d, c) => { const id = raster(list, new THREE.Vector3(...d), new THREE.Vector3(0, 1, 0), W, 0.15, 0.02);
    for (let i = 0; i < W * W; i++) if (id[i] >= 0) { const t = list[id[i]], g = t.g, P = (k) => new THREE.Vector3(g.pos[k * 3], g.pos[k * 3 + 1], g.pos[k * 3 + 2]), a = P(t.a), n = P(t.b).sub(a).cross(P(t.c).sub(a)).normalize(), col = row ? V[t.a].c : [g.col[t.a * 3], g.col[t.a * 3 + 1], g.col[t.a * 3 + 2]], l = 0.35 + 0.65 * Math.max(0, n.dot(L)), o = ((row * W + (i / W | 0)) * W * 4 + c * W + i % W) * 3; for (let k = 0; k < 3; k++) out[o + k] = 255 * Math.pow(Math.min(1, col[k] * l), 1 / 2.2); } }));
  const w = W * 4, h = W * 2, raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) out.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  const chunk = (t, d) => { const x = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(zlib.crc32(x)); return Buffer.concat([l, x, c]); }, hd = Buffer.alloc(13); hd.writeUInt32BE(w, 0); hd.writeUInt32BE(h, 4); hd[8] = 8; hd[9] = 2;
  fs.writeFileSync(png, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hd), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
