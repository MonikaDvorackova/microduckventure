// The CPU terrain: slopes against finite differences, by region (home, a biome, the seam band, a corner of it).
//   node tools/terrain_check.mjs
import { terrain, O, chooseOrigin, WORLD, HALFW, SEAM } from '../src/world/terrain.js';
import { biome } from '../src/world/land/biome.js';
chooseOrigin();
let sd = 7; const rnd = () => { sd = (sd * 1664525 + 1013904223) % 4294967296; return sd / 4294967296; };
const regions = {
  home: () => [(rnd() - 0.5) * 6000, (rnd() - 0.5) * 6000],
  biomes: () => [(rnd() - 0.5) * 50000, (rnd() - 0.5) * 50000],
  seamX: () => [HALFW - rnd() * SEAM, (rnd() - 0.5) * 50000],
  seamZ: () => [(rnd() - 0.5) * 50000, -HALFW + rnd() * SEAM],
  corner: () => [HALFW - rnd() * SEAM, HALFW - rnd() * SEAM],
};
for (const [name, pick] of Object.entries(regions)) {
  let worst = 0, at = null, mean = 0, n = 3000, hmax = -1e9;
  for (let i = 0; i < n; i++) {
    const [x, z] = pick(), e = 0.02;
    const fx = (terrain(x + e, z) - terrain(x - e, z)) / (2 * e), fz = (terrain(x, z + e) - terrain(x, z - e)) / (2 * e);
    const h = terrain(x, z), gx = O[1], gz = O[2];
    const err = Math.max(Math.abs(fx - gx), Math.abs(fz - gz)) / (1 + Math.hypot(fx, fz));
    mean += err; hmax = Math.max(hmax, h);
    if (err > worst) { worst = err; at = [x.toFixed(1), z.toFixed(1), h.toFixed(1), 'fd', fx.toFixed(3), fz.toFixed(3), 'got', gx.toFixed(3), gz.toFixed(3), 'biome', Array.from(biome(x, z)).map((v) => v.toFixed(2)).join(',')]; }
  }
  console.log(name.padEnd(8), 'worst relative slope error', worst.toFixed(4), 'mean', (mean / n).toExponential(2), 'highest ground', hmax.toFixed(0), 'm', 'at', at.join(' '));
}
// continuity across the seam, tight
let j = 0; for (let i = 0; i < 2000; i++) { const z = (rnd() - 0.5) * WORLD; j = Math.max(j, Math.abs(terrain(HALFW - 1e-6, z) - terrain(-HALFW + 1e-6, z)), Math.abs(terrain(z, HALFW - 1e-6) - terrain(z, -HALFW + 1e-6))); }
console.log('jump across the seam (2 micrometres apart):', j.toExponential(2), 'm');
