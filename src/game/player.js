// ============================================================================
// The player: how the duck moves in each mode (walk, swim, fly, jet) and the camera that chases it.
// Speed and feel live here: instant boost kick, field of view that opens with speed, a camera that falls
// behind and catches up, the body banking into turns.
// ============================================================================
import * as THREE from 'three';
import { terrain, O as TO } from '../world/terrain.js';
import { sin, cos, max, min, abs, PI, damp, clamp, hypot, sstep, atan2, sqrt } from '../core/math.js';

export const DUCK_SCALE = 4;                 // the real duck is 0.25 m tall: the game's duck stands 1 m
const STAND = 0.117 * DUCK_SCALE;            // trunk height above the soles
const R = 0.55;                              // collision radius while swimming or flying
// speeds in m/s: [cruise, boost]
export const SPEED = { walk: [5.2, 9.5], swim: [15, 46], fly: [48, 165], jet: [120, 520] };

export function createPlayer({ duck, camera, events = {} }) {
  const pos = new THREE.Vector3(0, 0, 0), vel = new THREE.Vector3();
  const P = {
    pos, vel, yaw: 0, pitch: 0, roll: 0, yawRate: 0, pitchRate: 0, mode: 'walk', grounded: true, airborne: false,
    can: { swim: false, fly: false, jet: false },
    speed: 0, boost: 0, moving: 0, turn: 0, climb: 0, prone: 0, restT: 0, boostHeld: false, hopT: 0,
    cam: { yaw: 0, pitch: -0.12, dist: 4.6, fov: 58, shake: 0, pos: new THREE.Vector3(), look: new THREE.Vector3() },
    fwd: new THREE.Vector3(0, 0, -1), frozen: 0,
  };
  duck.root.scale.setScalar(DUCK_SCALE);
  duck.model.position.y = 0; // the root sits at the trunk; the player places it
  const qY = new THREE.Quaternion(), qX = new THREE.Quaternion(), qZ = new THREE.Quaternion(), qP = new THREE.Quaternion();
  const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
  const v = new THREE.Vector3(), n = new THREE.Vector3(), want = new THREE.Vector3();

  const ground = (x, z) => terrain(x, z);
  function place(x, z, y) { pos.set(x, y === undefined ? ground(x, z) + STAND : y, z); vel.set(0, 0, 0); P.cam.pos.set(x, pos.y + 2, z + 5); }

  // keeps a sphere out of the ground: pushes it out along the surface normal and removes the speed into it
  function collide(r) {
    let hit = false;
    for (let k = 0; k < 2; k++) {
      const h = ground(pos.x, pos.z);
      if (pos.y >= h + r) break;
      n.set(-TO[1], 1, -TO[2]).normalize();
      const d = (h + r - pos.y) * n.y;
      pos.addScaledVector(n, d + 1e-3);
      const vn = vel.dot(n); if (vn < 0) vel.addScaledVector(n, -vn);
      hit = true;
    }
    return hit;
  }

  function setMode(m) { if (P.mode !== m) { const from = P.mode; P.mode = m; events.onMode?.(m, from); } }

  function update(dt, I) {
    if (P.frozen > 0) { P.frozen -= dt; I = { x: 0, y: 0, go: 0, boost: 0 }; }
    const inWater = pos.y < 0;
    const boostStart = I.boost && !P.boostHeld; P.boostHeld = !!I.boost;
    P.boost = damp(P.boost, I.boost ? 1 : 0, I.boost ? 9 : 4, dt);

    if (P.mode === 'walk') {
      // ---- on the ground: the stick is a direction on the screen; the duck turns to it and waddles
      const cy = P.cam.yaw, mag = min(1, hypot(I.x, I.y));
      const dx = sin(cy) * I.y + cos(cy) * I.x, dz = -cos(cy) * I.y + sin(cy) * I.x;
      const sp = SPEED.walk[I.boost ? 1 : 0] * mag;
      if (mag > 0.05) {
        const ty = atan2(dx, -dz); let d = ty - P.yaw; d = atan2(sin(d), cos(d));
        const turn = clamp(d * 9, -7, 7); P.yaw += turn * dt; P.turn = damp(P.turn, clamp(d * 1.5, -1, 1), 8, dt);
      } else P.turn = damp(P.turn, 0, 8, dt);
      want.set(mag > 0.05 ? dx / mag * sp : 0, 0, mag > 0.05 ? dz / mag * sp : 0);
      vel.x = damp(vel.x, want.x, 12, dt); vel.z = damp(vel.z, want.z, 12, dt);
      // steep rock stops the walk: slide along it instead of climbing it
      const h0 = ground(pos.x, pos.z), nx = pos.x + vel.x * dt, nz = pos.z + vel.z * dt, h1 = ground(nx, nz);
      const gx = TO[1], gz = TO[2], gl = hypot(gx, gz);
      if (gl > 1.25 && vel.x * gx + vel.z * gz > 0) { const k = (vel.x * gx + vel.z * gz) / (gl * gl); vel.x -= gx * k; vel.z -= gz * k; }
      pos.x += vel.x * dt; pos.z += vel.z * dt;
      const h = ground(pos.x, pos.z) + STAND, g = inWater ? 7 : 24;
      // little floaty hops when running under water
      if (P.grounded && I.boost && mag > 0.3 && inWater) { vel.y = 3.4; P.grounded = false; events.onHop?.(); }
      if (!P.grounded) { vel.y -= g * dt; pos.y += vel.y * dt; if (pos.y <= h) { pos.y = h; vel.y = 0; P.grounded = true; events.onStep?.(1); } }
      else { pos.y = damp(pos.y, h, 30, dt); if (pos.y < h - 0.02) pos.y = h - 0.02; }
      P.pitch = damp(P.pitch, 0, 8, dt); P.moving = damp(P.moving, mag * (I.boost ? 1 : 0.6), 10, dt);
      P.climb = 0; P.prone = damp(P.prone, 0, 10, dt);
      // push off: with webbed feet a boost under water starts a swim; with wings a boost on land takes off
      if (boostStart && inWater && P.can.swim) { setMode('swim'); P.pitch = 0.55; vel.y = 7; vel.x += sin(P.yaw) * 6; vel.z -= cos(P.yaw) * 6; P.grounded = false; events.onBoost?.(); }
      else if (boostStart && !inWater && P.can.fly) { setMode('fly'); P.pitch = 0.5; vel.set(sin(P.yaw) * 20, 16, -cos(P.yaw) * 20); P.grounded = false; events.onBoost?.(); }
    } else {
      // ---- swimming and flying: the stick steers the heading, the duck goes where it points
      const air = !inWater, flying = P.mode === 'fly' || P.mode === 'jet';
      const sp = SPEED[P.mode];
      const agile = P.mode === 'swim' ? 1 : P.mode === 'fly' ? 0.8 : 0.6;
      const free = air && !flying; // a leap out of the water without wings: a ballistic arc
      P.yawRate = damp(P.yawRate, I.x * 2.0 * agile * (free ? 0.4 : 1), 9, dt);
      P.pitchRate = damp(P.pitchRate, I.y * 1.6 * agile * (free ? 0.2 : 1), 9, dt);
      P.yaw += P.yawRate * dt; P.pitch = clamp(P.pitch + P.pitchRate * dt, -1.4, 1.4);
      if (abs(I.y) < 0.05 && !free) P.pitch = damp(P.pitch, flying && !I.go ? -0.12 : 0, I.go ? 0.9 : 0.5, dt);
      const cp = cos(P.pitch); P.fwd.set(sin(P.yaw) * cp, sin(P.pitch), -cos(P.yaw) * cp);
      const target = I.boost ? sp[1] : I.go ? sp[0] : flying ? sp[0] * 0.5 : 0;
      if (free) {
        vel.y -= 22 * dt; vel.x *= 1 - 0.2 * dt; vel.z *= 1 - 0.2 * dt;
        P.pitch = damp(P.pitch, atan2(vel.y, hypot(vel.x, vel.z)), 6, dt);
      } else {
        want.copy(P.fwd).multiplyScalar(target);
        const k = I.boost ? 3.2 : I.go ? 2.6 : flying ? 0.9 : 1.5;
        vel.x = damp(vel.x, want.x, k, dt); vel.y = damp(vel.y, want.y, k, dt); vel.z = damp(vel.z, want.z, k, dt);
        // the kick: a boost answers at once
        if (boostStart) { vel.addScaledVector(P.fwd, sp[1] * 0.3); events.onBoost?.(); P.cam.shake = 1; }
      }
      const y0 = pos.y;
      pos.addScaledVector(vel, dt);
      const hit = collide(R);
      // the surface
      if (y0 < 0 && pos.y >= 0) {
        if (P.can.fly && (vel.y > 4 || I.boost)) { setMode(P.can.jet ? 'fly' : 'fly'); events.onSplash?.(min(1, hypot(vel.x, vel.y, vel.z) / 40), true); }
        else if (vel.y > 7) events.onSplash?.(min(1, vel.y / 30), true); // a leap
        else { pos.y = -0.02; vel.y = min(vel.y, 0); P.pitch = min(P.pitch, 0.1); }
      } else if (y0 >= 0 && pos.y < 0) {
        events.onSplash?.(min(1, hypot(vel.x, vel.y, vel.z) / 40), false);
        if (flying) setMode('swim');
        vel.multiplyScalar(0.8);
      }
      if (P.mode === 'swim' && pos.y > -0.02 && pos.y < 0.4 && vel.y < 7 && !P.can.fly) { pos.y = min(pos.y, -0.02); }
      // jet: once the jetpack is on, a boost in the air is a rocket
      if (flying) setMode(P.can.jet && I.boost ? 'jet' : P.mode === 'jet' && !I.boost && hypot(vel.x, vel.y, vel.z) < SPEED.fly[1] ? 'fly' : P.mode);
      // touching down: slow on the ground with no thumb down means standing up
      if (hit) {
        const s = hypot(vel.x, vel.y, vel.z);
        if (!I.go && s < 4) { P.restT += dt; if (P.restT > 0.35) { setMode('walk'); P.grounded = true; P.restT = 0; } }
        else if (flying && pos.y > 0.5 && s < 70 && P.pitch < 0.1) { setMode('walk'); P.grounded = true; vel.multiplyScalar(0.3); }
        else P.restT = 0;
      } else P.restT = 0;
      P.turn = damp(P.turn, clamp(P.yawRate / 2, -1, 1), 10, dt);
      P.climb = damp(P.climb, clamp(P.pitchRate / 1.6, -1, 1), 10, dt);
      P.moving = damp(P.moving, I.go ? 1 : 0, 6, dt);
      P.prone = damp(P.prone, 1, 7, dt);
    }
    P.speed = hypot(vel.x, vel.y, vel.z);
    P.airborne = pos.y > 0 && P.mode !== 'walk';

    // ---- the duck's body: heading, pitch, bank into the turn, prone when swimming or flying
    const bank = P.mode === 'walk' ? -P.turn * 0.12 : -clamp(P.yawRate * 0.42, -0.9, 0.9);
    P.roll = damp(P.roll, bank, 7, dt);
    qY.setFromAxisAngle(AY, PI - P.yaw); qX.setFromAxisAngle(AX, -P.pitch); qZ.setFromAxisAngle(AZ, -P.roll); qP.setFromAxisAngle(AX, P.prone * 1.12);
    duck.root.quaternion.copy(qY).multiply(qX).multiply(qZ).multiply(qP);
    duck.root.position.copy(pos);
    if (P.mode === 'walk') duck.root.position.y += abs(sin(duck.walkPhase || 0)) * 0.02;

    // ---- the camera
    const C = P.cam, portrait = camera.aspect < 1;
    const sf = sstep(0, 1, P.speed / (SPEED[P.mode][1] || 1));
    if (P.mode === 'walk') {
      // drifts round behind the duck while it walks
      if (P.moving > 0.1) { let d = P.yaw - C.yaw; d = atan2(sin(d), cos(d)); C.yaw += d * min(1, dt * 1.4); }
      C.pitch = damp(C.pitch, -0.2, 3, dt);
    } else {
      let d = P.yaw - C.yaw; d = atan2(sin(d), cos(d)); C.yaw += d * min(1, dt * (4.5 + 3 * sf));
      C.pitch = damp(C.pitch, P.pitch * 0.85 - 0.1, 4 + 2 * sf, dt);
    }
    const baseDist = (P.mode === 'walk' ? 4.4 : P.mode === 'swim' ? 5.0 : 6.2) * (portrait ? 1.25 : 1);
    C.dist = damp(C.dist, baseDist * (1 + 0.55 * sf + 0.35 * P.boost), 2.6, dt);
    const baseFov = portrait ? 74 : 56;
    C.fov = damp(C.fov, baseFov + 26 * sf * sf + 9 * P.boost, 3.5, dt);
    C.shake = damp(C.shake, P.boost * 0.35, 5, dt);
    const ccp = cos(C.pitch);
    v.set(sin(C.yaw) * ccp, sin(C.pitch), -cos(C.yaw) * ccp); // where the camera looks
    C.look.copy(pos); C.look.y += P.mode === 'walk' ? 0.55 : 0.25;
    C.look.addScaledVector(v, 1.2 + 2.5 * sf);
    want.copy(pos).addScaledVector(v, -C.dist); want.y += (P.mode === 'walk' ? 1.5 : 1.0) + 0.5 * sf;
    C.pos.copy(want);
    // keep the camera out of the ground and off the waterline
    const gh = ground(C.pos.x, C.pos.z) + 0.5; if (C.pos.y < gh) C.pos.y = gh;
    if (abs(C.pos.y) < 0.35) C.pos.y = pos.y < 0 ? -0.35 : 0.35;
    camera.position.copy(C.pos);
    if (C.shake > 0.01) { const t = performance.now() * 0.001; camera.position.x += sin(t * 71) * 0.02 * C.shake; camera.position.y += sin(t * 83 + 1) * 0.02 * C.shake; }
    camera.lookAt(C.look);
    if (abs(camera.fov - C.fov) > 0.01) { camera.fov = C.fov; camera.updateProjectionMatrix(); }
    return P;
  }
  return { P, update, place, setMode, STAND };
}
