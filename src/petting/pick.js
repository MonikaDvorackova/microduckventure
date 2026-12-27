// Ray against the duck: which part is under the finger, where, and with which normal.
// Uses the light original meshes (35k triangles in all), never the dense fur surface.
import * as THREE from 'three';

const inv = new THREE.Matrix4(), ro = new THREE.Vector3(), rd = new THREE.Vector3(), sphere = new THREE.Sphere();

export class DuckPicker {
  constructor(duck, nodeOf) {
    this.items = duck.meshes.map((mesh) => {
      const geo = mesh.userData.pickGeometry || mesh.geometry;
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      return { mesh, P: geo.attributes.position.array, I: geo.index.array, bs: geo.boundingSphere, zone: mesh.userData.zone, node: nodeOf(mesh) };
    });
  }
  /** @returns null or { mesh, zone, node, point (world), normal (world, facing the ray origin), distance } */
  cast(ray) {
    let best = null, bd = Infinity, bi = -1;
    for (const it of this.items) {
      const m = it.mesh; if (!m.visible) continue;
      sphere.copy(it.bs).applyMatrix4(m.matrixWorld);
      if (!ray.intersectsSphere(sphere)) continue;
      inv.copy(m.matrixWorld).invert();
      ro.copy(ray.origin).applyMatrix4(inv); rd.copy(ray.direction).transformDirection(inv);
      const scale = Math.cbrt(Math.abs(m.matrixWorld.determinant()));
      const P = it.P, I = it.I, ox = ro.x, oy = ro.y, oz = ro.z, dx = rd.x, dy = rd.y, dz = rd.z;
      for (let t = 0; t < I.length; t += 3) {
        const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2];
        const ax = P[a], ay = P[a + 1], az = P[a + 2];
        const e1x = P[b] - ax, e1y = P[b + 1] - ay, e1z = P[b + 2] - az, e2x = P[c] - ax, e2y = P[c + 1] - ay, e2z = P[c + 2] - az;
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (det > -1e-12 && det < 1e-12) continue;
        const f = 1 / det, sx = ox - ax, sy = oy - ay, sz = oz - az;
        const u = f * (sx * px + sy * py + sz * pz); if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const v = f * (dx * qx + dy * qy + dz * qz); if (v < 0 || u + v > 1) continue;
        const d = f * (e2x * qx + e2y * qy + e2z * qz) * scale;
        if (d > 1e-5 && d < bd) { bd = d; best = it; bi = t; }
      }
    }
    if (!best) return null;
    const P = best.P, I = best.I, a = 3 * I[bi], b = 3 * I[bi + 1], c = 3 * I[bi + 2];
    const n = new THREE.Vector3(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2])
      .cross(new THREE.Vector3(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2])).normalize().transformDirection(best.mesh.matrixWorld);
    if (n.dot(ray.direction) > 0) n.negate();
    return { mesh: best.mesh, zone: best.zone, node: best.node, point: ray.origin.clone().addScaledVector(ray.direction, bd), normal: n, distance: bd };
  }
}
