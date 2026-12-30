// ============================================================================
// EXPERIMENTAL (MicroDuckventure lab, idea 10 of the ideas page): ride a manta. Swim onto one of the sea's mantas and it
// carries you: it cruises by itself, the stick steers it, boost makes it beat its wings harder; at the surface it
// leaps out of the water and glides back in. Space (STOP) lets go of it, and it swims away.
//
// The mantas are the sea's own (src/world/sealife.js, the shader moves them on circles): the one touched is hidden
// and a rideable copy with the same skin (sealife's F_MANTA, exported as MANTA_FRAG) takes its place.
//   const ride = createMantaRide({ scene, P, life, can }); ride.frame(I) before player.update; ride.update(dt, away)
//   ride.on = { offer(), mount(), leap(n), splash(), off() }; ride.st { mode: 'free' | 'ride' | 'away', rides, leaps }
// ============================================================================
import * as THREE from 'three';
import { G, GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';
import * as MS from '../sea/meshes.js';
import { MANTA_FRAG } from '../world/sealife.js';
import { SPEED } from '../game/player.js';
import { sin, cos, max, min, clamp, damp, hypot, atan2 } from '../core/math.js';

const V = /* glsl */`
${GLSL_COMMON}
in float aux;
uniform vec3 uP; uniform vec3 uT; uniform vec3 uS; uniform vec3 uU; uniform float uSz; uniform float uPh; uniform float uAmp; uniform float uSd; uniform float uLift;
out vec3 vWp; out vec3 vN; out vec3 vOp; flat out float vSd;
void main() {
  float u = aux, au = abs(u), A = uAmp / .36;
  float fp = uPh - au * 1.2;
  vec3 l = position;
  l.y += uAmp * pow(au, 1.6) * sin(fp) - .1 * A * sin(uPh) + uLift * au * au;   // uLift: wings held up in a glide
  float tail = ss(-.5, -1.9, l.z) * step(au, .001);
  l.x += tail * sin(uTime * .8 + l.z * 2.) * .12;
  float sl = (.576 * pow(au, .6) * sin(fp) - .43 * pow(au, 1.6) * cos(fp)) * sign(u) * A;
  vec3 ln = normalize(vec3(normal.x - sl * normal.y, normal.y + sl * normal.x, normal.z));
  vec3 w = uP + (uS * l.x + uU * l.y + uT * l.z) * uSz;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); vWp = w; vN = uS * ln.x + uU * ln.y + uT * ln.z; vOp = position; vSd = uSd;
}`;

export function createMantaRide({ scene, P, life, can }) {
  const M = life.dbg && life.dbg.mantas;
  const U = { uP: { value: new THREE.Vector3() }, uT: { value: new THREE.Vector3(0, 0, -1) }, uS: { value: new THREE.Vector3(1, 0, 0) }, uU: { value: new THREE.Vector3(0, 1, 0) },
    uSz: { value: 4 }, uPh: { value: 0 }, uAmp: { value: 0.36 }, uSd: { value: 0.5 }, uLift: { value: 0 } };
  const mesh = new THREE.Mesh(MS.toGeometry(MS.manta()), worldMaterial({ vert: V, frag: MANTA_FRAG, uniforms: U, side: THREE.DoubleSide }));
  mesh.frustumCulled = false; mesh.visible = false; mesh.name = 'lab-manta'; scene.add(mesh);
  const st = { mode: 'free', rides: 0, leaps: 0, slot: -1, keepR: 0, said: -1, airT: 0, wasY: 0, hs0: 0, away: 0, ph: 0, lift: 0 };
  const api = { st, on: {}, mesh };
  const swim0 = SPEED.swim.slice();
  const tmp = new THREE.Vector3(), T = new THREE.Vector3(), S = new THREE.Vector3(), Up = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), vAway = new THREE.Vector3();

  // a sea manta's place now (the same formula as sealife's V_MANTA), its way and size; null when its slot is empty
  function where(i, t, out) {
    const d = M.data, b = M.b, o = i * 4, R = d[o + 3]; if (!(R > 0)) return null;
    const ta = t * b[o + 1] + b[o];
    out.set(d[o] + R * cos(ta), d[o + 1] + 2.5 * sin(2 * ta + b[o + 3]), d[o + 2] + R * 0.75 * sin(ta));
    return { sz: b[o + 2], seed: b[o + 3], ta, R, dir: Math.sign(b[o + 1]) };
  }
  api.nearest = (p) => { // the jump menu
    if (!M) return null; let best = null; const t = G.uTime.value, q = new THREE.Vector3();
    for (let i = 0; i < M.n; i++) { const w = where(i, t, q); if (!w) continue; const d = q.distanceTo(p); if (!best || d < best.d) best = { i, d, pos: q.clone(), ...w }; }
    return best;
  };
  // the body's axes from a heading (forward f), banked by roll
  function axes(f, roll) {
    T.copy(f).normalize(); S.crossVectors(Y, T); if (S.lengthSq() < 1e-6) S.set(1, 0, 0); S.normalize(); Up.crossVectors(T, S);
    const c = cos(roll), s = sin(roll); tmp.copy(S).multiplyScalar(c).addScaledVector(Up, s); Up.multiplyScalar(c).addScaledVector(S, -s); S.copy(tmp);
  }
  function mount(i, w) {
    st.mode = 'ride'; st.slot = i; st.keepR = M.data[i * 4 + 3]; M.data[i * 4 + 3] = 0; M.tex.needsUpdate = true; // the sea's copy goes, ours comes
    U.uSz.value = w.sz; U.uSd.value = w.seed; st.ph = G.uTime.value * 1.25 + w.seed * 5; st.rides++; st.airT = 0;
    mesh.visible = true; SPEED.swim[0] = 22; SPEED.swim[1] = 66; can(true);
    api.on.mount?.();
  }
  function letGo() {
    st.mode = 'away'; st.away = 14; vAway.copy(T).multiplyScalar(max(10, min(P.speed, 20))); vAway.y = min(vAway.y, 0) - 1.5;
    SPEED.swim[0] = swim0[0]; SPEED.swim[1] = swim0[1]; can(false);
    api.on.off?.();
  }
  api.frame = (I) => {
    if (st.mode !== 'ride') return;
    can(true);
    if (I && I.brake && P.pos.y < 0) { letGo(); return; }
    if (I && !I.brake) I.go = 1;             // it carries you: it cruises by itself, the stick steers
  };
  api.update = (dt, away) => {
    // the camera pulls back and up a little while it carries the duck, so that the manta's wings are in the picture
    st.camK = Math.max(0, Math.min(1, (st.camK || 0) + (st.mode === 'ride' ? dt * 1.2 : -dt * 1.5)));
    if (st.camK > 0 || st.camWas) { const X = P.cam.fx; X.dist = 1 + 0.55 * st.camK; X.up = 0.9 * st.camK; st.camWas = st.camK > 0; }
    const t = G.uTime.value;
    if (!M || away) { if (st.mode === 'ride') letGo(); mesh.visible = st.mode === 'away' && !away; return; }
    if (st.mode === 'free') {
      if (P.mode === 'swim' && P.size < 1.5) {
        let near = null, nd = 1e9;
        for (let i = 0; i < M.n; i++) { const w = where(i, t, tmp); if (!w) continue; const d = tmp.distanceTo(P.pos); if (d < nd) { nd = d; near = { i, w }; } }
        if (near && nd < near.w.sz * 0.95 + 0.8) mount(near.i, near.w);
        else if (near && nd < 30 && st.said !== near.i) { st.said = near.i; api.on.offer?.(); }
      }
    } else if (st.mode === 'ride') {
      if (P.mode !== 'swim' || P.size > 1.5) { letGo(); }
      else {
        const air = P.pos.y > 0.2;
        // the leap: out of the water fast, it flies on its wings and glides back in (the game's own leap is a short
        // dolphin jump: its speed is given back here, and the fall is slower)
        if (st.wasY < 0 && P.pos.y >= 0 && P.vel.y > 2.5) {
          const hs = hypot(P.vel.x, P.vel.z), k = max(hs, st.hs0 * 0.95) / max(hs, 1e-3);
          P.vel.x *= k; P.vel.z *= k; P.vel.y = clamp(max(P.vel.y, 9 + 0.18 * st.hs0), 0, 22); st.leaps++; st.airT = 0; api.on.leap?.(st.leaps);
        }
        if (air) { st.airT += dt; P.vel.y += 12 * dt; } // (the game pulls 22 m/s2 on a leap: the wings hold 12 of it)
        else if (st.airT > 0) { st.airT = 0; api.on.splash?.(); }
        if (!air) st.hs0 = hypot(P.vel.x, P.vel.z);
        st.wasY = P.pos.y;
        axes(P.fwd, -P.roll * 0.9); // (the duck's roll is the other way round to these axes: turning left, it leans left)
        // the duck lies on its back, a little ahead of the middle
        U.uP.value.copy(P.pos).addScaledVector(Up, -1.0).addScaledVector(T, -0.35);
        U.uT.value.copy(T); U.uS.value.copy(S); U.uU.value.copy(Up);
        const boost = P.boost;
        st.ph += dt * (air ? 0.6 : 1.25 + 1.6 * boost + P.speed * 0.02);
        U.uAmp.value = damp(U.uAmp.value, air ? 0.08 : 0.36 + 0.14 * boost, 5, dt);
        st.lift = damp(st.lift, air ? 0.12 : 0, 4, dt); U.uLift.value = st.lift; U.uPh.value = st.ph;
      }
    } else if (st.mode === 'away') {
      // it swims off by itself, deeper and deeper, then the sea's copy comes back in its slot (out of sight)
      st.away -= dt; U.uP.value.addScaledVector(vAway, dt); vAway.y = max(vAway.y - dt * 0.3, -4); if (U.uP.value.y > -1) vAway.y = min(vAway.y, -1);
      axes(vAway, 0); U.uT.value.copy(T); U.uS.value.copy(S); U.uU.value.copy(Up);
      st.ph += dt * 1.25; U.uPh.value = st.ph; U.uAmp.value = damp(U.uAmp.value, 0.36, 3, dt); U.uLift.value = damp(U.uLift.value, 0, 3, dt);
      const far = U.uP.value.distanceTo(P.pos) > 160;
      if (st.away <= 0 && far) { mesh.visible = false; st.mode = 'free'; if (st.slot >= 0 && M.data[st.slot * 4 + 3] === 0) { M.data[st.slot * 4 + 3] = st.keepR; M.tex.needsUpdate = true; } st.slot = -1; }
    }
  };
  api.stats = () => ({ tris: mesh.geometry.index.count / 3, calls: 1 });
  return api;
}
