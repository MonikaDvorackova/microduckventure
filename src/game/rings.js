// ============================================================================
// Ring trails: chains of glowing rings to thread at speed. Each ring gives a surge of speed and one more note
// of a rising scale; a whole trail gives a fanfare. They lean towards the current goal, so following them helps.
// Under water for the swimmer, in the sky for the flyer. Trails live in slots that wrap around the player, so
// there are always some around, wherever the duck goes. No fail state: a missed ring just waits.
// ============================================================================
import * as THREE from 'three';
import { G, GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';
import { terrain, O as TO } from '../world/terrain.js';
import { sin, cos, floor, min, max, hypot, atan2, ihash, TAU } from '../core/math.js';

const V_RING = /* glsl */`
${GLSL_COMMON}
in vec4 iA;   // centre, radius
in vec4 iB;   // facing (unit), state: 0 waiting, > 0 the time it was threaded
in vec4 iC;   // how far along its trail (0..1), is it the next one (0 / 1), medium (0 sea, 1 sky), on (0 / 1)
out vec3 vWp; out vec3 vN; flat out vec4 vS; out float vTube;
void main() {
  float age = iB.w > 0. ? uTime - iB.w : -1.;
  float pop = age >= 0. ? 1. + 2.2 * (1. - exp(-age * 7.)) : 1.;       // a threaded ring bursts outwards
  float show = iC.w * (age < 0. ? 1. : ss(.5, .0, age));
  float pulse = 1. + .06 * sin(uTime * 3.2 + iC.x * 9.) + .16 * iC.y * (.5 + .5 * sin(uTime * 7.));
  // the torus lies in its xy plane; build a frame around the facing direction
  vec3 f = iB.xyz, u = normalize(cross(abs(f.y) > .95 ? vec3(1., 0., 0.) : vec3(0., 1., 0.), f)), r = cross(f, u);
  vec3 l = position; float tube = length(vec2(length(l.xy) - 1., l.z));
  vec3 ring = normalize(vec3(l.xy, 0.));
  vec3 lp = ring * pop * pulse + (l - ring) * (1. + .6 * iC.y) * (age >= 0. ? max(0., 1. - age * 2.) : 1.);
  vec3 w = iA.xyz + (u * lp.x + r * lp.y + f * lp.z) * iA.w * (show > 0. ? 1. : 0.);
  vWp = w; vN = u * normal.x + r * normal.y + f * normal.z; vS = vec4(iC.x, iC.y, iC.z, show); vTube = tube;
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(w), 1.);
}`;
const F_RING = /* glsl */`
${GLSL_COMMON}
layout(location = 0) out highp vec4 fragColor;
in vec3 vWp; in vec3 vN; flat in vec4 vS; in float vTube;
void main() {
  if (vS.w <= 0.) discard;
  vec3 V = normalize(uCam - vWp); float d = length(vWp - uCam);
  float rim = pow(1. - abs(dot(normalize(vN), V)), 1.5);
  // sea rings are warm gold (it carries through the blue), sky rings white-gold
  vec3 col = mix(vec3(1., .62, .14), vec3(1., .86, .42), vS.z) * mix(1., 1.35, vS.x);
  float glow = (.55 + 1.6 * rim) * (1. + 1.4 * vS.y);
  // light that reaches the eye: its own glow, thinned by the water or the air in between
  float reach = vS.z > .5 ? exp(-d * .00035) : exp(-d * .014);
  fragColor = vec4(col * glow * reach * vS.w * (vS.z > .5 ? 2.2 : 3.2), 0.);
}`;

const PENTA = [0, 2, 4, 7, 9];

export function createRings({ scene, Q, on = {} }) {
  const tier = Q.tier;
  // two families of trail slots: [tile size, slots per side, rings per trail, spacing, ring radius, medium]
  const FAM = [
    { tile: 420, side: 3, n: 10, step: 13, rad: 2.7, sky: 0 },
    { tile: 3300, side: 3, n: 12, step: 62, rad: 11, sky: 1 },
  ];
  const NT = FAM.reduce((a, f) => a + f.side * f.side, 0), MAXR = 12, CAP = NT * MAXR;
  const geo = new THREE.InstancedBufferGeometry(), torus = new THREE.TorusGeometry(1, 0.062, tier > 1 ? 5 : 8, tier > 1 ? 24 : 40);
  geo.index = torus.index; geo.setAttribute('position', torus.attributes.position); geo.setAttribute('normal', torus.attributes.normal);
  const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(CAP * 12), 12); buf.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iA', new THREE.InterleavedBufferAttribute(buf, 4, 0)); geo.setAttribute('iB', new THREE.InterleavedBufferAttribute(buf, 4, 4)); geo.setAttribute('iC', new THREE.InterleavedBufferAttribute(buf, 4, 8));
  geo.instanceCount = CAP; geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const mesh = new THREE.Mesh(geo, worldMaterial({ vert: V_RING, frag: F_RING, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation }));
  mesh.frustumCulled = false; mesh.renderOrder = 28; scene.add(mesh);
  const a = buf.array;

  // trails: slot i of family f; its rings are instances [i * MAXR, i * MAXR + n)
  const trails = [];
  let base = 0;
  for (const f of FAM) for (let k = 0; k < f.side * f.side; k++) {
    const c = f.tile / f.side;
    trails.push({ f, i: base++, hx: ((k % f.side) + 0.2 + 0.6 * ihash(k, 1, f.tile)) * c, hz: (floor(k / f.side) + 0.2 + 0.6 * ihash(k, 2, f.tile)) * c, kx: 1 << 30, kz: 1 << 30, on: false, left: 0, cx: 0, cy: 0, cz: 0, got: new Uint8Array(MAXR) });
  }
  let dirty = false, combo = 0, comboT = 0, total = 0;
  const last = new THREE.Vector3(); let hasLast = false;

  function build(t, kx, kz, goal) {
    const f = t.f, x0 = t.hx + kx * f.tile, z0 = t.hz + kz * f.tile, seed = ihash(kx * 7 + t.i, kz * 13 - t.i, 5);
    // lean towards the goal, with a meander
    const toGoal = goal ? atan2(goal.x - x0, -(goal.z - z0)) : seed * TAU, th0 = toGoal + (ihash(kx, kz, t.i) - 0.5) * 1.6, ph = seed * 9, hb = 90 + 380 * ihash(kz, kx, t.i + 3);
    let x = x0, z = z0, ok = ihash(kx + t.i * 3, kz, 11) < 0.8 && hypot(x0, z0) > (f.sky ? 300 : 45);
    t.cx = 0; t.cy = 0; t.cz = 0;
    for (let i = 0; i < f.n && ok; i++) {
      const th = th0 + 0.55 * sin(i * 0.5 + ph), o = (t.i * MAXR + i) * 12;
      const h = terrain(x, z); let y;
      if (f.sky) y = max(hb + 55 * sin(i * 0.4 + ph * 2), h + 45, 30);
      else { if (TO[4] > 0.01 || h > -10) { ok = false; break; } y = min(h + 4.5 + 2.5 * sin(i * 0.7 + ph), -5.5); if (y < h + 3.2) { ok = false; break; } }
      a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = f.rad;
      a[o + 7] = 0; a[o + 8] = i / (f.n - 1); a[o + 9] = 0; a[o + 10] = f.sky; a[o + 11] = 1;
      t.cx += x / f.n; t.cy += y / f.n; t.cz += z / f.n;
      x += sin(th) * f.step; z -= cos(th) * f.step;
    }
    // each ring faces along the trail
    for (let i = 0; i < f.n && ok; i++) {
      const o = (t.i * MAXR + i) * 12, p = (t.i * MAXR + max(i - 1, 0)) * 12, q = (t.i * MAXR + min(i + 1, f.n - 1)) * 12;
      const dx = a[q] - a[p], dy = a[q + 1] - a[p + 1], dz = a[q + 2] - a[p + 2], l = hypot(dx, dy, dz) || 1;
      a[o + 4] = dx / l; a[o + 5] = dy / l; a[o + 6] = dz / l;
    }
    for (let i = ok ? f.n : 0; i < MAXR; i++) a[(t.i * MAXR + i) * 12 + 11] = 0;
    t.on = ok; t.left = ok ? f.n : 0; t.got.fill(0); dirty = true;
  }

  function update(dt, P, camera, goal) {
    const show = P.size < 1.5 && (P.can.swim || P.can.fly) && camera.position.y < 9000;
    mesh.visible = show; if (!show) { hasLast = false; return; }
    const px = P.pos.x, py = P.pos.y, pz = P.pos.z, now = G.uTime.value;
    if (!hasLast || last.distanceToSquared(P.pos) > 1e6) last.copy(P.pos);
    hasLast = true;
    comboT -= dt; if (comboT <= 0) combo = 0;
    for (const t of trails) {
      const f = t.f, kx = floor((px - t.hx) / f.tile + 0.5), kz = floor((pz - t.hz) / f.tile + 0.5);
      if (kx !== t.kx || kz !== t.kz) { t.kx = kx; t.kz = kz; build(t, kx, kz, f.sky ? (P.can.fly ? goal : null) : goal); }
      if (!t.on || (f.sky ? !P.can.fly : !P.can.swim)) continue;
      const reach = f.n * f.step * 0.75 + 30;
      if (hypot(px - t.cx, py - t.cy, pz - t.cz) > reach) continue;
      // which ring is next (the first not yet threaded) glows brighter
      let next = -1;
      for (let i = 0; i < f.n; i++) {
        const o = (t.i * MAXR + i) * 12;
        if (t.got[i]) { if (a[o + 9]) { a[o + 9] = 0; dirty = true; } continue; }
        if (next < 0) next = i;
        const isNext = next === i ? 1 : 0; if (a[o + 9] !== isNext) { a[o + 9] = isNext; dirty = true; }
        // did the duck pass through it this frame? (the path from the last frame crosses the ring's disc)
        const cx = a[o], cy = a[o + 1], cz = a[o + 2], nx = a[o + 4], ny = a[o + 5], nz = a[o + 6], R = f.rad * 1.12 + 0.7 * P.size;
        const d0 = (last.x - cx) * nx + (last.y - cy) * ny + (last.z - cz) * nz, d1 = (px - cx) * nx + (py - cy) * ny + (pz - cz) * nz;
        let hit = false;
        if (d0 * d1 <= 0 && d0 !== d1) { const k = d0 / (d0 - d1), hx = last.x + (px - last.x) * k - cx, hy = last.y + (py - last.y) * k - cy, hz = last.z + (pz - last.z) * k - cz; hit = hx * hx + hy * hy + hz * hz < R * R; }
        if (!hit) continue;
        t.got[i] = 1; t.left--; a[o + 7] = now; dirty = true; total++;
        combo = comboT > 0 ? combo + 1 : 1; comboT = f.sky ? 3.2 : 2.6;
        on.ring?.(combo, f.sky, total);
        if (t.left === 0) { on.trail?.(f.n, f.sky, total); t.on = false; }
      }
    }
    last.copy(P.pos);
    if (dirty) { buf.needsUpdate = true; dirty = false; }
  }
  return { mesh, update, trails, note: (i) => 523.25 * Math.pow(2, (PENTA[(i - 1) % 5] + 12 * floor((i - 1) / 5)) / 12), get total() { return total; }, set total(v) { total = v; } };
}
