// ============================================================================
// EXPERIMENTAL (MicroDuckventure lab, idea 14 of the ideas page, batch 2): come home like a falling star.
// Diving back from space into the Earth's air fast, whatever the duck rides heats up: a glow wraps it (dull red,
// orange, then yellow-white), a trail of fire streams behind, and the temperature climbs on screen in kelvin, as in
// a real re-entry (the heating grows with the air's density and the cube of the speed). Slower or higher, it cools.
// When it hits the sea hard (the boat that falls from space, or anything diving in fast), the biggest splash in the
// game (splash.js). Nothing here moves the duck: it only shows what its own speed does.
// The game's numbers: the air's density falls by e every 8.5 km (1.225 kg/m3 at the sea); the heat follows
// Sutton and Graves (density^0.5 x speed^3), put on a log scale so that the jetpack's gears give from a dull red
// (about 900 K, first gear at 60 km) to white heat (about 3,000 K, fifth gear); the shuttle's nose reached 1,900 K.
//   const fall = createReentry({ scene, P, splash, el }); fall.update(dt, camera, away)
// ============================================================================
import * as THREE from 'three';
import { G } from '../core/shaderlib.js';
import { terrain } from '../world/terrain.js';
import { max, min, hypot, clamp, PI } from '../core/math.js';

// a temperature's glow (a black body, roughly), in HDR so the bloom makes it shine
export function heatColor(T, out) {
  const k = clamp((T - 700) / 2600, 0, 1);
  const r = 1.0, g = clamp(0.12 + 0.95 * k * k + 0.25 * k, 0, 1), b = clamp(-0.15 + 1.1 * k * k * k, 0, 1);
  const lum = 0.4 + 5.5 * k * k;
  return out.set(r * lum, g * lum, b * lum);
}

const V_SH = /* glsl */`
precision highp float;
uniform vec3 uP; uniform vec3 uD; uniform float uL; uniform float uR; uniform float uT;
out float vH; out float vE; out vec3 vN; out vec3 vW;
void main() {
  // an open cone along -uD (the way it flies, reversed): position.y 0 at the duck's nose, 1 at the trail's end
  float h = position.y, a = position.x;
  vec3 s = normalize(abs(uD.y) > .95 ? cross(uD, vec3(1., 0., 0.)) : cross(uD, vec3(0., 1., 0.))), t = cross(uD, s);
  float r = uR * (h < .06 ? sqrt(h / .06) : 1. - .85 * pow(max((h - .06) / .94, 0.), .6)) * (1. + .1 * sin(a * 7. + h * 40. - uT * 30.));
  vN = s * cos(a) + t * sin(a);
  vW = uP + uD * uR * .9 - uD * h * uL + vN * r; vH = h; vE = a;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
}`;
const F_SH = /* glsl */`
precision highp float;
uniform vec3 uCol; uniform float uK; uniform float uT; uniform vec3 uCam;
in float vH; in float vE; in vec3 vN; in vec3 vW;
layout(location = 0) out highp vec4 fragColor;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float n = vn(vec2(vE / 6.2831853 * 9., vH * 26. - uT * 18.)) * .6 + vn(vec2(vE / 6.2831853 * 23., vH * 60. - uT * 31.)) * .4;
  float edge = clamp(1. - abs(dot(vN, normalize(vW - uCam))), 0., 1.);
  float a = uK * (1. - vH) * (1. - vH) * (.45 + .55 * n) * (.4 + .6 * edge);
  a *= .6 * smoothstep(3., 14., length(vW - uCam));                  // (the trail near the camera fades: seen from inside, it filled the screen)
  vec3 c = mix(uCol, uCol * vec3(1., .55, .3), vH);                 // the far trail cooler and redder
  fragColor = vec4(c * a, 0.);                                       // added light
}`;

export function createReentry({ scene, P, splash, el, space }) {
  const st = { T: 290, Tmax: 0, q: 0, on: false, alt: 0, v: 0, wasY: 0, wasVy: 0, wasG: true, cannonballs: 0, splashes: 0, peakAlt: 0, lastHit: 0 };
  const api = { st, on: {} };
  const g = new THREE.BufferGeometry(); { const A = 20, Hn = 24, pos = [], idx = [];
    for (let j = 0; j <= Hn; j++) for (let i = 0; i <= A; i++) pos.push(i / A * 2 * PI, Math.pow(j / Hn, 1.6), 0);
    for (let j = 0; j < Hn; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i, b = a + A + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); }
  const U = { uP: { value: new THREE.Vector3() }, uD: { value: new THREE.Vector3(0, -1, 0) }, uL: { value: 40 }, uR: { value: 2 }, uT: { value: 0 }, uCol: { value: new THREE.Color() }, uK: { value: 0 }, uCam: { value: new THREE.Vector3() } };
  const sheath = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_SH, fragmentShader: F_SH, uniforms: U, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation /* (added light: THREE.AdditiveBlending multiplies by alpha, and these write alpha 0) */ }));
  sheath.frustumCulled = false; sheath.renderOrder = 27; sheath.visible = false; scene.add(sheath);
  const dir = new THREE.Vector3(), col = new THREE.Vector3();

  api.update = (dt, camera, away) => {
    // (the true height over the Earth: far out, the game keeps its own height between 90 and 240 km)
    const v = hypot(P.vel.x, P.vel.y, P.vel.z), alt = space && Number.isFinite(space.earthAlt) ? space.earthAlt : P.pos.y;
    st.v = v; st.alt = alt;
    // the air: only over the Earth (on another world, in the deep, under the sea: none to speak of here)
    const air = !away && alt > 0 && alt < 140000;
    const rho = air ? 1.225 * Math.exp(-alt / 8500) : 0, q = Math.sqrt(rho) * v * v * v;
    st.q = q;
    const Tt = q > 2e8 ? min(3400, 290 + 650 * max(0, Math.log10(q) - 8.3)) : 290;
    st.T += (Tt - st.T) * (1 - Math.exp(-dt * (Tt > st.T ? 1.6 : 0.7)));   // it heats faster than it cools
    if (st.T > st.Tmax) { st.Tmax = st.T; st.peakAlt = alt; }
    const k = clamp((st.T - 650) / 500, 0, 1);
    st.on = k > 0.01;
    if (st.on && v > 1) {
      dir.copy(P.vel).multiplyScalar(1 / v); heatColor(st.T, col);
      U.uP.value.copy(P.pos); U.uD.value.copy(dir); U.uCol.value.setRGB(col.x, col.y, col.z); U.uK.value = k * min(1, 0.6 + st.T / 3000);
      U.uR.value = (1.3 + 1.2 * k) * max(1, P.size || 1); U.uL.value = (18 + 110 * clamp((st.T - 650) / 2400, 0, 1)) * max(1, P.size || 1);
      U.uT.value = G.uTime.value; U.uCam.value.copy(camera.position);
      if (P.cam) P.cam.shake = max(P.cam.shake || 0, 0.25 * k);
    }
    sheath.visible = st.on;
    if (el) { const show = st.T > 600; el.style.display = show ? '' : 'none'; if (show) el.textContent = (P.vel.y < 0 ? 'Re-entry · ' : 'Heating · ') + Math.round(st.T).toLocaleString('en-US') + ' K'; el.style.color = show ? `rgb(255, ${Math.round(120 + 120 * clamp((st.T - 700) / 2400, 0, 1))}, ${Math.round(60 + 180 * clamp((st.T - 1800) / 1600, 0, 1))})` : ''; }
    // into the sea hard: the biggest splash (any vehicle; the falling boat is the usual one)
    // (the speed of the frame before: on the water the game has already stopped the fall)
    if (splash && !away && (P.size || 1) < 10 && st.wasY > 0.6 && P.pos.y <= 1.2 && st.wasVy < -30) {
      const sp = -st.wasVy, s = clamp(Math.sqrt(sp / 45), 0.8, 4) * max(1, (P.size || 1) / 10);
      splash.hit(P.pos.x, P.pos.z, s); st.splashes++; api.on.splash?.(sp, s);
    }
    // idea 22, the giant's cannonball: the 50 m giant comes down from a jump into the sea (it stands on the sea floor)
    if (splash && !away && (P.size || 1) >= 10 && P.mode === 'walk' && !st.wasG && P.grounded && st.wasVy < -20 && terrain(P.pos.x, P.pos.z) < -1) {
      splash.hit(P.pos.x, P.pos.z, 4.2); st.cannonballs++; api.on.cannonball?.();
    }
    st.wasY = P.pos.y; st.wasVy = P.vel.y; st.wasG = !!P.grounded;
  };
  return api;
}
