import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL } from './common.js';

const BOX = [150, 1200, 9600, 76800, 614400, 4915200], NB = BOX.length;

const VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in vec4 iP;             // place in its box (0..1), w = layer + a random number
uniform vec3 uCamMod[6]; // the camera's place inside each box (0..1), worked out in double precision
uniform vec4 uDust;      // amount, speed, streak time, heat
out vec2 vUv; flat out vec4 vC;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.;
  int layer = int(iP.w); float rn = fract(iP.w);
  float B = 150. * pow(8., float(layer)), v = uDust.y;
  float on = ss(B * .08, B * .4, v) * (1. - ss(B * 3., B * 8., v)) * uDust.x;
  if (on < .004) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec3 rel = qrot(uFQ, (fract(iP.xyz - uCamMod[layer] + .5) - .5) * B);   // from the camera (the boxes lie along the universe's axes)
  float d = length(rel);
  float pix = 2. / (projectionMatrix[1][1] * uRes.y);                // the angle of one pixel
  float wd = max(B * (.00035 + .0007 * rn * rn), d * pix * 1.15);
  // the streak: along the way the speck moves past, as long as it travels in the time the eye holds it
  vec3 a = -uVel * uDust.z; float al = length(a);
  vec3 side = normalize(cross(al > 1e-3 ? a : vec3(0., 1., 0.), rel) + vec3(1e-6)) * wd;
  vec3 p = rel + side * q.x + (al > wd ? a * (q.y * .5 + .5) : normalize(cross(side, rel)) * wd * q.y);
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.);
  vUv = q;
  float fade = ss(B * .5, B * .3, d) * ss(B * .012, B * .05, d) * min(1., wd / (d * pix * 1.15)) ;
  float I = on * fade * (.5 + rn) / (1. + .22 * al / wd);
  vec3 col = mix(mix(vec3(.62, .78, 1.), vec3(1., .96, .9), rn), vec3(1., .5, .18), uDust.w * (.4 + .6 * rn));
  vC = vec4(col * I * (2.4 + 5. * uDust.w), 0.);
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}${OUT}
in vec2 vUv; flat in vec4 vC;
void main() {
  float x = max(1. - vUv.x * vUv.x, 0.), y = max(1. - vUv.y * vUv.y, 0.);
  fragColor = vec4(vC.rgb * x * x * y, 0.);
}`;

export function createDust({ Q }, U) {
  const PER = Q.tier > 1 ? 200 : Q.tier ? 320 : 560, N = PER * NB;
  const A = new Float32Array(N * 4);
  let seed = 31337;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = 0; i < N; i++) { A[i * 4] = rnd(); A[i * 4 + 1] = rnd(); A[i * 4 + 2] = rnd(); A[i * 4 + 3] = (i % NB) + rnd() * 0.999; }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); g.setIndex([0, 1, 2, 1, 3, 2]);
  g.setAttribute('iP', new THREE.InstancedBufferAttribute(A, 4));
  g.instanceCount = N; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const camMod = BOX.map(() => new THREE.Vector3());
  const uDust = { value: new THREE.Vector4(0, 0, 0.03, 0) };
  const mat = worldMaterial({ vert: VERT, frag: FRAG, uniforms: { ...U, uCamMod: { value: camMod }, uDust }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 26;
  const md = (x, b) => { x /= b; return x - Math.floor(x); };
  // p: the camera in the universe (so that the specks stay put when the game moves its coordinates)
  // hold: how long the eye keeps a speck (the streak's length in seconds); 0.03 in first gear
  function update(p, speed, amount, heat, hold = 0.03) {
    for (let l = 0; l < NB; l++) camMod[l].set(md(p.x, BOX[l]), md(p.y, BOX[l]), md(p.z, BOX[l]));
    uDust.value.set(amount, speed, hold, heat);
    mesh.visible = amount > 0.004;
  }
  return { mesh, update, tris: N * 2 };
}
