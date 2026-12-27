import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL, DEPTH_GLSL, KM } from './common.js';

const sstep = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
// How thick the ring of rocks is at r km from the moon's centre (0..1). The same formula places the rocks
// (rocks.js) and paints the sheet (RING_GLSL): keep the two in step.
export function ringDensity(r, G) {
  let d = sstep(G.r0, G.r0 + 3, r) * sstep(G.r1, G.r1 - 7, r);
  d *= 1 - sstep(G.laneW, G.laneW * 0.45, Math.abs(r - G.lane));
  d *= 1 - 0.85 * sstep(1.3, 0.5, Math.abs(r - 33.5));
  d *= 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(r * 0.9 + 2.2 * Math.sin(r * 0.31)));
  return d;
}
const RING_GLSL = /* glsl */`
uniform vec4 uRing;   // inner radius, outer radius, the clear lane's radius, its half width (km)
float ringDensity(float r) {
  float d = ss(uRing.x, uRing.x + 3., r) * ss(uRing.y, uRing.y - 7., r);
  d *= 1. - ss(uRing.w, uRing.w * .45, abs(r - uRing.z));
  d *= 1. - .85 * ss(1.3, .5, abs(r - 33.5));
  d *= .45 + .55 * (.5 + .5 * sin(r * .9 + 2.2 * sin(r * .31)));
  return d;
}`;

const VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
uniform vec4 uBody;     // centre, radius
uniform mat3 uAxes;     // the hull's half extents along three axes
out vec3 vRay;
void main() {
  vec3 wp = uBody.xyz + uAxes * position;
  float d = distance(uBody.xyz, uCam), k = squeeze(d) / d;
  vRay = wp - uCam;
  vec4 c = projectionMatrix * viewMatrix * vec4(uCam + vRay * k, 1.);
  c.z = min(c.z, c.w * .999999);   // the pixels write their own depth: the hull must only not be clipped
  gl_Position = c;
}`;

const SURFACE = /* glsl */`
vec3 hh3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
// craters in the 8 cells around p: a bowl, a raised lip, bright dust thrown out of the young ones.
// xyz = the slope they give the ground, w = how they change its brightness
vec4 craters(vec3 p) {
  vec3 ip = floor(p - .5); vec4 o = vec4(0.);
  for (int k = 0; k < 8; k++) {
    vec3 c = ip + vec3(float(k & 1), float((k >> 1) & 1), float(k >> 2));
    vec3 h = hh3(c);
    vec3 d = p - (c + .2 + .6 * h);
    float rc = .13 + .36 * h.z * h.z, x = length(d) / rc;
    if (x < 2.2) {
      float e = exp(-(x - 1.) * (x - 1.) * 26.);
      float sl = (x < 1. ? .55 * x : 0.) - 5. * (x - 1.) * e;
      o.xyz += d / max(x * rc, 1e-4) * sl;
      o.w += (x < 1. ? -.16 * (1. - x * x) : 0.) + .10 * e + step(.72, h.y) * .22 * ss(2.2, 1., x) * step(1., x);
    }
  }
  return o;
}
vec3 triW(vec3 n) { vec3 w = abs(n); w *= w; w *= w; return w / (w.x + w.y + w.z); }
vec4 tri(sampler2D s, vec3 p, vec3 w) { return texture(s, p.zy) * w.x + texture(s, p.xz) * w.y + texture(s, p.xy) * w.z; }
// the rock detail texture's slopes, turned into a tilt of the normal
vec3 triBump(vec3 p, vec3 w) {
  vec2 a = texture(uDetailTex, p.zy).rg * 2. - 1., b = texture(uDetailTex, p.xz).rg * 2. - 1., c = texture(uDetailTex, p.xy).rg * 2. - 1.;
  return vec3(0., a.y, a.x) * w.x + vec3(b.x, 0., b.y) * w.y + vec3(c.x, c.y, 0.) * w.z;
}`;

// ---------------------------------------------------------------- a moon
const F_MOON = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${DEPTH_GLSL}${OUT}${SURFACE}
in vec3 vRay;
uniform vec4 uBody;
uniform vec4 uTint;     // rgb = the ground's colour, w = kind (0 grey with dark seas, 1 rust with frost at the poles)
void main() {
  vec3 rd = normalize(vRay), oc = uCam - uBody.xyz;
  float b = dot(oc, rd), r = uBody.w;
  vec3 perp = oc - b * rd; float dp = length(perp);
  float cov = sat(.5 + (r - dp) / max(fwidth(dp), 1e-3));
  if (cov <= 0. || b > 0.) discard;
  float t = max(-b - sqrt(max(r * r - dp * dp, 0.)), 0.);
  vec3 n = normalize(oc + rd * t), p = uCam + rd * t;
  vec3 w = triW(n);
  float sea = ss(.50, .64, tri(uMap, n * .33 + .17, w).r);
  vec4 cr = craters(n * 3.1 + 7.3) + craters(n * 8.9 + 2.1) * vec4(vec3(.8), .7);
  vec4 dt = tri(uDetailTex, n * 5., w);
  vec3 g = cr.xyz * (1. - .5 * sea) + triBump(n * 5., w) * .5 + triBump(n * 21., w) * .35;
  vec3 N = normalize(n - (g - n * dot(g, n)) * .85);
  vec3 alb = uTint.rgb * (.62 + .55 * dt.b) * (1. + cr.w);
  if (uTint.w < .5) alb = mix(alb, alb * vec3(.42, .44, .50), sea * .85);
  else alb = mix(alb * mix(vec3(1.), vec3(.55, .42, .40), sea), vec3(.82, .86, .92), ss(.72, .86, abs(n.y) + (dt.a - .5) * .25));
  // the sun is cut off by the ground's own horizon: no light creeps past the edge of the day side
  vec3 c = alb * spaceLight(p, N, ss(-.04, .10, dot(n, uSun)));
  float dc = length(oc);
  gl_FragDepth = depthAt(uCam + rd * (t * squeeze(dc) / dc));
  fragColor = vec4(min(throughAir(c, rd), vec3(40.)), 1.) * cov;
}`;

// ---------------------------------------------------------------- the ringed giant
const F_GIANT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${DEPTH_GLSL}${OUT}
in vec3 vRay;
uniform vec4 uBody;
uniform vec3 uPole;     // the giant's axis = the normal of its rings
uniform vec2 uRings;    // inner and outer radius of the rings, in radii of the giant
// how much the rings stop light at r radii from the centre, and their colour
vec4 rings(float r) {
  float a = ss(uRings.x, uRings.x + .06, r) * ss(uRings.y, uRings.y - .05, r);
  vec4 n = textureLod(uMap, vec2(r * 1.9, .37), 0.), n2 = textureLod(uMap, vec2(r * 7.3, .71), 0.);
  a *= (.28 + .72 * ss(.3, .7, n.g)) * (.55 + .45 * n2.r);
  a *= 1. - .92 * ss(.045, .02, abs(r - mix(uRings.x, uRings.y, .62)));   // the dark gap
  return vec4(mix(vec3(.78, .64, .46), vec3(.95, .90, .80), n.a) * (.7 + .5 * n2.g), a * .9);
}
void main() {
  vec3 rd = normalize(vRay), oc = uCam - uBody.xyz;
  float b = dot(oc, rd), r = uBody.w, dc = length(oc);
  vec3 perp = oc - b * rd; float dp = length(perp);
  float cov = b > 0. ? 0. : sat(.5 + (r - dp) / max(fwidth(dp), 1e-3));
  float ts = -b - sqrt(max(r * r - dp * dp, 0.));
  // the ring plane
  float dn = dot(rd, uPole), tr = -dot(oc, uPole) / (abs(dn) > 1e-5 ? dn : 1e-5);
  vec3 q = oc + rd * tr; float rr = length(q) / r;
  vec4 rg = tr > 0. ? rings(rr) : vec4(0.);
  if (cov <= 0. && rg.a < .004) discard;
  vec3 E = SUNC * 2.4;
  // the rings: lit from both sides (thin dust), dark where the giant's shadow falls
  float qa = dot(q, uSun); float qd = sqrt(max(dot(q, q) - qa * qa, 0.));
  float rsh = qa > 0. ? 1. : ss(r * .96, r * 1.04, qd);
  vec3 rc = rg.rgb * E * (.20 + .34 * abs(dot(uPole, uSun)) + .25 * pow(max(dot(rd, uSun), 0.), 6.)) * rsh;
  // the giant: bands along its latitudes, a red storm, the rings' shadow
  vec3 c = vec3(0.);
  if (cov > 0.) {
    vec3 n = normalize(oc + rd * max(ts, 0.));
    float lat = dot(n, uPole);
    vec3 e1 = normalize(cross(uPole, vec3(.3, .2, .93))), e2 = cross(uPole, e1);
    float lon = atan(dot(n, e2), dot(n, e1)) / TAU + uTime * .0006;
    float lod = clamp(log2(dc / r) - .5, 0., 4.);
    vec4 tb = textureLod(uMap, vec2(lon * 3., lat * 1.4), lod + 1.);
    float y = lat * 4.2 + (tb.r - .5) * .55 + (tb.b - .5) * .25 * (1. - abs(lat));
    vec4 bn = textureLod(uMap, vec2(.13 + lon * .02, y * .21), 0.);
    vec3 alb = mix(vec3(.74, .56, .36), vec3(.93, .86, .72), ss(.35, .65, bn.g));
    alb = mix(alb, vec3(.55, .30, .20), ss(.62, .80, bn.r) * .7);
    alb = mix(alb, vec3(.86, .88, .90), ss(.70, .95, abs(lat)) * .5);
    alb *= .85 + .3 * textureLod(uMap, vec2(lon * 9., y * .9), lod).a;
    vec2 sd = vec2((fract(lon - .37) - .5) * 5., (lat + .32) * 9.);
    alb = mix(alb, vec3(.70, .22, .12), ss(1., .55, length(sd)) * .85);
    float ndl = dot(n, uSun), nv = max(dot(n, -rd), 0.);
    // the rings' shadow: follow the sun's ray from here to the ring plane
    float sdn = dot(uSun, uPole); vec3 pn = n * r;
    float tq = -dot(pn, uPole) / (abs(sdn) > 1e-4 ? sdn : 1e-4);
    float shr = tq > 0. ? rings(length(pn + uSun * tq) / r).a : 0.;
    c = alb * (E * ss(-.10, .55, ndl) * max(ndl + .12, 0.) * .9 * (1. - .8 * shr) + vec3(.02, .025, .04));
    c += vec3(1., .82, .6) * pow(1. - nv, 3.) * ss(-.1, .4, ndl) * .9;      // its own air, glowing at the edge
  }
  // nearest first
  bool ringFirst = tr > 0. && (cov <= 0. || tr < ts);
  vec4 o = ringFirst ? vec4(rc * rg.a, rg.a) + (1. - rg.a) * vec4(c, 1.) * cov
                     : vec4(c, 1.) * cov + (1. - cov) * vec4(rc * rg.a, rg.a) * step(0., tr);
  float tt = ringFirst && rg.a > .35 ? tr : (cov > 0. ? max(ts, 0.) : tr);
  gl_FragDepth = (ringFirst && rg.a <= .35 && cov <= 0.) ? 1. : depthAt(uCam + rd * (tt * squeeze(dc) / dc));
  fragColor = vec4(min(throughAir(o.rgb / max(o.a, 1e-4), rd), vec3(40.)), 1.) * o.a;
}`;

// ---------------------------------------------------------------- the big moon's ring, from afar
const V_SHEET = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
uniform vec3 uRingU, uRingV;
uniform vec4 uRing;
uniform vec2 uTurn;     // the ring turns: cos, sin of its angle
out vec2 vRing; out vec3 vWp;
void main() {
  vec2 r = position.xy * uRing.y;                               // km in the ring's plane, in its turning frame
  vec2 f = vec2(r.x * uTurn.x - r.y * uTurn.y, r.x * uTurn.y + r.y * uTurn.x);
  vec3 wp = uMoon.xyz + (uRingU * f.x + uRingV * f.y) * 1000.;
  float d = distance(uMoon.xyz, uCam), k = squeeze(d) / d;
  vRing = r; vWp = wp;
  vec4 c = projectionMatrix * viewMatrix * vec4(uCam + (wp - uCam) * k, 1.);
  c.z = min(c.z, c.w * .999999);
  gl_Position = c;
}`;
const F_SHEET = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${RING_GLSL}${OUT}
in vec2 vRing; in vec3 vWp;
uniform vec3 uRingN;
void main() {
  float r = length(vRing), D = ringDensity(r);
  if (D < .004) discard;
  vec3 v = vWp - uCam; float d = length(v); vec3 rd = v / d;
  // far away the rocks are grains that glitter; close by the real rocks take over and only fine dust is left
  float far = ss(3000., 16000., d);
  vec4 g1 = texture(uMap, vRing * .23), g2 = texture(uMap, vRing * 1.9 + .3);
  float grain = g1.a * .5 + g2.b * .5;
  float a = D * mix(.10, .25 + .75 * grain, far);
  a = 1. - exp(-a * 1.5 / max(abs(dot(rd, uRingN)), .10));
  vec3 E = SUNC * 2.4 * moonShade(vWp);
  vec3 alb = mix(vec3(.50, .44, .38), vec3(.78, .80, .86), ss(.35, .75, g1.g)) * (.6 + .6 * g2.a);
  vec3 c = alb * (E * (.16 + .40 * abs(dot(uRingN, uSun))) + SHINE * .45 + vec3(.02));
  c += E * pow(g2.r, 9.) * 14. * far * D;                                    // glints
  fragColor = vec4(min(throughAir(c, rd), vec3(40.)), 1.) * a * ss(.004, .03, D);
}`;

export function createBodies({ Q }, U, L) {
  const over = { depthTest: true, depthWrite: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation };
  const hull = new THREE.IcosahedronGeometry(1, 0); hull.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const box = new THREE.BoxGeometry(2, 2, 2); box.boundingSphere = hull.boundingSphere;
  const meshes = [];
  const add = (geo, mat, order) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; meshes.push(m); return m; };
  const moon = (B, tint, kind, order) => add(hull, worldMaterial({ vert: VERT, frag: F_MOON, side: THREE.BackSide, ...over, uniforms: { ...U,
    uBody: { value: new THREE.Vector4(B.c.x, B.c.y, B.c.z, B.r) }, uAxes: { value: new THREE.Matrix3().multiplyScalar(B.r * 1.27) }, uTint: { value: new THREE.Vector4(tint[0], tint[1], tint[2], kind) } } }), order);
  // the giant's hull: a box around its rings, flat along its axis
  const Gt = L.giant, ax = new THREE.Vector3().crossVectors(Gt.n, new THREE.Vector3(0, 0, 1)).normalize(), az = new THREE.Vector3().crossVectors(ax, Gt.n);
  const e = Gt.r * Gt.r1 * 1.02, axes = new THREE.Matrix3().set(ax.x * e, Gt.n.x * Gt.r * 1.02, az.x * e, ax.y * e, Gt.n.y * Gt.r * 1.02, az.y * e, ax.z * e, Gt.n.z * Gt.r * 1.02, az.z * e);
  add(box, worldMaterial({ vert: VERT, frag: F_GIANT, side: THREE.BackSide, ...over, uniforms: { ...U,
    uBody: { value: new THREE.Vector4(Gt.c.x, Gt.c.y, Gt.c.z, Gt.r) }, uAxes: { value: axes }, uPole: { value: Gt.n }, uRings: { value: new THREE.Vector2(Gt.r0, Gt.r1) } } }), -22);
  moon(L.moon2, [0.52, 0.27, 0.17], 1, -21);
  moon(L.moon, [0.47, 0.45, 0.43], 0, -20);
  // the ring sheet
  const R = L.ring, quad = new THREE.PlaneGeometry(2, 2); quad.boundingSphere = hull.boundingSphere;
  const ringU = { uRingU: { value: R.u }, uRingV: { value: R.v }, uRingN: { value: R.n }, uRing: { value: new THREE.Vector4(R.r0 / KM, R.r1 / KM, R.lane / KM, R.laneW / KM) }, uTurn: { value: new THREE.Vector2(1, 0) } };
  add(quad, worldMaterial({ vert: V_SHEET, frag: F_SHEET, side: THREE.DoubleSide, ...over, depthWrite: false, uniforms: { ...U, ...ringU } }), -19);
  return { meshes, ringU, calls: 4, tris: 20 + 20 + 12 + 2 };
}
