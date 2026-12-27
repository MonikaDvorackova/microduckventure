import * as THREE from 'three';
import { layout, makeMap, terrainTile, makeUniforms } from './common.js';
import { createBackdrop } from './backdrop.js';
import { createStars } from './stars.js';

const sstep = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };

export function createSpace(ctx) {
  const { Q, scene } = ctx;
  const t0 = performance.now();
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const L = layout(), U = makeUniforms(L);
  U.uMap.value = makeMap();
  const backdrop = createBackdrop(ctx, U, terrainTile(Q.tier > 1 ? 1 : 4));
  const stars = createStars(ctx, U, L);
  group.add(backdrop.mesh, stars.mesh);

  // spheres the duck bounces off (kept current in update)
  const bodies = [
    { x: L.moon.c.x, y: L.moon.c.y, z: L.moon.c.z, r: L.moon.r },
    { x: L.moon2.c.x, y: L.moon2.c.y, z: L.moon2.c.z, r: L.moon2.r },
    { x: L.giant.c.x, y: L.giant.c.y, z: L.giant.c.z, r: L.giant.r },
  ];
  const dbg = { cover: -1, small: -1 };   // tests: force the planet's cross-fade (0..1), -1 = by altitude
  let beacon = 0.4;
  const loadMs = performance.now() - t0;

  function update(dt, camera, P, env) {
    const ak = env.alt / 1000;
    const on = ak > 6; group.visible = on; if (!on) return;
    const sp = env.space;
    U.uSp.value.set(dbg.cover >= 0 ? dbg.cover : sstep(28, 44, ak), sstep(6, 8.5, ak), sp, 0.14 * sstep(6, 9, ak) + 0.86 * sstep(0, 0.7, sp));
    beacon += ((env.size > 1.5 ? 1 : 0.4) - beacon) * Math.min(1, dt * 2);
    U.uSp2.value.set(dbg.small >= 0 ? dbg.small : 1 - sstep(46, 80, ak), beacon, 0, 0);
    const home = env.home || (window.DV && window.DV.quest && window.DV.quest.spots.home);
    if (home) U.uHome.value.set(home.x, 0, home.z);
    U.uLim.value = camera.far * 0.92;
    U.uVel.value.copy(P.vel);
  }
  return { group, update, goal: L.goal.clone(), bodies, layout: L, U, dbg, stats: () => ({ loadMs, tris: stars.tris + 1, calls: 2 }) };
}
