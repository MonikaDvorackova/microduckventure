import * as THREE from 'three';
import { G } from '../../core/shaderlib.js';
import { layout, makeMap, terrainTile, makeUniforms, createFrame, EARTH_W } from './common.js';
import { createBackdrop } from './backdrop.js';
import { createStars } from './stars.js';
import { createBodies } from './bodies.js';
import { createRocks } from './rocks.js';
import { createDust } from './dust.js';
import { createGlow } from './glow.js';

const sstep = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };

export function createSpace(ctx) {
  const { Q, scene } = ctx;
  const t0 = performance.now();
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const L = layout(), U = makeUniforms(L), F = createFrame();
  U.uMap.value = makeMap();
  // spheres the duck bounces off, in the game's coordinates: the moons and the giant, then the boulders and the
  // nearest ring rocks (rocks.js)
  const big3 = [L.moon, L.moon2, L.giant];
  const bodies = big3.map((B) => ({ x: B.c.x, y: B.c.y, z: B.c.z, r: B.r }));
  const backdrop = createBackdrop(ctx, U, terrainTile(Q.tier > 1 ? 1 : 4));
  const stars = createStars(ctx, U, L);
  const big = createBodies(ctx, U, L);
  const rocks = createRocks(ctx, U, L, bodies, F);
  const dust = createDust(ctx, U);
  const glow = createGlow(ctx, U, L);
  group.add(backdrop.mesh, stars.mesh, ...big.meshes, ...rocks.meshes, dust.mesh, glow.mesh);

  const goal = L.goal.clone();   // where the star floats, in the game's coordinates (this object is moved in place)
  const dbg = { cover: -1, small: -1, off: false };   // tests: force the planet's cross-fade and the small islands (0..1; -1 = by altitude); off hides space
  let beacon = 0.4, heat = 0, warm = 1;
  const camU = new THREE.Vector3(), v = new THREE.Vector3(), v2 = new THREE.Vector3(), QI = new THREE.Quaternion();

  // ---- the game's coordinates have just been turned by q, then moved by t (game' = q * game + t)
  function warped(q, t) {
    F.warped(q, t);
    for (let i = 0; i < 3; i++) { F.toGame(v.copy(big3[i].c)); const b = bodies[i]; b.x = v.x; b.y = v.y; b.z = v.z; }
    rocks.warped(q, t);
    F.toGame(goal.copy(L.goal));
    U.uFQ.value.set(F.q.x, F.q.y, F.q.z, F.q.w);
  }
  // the game wrapped the duck round its periodic Earth: everything here moves with it
  const shift = (dx, dz) => warped(QI.identity(), v2.set(dx, 0, dz));

  function update(dt, camera, P, env) {
    F.toUniverse(camU.copy(camera.position));
    const ak = camU.y / 1000;     // the camera's height above the Earth's ground, km
    // The very first frame (drawn behind the loading screen) draws everything once, whatever the altitude: the
    // GPU builds a shader's pipeline at its first draw, and that must not happen in the middle of the climb.
    const warming = warm > 0; if (warming) warm--;
    const on = (ak > 6 || warming) && !dbg.off; group.visible = on; if (!on) return;
    const sp = env.space, time = G.uTime.value;
    const cover = dbg.cover >= 0 ? dbg.cover : sstep(28, 44, ak);
    U.uSp.value.set(cover, sstep(6, 8.5, ak), sp, 0.14 * sstep(6, 9, ak) + 0.86 * sstep(0, 0.7, sp));
    beacon += ((env.size > 1.5 ? 1 : 0.4) - beacon) * Math.min(1, dt * 2);
    // the game's own small islands dot the planet's sea under the duck; from very far they are finer than a
    // pixel and sink away
    U.uSp2.value.set(dbg.small >= 0 ? dbg.small : 1 - sstep(180, 420, ak), beacon, 0, 0);
    // home, as seen from the camera. The game's Earth repeats every EARTH_W metres: the nearest home is the one,
    // and it fades out before the next one would take over (the game's arrow still points to it).
    if (env.home) {
      let dx = env.home.x - camera.position.x, dz = env.home.z - camera.position.z, w = 1;
      if (Math.abs(camera.position.x) <= EARTH_W * 0.5 + 1 && Math.abs(camera.position.z) <= EARTH_W * 0.5 + 1) {
        dx -= EARTH_W * Math.round(dx / EARTH_W); dz -= EARTH_W * Math.round(dz / EARTH_W);
        w = 1 - sstep(26000, 31500, Math.max(Math.abs(dx), Math.abs(dz)));
      }
      U.uHome.value.set(dx, 0, dz, w);
    }
    // seen from the camera, worked out here in double precision
    F.dirToGame(v.copy(L.moon.c).sub(camU)); U.uMoon.value.set(v.x, v.y, v.z, L.moon.r);
    U.uUcam.value.copy(camU);
    const RE = 0.5 / G.uCurve.value, ke = RE / (RE + Math.max(camU.y, 0));
    F.dirToGame(v.set(0, -1, 0)); U.uEarth.value.set(v.x, v.y, v.z, ke);
    U.uBall.value.set(RE / 1000, ak, 0, 0);
    U.uLim.value = camera.far * 0.92;
    U.uVel.value.copy(P.vel);
    big.update(F, camU);
    const ang = rocks.update(camera, P, time, camU);
    big.ringU.uTurn.value.set(Math.cos(ang), Math.sin(ang));
    // the dive home through the top of the air heats the dust into sparks
    F.dirToUniverse(v.copy(P.vel));
    const hot = sstep(-900, -4500, v.y) * sstep(90, 60, ak) * sstep(12, 22, ak);
    heat += (hot - heat) * Math.min(1, dt * 3);
    dust.update(camU, P.speed, sstep(7, 12, ak), heat);
    glow.update(time, F, camU, F.turned ? 0 : camU.y, beacon, cover);
    if (warming) { rocks.warm(); dust.mesh.visible = true; }
  }
  const loadMs = performance.now() - t0;
  const stats = () => { const r = rocks.stats(); return { loadMs: +loadMs.toFixed(1), rocks: r.shown, tris: r.tris + stars.tris + dust.tris + glow.tris + big.tris + 1, calls: 8 + rocks.meshes.filter((m) => m.visible).length }; };
  // the game gives the lane in its own coordinates
  const clearLane = (ax, ay, az, bx, by, bz, rad) => { F.toUniverse(v.set(ax, ay, az)); F.toUniverse(v2.set(bx, by, bz)); return rocks.clearLane(v.x, v.y, v.z, v2.x, v2.y, v2.z, rad); };
  return {
    group, update, goal, bodies, clearLane, warped, shift,
    toLocal: (p) => F.toGame(p),          // a universe point into the game's coordinates, in place
    toUniverse: (p) => F.toUniverse(p),   // and back
    frame: F, layout: L, U, dbg, stats,
  };
}
