import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL } from './common.js';

const NP = 16;
const VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in vec2 aQ;             // up the plume 0..1, across it -1..1
uniform vec3 uBase;     // its foot, counted from the camera
uniform vec3 uAxis;     // up
uniform vec4 uPlume;    // height, radius at the foot, radius at the top, amount
out vec2 vQ;
void main() {
  float h = aQ.x;
  vec3 c = uBase + uAxis * (h * uPlume.x);
  vec3 side = normalize(cross(uAxis, c) + vec3(1e-6));
  // it leans and sways a little more the higher it is
  c += side * (uPlume.z * .5 * h * h * sin(uTime * .05 + h * 2.1)) + cross(side, uAxis) * (uPlume.z * .35 * h * h);
  vec3 p = c + side * (aQ.y * mix(uPlume.y, uPlume.z, pow(h, .65)));
  float d = length(p); p *= squeeze(d) / d;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.);
  vQ = aQ;
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}${OUT}
in vec2 vQ;
uniform vec4 uPlume;
float sparks(vec2 q) {
  vec2 c = floor(q), f = fract(q);
  float h = hs(c.x * 17.3 + c.y * 71.7), h2 = hs(h * 91.3 + 3.1), h3 = hs(h2 * 37.1 + 1.7);
  vec2 d = f - (vec2(h, h2) * .6 + .2);
  return step(.62, h3) * exp(-dot(d, d) * 60.) * (.4 + .6 * h2);
}
void main() {
  float h = vQ.x, x = vQ.y;
  // smoke: billows that rise, ragged at the edges, thinner towards the top
  float up = uTime * .012;
  float n = texture(uDetailTex, vec2(x * .21 + .1 * h, h * .55 - up)).b * .6 + texture(uDetailTex, vec2(x * .47 + .3, h * 1.3 - up * 1.8)).g * .4;
  float n2 = texture(uDetailTex, vec2(x * 1.1 - .2, h * 3.1 - up * 3.)).a;
  float xr = x * (1. + .5 * (n - .5)) + .22 * (n2 - .5);                        // the edges billow in and out
  float round = sat(1. - xr * xr);
  float dens = ss(.12, .8, round * (.35 + 1.1 * n)) * ss(0., .04, h) * ss(1., .35, h);
  // the lake's light on it: fire low down, a dull red half way, ash grey above
  vec3 fire = mix(vec3(1., .46, .10), vec3(.75, .17, .04), ss(0., .55, h)) * (3. * exp(-h * 9.) + .5 * exp(-h * 3.2)) * (.5 + n);
  vec3 ash = vec3(.10, .085, .085) * (.45 + 1.1 * n2) * (.35 + .65 * h);
  float sp = sparks(vec2(x * 9., h * 46. - uTime * .7)) * ss(.32, .03, h) * round;
  float a = dens * uPlume.w;
  fragColor = vec4((fire + ash) * a + vec3(1., .62, .22) * (1.6 * sp * uPlume.w), a * (.3 + .6 * ss(.05, .5, h)));
}`;

// V: { footU: the plume's foot in the universe, axisU: up (unit), height, r0, r1 }; F: the frame
export function createPlume(U, F, V) {
  const V3 = THREE.Vector3;
  const q = new Float32Array((NP + 1) * 4), idx = [];
  for (let i = 0; i <= NP; i++) { q[i * 4] = q[i * 4 + 2] = i / NP; q[i * 4 + 1] = -1; q[i * 4 + 3] = 1; }
  for (let i = 0; i < NP; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((NP + 1) * 6), 3));
  g.setAttribute('aQ', new THREE.BufferAttribute(q, 2)); g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new V3(), 1e12);
  const uBase = { value: new V3() }, uAxis = { value: new V3(0, 1, 0) }, uPlume = { value: new THREE.Vector4(V.height, V.r0, V.r1, 0) };
  const mat = worldMaterial({ vert: VERT, frag: FRAG, uniforms: { ...U, uBase, uAxis, uPlume }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 7; mesh.visible = false;
  const a = new V3(), b = new V3();
  const ss = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  // camU: the camera in the universe; camera: the game's
  function update(camera, camU) {
    a.copy(camU).sub(V.footU); const dist = a.length();
    if (dist > 1.2e6) { mesh.visible = false; return; }
    const t = a.dot(V.axisU), perp = Math.sqrt(Math.max(0, dist * dist - t * t));
    // gone within 4 km of the axis (from there it would be a wall of light), and when looked at along it
    const amount = ss(4000, 9000, perp) * ss(0.985, 0.9, Math.abs(t) / Math.max(dist, 1)) * ss(1.2e6, 5e5, dist);
    mesh.visible = amount > 0.004; if (!mesh.visible) return;
    F.toGame(b.copy(V.footU)).sub(camera.position); uBase.value.copy(b);
    F.dirToGame(uAxis.value.copy(V.axisU));
    uPlume.value.w = amount;
  }
  return { mesh, update, tris: NP * 2 };
}
