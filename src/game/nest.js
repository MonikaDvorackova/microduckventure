import * as THREE from 'three';
import { patchWorld } from '../duck/duck.js';
import { O as GROUND } from '../world/terrain.js';
import { DUCKLING } from './ducklings_mesh.js';
import { ducklingGeometry, DUCKLING_GLSL, DUCKLING_U, DUCKLING_STAND, DUCKLING_SIT } from './ducklings.js';
import { sin, cos, max, min, abs, PI, damp, clamp, hypot, atan2, sstep } from '../core/math.js';

const MAX = 40, HOME = 25;          // how many at most; how far from the centre they wander, metres
const NEAR = 45, FAR = 75;
const SEEN = 3000;                  // further than that from the centre nothing is moved nor drawn
const APART = 0.85;                 // the room each one keeps around itself, metres
const GOLD = 2.399963;              // the golden angle: points turned by it one after the other never line up
const GAP = 0.6, SIDE = 0.56, LINE = 0.5, FIRST = 1.25;   // in a line: metres from one to the next along the way, between two lines side by side, the room each keeps then, and from the duck to the first
const NP = 72, STEP = 0.4;          // the way the duck came: that many points, one every STEP metres

// scene, the duck, the player's look (its colours); solids: the spheres things bump into (the boulders), or nothing
export function createNest({ scene, duck, look = null, solids = null }) {
  // ---- one mesh for all (the material is the follower's, word for word, so the two share one compiled shader)
  const { g, zone, own, body } = ducklingGeometry(duck);
  const inst = {}; for (const k of ['iPos', 'iQuat', 'iLeg', 'iTop']) { inst[k] = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); inst[k].setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, inst[k]); }
  g.instanceCount = 1; g.setDrawRange(0, body);   // (without the small wings: they never fly here)
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.05, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + DUCKLING_GLSL)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = dkPose(normal, 0.);')
      .replace('#include <begin_vertex>', 'vec3 transformed = dkPose(position, 1.) * iPos.w + iPos.xyz;');
  };
  mat.customProgramCacheKey = () => 'duckling-1';
  patchWorld(mat);
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.visible = false; mesh.name = 'nest';
  const group = new THREE.Group(); group.add(mesh); scene.add(group);
  // the colours of the player's look
  const tint = new THREE.Color();
  function setLook(l) {
    const a = g.attributes.color, C = (l && l.colors) || {}, by = DUCKLING.zones.map((z) => (z === 'shell' && l && l.coat && l.coat.kind !== 'none' ? l.coat.color : C[z]) || null);
    for (let z = 0; z < by.length; z++) { if (by[z]) tint.set(by[z]); for (let i = 0; i < zone.length; i++) if (zone[i] === z) { if (by[z]) a.setXYZ(i, tint.r, tint.g, tint.b); else a.setXYZ(i, own[i * 3], own[i * 3 + 1], own[i * 3 + 2]); } }
    a.needsUpdate = true;
  }
  if (look) { try { setLook(look.get()); look.subscribe(setLook); } catch (e) { console.warn('nest look', e); } }

  // ---- the ducklings
  const V3 = () => new THREE.Vector3(), Q4 = () => new THREE.Quaternion();
  const kids = Array.from({ length: MAX }, (_, i) => ({
    i, on: false, k: 0, size: 0.86 + 0.26 * ((i * 0.618) % 1),   // (not all the same size)
    pos: V3(), q: Q4(), yaw: 0, vx: 0, vz: 0, h: 0, vh: 0, hopT: 0, up: V3().set(0, 1, 0),   // pos: its soles, on the ground; h: above it, in a hop
    goal: V3(), wait: 0, slot: 0, swims: false, ph: i * 2.4, amp: 0, look: 0, lookT: i * 0.4, lift: 0 }));
  let count = 0, t = 0, awake = false, here = false, near = false, moving = false, moveT = 0, wasNear = false, wasMoving = false, wasAir = false, slotN = 0, head = 0;
  const path = Array.from({ length: NP }, V3); let pathAt0 = 0, pathN = 0, camK = 0, camWas = false;   // path: the newest point first, from pathAt0 on (a ring)
  const pathAt = (k) => path[(pathAt0 + k) % NP];
  let getCentre = () => null, worldId = '', getPond = null;
  const c = V3(), v = V3(), up = V3(), qa = Q4(), qb = Q4(), AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);

  // where they live: a function that gives the centre (a point in the game's coordinates, or null), the world's id, and,
  // if there is a pond, a function that gives { pos: the middle of the water's surface, r } or null
  function place(centre, id, pond = null) { getCentre = centre; worldId = id; getPond = pond; awake = false; }
  function setCount(n) { count = clamp(n | 0, 0, MAX); }

  // a new place to walk to, within HOME metres of the centre, clear of the boulders and of the others' places
  function newGoal(o) {
    const L = solids ? solids() : null;
    for (let tries = 0; tries < 12; tries++) {
      const a = Math.random() * 2 * PI, r = HOME * Math.sqrt(Math.random()); o.goal.set(c.x + cos(a) * r, c.y, c.z + sin(a) * r);
      let free = true;
      for (const p of kids) if (p !== o && p.on && !p.swims && hypot(p.goal.x - o.goal.x, p.goal.z - o.goal.z) < 1.4) { free = false; break; }
      if (free && L) for (const s of L) if (s.r > 0 && s.r < 60 && hypot(s.x - o.goal.x, s.y - o.goal.y, s.z - o.goal.z) < s.r + 1.5) { free = false; break; }
      if (free && pondR > 0 && hypot(pondC.x - o.goal.x, pondC.z - o.goal.z) < pondR + 0.6) free = false;
      if (free) break;
    }
  }
  const pondC = V3(); let pondR = 0;
  // set down at home (the first time, and each time the duck comes back from afar): spread out, some already walking
  function settle(o, spread) {
    const r = spread ? HOME * 0.92 * Math.sqrt((o.i + 0.5) / max(count, 1)) : 1 + 3 * Math.random(), a = o.i * GOLD + 0.7;
    o.pos.set(c.x + cos(a) * r, c.y, c.z + sin(a) * r); o.vx = o.vz = 0; o.h = o.vh = 0; o.hopT = 0; o.yaw = a * 1.7; o.amp = 0; o.lift = 0;
    o.goal.copy(o.pos); o.wait = spread ? Math.random() * 4 : 0.6; o.on = true; o.stand = true;
    if (o.swims) { const rr = pondR * swimR(o), b = Math.floor(o.i / 3) * GOLD; o.pos.set(pondC.x + cos(b) * rr, pondC.y, pondC.z + sin(b) * rr); }
  }
  const swimR = (o) => 0.88 * Math.sqrt((Math.floor(o.i / 3) + 0.6) / max(Math.ceil(count / 3), 1));   // the circle each swimmer goes round, as a share of the pond (like the seeds of a sunflower: evenly apart)

  // ---- places around the duck. Each duckling gets the place that is on its own side, so that they do not all cross.
  const list = [], slots = Array.from({ length: MAX }, () => ({ x: 0, z: 0, tx: 0, tz: 0 }));
  function ring(P) {                       // standing: a loose ring, 2 to 4 m away (around a giant: clear of its feet)
    const n = list.length, S = P.size, big = S > 1.5, wide = min(2 * PI, n * 0.5), full = wide > 6.2;   // (a few of them: in front of it, where they are seen)
    list.sort((a, b) => side(a, P) - side(b, P));
    for (let i = 0; i < n; i++) {
      const a = P.yaw + (full ? ((i + 0.5) / n - 0.5) * 2 * PI : (n > 1 ? i / (n - 1) - 0.5 : 0) * wide), r = (big ? 0.68 * S : 2.2) + 0.8 * ((i * 2) % 3) + 0.15 * sin(i * 5.1);
      slots[i].x = sin(a) * r; slots[i].z = -cos(a) * r; list[i].slot = i;
    }
  }
  const side = (o, P) => { const d = atan2(o.pos.x - P.pos.x, -(o.pos.z - P.pos.z)) - P.yaw; return atan2(sin(d), cos(d)); };
  // walking: one behind the other, like ducklings behind their mother, along the way the duck came. Two lines side by
  // side from 9 of them and three from 19, so that the last ones are still in the picture.
  const files = (n) => (n > 18 ? 3 : n > 8 ? 2 : 1);
  function line(P, assign) {
    const n = list.length, S = P.size, F = files(n), first = S > 1.5 ? 0.68 * S : FIRST, fx = sin(head), fz = -cos(head);
    if (assign) {   // the nearest to the place behind the duck goes first
      const bx = P.pos.x - fx * first, bz = P.pos.z - fz * first, across = (o) => -(o.pos.x - P.pos.x) * fz + (o.pos.z - P.pos.z) * fx;
      list.sort((a, b) => hypot(a.pos.x - bx, a.pos.z - bz) - hypot(b.pos.x - bx, b.pos.z - bz));
      for (let i = 0; i < n; i += F) { const row = list.slice(i, i + F).sort((a, b) => across(a) - across(b)); row.forEach((o, j) => { o.slot = i + j; }); }
    }
    // down the way, rank after rank (a: where the piece being walked starts, done: metres behind the duck there; t: towards the duck)
    let ax = P.pos.x, az = P.pos.z, k = 0, done = 0, tx = fx, tz = fz;
    for (let r = 0; r * F < n; r++) {
      const s = first + r * GAP;
      while (k < pathN) {
        const b = pathAt(k), len = hypot(ax - b.x, az - b.z);
        if (done + len >= s) break;
        if (len > 1e-3) { tx = (ax - b.x) / len; tz = (az - b.z) / len; }
        done += len; ax = b.x; az = b.z; k++;
      }
      if (k < pathN) { const b = pathAt(k), len = hypot(ax - b.x, az - b.z); if (len > 1e-3) { tx = (ax - b.x) / len; tz = (az - b.z) / len; } }
      const px = ax - tx * (s - done) - P.pos.x, pz = az - tz * (s - done) - P.pos.z, len = min(F, n - r * F);   // (past the end of the way: straight on)
      for (let j = 0; j < len; j++) { const i = r * F + j, x = (j - (len - 1) / 2) * SIDE + 0.05 * sin(i * 3.7), o = slots[i]; o.x = px - tz * x; o.z = pz + tx * x; o.tx = tx; o.tz = tz; }
    }
  }
  // the way starts as a straight line behind the duck (when they come to it, and each time it sets off again)
  function layWay(P) { const fx = sin(head), fz = -cos(head); for (let k = 0; k < NP; k++) path[k].set(P.pos.x - fx * (k + 1) * STEP, P.pos.y, P.pos.z - fz * (k + 1) * STEP); pathAt0 = 0; pathN = NP; }
  // the camera steps back while they are with the duck, as far as it takes for the last of the line to be in the
  // picture (far: metres behind the duck; the ground shows from about 2.8 m in front of the walker's camera), and it
  // comes back when they leave (the offset the rides use: P.cam.fx)
  function eye(dt, P, far) {
    const want = far > 0 && P.cam ? clamp((far + 2.4) / 0.835 / max(P.cam.dist, 1) - 1, 0, 1.4) : 0;
    camK = damp(camK, want, 1.5, dt); if (!want && camK < 0.004) camK = 0;
    if ((camK > 0 || camWas) && P.cam && P.cam.fx) { P.cam.fx.dist = 1 + camK; camWas = camK > 0; }
  }

  // seconds, the player, the world the duck is on (space.world, or null). True while the duck is where they live.
  function update(dt, P, world) {
    const C = getCentre();
    here = !!C && !!world && world.id === worldId && P.pos.distanceTo(C) < SEEN;
    if (!here || (!count && !kids.some((o) => o.on))) { awake = near = false; mesh.visible = false; eye(dt, P, 0); return here; }
    t += dt; c.copy(C);
    { const p = getPond && getPond(); pondR = p && p.pos ? p.r : 0; if (pondR) pondC.copy(p.pos); }
    // is the ground's height right where they are? (not from the far side of a small world)
    const cy = world.ground(c.x, c.z), level = abs(cy - c.y) < 8 && GROUND[1] * GROUND[1] + GROUND[2] * GROUND[2] < 1;
    if (level) c.y = cy;
    if (!awake && !level) { mesh.visible = false; eye(dt, P, 0); return here; }   // (too far round the ball to stand them on it: not in sight either)
    const back = !awake;   // the duck has just come: they are at home, spread out
    if (!awake) { awake = true; wasNear = wasMoving = false; for (const o of kids) { o.on = false; o.k = 0; } }
    for (const o of kids) {
      const swims = pondR > 0 && o.i % 3 === 2 && count >= 9, want = o.i < count;   // (never one or two alone on the pond: they look lost)
      if (o.on && o.swims !== swims) o.on = false;
      o.swims = swims;
      if (want && !o.on) { settle(o, back); o.k = back ? 1 : 0.01; }   // (a new one while the duck is there: it grows out of the ground near the middle)
      o.k = damp(o.k, want ? 1 : 0, 4, dt); if (!want && o.k < 0.01) { o.on = false; o.k = 0; }
    }
    if (level) live(dt, P, world);
    eye(dt, P, level && near && list.length && !(P.size > 1.5) ? FIRST + (Math.ceil(list.length / files(list.length)) - 1) * GAP + 0.3 : 0);
    draw(P, level);
    return here;
  }

  function live(dt, P, world) {
    const S = P.size, big = S > 1.5, walk = P.mode === 'walk', far = P.pos.distanceTo(c), more = big ? S : 0;
    near = walk && far < (near ? FAR : NEAR) + more;
    // walking or standing (a little late, so that one step does not send everybody running)
    const go = P.speed > 0.8 * (big ? 4 : 1); moveT = go === moving ? 0 : moveT + dt; if (moveT > (go ? 0.15 : 1.2)) { moving = go; moveT = 0; }   // (a short stop: the line waits)
    { let d = P.yaw - head; d = atan2(sin(d), cos(d)); head += d * (1 - Math.exp(-dt * 3)); if (!moving) head = P.yaw; }
    list.length = 0; for (const o of kids) if (o.on && !o.swims) list.push(o);
    if (near) {
      const again = !wasNear || wasMoving !== moving || slotN !== list.length;
      if (moving) {
        if (again && (!wasNear || !wasMoving)) layWay(P); else { const b = pathAt(0); if (hypot(P.pos.x - b.x, P.pos.z - b.z) > STEP) { pathAt0 = (pathAt0 + NP - 1) % NP; path[pathAt0].copy(P.pos); pathN = min(pathN + 1, NP); } }
        line(P, again);
      } else if (again) ring(P);
      slotN = list.length;
    }
    if (wasNear && !near) for (const o of list) { newGoal(o); o.wait = Math.random(); }
    wasNear = near; wasMoving = moving;
    const air = walk && !P.grounded, hop = air && !wasAir; wasAir = air;
    const feet = P.pos.y - world.ground(P.pos.x, P.pos.z) < 3 * S ? (big ? 0.62 * S : P.mode === 'drive' ? 2.8 : 1.15) : 0;   // the room around the duck itself
    const L = solids ? solids() : null, apart = near && moving ? LINE : APART;

    for (const o of kids) {
      if (!o.on) continue;
      let wx = 0, wz = 0, faceDuck = false;           // the way it wants to go, metres a second
      if (o.swims) {                                  // round and round, all at the same turn, so that none meets another
        const a = atan2(o.pos.z - pondC.z, o.pos.x - pondC.x) + dt * 0.55 / (0.55 * pondR), r = damp(hypot(o.pos.x - pondC.x, o.pos.z - pondC.z), pondR * swimR(o), 1, dt), x = pondC.x + cos(a) * r, z = pondC.z + sin(a) * r;
        o.vx = -sin(a); o.vz = cos(a); o.yaw = atan2(o.vx, -o.vz); o.pos.set(x, pondC.y, z); o.up.copy(AY); o.h = 0; o.amp = 0; o.ph += dt * 5; o.lift = damp(o.lift, 0, 4, dt); continue;
      }
      if (near) {
        const s = slots[o.slot], dx = P.pos.x + s.x - o.pos.x, dz = P.pos.z + s.z - o.pos.z, d = hypot(dx, dz);
        if (moving) { const sp = hypot(P.vel.x, P.vel.z); wx = s.tx * sp + dx * 2; wz = s.tz * sp + dz * 2; } /* (its place goes down the way at the duck's pace) */ else if (d > 0.25) { const sp = min(1.8 * d, 5) / d; wx = dx * sp; wz = dz * sp; } else faceDuck = true;
        const w = hypot(wx, wz), top = big ? 9 : 8.5; if (w > top) { wx *= top / w; wz *= top / w; }
      } else if (o.wait > 0) o.wait -= dt;
      else {
        const dx = o.goal.x - o.pos.x, dz = o.goal.z - o.pos.z, d = hypot(dx, dz);
        if (d < 0.3 || (o.stuck = hypot(o.vx, o.vz) < 0.15 ? (o.stuck || 0) + dt : 0) > 2) { o.stuck = 0; o.wait = 1.5 + Math.random() * 5; newGoal(o); }
        else { const sp = (hypot(o.pos.x - c.x, o.pos.z - c.z) > HOME + 2 ? 2.8 : 0.6 + 0.35 * ((o.i * 0.37) % 1)) / d; wx = dx * sp; wz = dz * sp; }
      }
      if (feet) {   // the way there goes round the duck, never through it (or between a giant's feet): no step inwards, the same pace along the circle
        const ex = o.pos.x - P.pos.x, ez = o.pos.z - P.pos.z, e = hypot(ex, ez) || 1, nx = ex / e, nz = ez / e, inw = -(wx * nx + wz * nz);
        if (e < feet + (big ? 2 : 0.3) && inw > 0) { const w = hypot(wx, wz), al = -wx * nz + wz * nx, s = al < 0 ? -1 : 1; wx = -nz * s * w; wz = nx * s * w; if (abs(al) < 0.05 * w && !moving && w < 0.6) wx = wz = 0; }
      }
      const k = 1 - Math.exp(-dt * 7); o.vx += (wx - o.vx) * k; o.vz += (wz - o.vz) * k;
      let x = o.pos.x + o.vx * dt, z = o.pos.z + o.vz * dt;
      // room for the others (each one gives way by half), for the duck, and for the boulders
      for (const p of kids) {
        if (p === o || !p.on || p.swims) continue;
        const ex = x - p.pos.x, ez = z - p.pos.z, e = hypot(ex, ez);
        if (e < apart) { const f = (apart - e) * min(1, dt * 7) / (e || 1); x += (e ? ex : cos(o.i * GOLD)) * f; z += (e ? ez : sin(o.i * GOLD)) * f; }
      }
      if (feet) { const ex = x - P.pos.x, ez = z - P.pos.z, e = hypot(ex, ez); if (e < feet && e > 1e-3) { const f = min(feet - e, (P.speed * 1.1 + 8) * dt) / e; x += ex * f; z += ez * f; } }
      if (L) for (const s of L) { if (!(s.r > 0 && s.r < 60)) continue; const dy = o.pos.y + 0.2 - s.y, R = s.r + 0.25; if (abs(dy) >= R) continue; const rh = Math.sqrt(R * R - dy * dy), ex = x - s.x, ez = z - s.z, e = hypot(ex, ez); if (e < rh && e > 1e-4) { const f = min(rh - e, 8 * dt) / e; x += ex * f - ez / e * dt; z += ez * f + ex / e * dt; } }   // (and a little sideways, to go round it)
      if (pondR) { const ex = x - pondC.x, ez = z - pondC.z, e = hypot(ex, ez), R = pondR + 0.3; if (e < R && e > 1e-3) { x += ex / e * min(R - e, 6 * dt); z += ez / e * min(R - e, 6 * dt); } }
      const move = hypot(x - o.pos.x, z - o.pos.z), rate = min(move / max(dt, 1e-4), 14);
      const gy = world.ground(x, z); v.set(-GROUND[1], 1, -GROUND[2]).normalize(); o.pos.set(x, gy, z);
      if (v.y < 0.75) { const s = 0.66 / hypot(v.x, v.z); v.set(v.x * s, 0.75, v.z * s); }
      o.up.lerp(v, o.stand ? 1 : 1 - Math.exp(-dt * 10)).normalize(); o.stand = false;
      // it hops when the duck has jumped, each in its own time, and again while the duck is still up there
      if (hop && hypot(x - P.pos.x, z - P.pos.z) < 10 + more * 1.5) o.hopT = 0.04 + 0.3 * Math.random();
      if (o.hopT > 0 && (o.hopT -= dt) <= 0) { o.hopT = 0; if (o.h === 0) o.vh = 2.3 + 0.8 * Math.random(); }
      if (o.h > 0 || o.vh > 0) { o.vh -= (4 + 7 * min(P.grav || 1, 1)) * dt; o.h += o.vh * dt; if (o.h <= 0) { o.h = 0; o.vh = 0; if (air && near) o.hopT = 0.1 + 0.5 * Math.random(); } }
      // its body: it faces where it walks, and the duck once it has arrived
      const turn = rate > 0.3 && !faceDuck ? atan2(o.vx, -o.vz) : faceDuck ? atan2(P.pos.x - x, -(P.pos.z - z)) : o.yaw;
      { let d = turn - o.yaw; d = atan2(sin(d), cos(d)); o.yaw += d * (1 - Math.exp(-dt * (faceDuck ? 5 : 9))); }
      o.amp = damp(o.amp, sstep(0.05, 0.9, rate), 10, dt); o.ph += dt * min(6 + rate * 5.5, 42) * max(o.amp, 0.02);
      o.lookT -= dt; if (o.lookT < 0) { o.lookT = 0.8 + Math.random() * 2.6; o.look = (Math.random() - 0.5) * (faceDuck ? 0.6 : 1.7); }
      o.lift = damp(o.lift, near ? (big ? 0.75 : 0.28) : 0, 4, dt);   // the head, up towards the duck
    }
  }

  function draw(P, level) {
    const A = inst.iPos.array, B = inst.iQuat.array, C = inst.iLeg.array, D = inst.iTop.array; let n = 0;
    for (const o of kids) {
      if (!o.on) continue;
      const s1 = sin(o.ph), w = o.amp, j = n++ * 4, s = o.size * o.k * (1 + 0.35 * sin(min(o.k, 1) * PI)), fl = o.swims;
      // the waddle: the body leans over the foot that carries it, and bounces twice a stride
      const lean = fl ? 0.07 * sin(t * 1.9 + o.i * 2) : 0.17 * w * cos(o.ph), y = (fl ? DUCKLING_SIT + 0.025 * sin(t * 2.6 + o.i * 1.7) : DUCKLING_STAND) * s + (fl ? 0 : 0.028 * abs(cos(o.ph)) * w) + o.h;
      if (level) { qa.setFromUnitVectors(AY, o.up).multiply(qb.setFromAxisAngle(AY, PI - o.yaw)).multiply(qb.setFromAxisAngle(AZ, lean)); o.q.copy(qa); }
      A[j] = o.pos.x - P.pos.x + o.up.x * y; A[j + 1] = o.pos.y - P.pos.y + o.up.y * y; A[j + 2] = o.pos.z - P.pos.z + o.up.z * y; A[j + 3] = DUCKLING_U * s;
      B[j] = o.q.x; B[j + 1] = o.q.y; B[j + 2] = o.q.z; B[j + 3] = o.q.w;
      const sw = fl ? 0.45 * s1 : 0.62 * s1 * w + (o.h > 0 ? 0.35 : 0); C[j] = sw; C[j + 1] = fl ? -sw : -0.62 * s1 * w + (o.h > 0 ? 0.35 : 0); C[j + 2] = 0; C[j + 3] = 1;
      D[j] = o.look * (1 - o.amp); D[j + 1] = 0.08 * w * cos(o.ph * 2) - o.lift; D[j + 2] = 0.001; D[j + 3] = 0;
    }
    mesh.visible = n > 0; g.instanceCount = max(n, 1); for (const k in inst) inst[k].needsUpdate = true;
    mesh.position.copy(P.pos);
  }

  // the game's coordinates turned and moved (new = q * old + tr): every point and every heading turn with them
  function warped(q, tr) {
    if (!awake) return;
    for (const o of kids) {
      if (!o.on) continue;
      o.pos.applyQuaternion(q).add(tr); o.goal.applyQuaternion(q).add(tr); o.up.applyQuaternion(q); o.q.premultiply(q);
      v.copy(AZ).applyQuaternion(o.q); if (abs(v.x) + abs(v.z) > 1e-6) o.yaw = atan2(v.x, -v.z);
      v.set(o.vx, 0, o.vz).applyQuaternion(q); o.vx = v.x; o.vz = v.z;
    }
    for (const s of slots) { v.set(s.x, 0, s.z).applyQuaternion(q); s.x = v.x; s.z = v.z; v.set(s.tx, 0, s.tz).applyQuaternion(q); s.tx = v.x; s.tz = v.z; }
    for (const p of path) p.applyQuaternion(q).add(tr);
    v.set(sin(head), 0, -cos(head)).applyQuaternion(q); if (abs(v.x) + abs(v.z) > 1e-6) head = atan2(v.x, -v.z);
  }
  return { group, mesh, kids, place, setCount, setLook, update, warped, centre: () => getCentre(), get count() { return count; }, get world() { return worldId; }, get here() { return here; }, get near() { return near; } };
}
