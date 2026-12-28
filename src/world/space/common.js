import * as THREE from 'three';
import { G } from '../../core/shaderlib.js';
import { makeNoiseTextures, WORLD } from '../terrain.js';

export const OUT = /* glsl */`layout(location = 0) out highp vec4 fragColor;`;
export const KM = 1000;
export const EARTH_W = WORLD;   // the game's Earth repeats every EARTH_W metres in x and z (the main terrain)

// ---------------------------------------------------------------- the map of space (metres, fixed at load)
// Everything is laid out from the sun's direction, so the lighting is right wherever the game puts its sun:
// the trip goes away from the sun's side of the sky (the moon and its rocks are lit from above and behind the
// duck, never seen against the glare), and the ring around the moon shows its sunlit face to home.
export function layout() {
  const S = G.uSun.value, up = new THREE.Vector3(0, 1, 0);
  const sunAz = new THREE.Vector3(S.x, 0, S.z).normalize();          // towards the sun, along the ground
  const a = sunAz.clone().multiplyScalar(-1);                        // away from it
  const p = new THREE.Vector3(-a.z, 0, a.x);                         // across
  const at = (ka, ku, kp) => new THREE.Vector3().addScaledVector(a, ka * KM).addScaledVector(up, ku * KM).addScaledVector(p, kp * KM);
  // the big moon, its ring of rocks, and the star in the ring's clear lane at the point nearest home
  const moon = { c: at(95, 135, 18), r: 16 * KM };
  const toHome = moon.c.clone().multiplyScalar(-1).normalize();
  const ringN = toHome.clone().add(S).normalize();                   // faces both home and the sun
  const lane = toHome.clone().addScaledVector(ringN, -toHome.dot(ringN)).normalize();
  const ring = { n: ringN, u: lane, v: new THREE.Vector3().crossVectors(ringN, lane), r0: 24 * KM, r1: 60 * KM, lane: 45 * KM, laneW: 2.2 * KM, thick: 0.9 * KM };
  const goal = moon.c.clone().addScaledVector(lane, ring.lane);
  // a small red moon on the other side of the sky, and a ringed giant far away, low over the horizon
  const moon2 = { c: at(-70, 210, -150), r: 7 * KM };
  const giant = { c: at(520, 640, 2450), r: 300 * KM, n: new THREE.Vector3(0.36, 0.86, -0.36).normalize(), r0: 1.32, r1: 2.25 };
  return { sunAz, a, p, at, moon, ring, goal, moon2, giant };
}

// ---------------------------------------------------------------- noise
// A tileable noise tile of my own (256 px, 8 bit, mipmapped), built on the CPU at load (about 20 ms):
// r, g = two smooth fbm fields, b = billows (clouds), a = finer fbm.
export function makeMap() {
  const N = 256, d = new Uint8Array(N * N * 4), f = new Float32Array(N * N);
  let seed = 90210;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const octave = (per, amp, billow) => {
    const L = new Float32Array(per * per); for (let i = 0; i < L.length; i++) L[i] = rnd();
    const s = per / N;
    for (let j = 0; j < N; j++) {
      const y = (j + 0.5) * s, iy = Math.floor(y), ty = y - iy, fy = ty * ty * (3 - 2 * ty), r0 = (iy % per) * per, r1 = ((iy + 1) % per) * per;
      for (let i = 0; i < N; i++) {
        const x = (i + 0.5) * s, ix = Math.floor(x), tx = x - ix, fx = tx * tx * (3 - 2 * tx), c0 = ix % per, c1 = (ix + 1) % per;
        const A = L[r0 + c0], B = L[r0 + c1], C = L[r1 + c0], D = L[r1 + c1];
        let v = A + (B - A) * fx + (C - A + (A - B - C + D) * fx) * fy;
        if (billow) v = 1 - Math.abs(2 * v - 1);
        f[i + N * j] += v * amp;
      }
    }
  };
  const channel = (k, per, oct, billow) => {
    f.fill(0); let amp = 1; for (let o = 0; o < oct; o++) { octave(per << o, amp, billow); amp *= 0.5; }
    let lo = 1e9, hi = -1e9; for (let i = 0; i < f.length; i++) { if (f[i] < lo) lo = f[i]; if (f[i] > hi) hi = f[i]; }
    for (let i = 0; i < f.length; i++) d[i * 4 + k] = Math.round(255 * (f[i] - lo) / (hi - lo));
  };
  channel(0, 4, 6, false); channel(1, 4, 6, false); channel(2, 5, 5, true); channel(3, 16, 4, false);
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
// The game's terrain noise again, as a copy of mine with mipmaps: the planet seen from space reads the same
// islands as the ground does (terrainD), without the sparkle a texture without mipmaps gives from far away.
export function terrainTile(aniso) {
  const t = makeNoiseTextures().smooth;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- the frame
// The universe has its own coordinates, fixed at load (the Earth's frame as it was then, without bounds, kept in
// double precision here). The game's coordinates can be moved and turned under it at any time: the game wraps
// the duck round its periodic Earth, and re-bases itself on a planet the duck comes close to. `warped(q, t)` is
// told every such change (game' = q * game + t), so that a universe point u is always at  q * u + t  in the game.
// Everything in space is then handed to the GPU as seen from the camera (small numbers: nothing trembles far out).
export function createFrame() {
  const q = new THREE.Quaternion(), qi = new THREE.Quaternion(), t = new THREE.Vector3();
  const F = {
    q, qi, t, rev: 0, turned: false,
    warped(dq, dt) { q.premultiply(dq).normalize(); t.applyQuaternion(dq).add(dt); qi.copy(q).invert(); F.turned = Math.abs(q.w) < 0.9999999; F.rev++; },
    toGame(v) { return (F.turned ? v.applyQuaternion(q) : v).add(t); },          // a universe point, in place
    toUniverse(v) { v.sub(t); return F.turned ? v.applyQuaternion(qi) : v; },    // a game point, in place
    dirToGame(v) { return F.turned ? v.applyQuaternion(q) : v; },
    dirToUniverse(v) { return F.turned ? v.applyQuaternion(qi) : v; },
  };
  return F;
}

// ---------------------------------------------------------------- uniforms shared by the space materials
export function makeUniforms(L) {
  return {
    uMap: { value: null },
    uSp: { value: new THREE.Vector4() },    // x the planet covers the game's sea, y horizon band, z out of the air (stars, sun), w far things show
    uSp2: { value: new THREE.Vector4(1, 0.4, 0, 0) }, // x the game's small islands show, y home beacon, z heat of the dive, w spare
    uHome: { value: new THREE.Vector4() },  // home on the Earth's ground, from the camera, in the universe's axes: x, z (metres); w = how much it shows
    uLim: { value: 3e6 },                   // just inside the camera's far plane
    uVel: { value: new THREE.Vector3() },   // the duck's velocity
    uMoon: { value: new THREE.Vector4(L.moon.c.x, L.moon.c.y, L.moon.c.z, L.moon.r) },  // the big moon's centre from the camera, its radius
    uEarth: { value: new THREE.Vector4(0, -1, 0, 1) },  // towards the Earth's centre, how much of its light reaches here
    uFQ: { value: new THREE.Vector4(0, 0, 0, 1) },      // the turn from the universe's axes to the game's (a quaternion)
    uUcam: { value: new THREE.Vector3() },  // the camera in the universe (for wide, slow patterns only)
    uEcam: { value: new THREE.Vector3() },  // the camera over the game's periodic Earth: x, z wrapped into one period (y unused)
    uFine: { value: new THREE.Vector3() },  // the camera from the nearest point of a 512 m grid in the universe: fine ground grain is read from there
    uBall: { value: new THREE.Vector4(600, 0, 0, 0) },  // the ball under the camera: its radius and the camera's height above it (km)
  };
}

export const SPACE_GLSL = /* glsl */`
uniform sampler2D uMap;
uniform vec4 uSp;
uniform vec4 uSp2;
uniform vec4 uHome;
uniform float uLim;
uniform vec3 uVel;
uniform vec4 uMoon;
uniform vec4 uEarth;
uniform vec4 uFQ;
uniform vec3 uUcam;
uniform vec3 uEcam;
uniform vec3 uFine;
uniform vec4 uBall;
const vec3 SHINE = vec3(.24, .52, .90);       // the light the planet throws back up
// the planet as the game bends it: radius in km
float planetR() { return .0005 / max(uCurve, 1e-9); }
// Light on something floating in space: the sun (sh = 1 where nothing shades it), the Earth's blue-green shine
// from its side of the sky (weaker the further out), and a little starlight so that nothing is ever a black hole.
vec3 spaceLight(vec3 n, float sh) {
  float dn = .5 + .5 * dot(n, uEarth.xyz);
  return SUNC * 2.4 * max(dot(n, uSun), 0.) * sh + SHINE * (1.5 * uEarth.w * uEarth.w * dn * sqrt(dn)) + vec3(.016, .019, .028);
}
// the big moon's shadow at p, a place counted from the camera (1 = in the sun)
float moonShade(vec3 p) {
  vec3 pc = uMoon.xyz - p; float a = dot(pc, uSun);
  if (a < 0.) return 1.;
  float d = sqrt(max(dot(pc, pc) - a * a, 0.));
  return ss(uMoon.w * .93, uMoon.w * 1.03, d);
}
// The game's sky has its bright horizon where a flat world ends; from high up the edge of the world lies lower.
// This is the game's sky with its heights counted from the true edge (the sun's place hardly moves).
vec3 skyDip(vec3 rd) {
  float R = planetR(), H = uCam.y * .001 + R;
  float sd = sqrt(max(1. - R * R / (H * H), 0.)), u = sat((rd.y + sd) / (1. + sd));
  float y = rd.y + sd * (1. - u) * (1. - u);
  return skyCol(vec3(normalize(rd.xz + vec2(1e-6, 0.)) * sqrt(max(1. - y * y, 0.)), y).xzy);
}
// far things through the thinning air: pale against the day sky first, then clear
vec3 throughAir(vec3 c, vec3 rd) { return mix(skyDip(rd), c, uSp.w); }
// A distance, squeezed to stay inside the far plane. Scaling a thing about the camera leaves its picture
// unchanged, so far things are drawn nearer than they are; the order of distances is kept.
float squeeze(float d) { float a = .5 * uLim; return d < a ? d : a + .9 * a * (1. - exp(-(d - a) / (.9 * a))); }
`;

// what a ray-traced body needs to write its own depth (three.js gives fragment shaders viewMatrix only);
// the place is counted from the camera
export const DEPTH_GLSL = /* glsl */`
uniform mat4 projectionMatrix;
float depthAt(vec3 rel) { vec4 c = projectionMatrix * vec4(mat3(viewMatrix) * rel, 1.); return clamp(c.z / c.w * .5 + .5, 0., 1.); }
`;
