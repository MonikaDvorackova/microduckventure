import * as THREE from 'three';
import { G } from '../../core/shaderlib.js';
import { O as TO } from '../terrain.js';
import { layout, makeMap, terrainTile, makeUniforms, createFrame, EARTH_W } from './common.js';
import { createBackdrop } from './backdrop.js';
import { createStars } from './stars.js';
import { createBodies } from './bodies.js';
import { createRocks } from './rocks.js';
import { createDust } from './dust.js';
import { createGlow } from './glow.js';

const sstep = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
const wrapE = (v) => v - EARTH_W * Math.floor((v + EARTH_W * 0.5) / EARTH_W);   // into one period of the Earth, around 0
export const Y0 = 20;   // in a world's frame the ground under the duck is at y = Y0 (well clear of the game's sea level, 0)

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
  const camU = new THREE.Vector3(), pU = new THREE.Vector3(), homeU = new THREE.Vector3(), v = new THREE.Vector3(), v2 = new THREE.Vector3();
  const hv = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  // what is handed to warp() and warped(): never used as scratch elsewhere (the game may keep reading them)
  const wq = new THREE.Quaternion(), wt = new THREE.Vector3();

  // ---- the worlds the duck can land on: balls, in the universe's coordinates
  // g: gravity next to the Earth's (the jump); air: 0 = none (wings find nothing to push on; stars from the ground)
  const world = (id, name, B, g, body) => {
    const wd = { id, name, c: B.c, r: B.r, g, air: 0, body, hIn: Math.min(Math.max(B.r, 6000), 120000), alt: 1e9 };
    wd.hOut = wd.hIn * 1.25;
    // the ground as the game's flat-world code wants it: height at (x, z), slopes left in terrain.js's O
    wd.ground = (x, z) => { const r = wd.r, s2 = r * r - x * x - z * z, s = Math.sqrt(s2 > 1 ? s2 : 1); TO[0] = Y0 + s - r; TO[1] = -x / s; TO[2] = -z / s; TO[3] = 1; TO[4] = 0; return TO[0]; };
    return wd;
  };
  const worlds = [world('moon', 'Ring Moon', L.moon, 0.3, bodies[0]), world('moon2', 'Red Moon', L.moon2, 0.2, bodies[1])];
  let cur = null;

  // ---- places worth an arrow: home, then every world, found or not (the game draws the arrows and saves them)
  const place = (id, name, kind, u, r) => ({ id, name, kind, pos: new THREE.Vector3(), r, found: false, u });
  const places = [place('home', 'Home', 'home', null, 3000), place('moon', 'Ring Moon', 'moon', L.moon.c, L.moon.r),
    place('moon2', 'Red Moon', 'moon', L.moon2.c, L.moon2.r), place('giant', 'Ringed Giant', 'giant', L.giant.c, L.giant.r)];
  places[0].found = true;
  // the reactor's spot: on the ringed moon's ground, on its sunlit side that faces home
  const reactorU = L.moon.c.clone().multiplyScalar(-1).normalize().addScaledVector(L.ring.n, 0.4).normalize().multiplyScalar(L.moon.r + 1.5).add(L.moon.c);
  const spots = { reactor: reactorU.clone() };

  const api = {
    group, update, goal, bodies, warped, travel, world: null, earthAlt: 0, clearance: 1e9, places, spots, worlds,
    onFound: null,
    setFound(ids) { for (const p of places) if (ids && ids.includes(p.id)) p.found = true; },
    // the game wrapped the duck round its periodic Earth: everything here moves with it
    shift: (dx, dz) => warped(wq.identity(), wt.set(dx, 0, dz)),
    // the game gives the lane in its own coordinates
    clearLane: (ax, ay, az, bx, by, bz, rad) => { F.toUniverse(v.set(ax, ay, az)); F.toUniverse(v2.set(bx, by, bz)); return rocks.clearLane(v.x, v.y, v.z, v2.x, v2.y, v2.z, rad); },
    toLocal: (p) => F.toGame(p),          // a universe point into the game's coordinates, in place
    toUniverse: (p) => F.toUniverse(p),   // and back
    frame: F, layout: L, U, dbg, Y0,
    stats: () => { const r = rocks.stats(); return { loadMs: +loadMs.toFixed(1), rocks: r.shown, tris: r.tris + stars.tris + dust.tris + glow.tris + big.tris + 1, calls: 8 + rocks.meshes.filter((m) => m.visible).length }; },
  };

  // what the game reads, in its coordinates of this instant
  function handOver() {
    for (let i = 0; i < 3; i++) { const b = bodies[i]; F.toGame(hv.copy(big3[i].c)); b.x = hv.x; b.y = hv.y; b.z = hv.z; b.r = big3[i].r; }
    if (cur) { cur.body.r = 0; cur.body.y = -1e9; }   // the world the duck is at is the ground, not a sphere to bounce off
    F.toGame(goal.copy(L.goal));
    F.toGame(spots.reactor.copy(reactorU));
    for (const p of places) {
      if (p.u) F.toGame(p.pos.copy(p.u));
      else F.toGame(p.pos.set(pU.x + wrapE(homeU.x - pU.x), 0, pU.z + wrapE(homeU.z - pU.z)));   // the nearest home
    }
  }
  // ---- the game's coordinates have just been turned by q, then moved by t (game' = q * game + t)
  function warped(q, t) {
    F.warped(q, t);
    rocks.warped(q, t);
    handOver();
    U.uFQ.value.set(F.q.x, F.q.y, F.q.z, F.q.w);
  }

  // ---- once a frame, before the player moves: where the duck is among the worlds; the game's coordinates are
  // re-based (warp) when it comes close to one, as it moves over it, and when it leaves
  function rebase(wd, P, warp) {   // the spot under the duck becomes (0, Y0, 0), wd's up becomes +y
    F.toGame(wt.copy(wd.c)); v2.copy(P.pos).sub(wt).normalize();
    wq.setFromUnitVectors(v2, UP);
    wt.applyQuaternion(wq).multiplyScalar(-1); wt.y += Y0 - wd.r;
    warp(wq, wt);
  }
  function travel(P, warp) {
    F.toUniverse(pU.copy(P.pos));
    api.earthAlt = pU.y;
    let best = null, bd = 1e30;
    for (const wd of worlds) { const d = pU.distanceTo(wd.c) - wd.r; wd.alt = d; if (d < bd) { bd = d; best = wd; } }
    const dg = pU.distanceTo(L.giant.c) - L.giant.r;
    api.clearance = Math.max(0, Math.min(bd, dg, cur ? 1e30 : pU.y));
    if (warp) {
      if (!cur) {
        if (best && bd < best.hIn) { cur = best; api.world = best; rebase(best, P, warp); }
      } else if (cur.alt > cur.hOut) {
        // back to the Earth's frame: the universe's axes, x and z inside one period of the Earth
        wq.copy(F.qi); wt.copy(F.t).applyQuaternion(wq).multiplyScalar(-1);
        wt.x += wrapE(pU.x) - pU.x; wt.z += wrapE(pU.z) - pU.z;
        cur = null; api.world = null; warp(wq, wt);
      } else {
        const lim = 0.006 * (cur.r + cur.alt);
        if (P.pos.x * P.pos.x + P.pos.z * P.pos.z > lim * lim) rebase(cur, P, warp);
      }
    }
    handOver();
    // found: the duck has come within a radius of its ground
    for (let i = 1; i < places.length; i++) {
      const p = places[i]; if (p.found) continue;
      if (pU.distanceTo(p.u) - p.r < p.r) { p.found = true; if (api.onFound) api.onFound(p); }
    }
  }

  function update(dt, camera, P, env) {
    F.toUniverse(camU.copy(camera.position));
    const ak = camU.y / 1000;     // the camera's height above the Earth's ground, km
    // The very first frame (drawn behind the loading screen) draws everything once, whatever the altitude: the
    // GPU builds a shader's pipeline at its first draw, and that must not happen in the middle of the climb.
    const warming = warm > 0; if (warming) warm--;
    const on = (ak > 6 || warming) && !dbg.off; group.visible = on; if (!on) return;
    const sp = sstep(9, 30, ak), time = G.uTime.value;   // out of the Earth's air (the game's env.space, from the true height)
    const cover = dbg.cover >= 0 ? dbg.cover : sstep(28, 44, ak);
    U.uSp.value.set(cover, sstep(6, 8.5, ak), sp, 0.14 * sstep(6, 9, ak) + 0.86 * sstep(0, 0.7, sp));
    beacon += ((env.size > 1.5 ? 1 : 0.4) - beacon) * Math.min(1, dt * 2);
    // the game's own small islands dot the planet's sea under the duck; from very far they are finer than a
    // pixel and sink away
    U.uSp2.value.set(dbg.small >= 0 ? dbg.small : 1 - sstep(180, 420, ak), beacon, 0, 0);
    // home, as seen from the camera. The game's Earth repeats every EARTH_W metres: the nearest home is the one,
    // and it fades out before the next one would take over (the game's arrow still points to it).
    if (env.home && !cur) F.toUniverse(homeU.copy(env.home));
    { const dx = wrapE(homeU.x - camU.x), dz = wrapE(homeU.z - camU.z);
      U.uHome.value.set(dx, 0, dz, 1 - sstep(26000, 31500, Math.max(Math.abs(dx), Math.abs(dz)))); }
    // seen from the camera, worked out here in double precision
    F.dirToGame(v.copy(L.moon.c).sub(camU)); U.uMoon.value.set(v.x, v.y, v.z, L.moon.r);
    U.uUcam.value.copy(camU);
    U.uEcam.value.set(wrapE(camU.x), 0, wrapE(camU.z));
    U.uFine.value.set(camU.x - 512 * Math.round(camU.x / 512), camU.y - 512 * Math.round(camU.y / 512), camU.z - 512 * Math.round(camU.z / 512));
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
    glow.update(time, F, camU, camU.y, beacon, cover);
    if (warming) { rocks.warm(); dust.mesh.visible = true; }
  }
  const loadMs = performance.now() - t0;
  return api;
}
