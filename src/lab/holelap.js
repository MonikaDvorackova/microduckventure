import * as THREE from 'three';
import { max, min, clamp, PI } from '../core/math.js';

export function createHoleLap({ P, player, space, boat, duck, can, el, camera }) {
  const camR = new THREE.Vector3(), camL = new THREE.Vector3(), inG = new THREE.Vector3(), cx = new THREE.Vector3(), qY = new THREE.Quaternion();
  const H = space.layout && space.layout.hole, F = space.frame;
  const st = { mode: 'free', laps: 0, best: 0, rho: 0, th: 0, v: 0, turned: 0, cool: 0, rides: 0, slips: 0, jumps: 0, camK: 0, camWas: false };
  const api = { st, on: {} };
  if (!H || !F) { Object.assign(api, { frame() {}, update() {}, wrapRide: (n) => n, place() {} }); return api; }
  const RS = H.rs, ax = new THREE.Vector3(), az = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
  ax.crossVectors(H.n, Z).normalize(); az.crossVectors(ax, H.n);   // the disc's plane (universe axes), as hole.js draws it
  const pU = new THREE.Vector3(), e = new THREE.Vector3(), g = new THREE.Vector3(), nG = new THREE.Vector3(), tG = new THREE.Vector3(), rG = new THREE.Vector3();
  const qT = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
  let jumpEdge = false, steer = 0;
  // where the duck is, round the hole (universe): radius in shadow radii, angle in the disc, height off the disc
  function where() {
    g.copy(P.pos); F.toUniverse(g); e.copy(g).sub(H.c);
    const h = e.dot(H.n), x = e.dot(ax), z = e.dot(az);
    return { rho: Math.hypot(x, z) / RS, th: Math.atan2(z, x), h: h / RS };
  }
  // the ride's speed: 300 km/s at the disc's rim, up to five times that at its inner edge, and 12 % more each lap
  const speed = (rho, laps) => 300000 * Math.pow(H.r1 / rho, 1.4) * (1 + 0.12 * laps);
  function put() { // the boat on the disc at (rho, th), facing the way the disc turns
    pU.copy(H.c).addScaledVector(ax, Math.cos(st.th) * st.rho * RS).addScaledVector(az, Math.sin(st.th) * st.rho * RS).addScaledVector(H.n, 0.004 * RS);
    F.toGame(pU); P.pos.copy(pU);
    // the way it goes (round the hole, the disc's own turn: n x e) and the disc's up, in the game's axes
    tG.copy(az).multiplyScalar(Math.cos(st.th)).addScaledVector(ax, -Math.sin(st.th)); F.dirToGame(tG); nG.copy(H.n); F.dirToGame(nG);
    rG.crossVectors(tG, nG);
    P.yaw = Math.atan2(tG.x, -tG.z); P.pitch = Math.asin(clamp(tG.y, -1, 1));
    P.vel.copy(tG).multiplyScalar(st.v);
  }
  function start(w) {
    can(true); player.setMode('boat'); P.spin = 0; P.spinRate = 0; P.hops = 9;
    st.mode = 'ride'; st.rho = clamp(w.rho, H.r0 * 1.08, H.r1 * 0.98); st.th = w.th; st.laps = 0; st.turned = 0; st.rides++;
    st.v = speed(st.rho, 0); put(); api.on.start?.();
  }
  function end(why) {
    if (st.mode !== 'ride') return;
    st.mode = 'free'; st.cool = 3; P.hops = 9; if (why !== 'slip') P.surge = max(P.surge || 0, 1.5);
    can(false); if (P.mode === 'boat') player.setMode(P.can.jet ? 'jet' : P.can.fly ? 'fly' : 'jet');
    if (why === 'slip') { st.slips++; P.vel.set(0, 0, 0); g.copy(H.c); F.toGame(g); P.vel.copy(g).sub(P.pos).normalize().multiplyScalar(st.v); } // into the hole: the game's fall takes it from here
    else { st.jumps++; P.vel.copy(tG).multiplyScalar(st.v).addScaledVector(nG, st.v * 0.15); }
    api.on.end?.(why, st.laps);
  }
  api.place = () => { // the lab's jump: on the disc, near its rim
    const rho = H.r1 * 0.9; pU.copy(H.c).addScaledVector(ax, rho * RS).addScaledVector(H.n, 0.004 * RS); F.toGame(pU);
    player.place(pU.x, pU.z, pU.y); start({ rho, th: 0, h: 0 });
  };

  api.frame = (I) => {
    jumpEdge = !!(I && I.jump); steer = I ? clamp(I.x || 0, -1, 1) : 0;
    if (space.labs && space.labs.holeEnd && st.mode === 'free') return;   // (the game's own sailing of the disc has it then: game/discsail.js)
    if (st.mode === 'free') {
      st.cool -= 1 / 60;
      if (st.cool > 0 || !(P.mode === 'jet' || P.mode === 'fly' || P.sky) || !P.can || (space.hole && space.hole.state !== 'far' && space.hole.state !== 'pull')) return;
      const w = where();
      if (Math.abs(w.h) < 0.06 && w.rho > H.r0 * 1.05 && w.rho < H.r1 && api.hasBoat()) start(w);
    } else if (P.mode !== 'boat') { st.mode = 'free'; can(false); }
  };
  function ride(dt) {
    if (st.mode !== 'ride') return null;
    // round it: the angle at the ride's speed; across the disc with the stick (right: out, left: in); and the hole's
    // drift inwards, a little faster as the boat goes in
    st.v = speed(st.rho, st.laps); const w = st.v / (st.rho * RS);
    st.th += w * dt; st.turned += w * dt;
    if (st.turned >= 2 * PI) { st.turned -= 2 * PI; st.laps++; st.best = max(st.best, st.laps); api.on.lap?.(st.laps, st.v); }
    st.rho += (-0.06 * (1 + 0.5 * st.laps) * (H.r1 / st.rho) + steer * 0.22) * dt;
    st.rho = min(st.rho, H.r1 * 0.99);
    P.hops = 9; P.water = P.swell = P.pop = 0; P.spin = 0;
    put();
    if (st.rho <= H.r0 * 1.02) { end('slip'); return false; }
    if (jumpEdge) { end('jump'); return false; }
    return true;
  }
  api.wrapRide = (next) => (dt, onWater) => { const r = ride(dt); return r === null ? (next ? next(dt, onWater) : false) : r; };
  // after the game placed the boat and the duck: they lie on the disc (its up, not the game's)
  function lean(o) { o.position.sub(P.pos).applyQuaternion(qT).add(P.pos); o.quaternion.premultiply(qT); }
  api.update = (dt = 1 / 60) => {
    // on the disc the camera steps back and up, so that the black hole is in the picture over the sail (from the boat's
    // own camera the sail hid it); it comes back once off the disc
    if (P.cam && P.cam.fx && (st.mode === 'ride' || st.camK > 0 || st.camWas)) {
      const want = st.mode === 'ride' ? 1 : 0; st.camK += (want - st.camK) * Math.min(1, dt * (want ? 1.5 : 2));
      if (!want && st.camK < 0.01) st.camK = 0;
      const X = P.cam.fx; X.dist = 1 + 1.1 * st.camK; X.up = 2.2 * st.camK; st.camWas = st.camK > 0;
    }
    document.body.classList.toggle('labDisc', st.mode === 'ride');
    if (el) { const on = st.mode === 'ride'; el.style.display = on ? '' : 'none'; if (on) el.textContent = 'Lap ' + (st.laps + 1) + ' · ' + Math.round(st.v / 1000).toLocaleString('en-US') + ' km/s'; }
    if (st.mode !== 'ride') return;
    qT.setFromUnitVectors(Y, nG);
    if (boat && boat.group) lean(boat.group); if (duck && duck.root) lean(duck.root);
    // and the camera rolls with the disc, so that the disc is the floor (the player's code sets camera.up again each frame)
    // (the camera's place too, turned round the boat by the same tilt: else it sat low behind the hull, looking up)
    if (camera && P.cam && P.cam.look) {
      // and turned round the disc's axis, partway towards the hole (52 degrees), so that it is in the picture: the hole lies
      // square to the way the boat goes, and looking along that way only the disc showed
      inG.copy(ax).multiplyScalar(-Math.cos(st.th)).addScaledVector(az, -Math.sin(st.th)); F.dirToGame(inG);
      const sgn = Math.sign(cx.crossVectors(tG, inG).dot(nG)) || 1; qY.setFromAxisAngle(nG, sgn * 0.9 * st.camK);
      camR.copy(camera.position).sub(P.pos).applyQuaternion(qT).applyQuaternion(qY); camera.position.copy(P.pos).add(camR);
      camL.copy(P.cam.look).sub(P.pos).applyQuaternion(qT).applyQuaternion(qY).add(P.pos);
      // and pitched about 10 degrees up, so that the whole photon ring sits in the upper third, clear of the goal line
      camL.addScaledVector(nG, 0.18 * st.camK * camL.distanceTo(camera.position));
      camera.up.copy(nG); camera.lookAt(camL);
    }
  };
  api.hasBoat = () => false;
  return api;
}
