import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { rr, rseed, vnoise, TAU, cos, sin, sqrt, pow } from '../../core/math.js';

const OUT = /* glsl */`layout(location = 0) out highp vec4 fragColor;`;

const V_CLOUD = /* glsl */`
${GLSL_COMMON}
in vec4 iA;      // cloud: x, z inside the wrapping square, base height, seed
in vec4 iB;      // puff: offset from the cloud's centre (xyz), radius
in vec4 iC;      // puff: offset / cloud size (xyz, the lump's normal), whiteness
uniform float uB; uniform float uFarC;
out vec2 vUv; out vec3 vWp; out vec3 vLump; out vec3 vR; out vec3 vU; flat out vec3 vS;
void main() {
  vec2 base = iA.xy + vec2(uTime * 5., uTime * 1.5);                 // the wind
  vec2 c = base + uB * floor((uCam.xz - base) / uB + .5);
  vec3 ctr = vec3(c.x, iA.z, c.y) + iB.xyz;
  float d = distance(ctr, uCam), R = iB.w;
  float far = uFarC * (.65 + .35 * uDet);
  // far: melt into the haze. near: thin out as the camera flies into the puff (never a hard pop)
  float fade = ss(far, far * .72, d) * (.25 + .75 * ss(R * .2, R * 1.1 + 30., d)) * ss(2., R * .25 + 6., d);
  if (fade <= .003) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 wp = ctr + (vR * position.x + vU * position.y * .82) * R;
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(wp), 1.);
  vUv = position.xy; vWp = wp; vLump = iC.xyz; vS = vec3(iA.w, fade, iC.w);
}`;
const F_CLOUD = /* glsl */`
${GLSL_COMMON}${OUT}
in vec2 vUv; in vec3 vWp; in vec3 vLump; in vec3 vR; in vec3 vU; flat in vec3 vS;
void main() {
  float r = length(vUv);
  if (r > 1.) discard;
  // a soft ball with a torn edge
  vec2 q = vUv * .37 + vS.x * vec2(13.7, 7.3);
  float n = texture(uDetailTex, q).a, n2 = texture(uDetailTex, q * 2.9 + .41).a;
  float body = ss(1., .28, r + (n - .5) * .75 + (n2 - .5) * .28);
  float a = body * vS.y * .9;
  if (a < .004) discard;
  // the puff's own roundness plus where it sits in the cloud
  vec3 V = normalize(uCam - vWp);
  vec3 nb = normalize(vR * vUv.x + vU * vUv.y + V * sqrt(max(1. - r * r, 0.)) * .9);
  vec3 N = normalize(nb * .55 + vLump * 1.25 + vec3(0., .15, 0.));
  float sun = sat(dot(N, uSun) * .62 + .46);
  sun = sun * sun * (.85 + .3 * n);
  float belly = ss(-.75, .35, vLump.y);                              // flat grey base, bright crown
  vec3 shade = mix(vec3(.36, .44, .62), vec3(.62, .72, .90), belly) * 1.25;
  vec3 lit = vec3(1., .965, .90) * 3.1;
  vec3 c = mix(shade, lit, sun * (.35 + .65 * belly)) * mix(.86, 1., vS.z);
  // light coming through the thin edge when the sun is behind the cloud
  float mu = max(dot(-V, uSun), 0.);
  c += vec3(1., .86, .62) * pow(mu, 9.) * (1. - body) * 3.5 + vec3(1., .9, .75) * pow(mu, 3.) * .25;
  c = applyMedium(c, vWp);
  fragColor = vec4(min(c, vec3(40.)) * a, a);
}`;

const V_WISP = /* glsl */`
${GLSL_COMMON}
in vec4 iS;      // where in the box (0..1)^3, random
uniform float uBox;
out vec2 vUv; out float vA;
void main() {
  float sp = length(uDuckVel);
  float show = ss(52., 150., sp) * (1. - uSpace);
  if (show <= .003 || uCam.y <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float box = uBox * (1. + sp * .004);
  vec3 dir = uDuckVel / max(sp, 1.);
  vec3 p = uCam + (fract(iS.xyz - uCam / box) - .5) * box;
  vec3 rel = p - uCam; float d = length(rel);
  float len = sp * (.035 + .05 * iS.w);
  vec3 side = normalize(cross(dir, rel));
  float wd = (.006 * d + .03) * (.6 + .8 * iS.w);
  vec3 wp = p + dir * position.y * len + side * position.x * wd;
  vA = show * ss(box * .5, box * .34, d) * ss(5., 18., d) * step(1., p.y) * (.5 + .5 * iS.w);
  vUv = position.xy;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.);
}`;
const F_WISP = /* glsl */`
${GLSL_COMMON}${OUT}
in vec2 vUv; in float vA;
void main() {
  float a = (1. - vUv.x * vUv.x) * (1. - vUv.y * vUv.y) * vA * .30;
  fragColor = vec4(vec3(2.4, 2.5, 2.6) * a, a);
}`;

export function createSky({ Q, scene }) {
  const group = new THREE.Group(); scene.add(group);
  const tier = Q ? Q.tier : 0;
  const NCLOUD = [400, 210, 100][tier], NPUFF = [10, 8, 6][tier], B = [20000, 14000, 10000][tier];
  const NWISP = [420, 260, 140][tier];
  const quad = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), qi = new Uint16Array([0, 1, 2, 0, 2, 3]);

  // ---- clouds
  rseed(41);
  const n = NCLOUD * NPUFF, iA = new Float32Array(n * 4), iB = new Float32Array(n * 4), iC = new Float32Array(n * 4);
  let k = 0, made = 0, tries = 0;
  while (made < NCLOUD && tries++ < NCLOUD * 30) {
    const x = rr(0, B), z = rr(0, B);
    // cloud fields with open lanes between them
    if (vnoise(x / 2600, z / 2600, 3.7) < 0.42 && tries < NCLOUD * 20) continue;
    const high = rr(0, 1) < 0.24, low = !high && rr(0, 1) < 0.2;
    const base = high ? rr(1500, 2350) : low ? rr(300, 480) : rr(560, 1150);
    const W = high ? rr(260, 620) : low ? rr(90, 200) : rr(170, 480);          // half width
    const Hc = W * (high ? 0.22 : rr(0.42, 0.72));                              // height of the heap
    const seed = rr(0, 1), ang = rr(0, TAU), stretch = rr(1, 1.9);
    for (let p = 0; p < NPUFF; p++) {
      const t = p / (NPUFF - 1 || 1);
      // big puffs low and wide, smaller ones heaped on top
      const rad = W * (p < 3 ? rr(0.5, 0.72) : rr(0.26, 0.5)) * (1 - 0.3 * t);
      const rho = W * sqrt(rr(0, 1)) * (p < 3 ? 0.75 : 0.55 * (1 - 0.5 * t)), th = rr(0, TAU);
      let ox = cos(th) * rho * stretch, oz = sin(th) * rho;
      const cx = ox * cos(ang) - oz * sin(ang), cz = ox * sin(ang) + oz * cos(ang);
      const oy = p < 3 ? rad * rr(0.3, 0.5) : Hc * pow(rr(0.25, 1), 0.8) * (0.5 + 0.5 * t) + rad * 0.3;
      iA[k * 4] = x; iA[k * 4 + 1] = z; iA[k * 4 + 2] = base; iA[k * 4 + 3] = seed + p * 0.137;
      iB[k * 4] = cx; iB[k * 4 + 1] = oy; iB[k * 4 + 2] = cz; iB[k * 4 + 3] = rad;
      iC[k * 4] = cx / (W * 1.4); iC[k * 4 + 1] = (oy - Hc * 0.42) / (Hc * 0.7 + 1); iC[k * 4 + 2] = cz / (W * 1.4); iC[k * 4 + 3] = rr(0, 1);
      k++;
    }
    made++;
  }
  const cg = new THREE.InstancedBufferGeometry();
  cg.setAttribute('position', new THREE.BufferAttribute(quad, 3)); cg.setIndex(new THREE.BufferAttribute(qi, 1));
  cg.setAttribute('iA', new THREE.InstancedBufferAttribute(iA, 4));
  cg.setAttribute('iB', new THREE.InstancedBufferAttribute(iB, 4));
  cg.setAttribute('iC', new THREE.InstancedBufferAttribute(iC, 4));
  cg.instanceCount = k; cg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const cloudMat = worldMaterial({
    vert: V_CLOUD, frag: F_CLOUD, uniforms: { uB: { value: B }, uFarC: { value: B * 0.48 } },
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const clouds = new THREE.Mesh(cg, cloudMat); clouds.frustumCulled = false; clouds.renderOrder = 20; group.add(clouds);

  // ---- the air at speed
  const iS = new Float32Array(NWISP * 4); for (let i = 0; i < NWISP * 4; i++) iS[i] = rr(0, 1);
  const wg = new THREE.InstancedBufferGeometry();
  wg.setAttribute('position', new THREE.BufferAttribute(quad, 3)); wg.setIndex(new THREE.BufferAttribute(qi, 1));
  wg.setAttribute('iS', new THREE.InstancedBufferAttribute(iS, 4));
  wg.instanceCount = NWISP; wg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const wispMat = worldMaterial({
    vert: V_WISP, frag: F_WISP, uniforms: { uBox: { value: 150 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const wisps = new THREE.Mesh(wg, wispMat); wisps.frustumCulled = false; wisps.renderOrder = 21; group.add(wisps);

  function update(dt, camera, P, env) {
    group.visible = !env.under && env.space < 0.999;
    if (!group.visible) return;
    // the puffs are out of sight above about 14 km (they fade with distance); the streaks belong to fast flight
    clouds.visible = env.alt < B * 0.7;
    wisps.visible = P.speed > 50 && env.space < 0.98;
  }
  return { group, update, stats: () => ({ clouds: made, puffs: k, wisps: NWISP, tris: (k + NWISP) * 2, calls: 2 }) };
}
