import * as THREE from 'three';
import { G, GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL, KM } from './common.js';

const VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in vec4 iA;   // start, half width there
in vec4 iB;   // end, half width there
in vec4 iC;   // colour, kind (0 comet, 1 pillar) + a random number
out vec2 vUv; flat out vec4 vC; flat out vec2 vK;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vec3 p = mix(iA.xyz, iB.xyz, q.y), ax = iB.xyz - iA.xyz;
  float wd = mix(iA.w, iB.w, q.y);
  vec3 wp = p + normalize(cross(ax, p - uCam) + vec3(1e-6)) * ((q.x * 2. - 1.) * wd);
  float d = distance(iA.xyz, uCam), k = squeeze(d) / d;
  vec4 c = projectionMatrix * viewMatrix * vec4(uCam + (wp - uCam) * k, 1.);
  c.z = min(c.z, c.w * .999999);
  gl_Position = c;
  vUv = q; vC = iC; vK = vec2(length(ax) / max(iA.w, 1.), fract(iC.w));
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
in vec2 vUv; flat in vec4 vC; flat in vec2 vK;
void main() {
  float u = vUv.x * 2. - 1., v = vUv.y, I = 0.; vec3 col = vC.rgb;
  if (vC.w < 1.) {
    // comet: the head sits a little way in from the start of the quad
    const float v0 = .035;
    float s = max(v - v0, 0.) / (1. - v0);
    vec4 n = texture(uMap, vec2(u * .9 + vK.y, s * 1.7 - uTime * .04 + vK.y * 3.));
    float dustT = exp(-u * u * mix(9., 3.2, s)) * exp(-s * 3.4) * (.55 + .9 * n.b) * ss(0., .02, v - v0 * .4);
    float ionT = exp(-u * u * 160.) * exp(-s * 1.9) * (.6 + .6 * n.a);
    float hx = u, hy = (v - v0) * vK.x;                       // in half widths of the head
    float r2 = hx * hx + hy * hy;
    float head = exp(-r2 * 5.) * 3. + exp(-r2 * 60.) * 14.;
    col = col * (dustT * 1.1 + head) + vec3(.35, .6, 1.) * ionT * .8;
    I = (1. - u * u) * ss(1., .9, v);
  } else {
    // pillar: brightest at its foot, with light running up it
    I = exp(-u * u * 7.) * pow(1. - v, 1.6) * (.65 + .35 * sin(v * 36. - uTime * 3.)) * ss(0., .01, v);
    I += exp(-u * u * 90.) * (1. - v) * 2.5;
  }
  fragColor = vec4(min(col * I * uSp.w, vec3(30.)), 0.);
}`;

export function createGlow(ctx, U, L) {
  const N = 4, buf = new THREE.InstancedInterleavedBuffer(new Float32Array(N * 12), 12); buf.setUsage(THREE.DynamicDrawUsage);
  const a = buf.array;
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); g.setIndex([0, 1, 2, 1, 3, 2]);
  g.setAttribute('iA', new THREE.InterleavedBufferAttribute(buf, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(buf, 4, 4)); g.setAttribute('iC', new THREE.InterleavedBufferAttribute(buf, 4, 8));
  g.instanceCount = N; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const mat = worldMaterial({ vert: VERT, frag: FRAG, uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 6;
  // comets: slow ellipses high above; [centre, two half axes, turns per second, phase, head half width, tail length, colour]
  const S = G.uSun.value;
  const comets = [
    { c: L.at(60, 300, -120), e1: L.at(260, 30, 60), e2: L.at(-40, 20, 200), w: 0.0045, ph: 0.6, hw: 2.6 * KM, len: 150 * KM, col: [0.9, 0.95, 1] },
    { c: L.at(-500, 520, 300), e1: L.at(300, -60, 500), e2: L.at(380, 120, -260), w: 0.0030, ph: 2.1, hw: 7 * KM, len: 420 * KM, col: [1, 0.9, 0.75] },
    { c: L.at(300, 800, -900), e1: L.at(-500, 100, 300), e2: L.at(200, -150, 500), w: 0.0022, ph: 4.4, hw: 10 * KM, len: 600 * KM, col: [0.8, 1, 0.95] },
  ];
  const p = new THREE.Vector3(), v = new THREE.Vector3(), d = new THREE.Vector3();
  function update(time, camera, beacon, cover) {
    for (let i = 0; i < 3; i++) {
      const c = comets[i], t = time * c.w + c.ph, o = i * 12, cs = Math.cos(t), sn = Math.sin(t);
      p.copy(c.c).addScaledVector(c.e1, cs).addScaledVector(c.e2, sn);
      v.set(0, 0, 0).addScaledVector(c.e1, -sn).addScaledVector(c.e2, cs).normalize();
      d.copy(S).multiplyScalar(-1).addScaledVector(v, -0.35).normalize();          // away from the sun, trailing a little
      const back = c.len * 0.035;
      a[o] = p.x - d.x * back; a[o + 1] = p.y - d.y * back; a[o + 2] = p.z - d.z * back; a[o + 3] = c.hw;
      a[o + 4] = p.x + d.x * c.len; a[o + 5] = p.y + d.y * c.len; a[o + 6] = p.z + d.z * c.len; a[o + 7] = c.hw * 5;
      a[o + 8] = c.col[0] * 1.5; a[o + 9] = c.col[1] * 1.5; a[o + 10] = c.col[2] * 1.5; a[o + 11] = 0.1 + 0.27 * i;
    }
    // home's pillar, standing on the ball under the camera where home is
    const o = 36, h = U.uHome.value, R = 0.5 / G.uCurve.value, dx = h.x - camera.position.x, dz = h.z - camera.position.z, d2 = dx * dx + dz * dz;
    const k = d2 < R * R * 0.9 ? beacon * cover : 0, drop = k ? R - Math.sqrt(R * R - d2) : 0, len = 110 * KM;
    const nx = dx / R, nz = dz / R, ny = (R - drop) / R;
    a[o] = h.x; a[o + 1] = -drop; a[o + 2] = h.z; a[o + 3] = 1.5 * KM;
    a[o + 4] = h.x + nx * len; a[o + 5] = -drop + ny * len; a[o + 6] = h.z + nz * len; a[o + 7] = 0.5 * KM;
    a[o + 8] = 0.5 * k; a[o + 9] = 1.0 * k; a[o + 10] = 0.42 * k; a[o + 11] = 1.5;
    buf.needsUpdate = true;
  }
  return { mesh, update, tris: N * 2 };
}
