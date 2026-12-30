// ============================================================================
// Bramble: a small green world where everything is too big for the duck (trees 25 m tall, flowers as high as a house,
// mushrooms, blades of grass and acorns to match). The Amount gem waits there, in a clearing ringed with flowers; it
// makes the duck a giant, and then, at last, the duck is the big one.
//
// Cheap by design. The world is small (its horizon is close), so only what is near the duck is drawn: every few
// metres the nearest things of each kind are written into one instanced mesh per kind (a dozen draws in all), out of
// lists made once at load. They share the game's vehicle material (its program is already built, lit like the cars).
// The trunks, mushrooms and acorns near the duck are solid spheres in space.bodies (the flowers' thin stems are not): the little duck walks round them
// (and the game's walker never stays stuck: past a second against something, it slips through); a giant steps over.
// Everything here is in the universe's axes counted from the world's centre; the group is moved into the game's
// coordinates of the moment once a frame.
// ============================================================================
import * as THREE from 'three';
import { radiusAt } from './surface.js';

const V3 = THREE.Vector3;
// colours (linear), and the vehicle material's kinds of stuff: 0 paint, 7 dark mat
const BARK = [0.30, 0.17, 0.08], LEAF = [0.16, 0.46, 0.10], LEAF2 = [0.30, 0.58, 0.12], BLOSSOM = [1.0, 0.55, 0.72], STEM = [0.18, 0.50, 0.12];
const HEART = [1.0, 0.72, 0.05], CREAM = [0.92, 0.88, 0.76], CAP = [0.86, 0.10, 0.06], DOT = [0.98, 0.96, 0.92];
const GRASS = [0.22, 0.58, 0.10], GRASS2 = [0.36, 0.66, 0.14], NUT = [0.55, 0.30, 0.10], NUTCAP = [0.32, 0.22, 0.12];
const PETALS = [[0.98, 0.98, 0.96], [1.0, 0.36, 0.62], [1.0, 0.82, 0.10], [0.55, 0.42, 1.0]];

function builder() {
  const P = [], N = [], C = [], v = new V3(), nm = new THREE.Matrix3();
  return {
    add(geo, col, stuff, M) {
      const g = geo.index ? geo.toNonIndexed() : geo; nm.getNormalMatrix(M);
      const p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(M); P.push(v.x, v.y, v.z);
        v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z);
        C.push(col[0], col[1], col[2], stuff);
      }
      if (g !== geo) g.dispose(); geo.dispose();
    },
    done() {
      const g = new THREE.BufferGeometry(), n = P.length / 3;
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 4)); g.setAttribute('aW', new THREE.Float32BufferAttribute(new Float32Array(n * 4), 4));
      g.computeBoundingSphere(); return g;
    },
  };
}
const M4 = (x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new V3(sx, sy, sz));

// ---------------------------------------------------------------- the shapes (1 unit = 1 m, standing on y = 0)
function tree(leaf, top) {
  const B = builder();
  B.add(new THREE.CylinderGeometry(0.95, 1.5, 17, 9).translate(0, 8.5, 0), BARK, 7, M4());
  B.add(new THREE.CylinderGeometry(0.25, 0.55, 6, 6).translate(0, 3, 0), BARK, 7, M4(0.6, 11, 0, 1, 1, 1, 0, 0, -0.9));
  B.add(new THREE.CylinderGeometry(0.25, 0.55, 6, 6).translate(0, 3, 0), BARK, 7, M4(-0.6, 13, 0.3, 1, 1, 1, 0.3, 0, 0.9));
  const blobs = [[0, 20, 0, 8.5], [5.5, 17.5, 1.5, 6.2], [-5.2, 18.5, -1, 6.4], [1, 17, -5, 6], [-1.5, 16.5, 5, 5.8], [0.5, 25.5, 0.5, 5]];
  blobs.forEach(([x, y, z, r], i) => B.add(new THREE.IcosahedronGeometry(r, 1), i === 5 ? top : leaf, 1, M4(x, y, z, 1, 0.86, 1, 0.3 * i, 0.7 * i, 0)));
  return B.done();
}
function flower(petal) {
  const B = builder();
  B.add(new THREE.CylinderGeometry(0.24, 0.34, 9.6, 6).translate(0, 4.8, 0), STEM, 0, M4(0, 0, 0, 1, 1, 1, 0.05, 0, 0.04));
  B.add(new THREE.SphereGeometry(1, 6, 3), STEM, 1, M4(1.3, 2.6, 0, 1.6, 0.18, 0.7, 0, 0.2, 0.35));
  B.add(new THREE.SphereGeometry(1, 6, 3), STEM, 1, M4(-1.2, 4.2, 0.3, 1.5, 0.18, 0.65, 0, 2.9, -0.35));
  const hx = 0.4, hy = 9.6, hz = 0.38, tilt = 0.32;   // the head, tipped a little towards the duck's side of the world
  B.add(new THREE.SphereGeometry(1.05, 8, 4), HEART, 0, M4(hx, hy + 0.1, hz, 1, 0.5, 1, tilt, 0, 0));
  for (let k = 0; k < 6; k++) {
    const a = k * Math.PI / 3, d = 2.0;
    B.add(new THREE.SphereGeometry(1, 6, 3), petal, 0, new THREE.Matrix4().makeRotationX(tilt).premultiply(new THREE.Matrix4().makeTranslation(hx, hy, hz)).multiply(M4(Math.cos(a) * d, 0, Math.sin(a) * d, 1.55, 0.22, 0.85, 0, -a, 0)));
  }
  return B.done();
}
function mushroom() {
  const B = builder();
  B.add(new THREE.CylinderGeometry(0.95, 1.35, 6.5, 10).translate(0, 3.25, 0), CREAM, 0, M4());
  B.add(new THREE.SphereGeometry(4.6, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), CAP, 0, M4(0, 5.6, 0, 1, 0.62, 1));
  B.add(new THREE.CylinderGeometry(4.55, 4.55, 0.25, 16), CREAM, 0, M4(0, 5.6, 0));
  for (let k = 0; k < 9; k++) {
    const a = k * 2.399, rr = k ? 2.1 + 1.0 * (k % 3) : 0, el = Math.asin(Math.min(0.97, rr / 4.6));
    const x = Math.sin(a) * rr, z = Math.cos(a) * rr, y = 5.6 + 4.6 * 0.62 * Math.cos(el);
    B.add(new THREE.SphereGeometry(0.55, 7, 3), DOT, 0, M4(x, y, z, 1, 0.3, 1, Math.atan2(z, 4.6 * 0.62) * 0.9, 0, -Math.atan2(x, 4.6 * 0.62) * 0.9));
  }
  return B.done();
}
function grass() {
  const B = builder();
  for (let k = 0; k < 6; k++) {
    const a = k * 1.05 + 0.3 * (k % 2), h = 4.6 + 2.2 * ((k * 0.618) % 1);
    B.add(new THREE.ConeGeometry(0.42, h, 3).translate(0, h / 2, 0), k % 2 ? GRASS : GRASS2, 1, M4(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5, 1, 1, 0.35, Math.sin(a) * 0.25, a, -Math.cos(a) * 0.25));
  }
  return B.done();
}
function acorn() {
  const B = builder();
  B.add(new THREE.SphereGeometry(1, 10, 8), NUT, 0, M4(0, 1.25, 0, 1.05, 1.35, 1.05));
  B.add(new THREE.SphereGeometry(1.12, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), NUTCAP, 7, M4(0, 2.0, 0, 1, 0.75, 1));
  B.add(new THREE.CylinderGeometry(0.12, 0.16, 0.7, 5), NUTCAP, 7, M4(0, 2.95, 0));
  return B.done();
}
// a ladybird the size of a car: a red dome with black spots, a black head, six legs that walk
function ladybird() {
  const B = builder(), RED = [0.92, 0.07, 0.04], BLK = [0.02, 0.02, 0.025];
  B.add(new THREE.SphereGeometry(2.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), RED, 0, M4(0, 0.7, 0, 1, 0.8, 1.25));
  B.add(new THREE.CylinderGeometry(2.2, 2.2, 0.2, 16), BLK, 7, M4(0, 0.7, 0, 1, 1, 1.25));
  B.add(new THREE.BoxGeometry(0.08, 0.02, 5.3), BLK, 7, M4(0, 0.7 + 1.77, 0, 1, 1, 1));
  for (const [x, z] of [[0.9, 0.9], [-0.9, 0.9], [1.2, -0.6], [-1.2, -0.6], [0.6, -1.8], [-0.6, -1.8], [0, 1.9]]) {
    const y = 0.7 + 1.76 * Math.sqrt(Math.max(0, 1 - (x / 2.2) ** 2 - (z / 2.75) ** 2));
    B.add(new THREE.SphereGeometry(0.45, 8, 3), BLK, 7, M4(x, y - 0.05, z, 1, 0.35, 1, -z * 0.25, 0, x * 0.3));
  }
  B.add(new THREE.SphereGeometry(0.95, 12, 8), BLK, 7, M4(0, 0.95, 2.7, 1.1, 0.8, 0.8));
  for (const s of [-1, 1]) { B.add(new THREE.SphereGeometry(0.22, 7, 5), DOT, 0, M4(s * 0.45, 1.25, 3.3)); B.add(new THREE.CylinderGeometry(0.05, 0.05, 1.2, 4), BLK, 7, M4(s * 0.35, 1.7, 3.3, 1, 1, 1, -0.7, 0, s * 0.4)); }
  for (const s of [-1, 1]) for (const z of [-1.1, 0.2, 1.4]) B.add(new THREE.CylinderGeometry(0.11, 0.08, 1.6, 5), BLK, 7, M4(s * 2.05, 0.45, z, 1, 1, 1, 0, 0, s * 0.9));
  return B.done();
}

// ---------------------------------------------------------------- the world's things
// kinds: what is drawn (one instanced mesh each), how thick on the ground (one per `per` m²), how far from the duck
// they are drawn (near, m, plus `up` times the duck's height), the most drawn at once, size range, solid radius
export function createBramble({ wd, F, src, bodies, lite = false }) {
  const r = wd.r, c = wd.c, lat = wd.lat;
  // the game's vehicle material again (same program), with wheels of its own that never turn
  const sm = src.material, material = new THREE.ShaderMaterial({ glslVersion: sm.glslVersion, defines: { ...sm.defines }, vertexShader: sm.vertexShader, fragmentShader: sm.fragmentShader, side: sm.side,
    uniforms: { ...sm.uniforms, uWh: { value: Array.from({ length: sm.uniforms.uWh.value.length }, () => new THREE.Vector4()) }, uEar: { value: 0 } } });
  const nh = c.clone().multiplyScalar(-1).normalize();             // the point that faces home: where the duck lands
  const up0 = new V3(0, 1, 0), e1 = new V3().crossVectors(nh, up0).normalize(), e2 = new V3().crossVectors(nh, e1);
  const dirAt = (a, b, out = new V3()) => out.copy(nh).multiplyScalar(Math.cos(Math.hypot(a, b))).addScaledVector(e1, Math.sin(Math.hypot(a, b)) * (a / (Math.hypot(a, b) || 1))).addScaledVector(e2, Math.sin(Math.hypot(a, b)) * (b / (Math.hypot(a, b) || 1))).normalize();
  // the gem's clearing: 140 m from the landing point, on a little rise of the ground; its ring of flowers
  const gemDir = dirAt(140 / r, 40 / r), gemU = gemDir.clone().multiplyScalar(radiusAt(gemDir.x, gemDir.y, gemDir.z, r, lat) + 2.2).add(c);
  const KINDS = [
    { id: 'tree', geo: [tree(LEAF, LEAF2), tree(LEAF2, LEAF), tree(LEAF, BLOSSOM)], per: 2600, near: 320, up: 3, max: 110, s: [0.8, 1.25], solid: 1.45 },
    { id: 'flower', geo: PETALS.map((p) => flower(p)), per: 330, near: 170, up: 2, max: 300, s: [0.75, 1.2], solid: 0 },   // (thin stems: walked through; solid, the duck caught on them a second or two)
    { id: 'mushroom', geo: [mushroom()], per: 5200, near: 240, up: 2, max: 60, s: [0.7, 1.3], solid: 1.3 },
    { id: 'grass', geo: [grass()], per: 120, near: 90, up: 1, max: 450, s: [0.7, 1.35], solid: 0 },
    { id: 'acorn', geo: [acorn()], per: 2600, near: 150, up: 1, max: 50, s: [0.85, 1.2], solid: 1.2 },
  ].map((K) => (lite ? { ...K, max: Math.round(K.max * 0.55), near: K.near * 0.8 } : K));
  let seed = 7051; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const area = 4 * Math.PI * r * r, d = new V3(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), sc = new V3();
  // each thing: its direction from the centre (x, y, z), its ground radius, its turn, size and look (a list per kind)
  for (const K of KINDS) {
    const n = Math.round(area / K.per), L = new Float32Array(n * 7); let j = 0;
    for (let i = 0; i < n; i++) {
      // even spread with a little shake: points along a spiral round the ball (Fibonacci), each moved within its cell
      const y = 1 - 2 * (i + 0.5) / n, rr = Math.sqrt(1 - y * y), a = i * 2.399963 + rnd() * 0.6;
      d.set(Math.cos(a) * rr, y, Math.sin(a) * rr).add(new V3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(Math.sqrt(K.per) / r * 0.9)).normalize();
      const g = d.angleTo(gemDir) * r;
      if (g < (K.id === 'grass' ? 9 : K.id === 'flower' ? 26 : 34)) continue;   // the gem's clearing
      if (d.angleTo(nh) * r < (K.id === 'grass' || K.id === 'flower' ? 6 : 22)) continue;   // where the duck comes down
      L[j++] = d.x; L[j++] = d.y; L[j++] = d.z; L[j++] = radiusAt(d.x, d.y, d.z, r, lat) - 0.15;
      L[j++] = rnd() * 6.2832; L[j++] = K.s[0] + (K.s[1] - K.s[0]) * rnd(); L[j++] = Math.floor(rnd() * K.geo.length);
    }
    K.list = L; K.n = j / 7;
  }
  // the clearing's ring: twelve flowers round the gem, and two trees beyond them
  { const F0 = KINDS[1], T0 = KINDS[0], tg = new V3().crossVectors(gemDir, nh).normalize(), bt = new V3().crossVectors(gemDir, tg), add = (K, ang, dist, s, v) => {
      const L2 = new Float32Array(K.list.length + 7); L2.set(K.list.subarray(0, K.n * 7));
      d.copy(gemDir).multiplyScalar(r).addScaledVector(tg, Math.cos(ang) * dist).addScaledVector(bt, Math.sin(ang) * dist).normalize();
      L2.set([d.x, d.y, d.z, radiusAt(d.x, d.y, d.z, r, lat) - 0.15, ang + 1.6, s, v], K.n * 7); K.list = L2; K.n++;
    };
    for (let k = 0; k < 12; k++) add(F0, k * 0.5236, 15 + 2 * (k % 2), 0.95 + 0.12 * (k % 3), k % 4);
    add(T0, 0.6, 40, 1.15, 2); add(T0, 3.9, 44, 1.2, 0); }

  // one instanced mesh per kind and look
  const group = new THREE.Group(); group.visible = false;
  for (const K of KINDS) {
    K.meshes = K.geo.map((g) => { const im = new THREE.InstancedMesh(g, material, K.max); im.count = 0; im.frustumCulled = false; group.add(im); return im; });
    K.solids = [];
  }
  // the ladybirds: three, each walking slow loops round its own spot
  const lb = new THREE.InstancedMesh(ladybird(), material, 3); lb.frustumCulled = false; group.add(lb);
  const bugs = [0, 1, 2].map((i) => ({ home: dirAt((60 + 50 * i) / r, (-70 + 80 * i) / r), R: 14 + 6 * i, w: (i % 2 ? -1 : 1) * (0.06 + 0.02 * i), a: i * 2, pos: new V3() }));
  // solid things near the duck (stems, trunks, mushrooms, acorns, the ladybirds): spheres in the game's bodies
  const NB = 32, pool = []; for (let i = 0; i < NB; i++) { const b = { x: 0, y: -1e9, z: 0, r: 0 }; pool.push(b); bodies.push(b); }
  const solidU = []; for (let i = 0; i < NB; i++) solidU.push({ u: new V3(), r: 0 });
  let nSolid = 0;

  const duckU = new V3(), lastU = new V3(1e9, 0, 0), hv = new V3(), Q0 = new THREE.Quaternion();
  const orient = (dir, yaw, out) => out.setFromUnitVectors(up0, dir).multiply(Q0.setFromAxisAngle(up0, yaw));
  // the nearest things of each kind into their meshes (and the solid ones into the pool)
  function refill(height) {
    nSolid = 0;
    for (const K of KINDS) {
      const reach = K.near + K.up * height, cosR = Math.cos(Math.min(Math.PI, reach / r)), L = K.list, pick = [];
      for (let i = 0; i < K.n; i++) {
        const o = i * 7, cd = L[o] * duckU.x + L[o + 1] * duckU.y + L[o + 2] * duckU.z;
        if (cd > cosR) pick.push(i, cd);
      }
      let order = [];
      for (let k = 0; k < pick.length; k += 2) order.push(k);
      if (order.length > K.max) order = order.sort((a, b) => pick[b + 1] - pick[a + 1]).slice(0, K.max);
      for (const im of K.meshes) im.count = 0;
      for (const k of order) {
        const i = pick[k], o = i * 7, im = K.meshes[L[o + 6]];
        d.set(L[o], L[o + 1], L[o + 2]); const s = L[o + 5];
        m.compose(hv.copy(d).multiplyScalar(L[o + 3]), orient(d, L[o + 4], q), sc.set(s, s, s));
        im.setMatrixAt(im.count++, m);
        if (K.solid && nSolid < NB - 3 && pick[k + 1] > Math.cos(45 / r)) { const S = solidU[nSolid++]; S.u.copy(d).multiplyScalar(L[o + 3] + 0.7 * s).add(c); S.r = K.solid * s; }
      }
      for (const im of K.meshes) im.instanceMatrix.needsUpdate = true;
    }
  }
  const gp = new V3();
  // once a frame: where the group is, what is near, the ladybirds' steps
  function update(dt, camera, cur, P) {
    const here = !!cur && cur.id === wd.id;
    group.visible = here || (camera && F.toUniverse(gp.copy(camera.position)).distanceTo(c) < r + 60000);
    if (!group.visible) { for (const b of pool) b.y = -1e9; return; }
    F.toGame(gp.copy(c)); group.position.copy(gp); group.quaternion.copy(F.turned ? F.q : Q0.identity()); group.updateMatrixWorld(true);
    F.toUniverse(duckU.copy(P.pos)).sub(c); const h = Math.max(0, duckU.length() - r); duckU.normalize();
    if (duckU.distanceTo(lastU) * r > Math.max(10, h * 0.15)) { lastU.copy(duckU); refill(Math.min(h, 4000)); }
    // the ladybirds
    for (let i = 0; i < bugs.length; i++) {
      const B = bugs[i]; B.a += B.w * dt;
      const tg = new V3().crossVectors(B.home, nh).normalize(), bt = new V3().crossVectors(B.home, tg);
      d.copy(B.home).multiplyScalar(r).addScaledVector(tg, Math.cos(B.a) * B.R).addScaledVector(bt, Math.sin(B.a) * B.R).normalize();
      const fw = tg.clone().multiplyScalar(-Math.sin(B.a) * Math.sign(B.w)).addScaledVector(bt, Math.cos(B.a) * Math.sign(B.w));
      const gr = radiusAt(d.x, d.y, d.z, r, lat); B.pos.copy(d).multiplyScalar(gr);
      const ux = d, zx = fw.addScaledVector(ux, -fw.dot(ux)).normalize(), xx = new V3().crossVectors(ux, zx);
      m.makeBasis(xx, ux, zx).setPosition(B.pos); m.multiply(new THREE.Matrix4().makeTranslation(0, 0.05 * Math.abs(Math.sin(B.a * 60)), 0)).scale(sc.set(1.15, 1.15, 1.15));
      lb.setMatrixAt(i, m);
    }
    lb.instanceMatrix.needsUpdate = true;
    // the solid spheres, in the game's coordinates of this instant
    for (let i = 0; i < NB; i++) {
      const b = pool[i];
      const k = i - nSolid;
      if (!api.solid) { b.y = -1e9; b.r = 0; }
      else if (k < 0) { F.toGame(gp.copy(solidU[i].u)); b.x = gp.x; b.y = gp.y; b.z = gp.z; b.r = solidU[i].r; }
      else if (k < bugs.length && here) { F.toGame(gp.copy(bugs[k].pos).addScaledVector(d.copy(bugs[k].pos).normalize(), 1.2).add(c)); b.x = gp.x; b.y = gp.y; b.z = gp.z; b.r = 2.4; }
      else { b.y = -1e9; b.r = 0; }
    }
  }
  const api = { group, update, gemU, gemDir, nh, kinds: KINDS, solid: true, refill: () => lastU.set(1e9, 0, 0) };
  return api;
}
