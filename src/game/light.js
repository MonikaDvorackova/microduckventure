import * as THREE from 'three';
import { hollowAt, radiusAt } from '../world/space/surface.js';

export function createLight({ space, gems, on = true }) {
  const V3 = THREE.Vector3;
  const wd = (space.worlds || []).find((w) => w.id === 'cheese');
  const U = new V3(), up = new V3(), cG = new V3(), pos = new V3();
  let ok = false;
  if (wd && on) {
    // the deepest hole that is wide enough to come down into (45 to 260 m across), well clear of the rail. The holes
    // are the world's own (surface.js), so the same one is found in every game. The search keeps to one band of the
    // world, fixed in its own axes, so the place never depends on where the game's sun or frame is.
    const m = new V3(), d = new V3(); let best = -1;
    for (let i = 0; i < 9000; i++) {
      const y = 1 - 2 * (i + 0.5) / 9000, rr = Math.sqrt(1 - y * y), t = i * 2.399963;
      d.set(rr * Math.cos(t), y, rr * Math.sin(t));
      if (d.y > -0.12 || d.y < -0.6) continue;
      for (let l = 0; l < 2; l++) {
        const H = hollowAt(d.x, d.y, d.z, wd.r, wd.lat, l); if (!H) continue;
        m.set(H.mx, H.my, H.mz);
        if (H.a < 45 || H.a > 260) continue;
        if (wd.railN && Math.abs(m.dot(wd.railN)) * wd.r < H.a + 40) continue;
        const deep = wd.r - radiusAt(m.x, m.y, m.z, wd.r, wd.lat);
        if (deep > 25 && deep > best) { best = deep; up.copy(m); }
      }
    }
    if (best > 0) { ok = true; U.copy(up).multiplyScalar(radiusAt(up.x, up.y, up.z, wd.r, wd.lat) + 1.6).add(wd.c); }
  }
  const spot = () => (ok ? space.toLocal(pos.copy(U)) : null);
  const upv = new V3();
  if (ok) gems.track('light', spot, { lift: 1.2, zone: 3200, beamH: 420, mag: 16, r: 3.6,
    upv: () => { space.toLocal(cG.copy(wd.c)); return upv.copy(space.toLocal(pos.copy(U))).sub(cG).normalize(); } });
  return { spot, get ok() { return ok; }, universe: U };
}
