import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';
import { terrain, WORLD } from '../world/terrain.js';
import { FLOAT } from './player.js';
import { sin, cos, min, max, abs, pow, floor, hypot, ihash, clamp, sstep, atan2, TAU, PI } from '../core/math.js';

const CELL = WORLD / 128, SIDE = 4, PERIOD = CELL * SIDE, NS = SIDE * SIDE, NP = WORLD / PERIOD; // 16 slots that wrap around the boat: always there within 1 km
// the ramp: length, width, height of the lip, how it curves up (1 = a flat plank)
const L = 14, W = 8, LIP = 3, EXP = 1.65, KEEL = 0.36, LIPV = LIP * EXP / L; // KEEL: the hull rides this much over the planks
const STEP = 0.8, MAXV = 27, G24 = 24;
// the swell: height, metres from crest to foot ahead and behind, half length of the crest, how far and how long it travels
const SH = 3, FRONT = 18, BACK = 27, HALF = 85, BOW = 1 / 900, RUN = 340, LIFE = 38;

const OUT = /* glsl */`layout(location = 0) out highp vec4 fragColor;`;
const V_RAMP = /* glsl */`
${GLSL_COMMON}
in vec4 aC;   // colour, stuff (0 wood, 1 paint, 2 flag, 3 foam, 4 the deck)
in vec4 iR;   // x, lift, z, shown 0..1
in vec2 iD;   // the way up the ramp (x, z)
out vec3 vWp; out vec3 vN; out vec3 vL; out vec4 vC;
void main() {
  vec3 p = position, n = normal;               // x across, y up, z along the way up
  if (aC.w > 1.5 && aC.w < 2.5) {              // the pennants stream and flap
    float a = abs(p.x) - ${(W / 2).toFixed(2)}, f = sin(uTime * 7. - a * 3.2 + iR.x) * .16 * a;
    p.x -= sign(p.x) * a * .3; p.z += f + a * .75; n = normalize(vec3(-.5 * cos(uTime * 7. - a * 3.2 + iR.x) - sign(p.x) * .9, 0., 1.)); // slanting, so that no side sees both edge on
  }
  p *= iR.w; if (aC.w < 2.5 || aC.w > 3.5) p.y += iR.y;
  vec3 d = vec3(iD.x, 0., iD.y), r = vec3(-iD.y, 0., iD.x), w = vec3(iR.x, 0., iR.z) + r * p.x + d * p.z; w.y = p.y;
  vWp = w; vN = r * n.x + d * n.z + vec3(0., n.y, 0.); vL = position; vC = aC;
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(w), 1.);
}`;
const F_RAMP = /* glsl */`
${GLSL_COMMON}${OUT}
in vec3 vWp; in vec3 vN; in vec3 vL; in vec4 vC;
void main() {
  vec3 n = normalize(vN), V = normalize(uCam - vWp), alb = vC.rgb; int k = int(vC.w + .5); float thru = 0.;
  if (k == 3) { // foam where the ramp sits in the water: broken, breathing, over the sea sheet
    float e = max(abs(vL.x) - ${(W / 2).toFixed(2)}, abs(vL.z) - ${(L / 2).toFixed(2)});
    float m = texture(uDetailTex, vWp.xz * .21 + uTime * .02).b * .6 + texture(uDetailTex, vWp.zx * .53).b * .4;
    if (m < .34 + .3 * e + .05 * sin(uTime * 1.6 + vL.z)) discard;
    fragColor = fin(applyMedium(vec3(.86, .95, 1.) * 1.8, vWp)); return;
  }
  if (dot(n, V) < 0.) n = -n;
  float g = texture(uDetailTex, vec2(vL.z * .9 + vL.y * .7, vL.x * .11)).b;
  if (k == 4) { // planks laid across, painted with arrows that say which way is up, a chequered lip
    float pl = fract(vL.z / .5), seam = ss(.0, .07, pl) * ss(1., .93, pl);
    alb *= (.7 + .3 * hs(floor(vL.z / .5))) * (.6 + .75 * g);
    float a = fract((vL.z + abs(vL.x) * .75) / 3.4 + .1), ar = step(a, .42) * step(abs(vL.x), 2.7) * step(-6., vL.z) * step(vL.z, 5.3);
    alb = mix(alb, vec3(.92, .86, .72) * (.75 + .4 * g), ar);
    if (abs(vL.x) > 3.45) alb = vec3(.85, .10, .04);
    if (vL.z > 5.9) alb = mod(floor(vL.x) + floor((vL.z - 5.9) / .55), 2.) < .5 ? vec3(.90, .86, .76) : vec3(.85, .10, .04);
    alb *= mix(.35, 1., seam);
  } else if (k == 0) alb *= .6 + .7 * g;
  else if (k == 2) thru = .7;
  else alb *= .85 + .25 * g;
  float nl = dot(n, uSun);
  vec3 c = alb * (sunE(vWp.y) * (sat(nl) + thru * sat(-nl * .8 + .3)) + amb(vWp, n, .8));
  c *= mix(.55, 1., ss(-.1, .5, vWp.y));    // wet at the waterline
  fragColor = fin(applyMedium(c, vWp));
}`;

const V_SWELL = /* glsl */`
${GLSL_COMMON}
in vec4 iW;   // x, z of the crest's middle, the way it travels
in float iH;  // its height now
out vec3 vWp; out vec3 vN; out vec3 vL;
void main() {
  float l = position.x * ${HALF.toFixed(1)}, p = position.z, w = p > 0. ? ${FRONT.toFixed(1)} : ${BACK.toFixed(1)}, a = p * w;
  float e = cos(1.5707963 * position.x), c = cos(1.5707963 * p), h = iH * e * e * c * c;
  float da = -iH * e * e * c * sin(1.5707963 * p) * 3.14159265 / w;
  vec2 d = iW.zw, r = vec2(-d.y, d.x), xz = iW.xy + d * (a - l * l * ${BOW.toFixed(6)}) + r * l;
  vWp = vec3(xz.x, h + .01, xz.y); vN = vec3(-d.x * da, 1., -d.y * da); vL = vec3(l, a, h / ${SH.toFixed(2)});
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(vWp), 1.);
}`;
const F_SWELL = /* glsl */`
${GLSL_COMMON}${OUT}
in vec3 vWp; in vec3 vN; in vec3 vL;
void main() {
  vec3 v = vWp - uCam; float d = length(v); vec3 V = v / d;
  vec2 s = (texture(uWaterTex, vWp.xz / 13.).ba + texture(uWaterTex, vWp.zx / 4.7 + .2).ba * .7) * ss(900., 80., d);
  vec3 n = normalize(vN * vec3(1.6, 1., 1.6) + vec3(-s.x * .5, 0., -s.y * .5));
  vec3 R = reflect(V, n); R.y = abs(R.y) + .02; R = normalize(R);
  float F = .025 + .975 * pow(1. - max(dot(-V, n), 0.), 5.), gl = max(dot(R, uSun), 0.), h = vL.z;
  // the body of the wave: its standing face is darker than the flat sea around it (it mirrors less sky), and turns
  // green where the light comes through the thin crest
  float face = ss(.02, .22, length(vN.xz));
  vec3 body = mix(mix(seaDeep(V) * .8, vec3(.012, .20, .33), face), vec3(.05, .62, .56), ss(.45, 1., h) * .8);
  vec3 c = mix(body, skyCol(R) * .85, F * (1. - .55 * face)) + vec3(1., .93, .8) * pow(gl, 300.) * 8.;
  // foam: a broken line along the crest, spilling down the front, and streaks left on the back
  float m = texture(uDetailTex, vWp.xz * .11).b * .55 + texture(uDetailTex, vWp.zx * .37 + .3).b * .45;
  float fing = texture(uDetailTex, vec2(vL.x * .045, vL.y * .006 + .3)).b;   // it spills in fingers, longer here, shorter there
  float line = ss(-1.6, -.2, vL.y) * ss(2. + 9. * fing, .4, vL.y), back = ss(-17., -1., vL.y) * ss(.5, -1., vL.y) * .30;
  float k = max(line * .8, back) * ss(.3, .7, h), f = ss(.80 - .62 * k, .95 - .50 * k, m) * sat(k * 3.);
  c = mix(c, vec3(.86, .95, 1.) * 1.9, f);
  float al = max(ss(.0, .22, h) * .93, f);
  if (al < .004) discard;
  fragColor = vec4(min(applyMedium(c, vWp), vec3(40.)), al);
}`;

const plank = (u) => LIP * pow(clamp(u, 0, 1), EXP);  // height of the planks, u = 0 at the foot, 1 at the lip

function rampGeometry() {
  const p = [], n = [], c = [], ix = []; let nv = 0;
  const v = (x, y, z, N, C, k) => { p.push(x, y, z); n.push(...N); c.push(...C, k); return nv++; };
  const quad = (a, b, d, e, N, C, k) => { const q = [a, b, d, e].map((t) => v(...t, N, C, k)); ix.push(q[0], q[1], q[2], q[0], q[2], q[3]); };
  const WOOD = [0.58, 0.31, 0.11], DARK = [0.26, 0.14, 0.06], RED = [0.85, 0.10, 0.04], CREAM = [0.90, 0.84, 0.70], TEAL = [0.03, 0.36, 0.38], FLAG = [1, 0.30, 0.02];
  const h = W / 2, N = 14, at = (i) => { const u = i / N; return [-L / 2 + L * u, plank(u)]; };
  quad([-h, 0, -L / 2], [h, 0, -L / 2], [h, -0.4, -L / 2 - 1.2], [-h, -0.4, -L / 2 - 1.2], [0, 0.95, -0.3], WOOD, 4); // the foot dips under the water
  for (let i = 0; i < N; i++) {
    const [z0, y0] = at(i), [z1, y1] = at(i + 1), l = hypot(z1 - z0, y1 - y0), up = [0, (z1 - z0) / l, -(y1 - y0) / l];
    quad([-h, y0, z0], [h, y0, z0], [h, y1, z1], [-h, y1, z1], up, WOOD, 4);
    if (i > 3) quad([-h, y0 - 0.22, z0], [h, y0 - 0.22, z0], [h, y1 - 0.22, z1], [-h, y1 - 0.22, z1], up.map((t) => -t), DARK, 0);
    for (const s of [-1, 1]) { // the sides: a cream board under the red edge, wood down to the water
      const m0 = max(y0 - 0.3, -0.5), m1 = max(y1 - 0.3, -0.5), b0 = max(y0 - 0.95, -0.5), b1 = max(y1 - 0.95, -0.5);
      quad([s * h, y0 + 0.06, z0], [s * h, y1 + 0.06, z1], [s * h, m1, z1], [s * h, m0, z0], [s, 0, 0], RED, 1);
      quad([s * h, m0, z0], [s * h, m1, z1], [s * h, b1, z1], [s * h, b0, z0], [s, 0, 0], CREAM, 1);
      quad([s * h, b0, z0], [s * h, b1, z1], [s * h, -0.5, z1], [s * h, -0.5, z0], [s, 0, 0], WOOD, 0);
    }
  }
  // the back, striped red and cream: a wall, not a way in
  for (let i = 0; i < 8; i++) quad([-h + i, LIP + 0.06, L / 2], [-h + i + 1, LIP + 0.06, L / 2], [-h + i + 1, -0.5, L / 2], [-h + i, -0.5, L / 2], [0, 0, 1], i % 2 ? CREAM : RED, 1);
  // round floats along both sides
  const drum = (x, z, r, hl, C) => { const M = 9; for (let i = 0; i < M; i++) { const a = i / M * TAU, b = (i + 1) / M * TAU, m = (a + b) / 2; quad([x + cos(a) * r, sin(a) * r, z - hl], [x + cos(b) * r, sin(b) * r, z - hl], [x + cos(b) * r, sin(b) * r, z + hl], [x + cos(a) * r, sin(a) * r, z + hl], [cos(m), sin(m), 0], C, 1);
    for (const s of [-1, 1]) { const o = v(x, 0, z + s * hl, [0, 0, s], C, 1), q = v(x + cos(a) * r, sin(a) * r, z + s * hl, [0, 0, s], C, 1), t = v(x + cos(b) * r, sin(b) * r, z + s * hl, [0, 0, s], C, 1); ix.push(o, q, t); } } };
  for (const s of [-1, 1]) for (const z of [-2.6, 1.6, 5.4]) drum(s * (h + 0.35), z, 0.5, 1.1, TEAL);
  // two tall poles at the lip, a long pennant on each: what is seen from far away
  for (const s of [-1, 1]) {
    const x = s * (h + 0.1), z = L / 2 - 0.3, r = 0.13, T = LIP + 8.5;
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU, b = (i + 1) / 5 * TAU, m = (a + b) / 2; quad([x + cos(a) * r, 0, z + sin(a) * r], [x + cos(b) * r, 0, z + sin(b) * r], [x + cos(b) * r, T, z + sin(b) * r], [x + cos(a) * r, T, z + sin(a) * r], [cos(m), 0, sin(m)], CREAM, 1); }
    for (let i = 0; i < 6; i++) { const a = i / 6, b = (i + 1) / 6, X = (t) => x + s * 5.4 * t, y = T - 1.5, e = (t) => 1.45 * (1 - t); quad([X(a), y + e(a), z], [X(b), y + e(b), z], [X(b), y - e(b), z], [X(a), y - e(a), z], [0, 0, 1], FLAG, 2); }
  }
  { // foam on the water all round
    const y = 0.05, o = 1.5, a = h, b = L / 2, A = h + o, B = L / 2 + o, F = (q) => quad(...q.map(([x, z]) => [x, y, z]), [0, 1, 0], CREAM, 3);
    F([[-A, -B], [A, -B], [A, -b], [-A, -b]]); F([[-A, b], [A, b], [A, B], [-A, B]]); F([[-A, -b], [-a, -b], [-a, b], [-A, b]]); F([[a, -b], [A, -b], [A, b], [a, b]]);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n), 3));
  g.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(c), 4)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(ix), 1)); return g;
}
function swellGeometry(nx, nz) { // x along the crest -1..1, z across it -1 (behind) .. 1 (ahead); faces up only, so its far side is not blended in
  const p = [], ix = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) p.push(2 * i / nx - 1, 0, 2 * j / nz - 1);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; ix.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setIndex(ix); return g;
}

// clear: points ({ x, z }) that stay free of ramps; on.ramp(speed up): the boat has just left a ramp's lip
export function createRamps({ scene, Q, P, clear = [], on = {} }) {
  const group = new THREE.Group(); scene.add(group); group.visible = false;
  const attr = (g, name, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(NS * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
  const add = (g, m, order) => { g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9); const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; group.add(o); return o; };
  const gR = rampGeometry(), iR = attr(gR, 'iR', 4), iD = attr(gR, 'iD', 2), gS = swellGeometry(Q.tier > 1 ? 16 : 28, Q.tier > 1 ? 10 : 16), iW = attr(gS, 'iW', 4), iH = attr(gS, 'iH', 1);
  const mR = add(gR, worldMaterial({ vert: V_RAMP, frag: F_RAMP, side: THREE.DoubleSide }), 0);
  const mS = add(gS, worldMaterial({ vert: V_SWELL, frag: F_SWELL, transparent: true, depthWrite: false }), 10.5); // over the sea sheet (10), under the boat's foam (11)

  const ramps = [], swells = [];
  for (let i = 0; i < NS; i++) {
    const cx = i % SIDE, cz = floor(i / SIDE);
    ramps.push({ i, cx, cz, kx: 1 << 30, kz: 1 << 30, on: false, x: 0, z: 0, dx: 0, dz: -1, y: 0 });
    swells.push({ i, cx, cz, kx: 1 << 30, kz: 1 << 30, on: false, x: 0, z: 0, dx: 0, dz: -1, ph: 0, a: 0, h: 0 });
  }
  let clock = 0;
  const open = (x, z, d) => terrain(x, z) < -d;
  // each slot stands in the copy of its cell nearest the boat; looked at again only when that copy changes
  function lay(px, pz) {
    for (let i = 0; i < NS; i++) {
      const r = ramps[i], bx = (r.cx + 0.5) * CELL, bz = (r.cz + 0.5) * CELL, kx = Math.round((px - bx) / PERIOD), kz = Math.round((pz - bz) / PERIOD);
      if (kx === r.kx && kz === r.kz) continue;
      const s = swells[i], X = bx + kx * PERIOD, Z = bz + kz * PERIOD;
      const mx = (((kx % NP) + NP) % NP) * SIDE + r.cx, mz = (((kz % NP) + NP) % NP) * SIDE + r.cz; // the cell's own number, the same after a wrap
      r.kx = s.kx = kx; r.kz = s.kz = kz; r.on = false;
      for (let t = 0; t < 4 && !r.on; t++) { // open water before it and a long way after it
        const x = X + (ihash(mx, mz, 71 + t) - 0.5) * 0.7 * CELL, z = Z + (ihash(mx, mz, 81 + t) - 0.5) * 0.7 * CELL, a = ihash(mx, mz, 91 + t) * TAU, dx = sin(a), dz = -cos(a);
        let ok = clear.every((q) => hypot(q.x - x, q.z - z) > 60);
        for (let k = -60; ok && k <= 180; k += 30) ok = open(x + dx * k, z + dz * k, 3);
        if (ok) { r.on = true; r.x = x; r.z = z; r.dx = dx; r.dz = dz; }
      }
      const a = 0.7 + (ihash(mx, mz, 61) - 0.5) * 0.9; // the swells all come from about the same side
      s.x = X + (ihash(mx, mz, 62) - 0.5) * 200; s.z = Z + (ihash(mx, mz, 63) - 0.5) * 200; s.dx = sin(a); s.dz = -cos(a); s.ph = ihash(mx, mz, 64); s.on = true;
      for (let k = -2; k <= 2 && s.on; k++) for (let q = -1; q <= 1 && s.on; q++) s.on = open(s.x + s.dx * k * RUN / 4 - s.dz * q * HALF * 0.8, s.z + s.dz * k * RUN / 4 + s.dx * q * HALF * 0.8, 3);
    }
  }
  function roll() { // where each swell is now: it rises, travels, sinks
    for (const s of swells) { let p = clock / LIFE + s.ph; p -= floor(p); s.a = (p - 0.5) * RUN; s.h = s.on ? SH * sstep(0, 0.14, p) * sstep(1, 0.86, p) : 0; }
  }
  // the height of the swell at (x, z)
  function swellAt(x, z) {
    let h = 0;
    for (const s of swells) {
      if (s.h <= 0) continue;
      const ex = x - s.x, ez = z - s.z, l = -ex * s.dz + ez * s.dx; if (abs(l) >= HALF) continue;
      const a = ex * s.dx + ez * s.dz - s.a + l * l * BOW; if (a >= FRONT || a <= -BACK) continue;
      const c = cos(PI / 2 * a / (a > 0 ? FRONT : BACK)), e = cos(PI / 2 * l / HALF); h = max(h, s.h * e * e * c * c);
    }
    return h;
  }

  const st = { on: null, vy: 0, free: false, late: 0, pop: 0, push: 0, launches: 0, lastV: 0 };
  // Called by the boat's driving, after pos.x and pos.z have moved by vel * dt. onWater: the boat was riding the
  // surface when the frame began. Returns true when the boat's height is settled here (it rides a swell or a ramp).
  function ride(dt, onWater) {
    const pos = P.pos, vel = P.vel, was = P.water; P.pop = 0;
    if (P.size > 1.5) { P.water = P.swell = 0; st.on = null; return false; }
    lay(pos.x, pos.z); roll();
    if (vel.y > 0 && vel.y !== st.vy) st.free = true; else if (vel.y <= 0) st.free = false; // it has hopped: nothing here holds it down
    let r = null, s = 0, l = 0, under = false; // the ramp near the boat, and the boat in its frame: s along, l across
    for (const q of ramps) if (q.on && abs(q.x - pos.x) < 24 && abs(q.z - pos.z) < 24) { r = q; break; }
    if (r) {
      r.y = swellAt(r.x, r.z);
      const base = pos.y - FLOAT, x0 = pos.x - vel.x * dt, z0 = pos.z - vel.z * dt, n = max(1, Math.ceil(hypot(vel.x, vel.z) * dt / 0.8)), wasOn = st.on === r;
      const S = (x, z) => (x - r.x) * r.dx + (z - r.z) * r.dz, A = (x, z) => -(x - r.x) * r.dz + (z - r.z) * r.dx;
      const s0 = S(x0, z0), l0 = A(x0, z0), s1 = S(pos.x, pos.z), l1 = A(pos.x, pos.z);
      s = s1; l = l1;
      if (wasOn && s1 > L / 2 && s0 <= L / 2 && abs(l1) < W / 2) { // over the lip: it flies at the lip's own angle, whatever the frame rate
        const vs = vel.x * r.dx + vel.z * r.dz, vy = min(MAXV, vs * LIPV), t = min(dt, (s1 - L / 2) / max(vs, 1));
        P.swell = P.water = swellAt(pos.x, pos.z); pos.y = FLOAT + r.y + LIP + KEEL - vy * (dt - t); vel.y = vy; st.vy = 0; st.free = true; st.on = null; st.late = 0;
        st.launches++; st.lastV = vy; P.cam.lag += min(0.5, vy * 0.025); on.ramp?.(vy); return false;
      }
      for (let i = 1; i <= n; i++) { // its walls: from the side and from behind the boat is turned along them, never through
        const k = i / n, sk = s0 + (s1 - s0) * k, lk = l0 + (l1 - l0) * k;
        if (sk <= -L / 2 || sk >= L / 2 + 1.7 || abs(lk) >= W / 2 + 1.5) continue;
        if (base >= r.y + plank(sk / L + 0.5) - STEP) continue; // low enough to climb, or it is over it
        // the edge it has come through (how deep, against each), and the way along that edge
        const side = lk < 0 ? -1 : 1, back = (L / 2 + 1.7 - sk) < (W / 2 + 1.5 - abs(lk));
        const nx = back ? r.dx : -r.dz * side, nz = back ? r.dz : r.dx * side;
        if (back) { s = L / 2 + 1.71; l = lk; } else { l = (W / 2 + 1.51) * side; s = sk; }
        pos.x = r.x + r.dx * s - r.dz * l; pos.z = r.z + r.dz * s + r.dx * l;
        let tx = -nz, tz = nx, along = tx * sin(P.yaw) - tz * cos(P.yaw);
        if (abs(along) < 0.15) along = back ? (-r.dz * tx + r.dx * tz) * side : -(r.dx * tx + r.dz * tz); // square on: round the nearer corner, or down to the foot
        if (along < 0) { tx = -tx; tz = -tz; }
        const vn = vel.x * nx + vel.z * nz, vt = vel.x * tx + vel.z * tz;
        if (vn < 0) { const v = max(vt, 0) - 0.5 * vn * dt * 12; vel.x = tx * min(v, 60); vel.z = tz * min(v, 60); if (vn < -8) P.cam.shake = 1; }
        let d = atan2(tx, -tz) - P.yaw; d = atan2(sin(d), cos(d)); P.yaw += d * min(1, 7 * dt); st.push++;
        under = true; break;
      }
    }
    const w = swellAt(pos.x, pos.z); let surf = w, slopeV = 0, ramp = null;
    if (r && !under && s > -L / 2 && s <= L / 2 && abs(l) < W / 2) {
      const u = s / L + 0.5, y = r.y + plank(u) + KEEL * sstep(0, 0.12, u);
      if (y >= w) { ramp = r; surf = y; slopeV = (vel.x * r.dx + vel.z * r.dz) * LIPV * pow(u, EXP - 1); }
    }
    P.swell = w; P.water = surf; st.on = ramp && (onWater || pos.y <= FLOAT + surf + 0.3) && !st.free ? ramp : null;
    st.late = max(0, st.late - dt);
    const hop = P.boostHeld ? 10.5 : 8.5, crest = sstep(0.55, 0.92, w / SH) * 5, kick = hop + crest;
    if (ramp && st.on) P.pop = min(MAXV, (vel.x * r.dx + vel.z * r.dz) * LIPV) + 1.5;   // a hop on the ramp is the ramp's launch, and a little more
    else if (onWater && crest > 0) st.pop = P.pop = kick;                         // a hop on the crest: the wave throws the boat up
    else if (st.late > 0) P.pop = st.pop;                                                // ... and just after it, when the crest has already left the keel
    if (st.free || !onWater || (vel.y < 0 && vel.y !== st.vy)) { st.vy = 0; return false; }   // in the air, or about to land
    if (surf === 0 && was === 0) { if (vel.y === st.vy) vel.y = 0; st.vy = 0; return false; }  // flat water: the boat's own rules
    if (was - surf > 0.5) { vel.y = clamp(vel.y, 0.01, 5); st.vy = 0; st.free = true; return false; } // off the side of a ramp: it falls
    const v = ramp ? slopeV : clamp((surf - was) / dt, -14, 20), y1 = FLOAT + surf;
    if (!ramp && vel.y > 0.5) { // the water falls away faster than the boat does: it leaves the crest by itself
      const c = min(vel.y, 5); if (pos.y + (c - G24 * dt) * dt > y1 + 0.01) { vel.y = c; st.free = true; st.late = 0.22; st.vy = 0; st.pop = P.pop = kick; return false; }
    }
    pos.y = pos.y < y1 ? min(y1, pos.y + (max(v, 0) + 9) * dt) : max(y1, pos.y - (max(-v, 0) + 9) * dt);
    vel.y = st.vy = v; return true;
  }

  const stats = { tris: gR.index.count / 3 * NS + gS.index.count / 3 * NS, calls: 2 };
  // after the player: moves the swells on, and draws what is around the boat
  function update(dt, camera, P_, env) {
    const show = P.can.boat && P.size < 1.5 && P.pos.y < 400; group.visible = show; if (P.mode !== 'boat') { P.water = P.swell = P.pop = 0; st.on = null; st.free = false; st.late = 0; } if (!show) return;
    clock += dt; lay(P.pos.x, P.pos.z); roll();
    mS.visible = !(env && env.under);
    let n = 0;
    for (const r of ramps) {
      if (!r.on) continue;
      const d = hypot(r.x - camera.position.x, r.z - camera.position.z), k = sstep(990, 850, d); if (k <= 0) continue;
      r.y = swellAt(r.x, r.z); iR.setXYZW(n, r.x, r.y, r.z, k); iD.setXY(n++, r.dx, r.dz);
    }
    gR.instanceCount = n; mR.visible = n > 0; iR.needsUpdate = iD.needsUpdate = true; n = 0;
    for (const s of swells) { if (s.h <= 0) continue; iW.setXYZW(n, s.x + s.dx * s.a, s.z + s.dz * s.a, s.dx, s.dz); iH.setX(n++, s.h); }
    gS.instanceCount = n; if (!n) mS.visible = false; iW.needsUpdate = iH.needsUpdate = true;
  }
  // the ramp nearest a place (for what the game hangs over one): the slots are laid as if the boat were there; the
  // next frame lays them round the boat again
  function near(x, z) { lay(x, z); let best = null, bd = 1e30; for (const r of ramps) if (r.on) { const d = hypot(r.x - x, r.z - z); if (d < bd) { bd = d; best = r; } } return best ? { x: best.x, z: best.z, dx: best.dx, dz: best.dz, d: bd } : null; }
  return { group, update, ride, swellAt, near, ramps, swells, st, stats: () => stats, SIZE: { L, W, LIP }, get clock() { return clock; } };
}
