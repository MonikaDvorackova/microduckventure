// ============================================================================
// Ground flora: a carpet of small sea plants on the sea floor (sea-grass tufts, magenta and purple ground cover
// with glowing tips, a few orange anemones, fan corals and feather plants), in patches with bare sand between.
// They sway in the current and part around the duck.
// The ground-cover carpets, the blade shapes and the leaf shading are after Abyssal Garden (source/src/world.js
// "ground cover", source/src/shaders.js leaf shading), Copyright (c) 2026 Maksymilian Dendura, MIT licence.
// Changed for this game: patches live in slots on a square that wraps around the camera (as in sea.js and
// sealife.js) and are placed from terrain(x, z) when a slot wraps; the living plants are then packed into the
// instance lists again (nothing is written while the camera stays among the same slots) and the vertex shader
// drops those out of view or out of range.
// ============================================================================
import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';
import { terrain, O as TO, PIT, pitDist } from '../world/terrain.js';
import { rnd, rr, rseed, TAU, floor, cos, sin, sqrt, max, hypot, ihash, sstep, vnoise } from '../core/math.js';

const OUT = /* glsl */`layout(location = 0) out highp vec4 fragColor;`;

// per instance: iP = x, ground y, z, height (0 = no plant); iQ = turn, kind, width, seed
// kinds: 0 sea grass, 1 olive grass, 2 magenta carpet, 3 purple carpet, 4 orange anemone, 5 purple fan, 6 red fan, 7 feather
const V_INST = /* glsl */`
in vec4 iP; in vec4 iQ;
uniform float uFloraFar;
out vec3 vWp; out vec3 vN; out vec3 vCol; out vec2 vUv; flat out vec3 vK;
// how much of the plant is drawn: 0 when out of range, out of view or thinned out by the adaptive quality
float keep(float m) {
  if (iP.w <= 0.) return 0.;
  float far = uFloraFar * uDet;
  vec3 c = (viewMatrix * vec4(iP.xyz, 1.)).xyz;
  float d = length(c), w = -c.z + m;
  if (d > far || w < 0. || abs(c.x) * projectionMatrix[0][0] > w * 1.15 + m * projectionMatrix[0][0] || abs(c.y) * projectionMatrix[1][1] > w * 1.15 + m * projectionMatrix[1][1]) return 0.;
  if (hs(iQ.w * 91.3) > .3 + .7 * uDet) return 0.;
  return 1. - ss(far * .62, far, d);
}
// the current: a slow sway shared by the floor, with gusts rolling across it
vec2 sway(vec2 p, float t) {
  float ph = dot(p, vec2(.23, .14));
  return vec2(.3, .12) + .5 * vec2(sin(t * .9 + ph) + .45 * sin(t * 2.3 + ph * 2.9), cos(t * .7 + ph * 1.3) + .45 * cos(t * 1.9 + ph * 2.2));
}
// the duck parts the plants and presses them down
vec3 part(vec3 p, float v, float len) {
  vec3 dv = p - uDuck.xyz; float dh = length(dv.xz);
  float push = ss(1.5 * uDuck.w, .2 * uDuck.w, dh) * ss(2.2 * uDuck.w, .7 * uDuck.w, abs(dv.y)) * v;
  float o = push * min(.6 * uDuck.w, len * 1.1); // (a blade bends over: it never stretches past its length)
  return p + vec3(dv.x / max(dh, .05) * o, -push * len * .5, dv.z / max(dh, .05) * o);
}
vec3 floraCol(int k, float s) {
  if (k == 0) return mix(vec3(.14, .42, .08), vec3(.30, .58, .12), s);
  if (k == 1) return mix(vec3(.32, .33, .08), vec3(.46, .40, .11), s);
  if (k == 2) return mix(vec3(.95, .06, .45), vec3(1., .25, .62), s);
  if (k == 3) return mix(vec3(.40, .10, .70), vec3(.58, .22, .85), s);
  if (k == 4) return mix(vec3(.90, .32, .06), vec3(1., .55, .15), s);
  if (k == 5) return mix(vec3(.55, .08, .78), vec3(.78, .18, .85), s);
  if (k == 6) return mix(vec3(.95, .22, .08), vec3(1., .50, .10), s);
  return mix(vec3(1., .55, .12), vec3(1., .78, .30), s);
}
`;

// ---- tufts: a few blades from one root, each a strip bent by its lean
const V_TUFT = /* glsl */`
${GLSL_COMMON}
in vec4 aB;   // side (-1, 1), height along the blade (0 root .. 1 tip), blade turn, blade seed
in vec4 aC;   // lean, length, root offset (x, z, in tuft heights)
${V_INST}
void main() {
  int kind = int(iQ.y + .5);
  float K = keep(iP.w * 1.5 + .3);
  if (K <= 0.) { gl_Position = vec4(0., 0., 2., 1.); return; }
  float u = aB.x, v = aB.y, s = iQ.w, H = iP.w * K, yaw = iQ.x + aB.z;
  float car = kind == 2 || kind == 3 ? 1. : 0., ane = kind == 4 ? 1. : 0.;
  float lean = aC.x * (.55 + .2 * car + 1.1 * ane), len = H * aC.y;
  vec3 dir = vec3(cos(yaw), 0., sin(yaw)), side = vec3(-dir.z, 0., dir.x);
  vec3 p = iP.xyz + vec3(aC.z, 0., aC.w) * mix(H * .3, 1., car) + dir * (lean * len * v * v * 1.1) + vec3(0., len * v * (1. - .35 * lean * v), 0.);
  vec3 T = dir * (lean * len * 2.2 * v) + vec3(0., len * (1. - .7 * lean * v), 0.);
  float wd = iQ.z * (car + ane > 0. ? pow(sin(3.14159 * min(v * .85 + .15, 1.)), .5) : pow(1. - v * .92, .8));
  p += side * (u * wd);
  vec2 sw = sway(iP.xz, uTime + s * 2.) * (.16 + .1 * hs(aB.w * 7.)) * len * v * v * (1. - .5 * car);
  p.xz += sw;
  p = part(p, v, len);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  vWp = p; vN = normalize(normalize(cross(T, side)) + side * u * .6); vUv = vec2(u, v);
  vec3 c = floraCol(kind, fract(s * 7.13 + aB.w * .3));
  vCol = c * mix(.35, 1., v) + (car + ane) * c * vec3(.25, .35, .4) * ss(.6, 1., v);
  vK = vec3(float(kind), car * (.5 + .5 * hs(s * 13.)) + ane * .6 + .08, .55 + .35 * car);
}`;

// ---- fans and feathers: one grid, bent into a fan (a lacy sector) or a feather (a rib with barbs)
const V_FAN = /* glsl */`
${GLSL_COMMON}
in vec2 aG;   // across (-1, 1), up (0 .. 1)
${V_INST}
void main() {
  int kind = int(iQ.y + .5);
  float K = keep(iP.w * 1.2 + .3);
  if (K <= 0.) { gl_Position = vec4(0., 0., 2., 1.); return; }
  float u = aG.x, v = aG.y, s = iQ.w, H = iP.w * K, yaw = iQ.x;
  vec3 dir = vec3(cos(yaw), 0., sin(yaw)), side = vec3(-dir.z, 0., dir.x);
  vec3 q;
  if (kind == 7) q = vec3(u * iQ.z * pow(sin(3.14159 * (.12 + .88 * v)), .7) * ss(.05, .3, v), v, 0.);
  else { float a = u * (.7 + .3 * s), r = ss(0., .12, v) * v; q = vec3(sin(a) * r * iQ.z, cos(a) * r * (1. - .1 * u * u), (1. - cos(a)) * r * .15); }
  vec3 p = iP.xyz + (side * q.x + vec3(0., q.y, 0.) + dir * q.z) * H;
  vec2 sw = sway(iP.xz, uTime + s * 3.) * .16 * H * v * v;
  p.xz += dir.xz * dot(sw, dir.xz) + side.xz * dot(sw, side.xz) * .3;
  p = part(p, v, H);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  vWp = p; vN = normalize(dir - side * q.x * .4 * (kind == 7 ? 0. : 1.) - vec3(0., .15, 0.)); vUv = vec2(u, v);
  vec3 c = floraCol(kind, s);
  vCol = c * mix(.45, 1.05, v);
  vK = vec3(float(kind), kind == 7 ? .4 : .7, .7);
}`;

const F_FLORA = /* glsl */`
${GLSL_COMMON}${OUT}
in vec3 vWp; in vec3 vN; in vec3 vCol; in vec2 vUv; flat in vec3 vK;
void main() {
  float dist = length(vWp - uCam);
#ifdef FAN
  if (vK.x > 6.5) { // feather: a rib, barbs slanting up
    float au = abs(vUv.x), b = fract(vUv.y * 24. - au * 4.);
    if (au > .12 && b > .45 + min(fwidth(vUv.y * 24.) * .5, .4)) discard;
  } else { // fan: a net of branches that multiply outwards, cross-linked
    float a = vUv.x * (2. + 4. * vUv.y), r = vUv.y * 7. + sin(vUv.x * 13.) * .3;
    float la = abs(fract(a) - .5), lr = abs(fract(r) - .5), fa = fwidth(a), fr = fwidth(r);
    if (vUv.y > .1 && la < .5 - max(.07, fa * 1.2) && lr < .5 - max(.05, fr * 1.2) && abs(vUv.x) < .94) discard;
  }
#endif
  // a plant right at the lens dissolves instead of filling the view
  if (dist < 1. && ign(gl_FragCoord.xy) > (dist - .35) / .65) discard;
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  n = normalize(n + vec3(0., 1.1, 0.));
  vec3 E = sunE(vWp.y);
  float ca = caus2(vWp, dist), ndl = dot(n, uSun), ao = mix(.35, 1., vUv.y);
  float tr = (max(-ndl, 0.) * .85 + .15) * vK.z;
  vec3 am = (amb(vWp, n, 1.) + amb(vWp, -n, 1.) * vK.z * .5 + sideLight(vWp, n, .8) * .6) * ao;
  vec3 c = E * (.1 + ca * 1.15) * vCol * (max(ndl, 0.) + tr) * ao + vCol * am;
  // a faint glow, brightest at the tips (the carpets, the feathers)
  c += vCol * vK.y * (.012 + 1.6 * dot(am + E * .25, vec3(.1, .5, .5))) * (.25 + .75 * vUv.y * vUv.y);
  c += vCol * vK.y * (.02 + ss(.78, 1., vUv.y) * .1); // a faint glow of their own, brightest at the tips
  fragColor = fin(applyMedium(c, vWp));
}`;

export function createFlora(ctx) {
  const { Q, scene, G } = ctx;
  const group = new THREE.Group(); scene.add(group);
  // per tier (High, Medium, Low, software): square side, slots per side, tufts, carpet clumps and fans per slot,
  // draw distance, blades per tuft and per clump, rows per blade, fan grid
  const t = Q.soft ? 3 : Q.tier;
  const B = [96, 80, 56, 40][t], NS = [24, 20, 14, 10][t], PER = [20, 14, 10, 5][t], MPER = [10, 7, 5, 2][t], FPER = [3, 2, 1, 1][t];
  const FAR = [44, 36, 26, 18][t], NB = [9, 7, 6, 4][t], NM = [28, 18, 12, 8][t], ROWS = [4, 3, 3, 3][t], FR = [6, 5, 4, 4][t], FC = [7, 5, 5, 4][t];
  const NC = NS * NS, cs = B / NS;
  const uFloraFar = { value: FAR };

  const geo = (n, attrs, idx, per) => {
    const g = new THREE.InstancedBufferGeometry(), count = NC * per;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    for (const k in attrs) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(attrs[k][0]), attrs[k][1]));
    g.setIndex(idx);
    const P = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4), Qa = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    g.setAttribute('iP', P); g.setAttribute('iQ', Qa); g.instanceCount = 0;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    return { g, P, Q: Qa, p: new Float32Array(count * 4), q: new Float32Array(count * 4), per };
  };
  rseed(41);
  // a tuft (blades from about one root) or a carpet clump (many short blades rooted over a disc, in metres)
  const blades = (nb, rows, spread, per) => {
    const b4 = [], c4 = [], idx = []; let nv = 0;
    for (let b = 0; b < nb; b++) {
      const a = (b + rr(-0.35, 0.35)) * TAU / nb, s = rnd(), lean = rr(0.12, 0.85), len = b ? rr(0.5, 1) : 1, ra = rnd() * TAU, rd = b ? spread * sqrt(rr(0.03, 1)) : 0;
      for (let r = 0; r < rows; r++) for (const u of [-1, 1]) { b4.push(u, r / (rows - 1), a, s); c4.push(lean, len, cos(ra) * rd, sin(ra) * rd); }
      for (let r = 0; r < rows - 1; r++) { const o = nv + r * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
      nv += rows * 2;
    }
    return geo(nv, { aB: [b4, 4], aC: [c4, 4] }, idx, per);
  };
  const tuft = blades(NB, ROWS, 0.3, PER), mat = blades(NM, 3, 0.32, MPER);
  const fan = (() => {
    const g2 = [], idx = [];
    for (let r = 0; r < FR; r++) for (let c = 0; c < FC; c++) g2.push(c / (FC - 1) * 2 - 1, r / (FR - 1));
    for (let r = 0; r < FR - 1; r++) for (let c = 0; c < FC - 1; c++) { const o = r * FC + c; idx.push(o, o + 1, o + FC, o + 1, o + FC + 1, o + FC); }
    return geo(FR * FC, { aG: [g2, 2] }, idx, FPER);
  })();
  const lists = [tuft, mat, fan];
  const mats = [V_TUFT, V_FAN].map((vert, i) => worldMaterial({ vert, frag: F_FLORA, uniforms: { uFloraFar }, defines: i ? { FAN: 1 } : {}, side: THREE.DoubleSide }));
  for (const o of lists) { const m = new THREE.Mesh(o.g, mats[o === fan ? 1 : 0]); m.frustumCulled = false; group.add(m); }

  // slots: a jittered grid of patch centres on the square
  const sxz = new Float32Array(NC * 2), cell = new Int32Array(NC * 2).fill(1 << 30);
  for (let i = 0; i < NC; i++) { sxz[i * 2] = ((i % NS) + rr(0.2, 0.8)) * cs; sxz[i * 2 + 1] = (floor(i / NS) + rr(0.2, 0.8)) * cs; }
  const live = new Uint16Array(NC * 3), nLive = [0, 0, 0];
  const put = (o, i, k, x, y, z, h, yaw, kind, w, sd) => { const j = (i * o.per + k) * 4; o.p[j] = x; o.p[j + 1] = y; o.p[j + 2] = z; o.p[j + 3] = h; o.q[j] = yaw; o.q[j + 1] = kind; o.q[j + 2] = w; o.q[j + 3] = sd; };
  // what grows around one slot at its wrapped place
  function fillSlot(i, kx, kz) {
    const x0 = sxz[i * 2] + kx * B, z0 = sxz[i * 2 + 1] + kz * B;
    const R = (k, s) => ihash(i * 131 + k, kx * 7919 + kz * 104729 + s, 17);
    // patches: 0 a meadow of grass, 1 a carpet (magenta or purple), 2 a garden (fans, feathers, anemones, grass);
    // a slow noise sets which is common where, so neighbours look alike
    const zone = vnoise(x0 * 0.022 + 31.7, z0 * 0.022 - 5.3, 7), u = R(99, 1), home = 1 - sstep(14, 34, hypot(x0, z0));
    const pk = u < 0.15 + 0.6 * sstep(0.5, 0.75, zone) + 0.15 * home ? 1 : u > 0.8 - 0.25 * sstep(0.5, 0.2, zone) - 0.15 * home ? 2 : 0;
    const on = R(98, 2) < 0.72 + 0.23 * home, pr = pk === 1 ? 1 + 1.4 * R(97, 3) : 1.2 + 1.9 * R(97, 3);
    const purple = R(96, 4) < 0.4, olive = R(95, 5) < 0.3;
    const pd = pitDist(x0, z0), dens = 0.2 + 0.8 * sstep(PIT.r2 - 6, PIT.r2 + 14, pd);
    // the ground under a plant, or 1 where none grows (dry land, steep rock, thinned out in the pit)
    const at = (x, z, k) => { const y = terrain(x, z); return y < -1.2 && TO[4] < 0.02 && hypot(TO[1], TO[2]) < 0.62 && R(k, 9) < dens ? y : 1; };
    const low = (x, z) => 0.5 + 0.5 * sstep(1.5, 5, hypot(x, z)); // the start's ring stays clear
    const n = [0, 0, 0];
    for (let k = 0; k < PER; k++) {
      tuft.p[(i * PER + k) * 4 + 3] = 0;
      const stray = k >= PER - 3, a = R(k, 1) * TAU;
      if (!stray && (!on || (pk === 1 && k > PER * 0.3))) continue;
      const rad = stray ? cs * 0.7 * sqrt(R(k, 2)) : (pk === 1 ? pr + 0.3 : pr) * sqrt(R(k, 2)), x = x0 + cos(a) * rad, z = z0 + sin(a) * rad;
      const y = at(x, z, k); if (y > 0) continue;
      const kind = stray || pk < 2 ? (olive || R(k, 4) < 0.2 ? 1 : 0) : R(k, 4) < 0.35 ? 4 : 0;
      const h = kind === 4 ? 0.16 + 0.16 * R(k, 5) : 0.38 + 0.6 * R(k, 5) * R(k, 5);
      put(tuft, i, k, x, y - 0.06, z, h * low(x, z) * (stray ? 0.8 : 1), R(k, 6) * TAU, kind, kind === 4 ? 0.026 : 0.022 + 0.018 * R(k, 7), R(k, 8));
      n[0]++;
    }
    for (let k = 0; k < MPER; k++) {
      mat.p[(i * MPER + k) * 4 + 3] = 0;
      if (!on || (pk === 0 && k > 0) || (pk === 2 && k > 2)) continue;
      const a = R(30 + k, 1) * TAU, rad = pr * sqrt(R(30 + k, 2)), x = x0 + cos(a) * rad, z = z0 + sin(a) * rad;
      const y = at(x, z, 30 + k); if (y > 0) continue;
      put(mat, i, k, x, y - 0.05, z, (0.2 + 0.2 * R(30 + k, 5)) * low(x, z), R(30 + k, 6) * TAU, purple !== R(30 + k, 4) < 0.15 ? 3 : 2, 0.016 + 0.01 * R(30 + k, 7), R(30 + k, 8));
      n[1]++;
    }
    for (let k = 0; k < FPER; k++) {
      fan.p[(i * FPER + k) * 4 + 3] = 0;
      if (!on || R(50 + k, 1) > (pk === 2 ? 0.8 : pk === 0 ? 0.3 : 0.15)) continue;
      const a = R(50 + k, 2) * TAU, rad = pr * 0.8 * sqrt(R(50 + k, 3)), x = x0 + cos(a) * rad, z = z0 + sin(a) * rad;
      const y = at(x, z, 50 + k); if (y > 0) continue;
      const kind = pk === 0 ? 7 : R(50 + k, 4) < 0.3 ? 7 : R(50 + k, 4) < 0.65 ? 5 : 6;
      put(fan, i, k, x, y - 0.07, z, (kind === 7 ? 0.4 + 0.45 * R(50 + k, 5) : 0.55 + 0.8 * R(50 + k, 5)) * low(x, z), R(50 + k, 6) * TAU, kind, kind === 7 ? 0.11 + 0.05 * R(50 + k, 7) : 0.55 + 0.4 * R(50 + k, 7), R(50 + k, 8));
      n[2]++;
    }
    for (let j = 0; j < 3; j++) { nLive[j] += n[j] - live[i * 3 + j]; live[i * 3 + j] = n[j]; }
  }
  let wraps = 0;
  function update(dt, camera, P, env) {
    const cp = camera.position;
    const vis = cp.y < 20 && cp.y - terrain(cp.x, cp.z) < uFloraFar.value * G.uDet.value + 4;
    group.visible = vis;
    if (!vis) return false;
    // a slot that wraps lands at the far edge of the square, out of sight: at most 6 of those are filled per frame
    // (a column of slots wrapping at once is a few hundred terrain samples); slots within reach are filled at once
    let n = 0, spare = 6;
    const reach = Math.min(uFloraFar.value + 2, B / 2 - 1) ** 2;
    for (let i = 0; i < NC; i++) {
      const kx = floor((cp.x - sxz[i * 2]) / B + 0.5), kz = floor((cp.z - sxz[i * 2 + 1]) / B + 0.5);
      if (kx === cell[i * 2] && kz === cell[i * 2 + 1]) continue;
      const dx = sxz[i * 2] + kx * B - cp.x, dz = sxz[i * 2 + 1] + kz * B - cp.z;
      if (dx * dx + dz * dz > reach && spare-- <= 0) continue;
      n++;
      cell[i * 2] = kx; cell[i * 2 + 1] = kz;
      fillSlot(i, kx, kz);
    }
    // pack the living plants at the front of each list: only they are drawn
    if (n) for (const o of lists) {
      const p = o.p, q = o.q, PA = o.P.array, QA = o.Q.array; let m = 0;
      for (let j = 3; j < p.length; j += 4) if (p[j] > 0) { const a = j - 3, b = m * 4; PA[b] = p[a]; PA[b + 1] = p[a + 1]; PA[b + 2] = p[a + 2]; PA[b + 3] = p[j]; QA[b] = q[a]; QA[b + 1] = q[a + 1]; QA[b + 2] = q[a + 2]; QA[b + 3] = q[j]; m++; }
      o.g.instanceCount = m;
      for (const at of [o.P, o.Q]) { at.clearUpdateRanges(); at.addUpdateRange(0, max(m, 1) * 4); at.needsUpdate = true; }
    }
    wraps += n;
    return true;
  }
  const stats = () => ({ tier: t, slots: NC, tufts: nLive[0], clumps: nLive[1], fans: nLive[2], cap: NC * (PER + MPER + FPER), far: uFloraFar.value, wraps, tris: lists.map((o) => o.g.index.count / 3) });
  group.name = 'flora'; group.userData.stats = stats; // (tests find it by name)
  return { group, update, stats };
}
