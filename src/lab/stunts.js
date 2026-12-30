import * as THREE from 'three';
import { radiusAt } from '../world/space/surface.js';
import { max, min, clamp, damp, hypot, PI, sin, cos } from '../core/math.js';

const RAMPS = { // per world: along the vehicle's road (metres from it, ramp height, length)
  moon: { vehicle: 'rover', road: [[45, 3, 12], [120, 5, 15], [200, 4, 13], [290, 7, 17], [380, 5, 14], [470, 9, 20]], side: [[60, -40, 3.5, 12], [160, 50, 6, 16], [260, -55, 4, 13]] },
  // Pebble (450 m round: 2.8 km a lap): a ramp every 157 m on the road, and kickers a little off it on both sides
  pebble: { vehicle: 'scooter', road: Array.from({ length: 18 }, (_, i) => [60 + i * 157, [4, 6, 5, 8, 4, 7, 5, 9, 6][i % 9], [12, 15, 13, 17, 12, 16, 13, 19, 15][i % 9]]),
    side: Array.from({ length: 8 }, (_, i) => [140 + i * 340, i % 2 ? 26 : -26, [5, 7, 4, 8][i % 4], [14, 17, 12, 18][i % 4]]) },
};

export function createStunts({ scene, P, space, setGround }) {
  const F = space.frame, group = new THREE.Group(); group.name = 'lab-stunts'; scene.add(group);
  const ramps = [];       // { world, oU, dU, sU, uU (universe), H, L, W, mesh, oG, dG, sG, uG (game) }
  const st = { air: false, airT: 0, fp: 0, fr: 0, fpR: 0, frR: 0, rev: -1, lastWorld: null, tricks: 0, best: '', I: null, said: {}, vy: 0, g: 0, tLeft: 0, spin: { p: null, r: null } };
  const api = { st, on: {}, ramps, group };
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  // the ramp's top: from the ground at its foot up to H at its lip, steeper and steeper (a kicker)
  const EXP = 1.7, profile = (u) => Math.pow(clamp(u, 0, 1), EXP);

  // one geometry per (H, L): a wedge with a curved top and stripes, its foot at z = 0, its lip at z = -L
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 });
  function wedge(H, L, W) {
    const N = 14, p = [], c = [], ix = [], top = (i) => profile(i / N) * H;
    const O = [1, 0.55, 0.16], Wc = [1, 0.96, 0.9], S = [0.36, 0.4, 0.48];
    const quad = (a, b, cc, d, col) => { const n = p.length / 3; p.push(...a, ...b, ...cc, ...d); for (let k = 0; k < 4; k++) c.push(...col); ix.push(n, n + 1, n + 2, n, n + 2, n + 3); };
    for (let i = 0; i < N; i++) {
      const z0 = -L * i / N, z1 = -L * (i + 1) / N, y0 = top(i), y1 = top(i + 1), col = i % 3 === 2 ? Wc : O;
      quad([-W / 2, y0, z0], [W / 2, y0, z0], [W / 2, y1, z1], [-W / 2, y1, z1], col);                // the top
      quad([-W / 2, -0.4, z0], [-W / 2, y0, z0], [-W / 2, y1, z1], [-W / 2, -0.4, z1], S);              // its sides
      quad([W / 2, -0.4, z1], [W / 2, y1, z1], [W / 2, y0, z0], [W / 2, -0.4, z0], S);
    }
    quad([W / 2, -0.4, -L], [W / 2, H, -L], [-W / 2, H, -L], [-W / 2, -0.4, -L], S);                  // the back, under the lip
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
  }
  // lay them out once, on the ground of each world, from where its vehicle waits
  const wid = (id) => (space.worlds || []).find((x) => x.id === id);
  for (const [worldId, plan] of Object.entries(RAMPS)) {
    const wd = wid(worldId), car = (space.vehicles || []).find((x) => x.id === plan.vehicle); if (!wd || !car) continue;
    const up0 = car.uPos.clone().sub(wd.c).normalize(), fw0 = new THREE.Vector3(0, 0, -1).applyQuaternion(car.uQuat); fw0.addScaledVector(up0, -fw0.dot(up0)).normalize();
    const axis = new THREE.Vector3().crossVectors(up0, fw0).normalize(); // turning about it walks along the great circle ahead
    const R0 = car.uPos.distanceTo(wd.c);
    const put = (along, across, H, L) => {
      const a = along / R0, n = up0.clone().applyAxisAngle(axis, a), f = fw0.clone().applyAxisAngle(axis, a); // (axis = up x forward: a positive turn goes forward)
      const sd = new THREE.Vector3().crossVectors(f, n).normalize();
      if (across) { n.applyAxisAngle(f, across / R0); sd.crossVectors(f, n).normalize(); }
      const rr = radiusAt(n.x, n.y, n.z, wd.r, wd.lat), oU = n.clone().multiplyScalar(rr).add(wd.c);
      const W = 5 + H * 0.4, mesh = new THREE.Mesh(wedge(H, L, W), mat); mesh.visible = false; group.add(mesh);
      ramps.push({ world: worldId, oU, dU: f, sU: sd, uU: n, H, L, W, mesh, oG: new THREE.Vector3(), dG: new THREE.Vector3(), sG: new THREE.Vector3(), uG: new THREE.Vector3() });
    };
    for (const [d, H, L] of plan.road) put(d, 0, H, L);
    for (const [d, x, H, L] of plan.side) put(d, x, H, L);
  }
  // the ramps in the game's coordinates of this instant (again after each re-base)
  const mB = new THREE.Matrix4();
  function toGame() {
    if (st.rev === F.rev) return; st.rev = F.rev;
    for (const r of ramps) {
      F.toGame(r.oG.copy(r.oU)); F.dirToGame(r.dG.copy(r.dU)); F.dirToGame(r.sG.copy(r.sU)); F.dirToGame(r.uG.copy(r.uU));
      r.mesh.position.copy(r.oG).addScaledVector(r.uG, -0.2);
      mB.makeBasis(r.sG, r.uG, v.copy(r.dG).multiplyScalar(-1)); r.mesh.quaternion.setFromRotationMatrix(mB);
    }
  }
  // how high the ramps lift the ground at (x, z) of the game, on world id
  function lift(x, z, id) {
    let h = 0;
    for (const r of ramps) {
      if (r.world !== id) continue;
      const dx = x - r.oG.x, dz = z - r.oG.z; if (dx * dx + dz * dz > (r.L + 8) * (r.L + 8)) continue;
      const s = dx * r.dG.x + dz * r.dG.z, l = dx * r.sG.x + dz * r.sG.z;
      // (s and l on the game's level: a ramp a few hundred metres off leans a little; near the duck it does not)
      if (s > 0 && s < r.L && Math.abs(l) < r.W / 2) h = max(h, profile(s / r.L) * r.H);
    }
    return h;
  }
  let base = null, wrapped = null, wrappedFor = null;
  // the world's ground with its ramps on it (handed to the game's setGround)
  function groundFor(world) {
    if (wrappedFor === world) return wrapped;
    base = world.ground; const id = world.id; wrappedFor = world;
    wrapped = (x, z) => base(x, z) + lift(x, z, id);
    return wrapped;
  }

  api.frame = (I) => { st.I = I; };
  const qW = new THREE.Quaternion(), qL = new THREE.Quaternion(), qC = new THREE.Quaternion(), e = new THREE.Euler(), cen = new THREE.Vector3(), carUp = new THREE.Vector3();
  function turn(o) { o.position.sub(cen).applyQuaternion(qW).add(cen); o.quaternion.premultiply(qW); }
  const T0 = 0.25, MINT = 0.5, RMIN = 6, RMAX = 13; // (T0: up that long first; a bump's hop, whatever its speed up, lands sooner)
  function spin(a, k, inp, dt) {
    let s = st.spin[k];
    const w = clamp(inp || 0, -1, 1);
    if (!s && st.airT > T0 && Math.abs(w) > 0.35 && st.tLeft >= MINT) s = st.spin[k] = { rate: clamp(2 * PI / (st.tLeft * 0.85), RMIN, RMAX), to: a + Math.sign(w) * 2 * PI };
    if (!s) return a;
    const d = s.to - a, step = s.rate * dt;
    if (Math.abs(d) <= step) { st.spin[k] = null; return s.to; }
    return a + Math.sign(d) * step;
  }
  api.update = (dt, away, duck) => {
    const world = away ? space.world : null, here = world && RAMPS[world.id];
    for (const r of ramps) r.mesh.visible = !!(here && r.world === world.id);
    if (!here) { if (st.lastWorld) setGround(world ? world.ground : null); st.lastWorld = null; st.air = false; st.fp = st.fr = 0; return; } // (left a stunt world straight for another: its bare ground)
    toGame();
    if (st.lastWorld !== world.id) { st.lastWorld = world.id; setGround(groundFor(world)); if (!st.said[world.id]) { st.said[world.id] = 1; api.on.near?.(world); } }
    else setGround(groundFor(world)); // (the game sets it back to the bare world when it arrives)
    // flips: only at the wheel, in the air
    const car = P.mode === 'drive' && P.veh && !P.veh.rail ? P.veh : null;
    if (!car) { st.air = false; st.fp = st.fr = 0; return; }
    const I = st.I || {};
    if (!P.grounded) {
      if (!st.air) { st.air = true; st.airT = 0; st.fp = st.fr = 0; st.spin.p = st.spin.r = null; st.vy = P.vel.y; }
      // the time left before landing: from the speed up, the pull measured on the way, and the height over the ground
      const vy = P.vel.y;
      if (st.airT > 0 && dt > 0) { const gi = (st.vy - vy) / dt; if (gi > 0.2 && gi < 60) st.g = st.g ? st.g + (gi - st.g) * 0.25 : gi; }
      st.vy = vy; st.airT += dt;
      const g = st.g || 9.8, h = wrapped ? max(0, P.pos.y - wrapped(P.pos.x, P.pos.z)) : 0;
      st.tLeft = (vy + Math.sqrt(max(0, vy * vy + 2 * g * h))) / g;
      st.fp = spin(st.fp, 'p', (I.inv && P.labFlipInv ? -1 : 1) * (I.y || 0), dt); st.fr = spin(st.fr, 'r', I.x, dt); // (a Lab switch, on by default: with up and down reversed in the options, the flips follow)
    } else if (st.air) {
      st.air = false;
      const np = Math.round(st.fp / (2 * PI)), nr = Math.round(st.fr / (2 * PI)), ep = st.fp - np * 2 * PI, er = st.fr - nr * 2 * PI;
      const clean = Math.abs(ep) < 1.0 && Math.abs(er) < 1.0;   // (within 57 degrees of whole turns: kind to small hands)
      if (clean && (np || nr)) {
        const word = (n, one) => (Math.abs(n) === 1 ? '' : Math.abs(n) === 2 ? 'Double ' : Math.abs(n) === 3 ? 'Triple ' : Math.abs(n) + 'x ') + one;
        const parts = []; if (np) parts.push(word(np, np > 0 ? 'backflip' : 'frontflip')); if (nr) parts.push(word(nr, 'barrel roll'));
        let name = parts.join(' + '); name = name[0].toUpperCase() + name.slice(1) + '!';
        st.tricks++; P.surge = max(P.surge, 1 + 0.5 * (Math.abs(np) + Math.abs(nr))); api.on.trick?.(name, st.airT);
      } else if (!clean && st.airT > 0.4) api.on.wobble?.();
      else if (st.airT > 1.2) api.on.air?.(st.airT);
      st.fpR = ep; st.frR = er; st.fp = st.fr = 0; st.spin.p = st.spin.r = null;   // what is left of a turn eases out on the ground
    } else { st.fpR = damp(st.fpR, 0, 9, dt); st.frR = damp(st.frR, 0, 9, dt); }
    const ap = st.air ? st.fp : st.fpR, ar = st.air ? st.fr : st.frR;
    if (Math.abs(ap) < 1e-3 && Math.abs(ar) < 1e-3) return;
    // turned about the vehicle's middle, in its own axes: a flip about its right, a roll about its forward
    const g = car.group; carUp.set(0, 1, 0).applyQuaternion(g.quaternion); cen.copy(g.position).addScaledVector(carUp, 0.9);
    qL.setFromEuler(e.set(ap, 0, -ar)); qC.copy(g.quaternion); qW.copy(qC).multiply(qL).multiply(qC.invert());
    turn(g); if (duck) turn(duck.root);
  };
  // the jump menu: where a world's vehicle waits, in the universe (the game turns it into its own coordinates)
  api.vehicleOf = (worldId) => (space.vehicles || []).find((x) => x.id === (RAMPS[worldId] || {}).vehicle);
  api.stats = () => ({ ramps: ramps.length, tris: ramps.reduce((n, r) => n + r.mesh.geometry.index.count / 3, 0) });
  return api;
}
