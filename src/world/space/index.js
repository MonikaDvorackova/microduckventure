import * as THREE from 'three';
import { G } from '../../core/shaderlib.js';
import { layout, makeMap, terrainTile, makeUniforms } from './common.js';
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
  const L = layout(), U = makeUniforms(L);
  U.uMap.value = makeMap();
  // spheres the duck bounces off: the moons and the giant, then the boulders and the nearest ring rocks (rocks.js)
  const bodies = [
    { x: L.moon.c.x, y: L.moon.c.y, z: L.moon.c.z, r: L.moon.r },
    { x: L.moon2.c.x, y: L.moon2.c.y, z: L.moon2.c.z, r: L.moon2.r },
    { x: L.giant.c.x, y: L.giant.c.y, z: L.giant.c.z, r: L.giant.r },
  ];
  const backdrop = createBackdrop(ctx, U, terrainTile(Q.tier > 1 ? 1 : 4));
  const stars = createStars(ctx, U, L);
  const big = createBodies(ctx, U, L);
  const rocks = createRocks(ctx, U, L, bodies);
  const dust = createDust(ctx, U);
  const glow = createGlow(ctx, U, L);
  group.add(backdrop.mesh, stars.mesh, ...big.meshes, ...rocks.meshes, dust.mesh, glow.mesh);

  const dbg = { cover: -1, small: -1, off: false };   // tests: force the planet's cross-fade and the small islands (0..1; -1 = by altitude); off hides space
  let beacon = 0.4, heat = 0, warm = 1;
  const loadMs = performance.now() - t0;

  function update(dt, camera, P, env) {
    const ak = env.alt / 1000;
    // The very first frame (drawn behind the loading screen) draws everything once, whatever the altitude: the
    // GPU builds a shader's pipeline at its first draw, and that must not happen in the middle of the climb.
    const warming = warm > 0; if (warming) warm--;
    const on = (ak > 6 || warming) && !dbg.off; group.visible = on; if (!on) return;
    const sp = env.space, time = G.uTime.value;
    const cover = dbg.cover >= 0 ? dbg.cover : sstep(28, 44, ak);
    U.uSp.value.set(cover, sstep(6, 8.5, ak), sp, 0.14 * sstep(6, 9, ak) + 0.86 * sstep(0, 0.7, sp));
    beacon += ((env.size > 1.5 ? 1 : 0.4) - beacon) * Math.min(1, dt * 2);
    // the game's small islands repeat every 9 km: the planet shows them only while it hands over to the game's
    // own sea (up to 44 km) and lets them sink just above, before the eye reads the lattice
    U.uSp2.value.set(dbg.small >= 0 ? dbg.small : 1 - sstep(44, 58, ak), beacon, 0, 0);
    if (env.home) U.uHome.value.set(env.home.x, 0, env.home.z);
    U.uLim.value = camera.far * 0.92;
    U.uVel.value.copy(P.vel);
    const ang = rocks.update(camera, P, time);
    big.ringU.uTurn.value.set(Math.cos(ang), Math.sin(ang));
    // the dive home through the top of the air heats the dust into sparks
    const hot = sstep(-900, -4500, P.vel.y) * sstep(90, 60, ak) * sstep(12, 22, ak);
    heat += (hot - heat) * Math.min(1, dt * 3);
    dust.update(camera, P.speed, sstep(7, 12, ak), heat);
    glow.update(time, camera, beacon, cover);
    if (warming) { rocks.warm(); dust.mesh.visible = true; }
  }
  const stats = () => { const r = rocks.stats(); return { loadMs: +loadMs.toFixed(1), rocks: r.shown, tris: r.tris + stars.tris + dust.tris + glow.tris + big.tris + 1, calls: 8 + rocks.meshes.filter((m) => m.visible).length }; };
  return { group, update, goal: L.goal.clone(), bodies, clearLane: rocks.clearLane, layout: L, U, dbg, stats };
}
