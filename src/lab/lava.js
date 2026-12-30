import * as THREE from 'three';
import { G } from '../core/shaderlib.js';
import { lakeRadius } from '../world/space/surface.js';
import { FLOAT } from '../game/player.js';
import { RAMP } from '../game/ramps.js';
import { sin, cos, max, min, hypot, clamp, damp, PI } from '../core/math.js';

const NE = 900;          // embers in the column of fire
const NW = 160;          // embers from the boat's wake
const FOUNT_R = 16;      // the column's radius at the lava (the boat is thrown within it)
const THROW_UP = 150, THROW_FWD = 110; // m/s: about 470 m up and 1.4 km along the bow: over the crater's rim, out of the volcano

const V_EMB = /* glsl */`
precision highp float;
uniform vec3 uC; uniform vec3 uUp; uniform float uT; uniform float uOn; uniform float uH;
in vec4 iE; out vec2 vUv; out float vA; out float vK;
void main() {
  // each ember rises up the column on its own path, then starts again at the lava
  float k = fract(iE.x + uT * (.18 + .22 * iE.y));
  float a = iE.z * 6.2831853, r = (2. + 14. * iE.w) * (1. + 2.2 * k);
  vec3 s = normalize(cross(uUp, abs(uUp.z) < .9 ? vec3(0., 0., 1.) : vec3(1., 0., 0.))), t = cross(uUp, s);
  vec3 wp = uC + uUp * (k * uH * (.55 + .45 * iE.y)) + (s * cos(a + k * 3.) + t * sin(a + k * 3.)) * r;
  vec4 mv = viewMatrix * vec4(wp, 1.);
  float sz = (2. + 5. * iE.y) * (1. - .55 * k);
  mv.xy += position.xy * sz;
  vUv = position.xy; vK = k; vA = uOn * sin(3.14159 * sqrt(k)) * smoothstep(4., 20., -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const F_EMB = /* glsl */`
precision highp float; in vec2 vUv; in float vA; in float vK;
layout(location = 0) out highp vec4 fragColor;
void main() {
  float d = clamp(length(vUv), 0., 1.), a = (1. - d) * (1. - d) * vA;
  vec3 c = mix(vec3(2.2, 1.25, .4), vec3(1.5, .38, .08), vK);   // yellow-orange at the lava, deep orange up high (HDR, the bloom glows it)
  fragColor = vec4(c * a, 0.);                                 // (added light: nothing behind is hidden)
}`;
// the core of the column: a twisting sheet of flame (an open cylinder), added light
const V_CORE = /* glsl */`
precision highp float;
uniform vec3 uC; uniform vec3 uUp; uniform float uT; uniform float uH;
out vec2 vP; out vec3 vW; out vec3 vN;
void main() {
  float a = position.x, h = position.y;      // (angle, 0..1 up the column)
  vec3 s = normalize(cross(uUp, abs(uUp.z) < .9 ? vec3(0., 0., 1.) : vec3(1., 0., 0.))), t = cross(uUp, s);
  float r = ${FOUNT_R.toFixed(1)} * (.45 + .9 * h) * (1. + .12 * sin(a * 5. + h * 9. - uT * 7.));
  vN = s * cos(a) + t * sin(a);
  vW = uC + uUp * (h * uH) + vN * r; vP = vec2(a, h);
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
}`;
const F_CORE = /* glsl */`
precision highp float;
uniform float uT; uniform float uOn; uniform vec3 uCam;
in vec2 vP; in vec3 vW; in vec3 vN;
layout(location = 0) out highp vec4 fragColor;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float h = vP.y, u = vP.x / 6.2831853 * 7.;
  float n = vn(vec2(u + h * 3. - uT * .7, h * 9. - uT * 6.)) * .6 + vn(vec2(u * 2.3, h * 21. - uT * 11.)) * .4;
  vec3 rd = normalize(vW - uCam);
  float edge = clamp(1. - abs(dot(vN, rd)), 0., 1.);            // (clamped: no NaN, see the waterspout)
  float a = smoothstep(.25 + .6 * h, 1., n + .25) * (1. - h) * (.35 + .65 * edge) * uOn;
  vec3 c = mix(vec3(1.9, .95, .28), vec3(1.2, .3, .06), h) * (.7 + .6 * n);
  fragColor = vec4(c * a, 0.);
}`;

const LEAP = 7;          // m/s: the surface's own rise changes by more than this in one frame: the boat leaves it

export function createLavaBoat({ scene, P, player, space, setGround, save, applyParts, boat, duck, rings, ramps }) {
  const st = { mode: 'free', rides: 0, throws: 0, lavaY: 0, axis: 1e9, near: false, cool: 0, held: false, vs: 0, riv: false };
  const ed = { d: 1e9, nx: 0, nz: 0, y: 0, sx: 0, sz: 0 }, es = { ...ed };   // the lava under the duck; the same, for the shore test
  const rivers = () => !!(space.labs && space.labs.rivers && space.world && space.world.lavaEdge), edge = (x, z, out) => space.world.lavaEdge(x, z, out);
  const api = { st, on: {}, lakeR: 0 };
  const E = (space.worlds || []).find((w) => w.id === (space.volcanoWorld || 'ember')), V = E && E.lat && E.lat.volc;
  if (!V) { Object.assign(api, { frame() {}, update() {}, wrapRide: (n) => n, place() { return false; } }); return api; }
  const LR = api.lakeR = lakeRadius(V);
  const m = new THREE.Vector3(V.mx, V.my, V.mz), uLake = E.c.clone().addScaledVector(m, V.lake);
  const C = new THREE.Vector3(), Lc = new THREE.Vector3(), up = new THREE.Vector3(), v = new THREE.Vector3();
  let ground0 = null;

  // ---- the column of fire and the wake's embers
  const group = new THREE.Group(); group.name = 'lab-lava'; group.visible = false; scene.add(group);
  const U = { uC: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3(0, 1, 0) }, uT: { value: 0 }, uOn: { value: 1 }, uH: { value: 260 }, uCam: { value: new THREE.Vector3() } };
  const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation /* (added light: THREE.AdditiveBlending multiplies by alpha, and these write alpha 0) */ };
  const quad = new THREE.InstancedBufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);
  { const a = new Float32Array(NE * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random(); quad.setAttribute('iE', new THREE.InstancedBufferAttribute(a, 4)); quad.instanceCount = NE; }
  const embers = new THREE.Mesh(quad, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_EMB, fragmentShader: F_EMB, uniforms: U, ...ADD }));
  embers.frustumCulled = false; embers.renderOrder = 26; group.add(embers);
  const cg = new THREE.BufferGeometry(); { const A = 24, Hn = 12, pos = [], idx = [];
    for (let j = 0; j <= Hn; j++) for (let i = 0; i <= A; i++) pos.push(i / A * 2 * PI, j / Hn, 0);
    for (let j = 0; j < Hn; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i, b = a + A + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cg.setIndex(idx); }
  const core = new THREE.Mesh(cg, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_CORE, fragmentShader: F_CORE, uniforms: U, side: THREE.DoubleSide, ...ADD }));
  core.frustumCulled = false; core.renderOrder = 25; group.add(core);
  // the wake: embers kicked up behind the boat, moved on the CPU (160 of them: nothing to speak of)
  const wq = new THREE.InstancedBufferGeometry(); wq.setAttribute('position', quad.getAttribute('position')); wq.setIndex(quad.getIndex());
  const wA = new Float32Array(NW * 4), wV = new Float32Array(NW * 3); wq.setAttribute('iW', new THREE.InstancedBufferAttribute(wA, 4)); wq.instanceCount = NW;
  const wake = new THREE.Mesh(wq, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: {}, ...ADD,
    vertexShader: /* glsl */`precision highp float; in vec4 iW; out vec2 vUv; out float vA;
      void main() { vec4 mv = viewMatrix * vec4(iW.xyz, 1.); float k = clamp(iW.w, 0., 1.); mv.xy += position.xy * (.15 + .25 * k); vUv = position.xy; vA = k; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`precision highp float; in vec2 vUv; in float vA; layout(location = 0) out highp vec4 fragColor;
      void main() { float d = clamp(length(vUv), 0., 1.), a = (1. - d) * (1. - d) * vA; fragColor = vec4(mix(vec3(2.2, .5, .1), vec3(4., 2.8, 1.2), vA) * a, 0.); }` }));
  wake.frustumCulled = false; wake.renderOrder = 26; wake.visible = false; scene.add(wake);
  let wi = 0, wEmit = 0;

  // ---- where the lake is, in the game's coordinates (they move with the duck: worked out each frame)
  function geo() {
    C.copy(E.c); space.toLocal(C); Lc.copy(uLake); space.toLocal(Lc); up.copy(Lc).sub(C).normalize();
    v.copy(P.pos).sub(Lc); const along = v.dot(up); st.axis = Math.sqrt(max(0, v.lengthSq() - along * along));
    // the lake's level under the duck: the sphere of the lava's radius round the world's centre; with the rivers, the
    // lava's own height there
    const dx = P.pos.x - C.x, dz = P.pos.z - C.z; st.lavaY = C.y + Math.sqrt(max(0, V.lake * V.lake - dx * dx - dz * dz)); if (st.mode === 'free') st.riv = rivers(); if (st.riv) { edge(P.pos.x, P.pos.z, ed); st.lavaY = ed.y; }
  }
  const onEmber = () => !!space.world && space.world.id === E.id;
  // while the boat floats, the lava reads as deep water to the game's boat; past its edge the bank reads as a shore whose
  // slope points away from the lava, so the boat slides along it
  // (thrown, in the air: no shore at all; the game's boat stops at a shore whatever its height, and fell back in)
  const deepLake = (x, z, O) => { if (st.mode === 'thrown' || (!st.riv && hypot(x - Lc.x, z - Lc.z) < LR - 2)) return -60; if (!st.riv) return ground0(x, z, O); edge(x, z, es); if (es.d < -1.5) return -60; O[1] = es.nx; O[2] = es.nz; return 1; };
  function start() {
    ground0 = space.world.ground; setGround(deepLake);
    P.can.boat = true; player.setMode('boat'); P.pos.y = st.lavaY + FLOAT; P.vel.y = 0; if (st.riv) { const h = hypot(P.vel.x, P.vel.z); if (h > 62) { P.vel.x *= 62 / h; P.vel.z *= 62 / h; } } /* (it lands, slowed to the boat's own top speed) */ P.spin = 0; P.spinRate = 0; P.hops = 0;
    st.mode = 'ride'; st.held = false; st.vs = 0; st.rides++; st.ride0 = save.ride; st.sky0 = save.sky; api.on.start?.();
  }
  function stop(why) {
    if (st.mode === 'free') return;
    st.mode = 'free'; if (onEmber() && ground0) setGround(ground0); ground0 = null; st.cool = 1.5; if (st.riv) { P.water = 0; pose(0, 0); if (boat && boat.ember) boat.ember(0); }
    applyParts(); api.on.leave?.(why);
  }
  // the lab's jump: on the lava, 120 m from the column, facing it
  api.place = () => {
    if (!onEmber()) return false; geo();
    const s = new THREE.Vector3().crossVectors(up, new THREE.Vector3(0, 0, 1)).normalize(), p = Lc.clone().addScaledVector(s, 120);
    player.place(p.x, p.z, p.y + 2); P.vel.set(0, 0, 0); geo(); start();
    P.yaw = Math.atan2(Lc.x - P.pos.x, -(Lc.z - P.pos.z)) + 0.35; P.cam.yaw = P.yaw; return true; // (a little to one side: the sail would hide the fire)
  };

  // the lab's jump from anywhere: 40 m over the lake (the game re-bases itself on Ember next frame), then on it
  api.jump = () => { st.spot = null; const p = uLake.clone().addScaledVector(m, 40); space.toLocal(p); player.place(p.x, p.z, p.y); player.setMode('jet'); P.vel.set(0, 0, 0); st.pending = 90; };
  // the lab's other jump: 15 m over the first river, by the pool it ends in, facing the volcano; then on it
  api.jumpRiver = (i = 0) => { const q = (space.lavaSpots || []).find((k) => k.river === i); if (!q) return false; const p = q.u.clone().addScaledVector(tmp.copy(q.u).sub(E.c).normalize(), 15); space.toLocal(p); player.place(p.x, p.z, p.y); player.setMode('jet'); P.vel.set(0, 0, 0); st.pending = 90; st.spot = q; return true; };
  api.placeSpot = (q) => {
    if (!onEmber()) return false; const p = space.toLocal(q.u.clone()), t = space.toLocal(q.u.clone().addScaledVector(q.dir, 20));
    player.place(p.x, p.z, p.y + 2); P.vel.set(0, 0, 0); geo(); start(); P.yaw = P.cam.yaw = Math.atan2(t.x - p.x, -(t.z - p.z)); return true;
  };
  // before the game moves the duck
  api.frame = () => {
    if (st.pending > 0) { st.pending--; if (onEmber()) { st.pending = 0; if (st.spot) api.placeSpot(st.spot); else api.place(); st.spot = null; return; } }
    if (!onEmber()) { if (st.mode !== 'free') stop('away'); return; }
    geo();
    if (st.mode === 'free') {
      st.cool -= 1 / 60;
      const over = st.riv ? ed.d < -4 : st.axis < LR - 4 && up.y > 0.9, low = P.pos.y - st.lavaY < 4 && P.vel.y < 3;
      if (P.skyBoat && (P.mode === 'fly' || P.mode === 'jet' || P.mode === 'walk') && over && low && st.cool <= 0) start();
      return;
    }
    // the player chose another vehicle: the boat is put away (the duck is never kept in it)
    if (save.ride !== st.ride0 || save.sky !== st.sky0) { stop('chose'); return; }
    if (P.mode !== 'boat') { stop('mode'); return; }
    if (st.riv && !rivers()) { stop('off'); return; }   // the rivers were switched off under it
    P.can.boat = true; P.water = st.lavaY; P.swell = 0;
    // thrown out of the lake: in the air past its edge, it is the boat that sails in the sky again
    if (st.riv ? ed.d > (st.mode === 'thrown' ? -2 : 4) : st.axis > LR - 2 && P.pos.y > st.lavaY + 3) { stop('out'); return; }
  };
  // the boat's ride hook: on the lava it is ours (the game's boat sails it on P.water); the column throws it
  function ride(dt, onWater) {
    if (st.mode === 'free') return null;
    if (st.riv) { edge(P.pos.x, P.pos.z, ed); st.lavaY = ed.y; } P.water = st.lavaY; P.swell = 0; P.pop = 0;
    if (st.mode === 'ride' && st.axis < FOUNT_R && P.pos.y < st.lavaY + 6) {
      const fx = Math.sin(P.yaw), fz = -Math.cos(P.yaw);
      P.vel.set(fx * THROW_FWD, THROW_UP, fz * THROW_FWD); P.hops = 9; st.mode = 'thrown'; st.throws++; P.cam.lag += 1.5; P.cam.shake = max(P.cam.shake || 0, 1);
      api.on.throw?.(); return false;
    }
    if (st.mode === 'thrown' && P.vel.y < 0 && P.pos.y < st.lavaY + 2) st.mode = 'ride'; // came down on the lava again
    if (!st.riv) return false;
    // how fast the surface rises under the boat as it goes (m/s): the lava's slope, and a ramp's
    let vs = ed.sx * P.vel.x + ed.sz * P.vel.z; if (st.mode === 'ride') vs += onRamp(dt);
    const y0 = P.water + FLOAT * P.size;
    if (st.mode !== 'ride') { st.held = false; return false; }
    if (st.held) {
      if (P.vel.y > 0.5) { st.held = false; P.vel.y += max(0, st.vs); return false; }        // a hop: it takes the slope's rise along
      if (vs < st.vs - LEAP) { st.held = false; P.hops = 1; P.vel.y = st.vs || 0.01; api.on.leap?.(hypot(P.vel.x, P.vel.z)); return false; }   // the ground drops away: it flies
      st.vs = vs; P.vel.y = 0; P.pos.y = y0; return true;
    }
    if (onWater && P.vel.y <= 0.5) { // it has touched down (the splash is the game's own)
      st.held = true; st.vs = vs; P.vel.y = 0; P.pos.y = y0; return true;
    }
    return false;
  }
  api.center = () => Lc; api.onEmber = onEmber;
  api._dbg = () => ({ vis: group.visible, core: core.visible, uC: U.uC.value.toArray().map(Math.round), up: up.toArray().map((x) => +x.toFixed(3)), lavaY: Math.round(st.lavaY), uH: U.uH.value, uOn: U.uOn.value, inScene: !!group.parent, p: P.pos.toArray().map(Math.round) });
  api.wrapRide = (next) => (dt, onWater) => { const r = ride(dt, onWater); return r === null ? (next ? next(dt, onWater) : false) : r; };

  // ---- things to play with along the rivers (space.lavaSpots): the game's own ramps, and rows of the boat's rings
  const jumps = [], rows = [], live = []; let row = null, rev = -1, rowT = 0, ramp = null;
  for (const q of space.lavaSpots || []) { if (q.kind === 'jump') jumps.push({ q, x: 0, y: 0, z: 0, dx: 0, dz: 1 }); else { if (q.n === 0) rows.push({ s: [], done: -1e9 }); rows[rows.length - 1].s.push(q); } }
  const a0 = new THREE.Vector3(), b0 = new THREE.Vector3(), pU = new THREE.Vector3(), upR = new THREE.Vector3(), pts = Array.from({ length: 9 }, () => ({}));
  function toys(dt) {
    if (!rings || !ramps || !space.frame) return;
    if (!onEmber() || !rivers()) { if (rev !== -1) { if (onEmber()) ramps.lend(null); rev = -1; row = null; rings.layRow(null); live.length = 0; } return; }
    const now = G.uTime.value, moved = rev !== space.frame.rev; rowT -= dt;
    if (moved || rowT <= 0) {   // twice a second, and when the game's coordinates have moved
      rowT = 0.5; rev = space.frame.rev; space.toUniverse(pU.copy(P.pos));
      live.length = 0;
      for (const j of jumps) if (j.q.u.distanceToSquared(pU) < 1.44e6) {
        space.toLocal(a0.copy(j.q.u)); space.toLocal(b0.copy(j.q.u).add(j.q.dir)).sub(a0); const l = hypot(b0.x, b0.z) || 1;
        j.x = a0.x; j.y = a0.y; j.z = a0.z; j.dx = b0.x / l; j.dz = b0.z / l; live.push(j);
      }
      ramps.lend(save.got.boat && P.size < 1.5 ? live : null);
      let best = null, bd = 1.44e6; for (const r of rows) { if (now - r.done < 90) continue; const d = r.s[4].u.distanceToSquared(pU); if (d < bd) { bd = d; best = r; } }
      if (best !== row || (moved && best)) {
        const fresh = best !== row; row = best;
        if (row) row.s.forEach((q, i) => { upR.copy(q.u).sub(E.c).normalize(); space.toLocal(a0.copy(q.u).addScaledVector(upR, i % 3 === 2 ? 7.2 : 2.7)); space.toLocal(b0.copy(q.u).addScaledVector(upR, i % 3 === 2 ? 7.2 : 2.7).add(q.dir)).sub(a0); const p = pts[i]; p.x = a0.x; p.y = a0.y; p.z = a0.z; p.nx = b0.x; p.ny = b0.y; p.nz = b0.z; });
        rings.layRow(row ? pts : null, fresh);
      }
    }
    if (row && !rings.updateRow(dt, P)) row.done = now;
  }
  // the ramp under the boat: sets P.water, returns how fast it lifts the boat (m/s). From the side or from behind it is
  // a thing in the way: the boat slides round it
  function onRamp(dt) {
    const r = live.find((j) => Math.abs(j.x - P.pos.x) < 14 && Math.abs(j.z - P.pos.z) < 14); if (!r) { ramp = null; return 0; }
    const X = P.pos.x - r.x, Z = P.pos.z - r.z, s = X * r.dx + Z * r.dz, l = -X * r.dz + Z * r.dx, k = s / RAMP.L + 0.5, v = P.vel.x * r.dx + P.vel.z * r.dz;
    if (k <= 0 || k > 1 || Math.abs(l) > RAMP.W / 2 + 1) { ramp = null; return 0; }
    const h = RAMP.LIP * Math.pow(k, RAMP.EXP) + RAMP.KEEL * min(1, k * 8);
    if (Math.abs(l) < RAMP.W / 2 && (ramp === r || P.pos.y - FLOAT - ed.y > h - 0.9)) { ramp = r; P.water = ed.y + h; return min(RAMP.MAXV, v * RAMP.LIPV * Math.pow(k, RAMP.EXP - 1)); }
    const o = (l < 0 ? -1 : 1) * min(RAMP.W / 2 + 1.1 - Math.abs(l), 14 * dt); P.pos.x -= r.dz * o; P.pos.z += r.dx * o; return 0;
  }
  // on a slope the boat and the duck on it lean with the lava, and the camera looks along it
  const nrm = new THREE.Vector3(0, 1, 0), nTo = new THREE.Vector3(), qL = new THREE.Quaternion(), Y1 = new THREE.Vector3(0, 1, 0);
  let camP = 0;
  function pose(dt, k) {
    const X = P.cam && P.cam.fx; if (!X) return;
    if (!k) { nrm.copy(Y1); if (camP) { X.pitch = 0; camP = 0; } return; }
    const along = ed.sx * sin(P.yaw) - ed.sz * cos(P.yaw);
    nTo.set(-ed.sx, 1, -ed.sz).normalize(); nrm.lerp(st.held ? nTo : Y1, 1 - Math.exp(-(st.held ? 9 : 1.5) * dt)).normalize();
    X.pitch = camP = damp(camP, st.held ? clamp(Math.atan(along) * 0.85, -0.8, 0.8) : 0, 3, dt);
    qL.setFromUnitVectors(Y1, nrm);
    for (const o of [boat && boat.group, duck && duck.root]) if (o) { o.position.sub(P.pos).applyQuaternion(qL).add(P.pos); o.quaternion.premultiply(qL); }
  }
  // after the game moved the duck
  const tmp = new THREE.Vector3();
  api.update = (dt, camera, away) => {
    toys(dt);
    if (!onEmber()) { group.visible = false; wake.visible = false; return; }
    // the game draws its boat away from the Earth only when it sails in the sky: on the lava, the lab draws it, with the
    // lava's level as its sea (the boat model reads P.swell as the water's height; the player's code wants it 0 here)
    if (boat && st.mode !== 'free' && P.mode === 'boat') { const sw = P.swell; P.swell = st.lavaY; boat.update(dt, P, { alt: 1, under: false }, G.uTime.value); P.swell = sw; if (st.riv) { pose(dt, 1); if (boat.ember) boat.ember(1); }
      // the lava reads as deep to the game's camera too: it is kept over the slope behind the boat here
      if (st.riv && st.mode === 'ride' && camera) { edge(camera.position.x, camera.position.z, es); if (camera.position.y < es.y + 0.5) { camera.position.y = es.y + 0.5; camera.updateMatrixWorld(); } } }
    if (!st.mode || st.mode === 'free') geo();
    const dc = camera.position.distanceTo(Lc); group.visible = dc < 9000;
    U.uC.value.copy(Lc); U.uUp.value.copy(up); U.uT.value = G.uTime.value; U.uCam.value.copy(camera.position);
    U.uH.value = 260 + 40 * sin(G.uTime.value * 0.7);
    if (!st.near && dc < 2500) { st.near = true; api.on.near?.(!!P.skyBoat); } else if (dc > 4000) st.near = false;
    // the wake's embers: from the stern while the boat moves on the lava, flung up and back, falling, cooling
    const riding = st.mode === 'ride' && P.mode === 'boat', sp = hypot(P.vel.x, P.vel.z);
    wake.visible = riding || wEmit > -2; wEmit = riding ? max(0, wEmit) + dt * (8 + sp * 2.2) : max(-3, wEmit - dt);
    const fx = Math.sin(P.yaw), fz = -Math.cos(P.yaw);
    while (wEmit >= 1) {
      wEmit -= 1; const j = wi++ % NW, s = (Math.random() - 0.5) * 1.6;
      tmp.set(P.pos.x - fx * 1.6 + fz * s, st.lavaY + 0.15, P.pos.z - fz * 1.6 - fx * s);
      wA[j * 4] = tmp.x; wA[j * 4 + 1] = tmp.y; wA[j * 4 + 2] = tmp.z; wA[j * 4 + 3] = 1;
      wV[j * 3] = -fx * (1 + sp * 0.2) + (Math.random() - 0.5) * 3; wV[j * 3 + 1] = 2.5 + Math.random() * 4 + sp * 0.12; wV[j * 3 + 2] = -fz * (1 + sp * 0.2) + (Math.random() - 0.5) * 3;
    }
    for (let j = 0; j < NW; j++) {
      if (wA[j * 4 + 3] <= 0) continue;
      wV[j * 3 + 1] -= 9 * dt; wA[j * 4] += wV[j * 3] * dt; wA[j * 4 + 1] += wV[j * 3 + 1] * dt; wA[j * 4 + 2] += wV[j * 3 + 2] * dt;
      wA[j * 4 + 3] -= dt * 0.9; if (wA[j * 4 + 1] < st.lavaY) wA[j * 4 + 3] = 0;
    }
    wq.getAttribute('iW').needsUpdate = true;
  };
  return api;
}
