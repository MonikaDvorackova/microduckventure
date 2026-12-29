// Where can the pit go? Flat floor, no mesa, no land, little kelp, 70 to 120 m from the start. Prints the first goals too.
//   node tools/pit_scan.mjs
import { terrain, O, chooseOrigin, kelpDensity } from '../src/world/terrain.js';
import { hypot, sin, cos } from '../src/core/math.js';
chooseOrigin();
let palms = null;
for (let a = -0.5; a <= 0.5; a += 0.1) for (const r of [52, 60, 68]) { const x = sin(a) * r, z = -cos(a) * r; terrain(x, z); const s = hypot(O[1], O[2]) + O[3] * 5 + Math.abs(a) * 0.3; if (!palms || s < palms.s) palms = { x, z, s }; }
let m = null;
for (let i = 0; i < 2400; i++) { const a = i * 2.39996, r = 220 + 500 * Math.sqrt(i / 2400), x = sin(a) * r, z = -cos(a) * r, y = terrain(x, z); if (O[3] < 0.97 || O[4] > 0.01 || y > -9 || y < -32) continue; const s = r * 0.02 - y * 0.6; if (!m || s < m.s) m = { x, y, z, s }; }
console.log('start h', terrain(0, 0).toFixed(1), 'palms', palms.x.toFixed(0), palms.z.toFixed(0), 'boat', m.x.toFixed(0), m.z.toFixed(0));
const out = [];
for (let deg = -180; deg < 180; deg += 10) for (const r of [75, 85, 95, 105, 115]) {
  const a = deg * Math.PI / 180, x = sin(a) * r, z = -cos(a) * r; let lo = 1e9, hi = -1e9, mesa = 0, land = 0, k = 0, n = 0;
  for (let R = 0; R <= 30; R += 5) for (let t = 0; t < 6.28; t += 0.52) { const X = x + R * cos(t), Z = z + R * sin(t), h = terrain(X, Z); lo = Math.min(lo, h); hi = Math.max(hi, h); mesa = Math.max(mesa, O[3]); land = Math.max(land, O[4]); k += kelpDensity(X, Z); n++; }
  const dx = m.x - palms.x, dz = m.z - palms.z, L = hypot(dx, dz), off = Math.abs((x - palms.x) * dz - (z - palms.z) * dx) / L, al = ((x - palms.x) * dx + (z - palms.z) * dz) / L;
  if (mesa < 0.02 && land < 0.01) out.push({ deg, r, x: x.toFixed(0), z: z.toFixed(0), h: terrain(x, z).toFixed(1), range: +(hi - lo).toFixed(2), kelp: +(k / n).toFixed(2), offPath: off.toFixed(0), along: al.toFixed(0), toPalms: hypot(x - palms.x, z - palms.z).toFixed(0) });
}
console.table(out);
