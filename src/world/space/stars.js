import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL } from './common.js';

const VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in vec4 iA;   // direction, magnitude (0 the brightest .. 1 the faintest)
in vec4 iB;   // colour, a random number
out vec2 vUv; flat out vec4 vC;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.;
  vec3 d = qrot(uFQ, iA.xyz); float mag = iA.w;          // the sky is fixed to the universe, not to the game's axes
  // hidden by the Earth, dimmed by the air along its edge (dy: how far the star stands above the Earth's side of the sky)
  float R = uBall.x, H = uBall.y + R, dy = -dot(d, uEarth.xyz);
  float m = H * sqrt(max(1. - dy * dy, 0.)) - R;
  float vis = dy >= 0. ? 1. : ss(0., 16., m);
  float come = ss(mag * .8, mag * .8 + .2, uSp.z);
  float tw = 1. + (1. - uSpace) * .6 * sin(uTime * (3. + iB.w * 6.) + iB.w * 90.);
  float I = vis * come * tw;
  vec4 c = projectionMatrix * viewMatrix * vec4(d, 0.);
  if (I < .004 || c.w <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float px = max(mix(4.6, 1.5, sqrt(mag)) * uRes.y / 720., 1.7);   // half size in pixels of the scene target
  c.xy += q * px * 2. * uRes.zw * c.w;
  c.z = c.w;
  gl_Position = c; vUv = q;
  vC = vec4(iB.rgb * I * mix(7., .45, sqrt(mag)), mag);
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}${OUT}
in vec2 vUv; flat in vec4 vC;
void main() {
  float r2 = dot(vUv, vUv);
  float g = exp(-r2 * 5.5) - .004;
  // the brightest carry four thin rays
  g += (1. - vC.a) * (1. - vC.a) * .35 * (exp(-abs(vUv.x) * 28.) + exp(-abs(vUv.y) * 28.)) * max(1. - r2, 0.);
  fragColor = vec4(vC.rgb * max(g, 0.), 0.);
}`;

// the duck, as dots on a grid (x to the right, y up); the eye and the beak are the bright ones
const DUCK = [[3.3, 1.9, 0.05], [2.4, 2.15, 0.2], [1.75, 3.05, 0.12], [0.85, 2.3, 0.2], [1.85, 2.45, 0], [0.6, 1.3, 0.22], [-0.8, 1.0, 0.25], [-2.5, 1.95, 0.1],
  [-2.2, 0.55, 0.25], [-1.4, -0.65, 0.2], [0.2, -1.05, 0.15], [1.8, -0.3, 0.2], [2.15, 1.2, 0.25]];
// its outline, star to star (star 4 is the eye); glow.js draws the faint lines
export const DUCK_OUTLINE = [0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12];
// where the duck's stars are: it stands in the sky away from the sun, beside the way to the moon
export function duckStars(L) {
  const dc = new THREE.Vector3().addScaledVector(L.a, 0.45).addScaledVector(L.p, -0.62).add(new THREE.Vector3(0, 0.64, 0)).normalize();
  const dr = new THREE.Vector3().crossVectors(dc, new THREE.Vector3(0, 1, 0)).normalize(), du = new THREE.Vector3().crossVectors(dr, dc);
  return DUCK.map((d) => new THREE.Vector3().copy(dc).addScaledVector(dr, d[0] * 0.052).addScaledVector(du, d[1] * 0.052).normalize());
}

export function createStars({ Q }, U, L) {
  const N = Q.tier > 1 ? 1500 : Q.tier ? 2600 : 4400;
  const A = new Float32Array(N * 4), B = new Float32Array(N * 4);
  let seed = 4711;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 0.87;
  const GN = new THREE.Vector3(0.3906, 0.5208, 0.7591), GU = new THREE.Vector3(0.8885, 0, -0.4590), GV = new THREE.Vector3(-0.2390, 0.8537, -0.4627);
  const TINT = [[0.72, 0.82, 1], [0.86, 0.92, 1], [1, 1, 1], [1, 0.95, 0.82], [1, 0.84, 0.62], [1, 0.68, 0.46]];
  const v = new THREE.Vector3();
  const ds = duckStars(L);
  for (let i = 0; i < N; i++) {
    let mag = Math.pow(rnd(), 0.42);
    if (i < DUCK.length) { v.copy(ds[i]); mag = DUCK[i][2] * 0.5; }
    else if (i % 3 === 0) {
      // the galaxy: along its plane, thicker towards the middle
      const a = rnd() * Math.PI * 2, lat = gauss() * (0.09 + 0.07 * Math.cos(a));
      v.set(0, 0, 0).addScaledVector(GU, Math.cos(a) * Math.cos(lat)).addScaledVector(GV, Math.sin(a) * Math.cos(lat)).addScaledVector(GN, Math.sin(lat));
      mag = 0.35 + 0.65 * Math.pow(rnd(), 0.5);
    } else {
      const y = rnd() * 2 - 1, a = rnd() * Math.PI * 2, s = Math.sqrt(1 - y * y); v.set(s * Math.cos(a), y, s * Math.sin(a));
    }
    const t = TINT[i < DUCK.length ? 3 : Math.min(5, Math.floor(Math.pow(rnd(), 1.3) * 6))];
    A[i * 4] = v.x; A[i * 4 + 1] = v.y; A[i * 4 + 2] = v.z; A[i * 4 + 3] = mag;
    B[i * 4] = t[0]; B[i * 4 + 1] = t[1]; B[i * 4 + 2] = t[2]; B[i * 4 + 3] = rnd();
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); g.setIndex([0, 1, 2, 1, 3, 2]);
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4));
  g.instanceCount = N; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const mat = worldMaterial({ vert: VERT, frag: FRAG, uniforms: U, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 1;
  return { mesh, tris: N * 2 };
}
