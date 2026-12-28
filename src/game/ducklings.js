import * as THREE from 'three';
import { patchWorld } from '../duck/duck.js';
import { terrain, WORLD } from '../world/terrain.js';
import { DUCKLING } from './ducklings_mesh.js';
import { sin, cos, max, min, abs, PI, damp, clamp, hypot, atan2, sstep, round } from '../core/math.js';

const MAX = 5, SMALL = 0.3, U = 5 * SMALL;       // U: metres per metre of the real robot (the duck is 5 times the robot)
const STAND = -DUCKLING.sole * U;                // a duckling's trunk above its soles
const DUCK_STAND = 0.585, FLOAT = 0.705;         // the duck's trunk above the ground, and above the water in its boat (player.js)
const SIT = 0.012 * U;                            // the trunk above the water when it floats
const NT = 110, STEP = 0.14;                     // the trail: points, and metres between them (times the duck's size)

const f3 = (p) => `vec3(${p.map((x) => x.toFixed(5)).join(', ')})`, PV = DUCKLING.pivots;
const V_DECL = /* glsl */`
attribute float aPart; attribute vec4 iPos; attribute vec4 iQuat; attribute vec4 iLeg; attribute vec4 iTop;
vec3 dkRot(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 dkX(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z); }
vec3 dkY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x + s * v.z, v.y, c * v.z - s * v.x); }
vec3 dkZ(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x - s * v.y, s * v.x + c * v.y, v.z); }
// k: 1 for a point, 0 for a direction. iLeg: hips left and right, feet, how flat the feet stay; iTop: head yaw, head pitch, wings open, beat
vec3 dkPose(vec3 p, float k) {
  int part = int(aPart + .5);
  if (part >= 1 && part <= 4) {
    bool left = part <= 2; float hip = left ? iLeg.x : iLeg.y;
    vec3 H = left ? ${f3(PV.hipL)} : ${f3(PV.hipR)}, A = left ? ${f3(PV.ankleL)} : ${f3(PV.ankleR)};
    if (part == 2 || part == 4) p = dkX(p - A * k, iLeg.z - hip * iLeg.w) + A * k;
    p = dkX(p - H * k, hip) + H * k;
  } else if (part == 5) { vec3 N = ${f3(PV.neck)}; N.x = 0.; p = dkX(dkY(p - N * k, iTop.x), iTop.y) + N * k; }
  else if (part >= 6) { float s = part == 6 ? 1. : -1.; vec3 W = ${f3(PV.wing)}; W.x *= s; p = dkZ(p * mix(1., iTop.z, k), s * iTop.w) + W * k; }
  return dkRot(iQuat, p);
}`;

function buildGeometry(duck) {
  const D = DUCKLING, s = atob(D.data), raw = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) raw[i] = s.charCodeAt(i);
  const n = D.vertices, dv = new DataView(raw.buffer), pos = [], nor = [], col = [], part = [], zone = [], idx = [];
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) { pos.push(dv.getInt16(i * 6 + c * 2, true) / 32767 * D.max); nor.push(dv.getInt8(n * 6 + i * 3 + c) / 127); const g = raw[n * 9 + i * 3 + c] / 255; col.push(g * g); }
    part.push(raw[n * 12 + i]); zone.push(raw[n * 13 + i]);
  }
  for (let i = 0; i < D.indices; i++) idx.push(dv.getUint16(n * 14 + i * 2, true));
  // the wings the duck finds, the same feathers, small: shown on the ducklings in the air once it has them
  // (their frame: x forward, y left, z up; here: x left, y up, z forward)
  const v = new THREE.Vector3(), m = new THREE.Matrix4(), nm = new THREE.Matrix3(), axes = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0));
  duck.wings.forEach((pivot, w) => pivot.children[0].children.forEach((o) => {
    const g = pivot.children[0]; g.updateMatrix(); o.updateMatrix(); m.copy(axes).multiply(g.matrix).multiply(o.matrix); nm.getNormalMatrix(m);
    const P = o.geometry.attributes.position, N = o.geometry.attributes.normal, base = part.length, c = o.material.color;
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); pos.push(v.x, v.y, v.z); v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z); col.push(c.r, c.g, c.b); part.push(6 + w); zone.push(255); }
    const I = o.geometry.index; for (let i = 0, k = I ? I.count : P.count; i < k; i++) idx.push(base + (I ? I.getX(i) : i));
  }));
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1)); g.setIndex(idx);
  return { g, zone, own: Float32Array.from(col), body: D.indices };
}

export function createDucklings({ scene, duck, look = null }) {
  const { g, zone, own, body } = buildGeometry(duck), nIdx = g.index.count;
  const inst = {}; for (const k of ['iPos', 'iQuat', 'iLeg', 'iTop']) { inst[k] = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); inst[k].setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, inst[k]); }
  g.instanceCount = MAX;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.05, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + V_DECL)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = dkPose(normal, 0.);')
      .replace('#include <begin_vertex>', 'vec3 transformed = dkPose(position, 1.) * iPos.w + iPos.xyz;');
  };
  mat.customProgramCacheKey = () => 'duckling-1';
  patchWorld(mat);
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.visible = false; mesh.name = 'ducklings';
  const group = new THREE.Group(); group.add(mesh); scene.add(group);

  // the colours of the player's look, baked into the shared mesh when it changes
  const tint = new THREE.Color();
  function setLook(l) {
    const a = g.attributes.color, C = (l && l.colors) || {}, by = DUCKLING.zones.map((z) => (z === 'shell' && l && l.coat && l.coat.kind !== 'none' ? l.coat.color : C[z]) || null);
    for (let z = 0; z < by.length; z++) { if (by[z]) tint.set(by[z]); for (let i = 0; i < zone.length; i++) if (zone[i] === z) { if (by[z]) a.setXYZ(i, tint.r, tint.g, tint.b); else a.setXYZ(i, own[i * 3], own[i * 3 + 1], own[i * 3 + 2]); } }
    a.needsUpdate = true;
  }
  if (look) { try { setLook(look.get()); look.subscribe(setLook); } catch (e) { console.warn('ducklings look', e); } }

  const V3 = () => new THREE.Vector3(), Q4 = () => new THREE.Quaternion();
  const kids = Array.from({ length: MAX }, (_, i) => ({ i, on: false, k: 0, rel: V3(), yaw: 0, pitch: 0, roll: 0, prone: 0, h: 0, vh: 0, ph: i * 2.4, amp: 0, look: 0, lookT: i * 0.7, wing: 0, was: V3(), seen: false }));
  let count = 0, t = 0, line = '', S = 1;
  // the trail, newest first from `head`
  const T = new Float64Array(NT * 3); let head = 0;
  const last = V3(), qF = Q4(), qa = Q4(), qb = Q4(), v = V3(), AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
  const hit = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1 };
  let fresh = true, needFace = true;

  function seed(P) { // a straight trail behind the duck
    const c = cos(P.pitch), fx = sin(P.yaw) * c, fy = P.mode === 'walk' || P.mode === 'drive' || P.mode === 'boat' ? 0 : sin(P.pitch), fz = -cos(P.yaw) * c;
    head = 0; for (let i = 0; i < NT; i++) { const d = i * STEP * P.size; T[i * 3] = P.pos.x - fx * d; T[i * 3 + 1] = P.pos.y - fy * d; T[i * 3 + 2] = P.pos.z - fz * d; }
  }
  // the point `want` metres back along the trail (flat: distances on the ground plane) and the way the duck went there
  function back(P, want, flat) {
    let x = P.pos.x, y = P.pos.y, z = P.pos.z, left = want;
    for (let i = 0; i < NT; i++) {
      const o = ((head + i) % NT) * 3, dx = T[o] - x, dy = T[o + 1] - y, dz = T[o + 2] - z, d = flat ? hypot(dx, dz) : hypot(dx, dy, dz);
      if (d > 1e-6) {
        if (d >= left) { const k = left / d; hit.x = x + dx * k; hit.y = y + dy * k; hit.z = z + dz * k; hit.dx = -dx / d; hit.dy = -dy / d; hit.dz = -dz / d; return; }
        left -= d; hit.dx = -dx / d; hit.dy = -dy / d; hit.dz = -dz / d;
      }
      x = T[o]; y = T[o + 1]; z = T[o + 2];
    }
    const sx = -sin(P.yaw), sz = cos(P.yaw); hit.x = x + sx * left; hit.y = y; hit.z = z + sz * left; hit.dx = -sx; hit.dy = 0; hit.dz = -sz;
  }

  function setCount(n) { count = clamp(n | 0, 0, MAX); }

  // seconds, the player, the game's env, the camera; away: near another world (its ground is terrain(), it has no sea)
  function update(dt, P, env, camera, away) {
    t += dt; S = P.size;
    // ---- the trail
    let jx = P.pos.x - last.x, jz = P.pos.z - last.z;
    const wx = WORLD * round(jx / WORLD), wz = WORLD * round(jz / WORLD);
    if (!away && (wx || wz) && !fresh) { for (let i = 0; i < NT; i++) { T[i * 3] += wx; T[i * 3 + 2] += wz; } for (const o of kids) { o.was.x += wx; o.was.z += wz; } last.x += wx; last.z += wz; } // once around the Earth: the trail comes along
    const jump = P.pos.distanceTo(last);
    if (fresh || jump > 8 * S) { seed(P); if (jump > 300 && P.speed * dt < jump * 0.5) for (const o of kids) o.seen = false; fresh = false; }
    else if (hypot(P.pos.x - T[head * 3], P.mode === 'walk' ? 0 : P.pos.y - T[head * 3 + 1], P.pos.z - T[head * 3 + 2]) > STEP * S) { head = (head + NT - 1) % NT; T[head * 3] = P.pos.x; T[head * 3 + 1] = P.pos.y; T[head * 3 + 2] = P.pos.z; }
    last.copy(P.pos);
    if (!count && !kids.some((o) => o.k > 0.01)) { mesh.visible = false; for (const o of kids) o.k = 0; return; }

    // ---- which formation
    const M = P.mode, air = M === 'fly' || M === 'jet', walk = M === 'walk', boat = M === 'boat', drive = M === 'drive', water = M === 'swim' || M === 'climb';
    const hide = drive && P.veh && P.veh.rail, ground = walk || boat || drive, now = air ? 'v' : boat ? 'boat' : ground ? 'ground' : 'swim', turned = now !== line; line = now;
    const sf = sstep(0.1, 1, P.speed / (P.top || 1)), narrow = camera.aspect < 1 ? 0.62 : 1;
    const first = walk ? 0.72 : boat ? 1.35 : drive ? ((P.veh && P.veh.size && P.veh.size.behind) || 2) + 0.7 : 0.88, gap = (walk || drive ? 0.31 : 0.33) * (1 + 0.15 * sf), zig = walk || drive ? 0.07 : 0.1;
    qa.setFromAxisAngle(AY, PI - P.yaw).multiply(qb.setFromAxisAngle(AX, -P.pitch)).multiply(qb.setFromAxisAngle(AZ, -P.roll));
    if (needFace) { qF.copy(qa); needFace = false; } else qF.slerp(qa, 1 - Math.exp(-dt * 5));
    const seaY = !away && !P.dry ? 0 : -1e9, low = P.pos.y < 3000 || away;
    const over = walk ? P.pos.y - DUCK_STAND * S - terrain(P.pos.x, P.pos.z) : 0; // the duck's height above its ground
    const hasWings = !!duck.parts.wings;

    for (const o of kids) {
      const i = o.i, on = i < count && !hide;
      o.k = damp(o.k, on ? 1 : 0, on ? 5 : 9, dt); if (o.k < 0.004 && !on) { o.k = 0; o.on = false; continue; }
      if (!o.on || !o.seen) { o.on = true; o.seen = false; }
      const own2 = sin(t * (1.7 + i * 0.13) + i * 1.9);
      let tyaw = P.yaw, tpitch = P.pitch, troll = P.roll, tprone = 1;
      if (air) {
        const row = 1 + (i >> 1), sd = i & 1 ? 1 : -1;
        v.set(sd * (0.42 + 0.52 * row + (P.sky ? 0.75 : 0)) * narrow + 0.05 * own2, 0.08 - 0.1 * row + 0.06 * sin(t * 2.1 + i * 2.3), -(0.1 + 0.36 * row) - 0.05 * sf + 0.05 * sin(t * 1.3 + i)).multiplyScalar(S).applyQuaternion(qF);
        const kf = o.seen ? 1 - Math.exp(-dt * (turned ? 3 : 9)) : 1; o.rel.lerp(v, kf);
        if (P.prone < 0.6) tprone = 0.75;
      } else {
        const row = i >> 1; // (behind the boat they ride the two arms of its wake: in a line astern the camera would lose them)
        back(P, (boat ? first + 0.3 * row : first + gap * i) * S, ground);
        const hl = hypot(hit.dx, hit.dz) || 1, nx = hit.dz / hl, nz = -hit.dx / hl, sd = (i & 1 ? 1 : -1) * (boat ? 0.8 + 0.28 * row : zig) * S;
        if (hl > 0.05) tyaw = atan2(hit.dx, -hit.dz); tpitch = water ? Math.asin(clamp(hit.dy, -1, 1)) : 0; troll = 0; if (ground) tprone = 0;
        v.set(hit.x + nx * sd - P.pos.x, hit.y - 0.16 * S + 0.05 * S * own2 - P.pos.y, hit.z + nz * sd - P.pos.z);
        if (walk) { const d = hypot(v.x, v.z), r = 0.5 * S; if (d < r) { const k = d > 1e-3 ? r / d : 0; if (k) { v.x *= k; v.z *= k; } else v.x = r; } } // (the duck turned back on its own steps: they step aside)
        const kf = o.seen ? 1 - Math.exp(-dt * (o.far > 1.5 * S ? 6 : 12)) : 1;
        o.rel.x += (v.x - o.rel.x) * kf; o.rel.z += (v.z - o.rel.z) * kf; if (!ground) o.rel.y += (v.y - o.rel.y) * kf;
        o.far = hypot(v.x - o.rel.x, v.z - o.rel.z);
      }
      const x = P.pos.x + o.rel.x, z = P.pos.z + o.rel.z;
      let move = o.seen ? min(hypot(x - o.was.x, z - o.was.z), P.speed * dt * 2 + 3 * S * dt) : 0; o.was.set(x, 0, z);
      // ---- what carries it
      let floats = false, tilt = 0;
      if (low) {
        const gy = terrain(x, z) + STAND * S, sit = seaY + (SIT + 0.025 * sin(t * 2.6 + i * 1.7)) * S + (boat ? P.swell || 0 : 0);
        floats = seaY === 0 && (boat ? sit > gy : S > 1.5 && ground && sit > gy);
        const base = floats ? sit : gy;
        if (ground) {
          if (turned || !o.seen) { o.h = o.seen ? max(0, P.pos.y + o.rel.y - base) : 0; o.vh = 0; }
          let hop = 0; // it leaves the ground where the duck did
          if (move > 0.6 * S * dt) { hop = hit.y - (boat ? FLOAT * S + (P.swell || 0) : DUCK_STAND * S + (drive ? -DUCK_STAND * S : 0)) - (floats ? 0 : gy - STAND * S); if (hop < 0.15 * S) hop = 0; }
          if (walk && over > 4 * S) hop = max(hop, over - 0.4 * S); // the duck sinks to the sea floor, or falls: they come down with it
          if (hop > o.h) { o.h = damp(o.h, hop, 16, dt); o.vh = 0; } else { o.vh -= 11 * S * dt; o.h = max(hop, o.h + o.vh * dt); if (o.h === hop) o.vh = 0; }
          o.rel.y = base + o.h - P.pos.y;
          if (!floats && o.h < 0.2 * S) { const e = 0.25 * S, fx = sin(o.yaw) * e, fz = -cos(o.yaw) * e; tilt = clamp(Math.atan((terrain(x + fx, z + fz) - terrain(x - fx, z - fz)) / (2 * e)), -0.7, 0.7) * 0.7; }
        } else if (P.pos.y + o.rel.y < gy) o.rel.y = gy - P.pos.y;
        if (water && P.pos.y + o.rel.y > -0.08 * S && seaY === 0) o.rel.y = -0.08 * S - P.pos.y;
      } else if (ground) o.rel.y = -0.3 * S;
      // ---- its body
      const rate = move / max(dt, 1e-4) / S, go = sstep(0.05, 0.9, rate), kT = o.seen ? 1 : 1e3;
      { let d = tyaw - o.yaw; d = atan2(sin(d), cos(d)); if (air || water || rate > 0.15 || !o.seen) o.yaw += d * (1 - Math.exp(-dt * 11 * kT)); }
      o.pitch = damp(o.pitch, ground ? tilt : tpitch, 9 * kT, dt); o.prone = damp(o.prone, tprone, 7 * kT, dt); o.amp = damp(o.amp, go, 10, dt);
      o.ph += dt * (ground ? min(6 + rate * 5.5, 42) * (floats ? 0.45 : go) : air ? 3 + 26 * P.boost : 9 + 20 * P.boost);
      o.lookT -= dt; if (o.lookT < 0) { o.lookT = 1 + Math.random() * 2.6; o.look = (Math.random() - 0.5) * 1.3; }
      const s1 = sin(o.ph), w = o.amp * (floats ? 0.25 : 1);
      // the waddle: the body leans over the foot that carries it, and bounces twice a stride
      const lean = ground ? 0.17 * w * cos(o.ph) + (floats ? 0.07 * sin(t * 1.9 + i * 2) : 0) : 0, up = ground && !floats ? 0.028 * abs(cos(o.ph)) * w * S : 0;
      o.roll = damp(o.roll, troll, 7 * kT, dt);
      qa.setFromAxisAngle(AY, PI - o.yaw).multiply(qb.setFromAxisAngle(AX, -o.pitch)).multiply(qb.setFromAxisAngle(AZ, -o.roll + lean)).multiply(qb.setFromAxisAngle(AX, o.prone * 1.12));
      const pr = o.prone, swing = ground ? (floats ? 0.45 * s1 : 0.62 * s1 * w) : (water ? 0.4 : 0.1 + 0.4 * P.boost) * s1;
      const pop = o.k * (1 + 0.35 * sin(min(o.k, 1) * PI)), j = i * 4;
      const A = inst.iPos.array, B = inst.iQuat.array, C = inst.iLeg.array, D = inst.iTop.array;
      A[j] = o.rel.x; A[j + 1] = o.rel.y + up; A[j + 2] = o.rel.z; A[j + 3] = U * S * pop;
      B[j] = qa.x; B[j + 1] = qa.y; B[j + 2] = qa.z; B[j + 3] = qa.w;
      C[j] = 0.42 * pr + swing; C[j + 1] = 0.42 * pr - swing; C[j + 2] = 1.0 * pr; C[j + 3] = 1 - pr;
      o.wing = damp(o.wing, air && hasWings ? 1 : 0, 7, dt);
      D[j] = o.look * (1 - o.amp) * (1 - pr) + 0.35 * P.turn * pr; D[j + 1] = -0.95 * pr + (ground ? 0.08 * w * cos(o.ph * 2) : 0); D[j + 2] = max(o.wing, 0.001); D[j + 3] = 0.15 + sin(t * (M === 'jet' ? 9 : 17) + i * 1.3) * (M === 'jet' ? 0.2 : 0.6);
      o.seen = true;
    }
    let n = 0, wings = false; for (const o of kids) if (o.on) { n = o.i + 1; if (o.wing > 0.01) wings = true; } else inst.iPos.array[o.i * 4 + 3] = 0;
    mesh.visible = n > 0; g.instanceCount = max(n, 1); g.setDrawRange(0, wings ? nIdx : body);
    for (const k in inst) inst[k].needsUpdate = true;
    mesh.position.copy(P.pos);
  }

  // the game's coordinates turned and moved (new = q * old + t): the trail and the formation turn with them
  const wv = V3();
  function warped(q, tr) {
    for (let i = 0; i < NT; i++) { wv.fromArray(T, i * 3).applyQuaternion(q).add(tr).toArray(T, i * 3); }
    last.applyQuaternion(q).add(tr); qF.premultiply(q);
    for (const o of kids) { o.rel.applyQuaternion(q); o.was.applyQuaternion(q).add(tr); wv.set(sin(o.yaw), 0, -cos(o.yaw)).applyQuaternion(q); if (abs(wv.x) + abs(wv.z) > 1e-6) o.yaw = atan2(wv.x, -wv.z); }
  }
  return { group, mesh, kids, setCount, setLook, update, warped, get count() { return count; }, triangles: { body: body / 3, withWings: nIdx / 3 } };
}
// (for nest.js, the ducklings that live on a world: the same mesh, the same moving legs and the same measures)
export { buildGeometry as ducklingGeometry, V_DECL as DUCKLING_GLSL, U as DUCKLING_U, STAND as DUCKLING_STAND, SIT as DUCKLING_SIT };
