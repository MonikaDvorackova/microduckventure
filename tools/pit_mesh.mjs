// How far the drawn triangles (1.25 m cells near the camera) are from the true ground in the pit.
import { terrain, chooseOrigin, PIT } from '../src/world/terrain.js';
chooseOrigin(); const s = 1.25, w = {};
for (let i = 0; i < 60000; i++) {
  const r = PIT.r2 * Math.sqrt(Math.random()), t = Math.random() * 6.283, x = PIT.x + r * Math.cos(t), z = PIT.z + r * Math.sin(t);
  const X = Math.floor(x / s) * s, Z = Math.floor(z / s) * s, u = (x - X) / s, v = (z - Z) / s, a = terrain(X, Z), b = terrain(X + s, Z), c = terrain(X, Z + s), d = terrain(X + s, Z + s);
  const h = u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v), e = Math.abs(h - terrain(x, z));
  const k = r < 5 ? 'bottom' : r < 9 ? 'bowl (standing)' : r < 11 ? 'foot of wall' : r < 16.5 ? 'wall' : r < 19.5 ? 'edge' : 'funnel'; (w[k] ||= []).push(e);
}
for (const k in w) { const a = w[k].sort((p, q) => p - q); console.log(k.padEnd(16), 'median', a[a.length >> 1].toFixed(3), 'worst', a[a.length - 1].toFixed(3), 'm'); }
