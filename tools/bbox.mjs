import * as MS from '../src/sea/meshes.js';
for (const [n, m] of [['ship', MS.ship()], ['fluke', MS.fluke()], ['manta', MS.manta()], ['fish', MS.fish()], ['rock', MS.rockChunk(1, 3)], ['barrel', MS.lathe(MS.SPONGE_PROFILES.barrel.profile, MS.SPONGE_PROFILES.barrel.seg, MS.SPONGE_PROFILES.barrel.lump, MS.SPONGE_PROFILES.barrel.ribs)], ['coral0', MS.coral(0, true)], ['coral1', MS.coral(1, true)], ['tubes', MS.tubes()]]) {
  const g = MS.toGeometry(m), b = g.boundingBox;
  console.log(n, 'tris', g.index.count / 3, 'min', b.min.toArray().map((v) => +v.toFixed(2)).join(','), 'max', b.max.toArray().map((v) => +v.toFixed(2)).join(','));
}
