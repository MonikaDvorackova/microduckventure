const TAU = Math.PI * 2;
export const RIVERS = 5;
const HALF = 24, POOL = 75;      // half the width of a river; the radius of the round pool it ends in
const mod = (a, n) => a - n * Math.floor(a / n);
const phase = (i) => 2.4 * i + 0.7;
const reachOf = (i) => 13000 + 1200 * Math.sin(2 * i);     // how far from the axis that pool lies
const bends = (ra, i) => 150 * Math.sin(ra * 0.0037 + phase(i)) + 25 * Math.sin(ra * 0.0103 + 1.7 * phase(i));

// V: the volcano (surface.js), r: the world's radius, lakeR: its lake's radius, pass: a unit direction from the world's
// centre: the first river runs 70 m beside it (the place where the duck comes down from home)
export function rivers(V, r, lakeR, pass) {
  // E, N: the two directions across the axis, as bodies.js gives them to the shader (uVolE, cross(uVolM, uVolE))
  let ex = V.my * 0.93 - V.mz * 0.2, ey = V.mz * 0.3 - V.mx * 0.93, ez = V.mx * 0.2 - V.my * 0.3; const l = 1 / Math.hypot(ex, ey, ez); ex *= l; ey *= l; ez *= l;
  const nx = V.my * ez - V.mz * ey, ny = V.mz * ex - V.mx * ez, nz = V.mx * ey - V.my * ex;
  const x = r * (pass.x * ex + pass.y * ey + pass.z * ez), y = r * (pass.x * nx + pass.y * ny + pass.z * nz), ra = Math.hypot(x, y);
  // the rim: where the mound's ball and the bowl's cross
  const z = (V.Dc * V.Dc - V.Dm * V.Dm - V.Rc * V.Rc + V.Rm * V.Rm) / (2 * (V.Dc - V.Dm)), rim = Math.sqrt(V.Rm * V.Rm - (z - V.Dm) * (z - V.Dm));
  // u: x = on (1) or off (0), y = the first river's angle, z = the lake's radius, w = the rim's (the shader's uRiv)
  return { on: false, u: null, rim, r, lakeR, mx: V.mx, my: V.my, mz: V.mz, ex, ey, ez, nx, ny, nz, th0: Math.atan2(y, x) - (bends(ra, 0) + 70) / ra };
}
// How far the point (x, y) is from the nearest river's lava, in metres (below 0: on it). out (optional): i (which
// river), ra (metres from the axis), d (metres across, from its middle line, signed), w (half its width there)
export function riverAt(R, x, y, out) {
  const ra = Math.hypot(x, y), u = (Math.atan2(y, x) - R.th0) * (RIVERS / TAU), k = Math.floor(u + 0.5), i = mod(k, RIVERS);
  const s = ra * (u - k) * (TAU / RIVERS) - bends(ra, i), ph = phase(i), e = ra - reachOf(i);
  const g = 0.555 * Math.cos(ra * 0.0037 + ph) + 0.2575 * Math.cos(ra * 0.0103 + 1.7 * ph);
  const d = s / Math.sqrt(1 + g * g), w = HALF + 5 * Math.sin(ra / 230 + ph) + 22 * Math.exp(-Math.max(ra - R.lakeR, 0) / 110);
  if (out) { out.i = i; out.ra = ra; out.d = d; out.w = w; }
  return Math.min(e < 0 ? Math.abs(d) - w : 1e9, Math.hypot(e, s) - POOL);
}
// the point of river i's middle line that is ra metres from the axis: fills out.x, out.y
export function riverPoint(R, i, ra, out) { const a = R.th0 + i * TAU / RIVERS + bends(ra, i) / ra; out.x = Math.cos(a) * ra; out.y = Math.sin(a) * ra; return out; }
export const riverReach = reachOf;
// does a round thing (its middle in the unit direction x, y, z, `rad` metres in radius) touch a river?
export function onRiver(R, x, y, z, rad) {
  if (!R.on || x * R.mx + y * R.my + z * R.mz < 0.99) return false;
  return riverAt(R, R.r * (x * R.ex + y * R.ey + z * R.ez), R.r * (x * R.nx + y * R.ny + z * R.nz)) < rad;
}

export const RIVER_GLSL = /* glsl */`
uniform vec3 uVolM, uVolE;   // a volcano's axis and a direction across it
uniform vec4 uRiv;           // rivers of lava: x = 1 (0: none), y = the first one's angle, z = the lake's radius, w = the radius of the bowl's rim, where they rise
// x = metres to the nearest river's lava (below 0: on it), y = metres across from its middle line, z = half its width, w = its number
// (th: the angle of the place round the axis, ra: its distance from it. far: beyond that many metres from the lava the
// answer is not needed, only that it is more: the sines are worked out near a river only. The bends go 175 m to each side
// of the spoke, the lava 51 m, and a bend leans by up to 1.3: hence 250 and 1.35)
vec4 riverAt(float th, float ra, float far) {
  float u = (th - uRiv.y) * ${(RIVERS / TAU).toFixed(8)}, k = floor(u + .5), s = ra * (u - k) * ${(TAU / RIVERS).toFixed(8)};
  if (abs(s) > 250. + 1.35 * far) return vec4(1e9, 0., 1., 0.);
  float i = mod(k, ${RIVERS}.), ph = 2.4 * i + .7;
  float q1 = ra * .0037 + ph, q2 = ra * .0103 + 1.7 * ph; s -= 150. * sin(q1) + 25. * sin(q2);
  float e = ra - 13000. - 1200. * sin(2. * i), g = .555 * cos(q1) + .2575 * cos(q2);
  float d = s / sqrt(1. + g * g), w = ${HALF}. + 5. * sin(ra / 230. + ph) + 22. * exp(-max(ra - uRiv.z, 0.) / 110.);
  return vec4(min(e < 0. ? abs(d) - w : 1e9, length(vec2(e, s)) - ${POOL}.), d, w, i);
}
// does a round thing on the ground (its middle in direction m, rad metres in radius) touch one?
bool onRiver(vec3 m, float rad, float r) {
  if (uRiv.x < .5 || dot(m, uVolM) < .99) return false;
  vec2 p = r * vec2(dot(m, uVolE), dot(m, cross(uVolM, uVolE)));
  return riverAt(atan(p.y, p.x), length(p), rad).x < rad;
}
`;

export function createLava(wd, F, V3, TO) {
  const R = wd.lat.riv, v = new V3();
  function dist(x, z, y) {
    if (!R.on) return 1e9;
    const cg = wd.cg; F.dirToUniverse(v.set(x - cg.x, y - cg.y, z - cg.z));
    if (v.x * R.mx + v.y * R.my + v.z * R.mz < 0.9 * R.r) return 1e9;
    const px = v.x * R.ex + v.y * R.ey + v.z * R.ez, py = v.x * R.nx + v.y * R.ny + v.z * R.nz;
    return Math.min(riverAt(R, px, py), Math.hypot(px, py) - R.lakeR);
  }
  return {
    lava(x, z) { const y = wd.ground(x, z); return dist(x, z, y) < 0 ? y : null; },
    lavaEdge(x, z, out) {
      const y = wd.ground(x, z); out.y = y; out.sx = TO[1]; out.sz = TO[2];
      const d = out.d = dist(x, z, y), gx = dist(x + 0.5, z, y + 0.5 * out.sx) - d, gz = dist(x, z + 0.5, y + 0.5 * out.sz) - d, l = Math.hypot(gx, gz);
      out.nx = l > 1e-6 ? gx / l : 0; out.nz = l > 1e-6 ? gz / l : 0; return out;
    },
  };
}
// Places along the rivers for the game's rings and jumps, from the pool up to the rim, in the universe's coordinates:
// { river, kind, u (on the lava), dir (unit, up the river), n (which one of its row) }. Rings come in rows of 9,
// 26 m apart, one row every 1,500 m; between two rows, a jump (on the plain only: the volcano's side is too steep). `at(n)`: the ground's radius along a unit direction.
export function riverSpots(wd, V3, at) {
  const R = wd.lat.riv, out = [], q = {}, was = R.on; R.on = true;   // (their beds are smooth when they are there)
  const put = (i, ra) => {
    riverPoint(R, i, ra, q); const h = Math.sqrt(R.r * R.r - ra * ra);
    const n = new V3(R.ex * q.x + R.nx * q.y + R.mx * h, R.ey * q.x + R.ny * q.y + R.my * h, R.ez * q.x + R.nz * q.y + R.mz * h).normalize();
    // (on the volcano the ground is higher: the same distance from the axis is a little less of an angle)
    const k = at(n) / R.r; if (k !== 1) { const m = Math.sqrt(k * k * R.r * R.r - ra * ra); n.set(R.ex * q.x + R.nx * q.y + R.mx * m, R.ey * q.x + R.ny * q.y + R.my * m, R.ez * q.x + R.nz * q.y + R.mz * m).normalize(); }
    return n.multiplyScalar(at(n)).add(wd.c);
  };
  const add = (i, ra, kind, n) => { const u = put(i, ra); out.push({ river: i, kind, n, u, dir: put(i, ra - 2).sub(u).normalize() }); };
  for (let i = 0; i < RIVERS; i++) for (let ra = reachOf(i) - 300, row = 0; ra > 2200; ra -= 1500, row++) {
    for (let n = 0, a = ra; n < 9; n++) { add(i, a, 'ring', n); const p = put(i, a), s = p.distanceTo(put(i, a - 1)); a -= 26 / s; }
    if (ra - 850 > 6200) add(i, ra - 850, 'jump', row);
  }
  R.on = was; return out;
}
