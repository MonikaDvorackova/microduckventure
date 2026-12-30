// ============================================================================
// EXPERIMENTAL (MicroDuckventure lab, idea 12 of the ideas page): race a friend's ghost from a link. "Record a race"
// (the Lab panel) counts down, then keeps the duck's way for up to 40 s; the end is the finish gate. "Challenge a
// friend" makes a link that holds it all (start, vehicle, the way at 10 points a second: about 5 kB in the
// address after the #, which never leaves the browser: no server). Whoever opens the link starts at the same spot
// with the same vehicle, races the see-through duck to the gate, and can send their own run back.
//
// The world is the same for everyone (fixed origin, terrain from hashes), so a place is a place. Ring trails are
// not used: they bend towards each player's own goal.
//   const g = createGhost({ scene, P, player, createDuck, look, ...}); g.update(dt, menu); g.record(); g.race(code)
// ============================================================================
import * as THREE from 'three';
import { WORLD } from '../world/terrain.js';
import { sin, cos, max, min, clamp, damp, hypot, atan2, PI } from '../core/math.js';

const HZ = 10, MAXS = 40, MODES = ['walk', 'swim', 'boat', 'fly', 'jet', 'drive', 'climb'], Q = 0.2;
const b64u = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = (s) => { const t = atob(s.replace(/-/g, '+').replace(/_/g, '/')); const b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return b; };
const ang8 = (a) => Math.round(((a / (2 * PI)) % 1 + 1) % 1 * 256) & 255, un8 = (v) => (v / 256) * 2 * PI;
const pit8 = (p) => Math.round(clamp(p, -1.6, 1.6) / 1.6 * 127) + 128, unp8 = (v) => (v - 128) / 127 * 1.6;

// the run: header (start, vehicle, parts) + the way, as samples relative to the start
export function encodeRun(run) {
  const h = { v: 1, x: +run.x.toFixed(1), y: +run.y.toFixed(1), z: +run.z.toFixed(1), m: run.mode, r: run.ride, g: run.got, s: run.small ? 1 : 0, c: run.hue, d: +run.dur.toFixed(2) };
  const n = run.pts.length, buf = new DataView(new ArrayBuffer(n * 9)); let px = 0, py = 0, pz = 0;
  for (let i = 0; i < n; i++) {
    const p = run.pts[i], qx = Math.round(p[0] / Q), qy = Math.round(p[1] / Q), qz = Math.round(p[2] / Q);
    buf.setInt16(i * 9, clamp(qx - px, -32767, 32767)); buf.setInt16(i * 9 + 2, clamp(qy - py, -32767, 32767)); buf.setInt16(i * 9 + 4, clamp(qz - pz, -32767, 32767));
    px = qx; py = qy; pz = qz; buf.setUint8(i * 9 + 6, ang8(p[3])); buf.setUint8(i * 9 + 7, pit8(p[4])); buf.setUint8(i * 9 + 8, Math.max(0, MODES.indexOf(p[5])));
  }
  return b64u(new TextEncoder().encode(JSON.stringify(h))) + '.' + b64u(new Uint8Array(buf.buffer));
}
export function decodeRun(code) {
  try {
    const [a, b] = code.split('.'), h = JSON.parse(new TextDecoder().decode(unb64u(a))), d = unb64u(b), dv = new DataView(d.buffer), n = Math.floor(d.length / 9), pts = [];
    let px = 0, py = 0, pz = 0;
    for (let i = 0; i < n; i++) { px += dv.getInt16(i * 9); py += dv.getInt16(i * 9 + 2); pz += dv.getInt16(i * 9 + 4); pts.push([px * Q, py * Q, pz * Q, un8(dv.getUint8(i * 9 + 6)), unp8(dv.getUint8(i * 9 + 7)), MODES[dv.getUint8(i * 9 + 8)] || 'swim']); }
    if (h.v !== 1 || !n) return null;
    // (a link with odd values is refused, not played: it broke the game on that link)
    const num = (v) => typeof v === 'number' && Number.isFinite(v);
    if (!num(h.x) || !num(h.y) || !num(h.z) || (h.d !== undefined && !(num(h.d) && h.d > 0 && h.d < 600)) || !MODES.includes(h.m) || (h.g !== undefined && !Array.isArray(h.g))) return null;
    return { x: h.x, y: h.y, z: h.z, mode: h.m, ride: h.r, got: (h.g || []).filter((s) => typeof s === 'string'), small: !!h.s, hue: num(h.c) ? h.c : 0.13, dur: h.d || n / HZ, pts };
  } catch (e) { return null; }
}

export function createGhost({ scene, P, player, createDuck, setup, hueOf, on = {} }) {
  const st = { mode: 'idle', t: 0, acc: 0, run: null, rec: null, mine: null, count: 0, finish: 0, won: null };
  const api = { st, on };
  // the ghost: a second duck, see-through and tinted in the challenger's colour
  const ghost = createDuck(); ghost.root.visible = false; scene.add(ghost.root);
  const tint = new THREE.Color();
  const ghostLook = (hue) => {
    tint.setHSL(hue, 0.85, 0.62);
    ghost.root.traverse((o) => { if (!o.isMesh || !o.material) return; const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) { if (m.userData.ghost) { if (m.emissive) m.emissive.copy(tint).multiplyScalar(0.55); continue; } m.userData.ghost = 1; m.transparent = true; m.opacity = 0.45; m.depthWrite = false; if (m.emissive) m.emissive = tint.clone().multiplyScalar(0.55); m.needsUpdate = true; } o.renderOrder = 29; });
  };
  // the finish gate: a glowing ring and a beam that shows it from far
  const gate = new THREE.Group(); gate.visible = false; scene.add(gate);
  const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };
  const ringM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.25, 0.35), ...add }), beamM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.42, 0.12), ...add });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.07, 8, 48), ringM); gate.add(ring);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 1, 12, 1, true), beamM); gate.add(beam);
  const gateR = (m) => (m === 'fly' || m === 'jet' ? 22 : m === 'boat' ? 9 : m === 'drive' ? 8 : 5.5);

  // the world copy nearest the duck, for a point given in the run's own coordinates
  const base = new THREE.Vector3();
  const near = (run) => { base.set(run.x, run.y, run.z); base.x += WORLD * Math.round((P.pos.x - base.x) / WORLD); base.z += WORLD * Math.round((P.pos.z - base.z) / WORLD); return base; };
  const modeOf = () => (P.mode === 'climb' ? 'swim' : P.mode);

  api.record = () => { // from the Lab panel: a countdown, then the way is kept
    const ride = setup.rideNow();
    st.rec = { x: P.pos.x, y: P.pos.y, z: P.pos.z, mode: modeOf(), ride, got: setup.gotList(), small: setup.small(), hue: hueOf(), dur: 0, pts: [] };
    st.mode = 'countRec'; st.count = 3.2; P.frozen = 3.2; P.hover = true; ghost.root.visible = false; gate.visible = false; lastCount = 3; api.on.count?.(3);
  };
  api.stopRec = () => {
    if (st.mode !== 'rec') return;
    st.rec.dur = st.t; st.mode = 'idle'; st.run = st.rec;
    if (st.rec.pts.length < HZ * 3) { api.on.tooShort?.(); return; }
    api.on.recorded?.(st.rec, encodeRun(st.rec));
  };
  api.load = (code) => { const r = decodeRun(code); if (r) { st.run = r; st.mode = 'ready'; } return r; };
  api.race = (run = st.run) => { // start at the run's spot with its vehicle, then 3, 2, 1
    if (!run) return; st.run = run;
    setup.apply(run); const b = near(run);
    player.place(b.x, b.z, b.y); player.setMode(run.mode === 'drive' ? 'walk' : run.mode); P.yaw = P.cam.yaw = run.pts[0][3]; P.pitch = run.pts[0][4]; P.vel.set(0, 0, 0);
    P.grounded = run.mode === 'walk';
    ghostLook(run.hue); setup.parts(ghost, run.got);
    st.mine = { x: run.x, y: run.y, z: run.z, mode: run.mode, ride: run.ride, got: run.got, small: run.small, hue: hueOf(), dur: 0, pts: [] };
    st.mode = 'count'; st.count = 3.2; P.frozen = 3.2; P.hover = true; st.t = 0; st.acc = 0; st.won = null;
    const L = run.pts[run.pts.length - 1], R = gateR(L[5]);
    gate.visible = true; ring.scale.setScalar(R); beam.scale.set(R * 0.4, 600, R * 0.4); beam.position.set(0, 300, 0);
    lastCount = 3; api.on.count?.(3);
  };
  const sample = (out) => { const b = near(out); out.pts.push([P.pos.x - b.x, P.pos.y - b.y, P.pos.z - b.z, P.yaw, P.pitch, modeOf()]); };
  const v = new THREE.Vector3(), qY = new THREE.Quaternion(), qX = new THREE.Quaternion(), qP = new THREE.Quaternion(), AY = new THREE.Vector3(0, 1, 0), AX = new THREE.Vector3(1, 0, 0);
  let lastCount = 0;
  api.update = (dt, menu) => {
    if (menu) return;
    if (st.mode === 'countRec' || st.mode === 'count') {
      st.count -= dt; const c = Math.ceil(st.count - 0.2);
      if (c !== lastCount && c > 0) { lastCount = c; api.on.count?.(c); }
      if (st.count <= 0.2) { lastCount = 0; st.t = 0; st.acc = 1 / HZ; st.mode = st.mode === 'countRec' ? 'rec' : 'race'; api.on.go?.(st.mode); }
      if (st.mode === 'count' || st.mode === 'race') placeGhost(0, dt);
      if (st.mode === 'count') placeGate();
      return;
    }
    if (st.mode === 'rec') {
      st.t += dt; st.acc += dt; while (st.acc >= 1 / HZ) { st.acc -= 1 / HZ; sample(st.rec); }
      api.on.tick?.('rec', st.t);
      if (st.t >= MAXS) api.stopRec();
      return;
    }
    if (st.mode === 'race') {
      st.t += dt; st.acc += dt; while (st.acc >= 1 / HZ) { st.acc -= 1 / HZ; sample(st.mine); }
      placeGhost(st.t, dt); placeGate(); api.on.tick?.('race', st.t, st.run.dur);
      // the gate: the duck passes within its radius
      const L = st.run.pts[st.run.pts.length - 1], b = near(st.run), d = hypot(P.pos.x - (b.x + L[0]), P.pos.y - (b.y + L[1]), P.pos.z - (b.z + L[2]));
      if (d < gateR(L[5]) * 1.1) {
        st.mine.dur = st.t; sample(st.mine); st.mode = 'done'; st.won = st.t < st.run.dur;
        api.on.finish?.(st.t, st.run.dur, encodeRun(st.mine));
      } else if (st.t > st.run.dur + 45) { st.mode = 'done'; st.won = false; api.on.giveUp?.(st.run.dur); }
      return;
    }
    if (st.mode === 'done') { placeGhost(st.t += dt, dt); }
  };
  function placeGate() {
    const L = st.run.pts[st.run.pts.length - 1], K = st.run.pts[max(0, st.run.pts.length - 4)], b = near(st.run);
    gate.position.set(b.x + L[0], b.y + L[1], b.z + L[2]);
    v.set(L[0] - K[0], L[1] - K[1], L[2] - K[2]); if (v.lengthSq() < 1e-4) v.set(sin(L[3]), 0, -cos(L[3]));
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), v.normalize());
    ringM.color.setRGB(1.6, 1.25 + 0.3 * sin(performance.now() * 0.006), 0.35);
  }
  // the ghost at time t of its run (between two samples), with the same pose rules as the player
  function placeGhost(t, dt) {
    const r = st.run, pts = r.pts, f = clamp(t * HZ, 0, pts.length - 1), i = Math.floor(f), k = f - i, a = pts[i], c = pts[min(i + 1, pts.length - 1)], b = near(r);
    let dy = c[3] - a[3]; dy = atan2(sin(dy), cos(dy)); const yaw = a[3] + dy * k, pitch = a[4] + (c[4] - a[4]) * k, mode = a[5];
    ghost.root.visible = true; ghost.root.position.set(b.x + a[0] + (c[0] - a[0]) * k, b.y + a[1] + (c[1] - a[1]) * k, b.z + a[2] + (c[2] - a[2]) * k);
    const sp = hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]) * HZ, prone = mode === 'swim' || mode === 'fly' || mode === 'jet' ? 1 : 0;
    qY.setFromAxisAngle(AY, PI - yaw); qX.setFromAxisAngle(AX, mode === 'walk' || mode === 'boat' || mode === 'drive' ? 0 : -pitch); qP.setFromAxisAngle(AX, prone * 1.12);
    ghost.root.quaternion.copy(qY).multiply(qX).multiply(qP);
    ghost.animate({ mode: mode === 'boat' || mode === 'drive' ? 'walk' : mode, size: 1, grounded: mode === 'walk', gait: mode === 'walk' ? clamp(sp / 16, 0, 1) : 0, dist: sp / 60 / 5, speed: sp / 4, moving: sp > 1 ? 1 : 0, boost: sp > 30 ? 1 : 0, turn: 0, climb: 0, dt: max(dt || 1 / 60, 1e-3) });
  }
  api.stats = () => ({ tris: 'one duck', calls: ghost.meshes.length + 2 });
  return api;
}
