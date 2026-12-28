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
uniform vec4 uBody;     // centre as seen from the camera, radius
uniform mat3 uAxes;     // the hull's half extents along three axes
out vec3 vRay;
void main() {
  vRay = uBody.xyz + uAxes * position;
  float d = length(uBody.xyz), k = squeeze(d) / d;
  vec4 c = projectionMatrix * vec4(mat3(viewMatrix) * (vRay * k), 1.);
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
uniform float uAlt;     // the camera's height above the ball, metres
uniform vec4 uTint;     // rgb = the ground's colour, w = kind (0 grey with dark seas, 1 rust with frost at the poles)
void main() {
  vec3 rd = normalize(vRay), oc = -uBody.xyz;
  float b = dot(oc, rd), r = uBody.w;
  vec3 perp = oc - b * rd; float dp = length(perp);
  float cov = sat(.5 + (r - dp) / max(fwidth(dp), 1e-3));
  if (cov <= 0. || b > 0.) discard;
  // where the ray meets the ball. uAlt is the camera's height above it, worked out in double precision: with
  // it the distance stays exact when the camera stands 2 m above a ball 16 km across
  float c0 = uAlt * (2. * r + uAlt);
  float t = c0 / max(-b + sqrt(max(b * b - c0, 0.)), 1e-6);
  vec3 ng = normalize(oc + rd * t);
  // the ground's pattern is fixed to the body, in the universe's axes, however the game's frame is turned
  vec4 fq = vec4(-uFQ.xyz, uFQ.w);
  vec3 n = qrot(fq, ng);
  vec3 w = triW(n);
  float sea = ss(.50, .64, tri(uMap, n * .33 + .17, w).r);
  vec4 cr = craters(n * 3.1 + 7.3) + craters(n * 8.9 + 2.1) * vec4(vec3(.8), .7);
  vec4 dt = tri(uDetailTex, n * 5., w);
  vec3 g = cr.xyz * (1. - .5 * sea) + triBump(n * 5., w) * .5 + triBump(n * 21., w) * .35;
  float fine = 1.;
  // from close: smaller craters, then the grain of the ground itself. The grain is read in metres from a point
  // near the camera (uFine), not from the ball's centre, so it stays sharp under the duck's feet.
  float k1 = 1. - ss(.25, 1.6, t / r);
  if (k1 > 0.) {
    vec4 c2 = craters(n * 31. + 4.7) * vec4(vec3(.7), .6) + craters(n * 113. + 1.9) * vec4(vec3(.5), .45);
    g += c2.xyz * k1; cr.w += c2.w * k1;
    float k2 = 1. - ss(500., 2600., t);
    if (k2 > 0.) {
      vec3 pu = uFine + qrot(fq, rd * t);
      vec4 d1 = tri(uDetailTex, pu * (1. / 64.), w), d2 = tri(uDetailTex, pu * (1. / 8.), w);
      float k3 = 1. - ss(40., 260., t);
      g += (triBump(pu * (1. / 64.), w) * .55 + triBump(pu * (1. / 8.), w) * .5 * k3) * k2;
      fine = mix(1., (.72 + .56 * d1.b) * mix(1., .78 + .44 * d2.b, k3), k2);
    }
  }
  vec3 N = qrot(uFQ, normalize(n - (g - n * dot(g, n)) * .85));
  vec3 alb = uTint.rgb * (.62 + .55 * dt.b) * (1. + cr.w) * fine;
  if (uTint.w < .5) alb = mix(alb, alb * vec3(.42, .44, .50), sea * .85);
  else alb = mix(alb * mix(vec3(1.), vec3(.55, .42, .40), sea), vec3(.82, .86, .92), ss(.72, .86, n.y + (dt.a - .5) * .25));
  // the sun is cut off by the ground's own horizon: no light creeps past the edge of the day side
  float sh = ss(-.04, .10, dot(ng, uSun));
  // the duck's shadow on the ground (a soft round one: the duck is small, the sun is far)
  vec3 dk = uDuck.xyz - uCam - rd * t; float da = dot(dk, uSun);
  if (da > 0. && da < 400. * uDuck.w) { float dd = length(dk - uSun * da), rs = uDuck.w * (.75 + .04 * da / uDuck.w); sh *= 1. - .62 * ss(rs, rs * .35, dd) / (1. + .02 * da / uDuck.w); }
  vec3 c = alb * spaceLight(N, sh);
  gl_FragDepth = depthAt(rd * squeeze(t));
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
  vec3 rd = normalize(vRay), oc = -uBody.xyz;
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
    vec3 e1 = normalize(cross(uPole, qrot(uFQ, vec3(.3, .2, .93)))), e2 = cross(uPole, e1);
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
  gl_FragDepth = (ringFirst && rg.a <= .35 && cov <= 0.) ? 1. : depthAt(rd * squeeze(tt));
  fragColor = vec4(min(throughAir(o.rgb / max(o.a, 1e-4), rd), vec3(40.)), 1.) * o.a;
}`;

// ---------------------------------------------------------------- the big moon's ring, from afar
// The ring is a slab of dust and far rocks about 2 km thick: each pixel walks its ray through the slab and adds
// up what it meets, so the ring is a band of fine ringlets from afar, a bright thread seen edge-on, and a haze
// with depth from inside. The big moon in the way is cut out by hand (this pass does not test depth).
const F_SLAB = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${RING_GLSL}${OUT}
in vec3 vRay;
uniform vec3 uRingU, uRingV, uRingN;
uniform vec2 uTurn;     // the ring turns: cos, sin of its angle
const float T = 1.0;    // half thickness, km
const mat2 M1 = mat2(.8, .6, -.6, .8), M2 = mat2(.28, .96, -.96, .28);
void main() {
  vec3 rd = normalize(vRay), oc = -uMoon.xyz * .001;              // km from the moon's centre
  vec3 o = vec3(dot(oc, uRingU), dot(oc, uRingV), dot(oc, uRingN)), dd = vec3(dot(rd, uRingU), dot(rd, uRingV), dot(rd, uRingN));
  float iz = 1. / (abs(dd.z) > 1e-5 ? dd.z : 1e-5);
  float ta = (-T - o.z) * iz, tb = (T - o.z) * iz;
  float t0 = max(min(ta, tb), 0.), t1 = max(ta, tb);
  // inside the ring's outer edge
  float A = max(dot(dd.xy, dd.xy), 1e-9), Bq = dot(o.xy, dd.xy), h = Bq * Bq - A * (dot(o.xy, o.xy) - uRing.y * uRing.y);
  if (h <= 0.) discard;
  float sq = sqrt(h); t0 = max(t0, (-Bq - sq) / A); t1 = min(t1, (-Bq + sq) / A);
  // the moon in the way
  float bm = dot(oc, rd), rm = uMoon.w * .001; vec3 pm = oc - bm * rd; float hm = rm * rm - dot(pm, pm);
  if (hm > 0. && bm < 0.) t1 = min(t1, -bm - sqrt(hm));
  if (t1 <= t0) discard;
  float dt = (t1 - t0) / 6., j = ign(gl_FragCoord.xy), od = 0., tc = 0.;
  for (int i = 0; i < 6; i++) {
    float t = t0 + (float(i) + j) * dt; vec3 p = o + dd * t; float w = p.z / T;
    // near the camera the real rocks stand for the ring; only fine dust is left there
    float dn = ringDensity(length(p.xy)) * exp(-w * w * 3.5) * (.22 + .78 * ss(2., 12., t));
    od += dn * dt; tc += dn * dt * t;
  }
  if (od < 1e-4) discard;
  tc /= od;
  vec3 p = o + dd * tc; float r = length(p.xy);
  vec2 g = vec2(p.x * uTurn.x + p.y * uTurn.y, -p.x * uTurn.y + p.y * uTurn.x);      // in the ring's turning frame
  // fine ringlets, and grain along them
  vec4 rl = texture(uMap, vec2(r * .43, .37)), g1 = texture(uMap, M1 * g * .053), g2 = texture(uMap, M2 * g * .29 + .3);
  float grain = (.35 + 1.1 * rl.a) * (.55 + .9 * g1.b * g2.a);
  float a = 1. - exp(-od * grain * .85);
  vec3 wp = uMoon.xyz + (uRingU * p.x + uRingV * p.y + uRingN * p.z) * 1000.;
  vec3 E = SUNC * 2.4 * moonShade(wp);
  vec3 alb = mix(vec3(.46, .40, .34), vec3(.70, .76, .86), ss(.35, .7, rl.g)) * (.6 + .5 * g2.b);
  vec3 c = alb * (E * (.14 + .34 * abs(dot(uRingN, uSun)) + .5 * pow(max(dot(rd, uSun), 0.), 8.)) + SHINE * .22 + vec3(.012));
  // far rocks catch the sun: fine sparks that the distance blurs away
  vec4 s1 = texture(uMap, M2 * g * 1.7 + .11), s2 = texture(uMap, M1 * g * 4.3);
  c += E * pow(s1.a * s2.b * 2.2, 7.) * 1.2 * ss(4., 16., tc);
  fragColor = vec4(min(throughAir(c, rd), vec3(40.)), 1.) * a;
}`;

export function createBodies({ Q }, U, L) {
  const over = { depthTest: true, depthWrite: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation };
  const hull = new THREE.IcosahedronGeometry(1, 0); hull.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const box = new THREE.BoxGeometry(2, 2, 2); box.boundingSphere = hull.boundingSphere;
  const meshes = [], items = [];
  const add = (geo, mat, order) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; meshes.push(m); return m; };
  // each body keeps its centre in the universe; uBody is that centre as seen from the camera, set every frame
  const seen = (c, r, alt) => { const u = { value: new THREE.Vector4(0, 0, 0, r) }; items.push({ c, u, alt, r }); return u; };
  const moon = (B, tint, kind, order) => { const uAlt = { value: 1e6 }; return add(hull, worldMaterial({ vert: VERT, frag: F_MOON, side: THREE.BackSide, ...over, uniforms: { ...U,
    uBody: seen(B.c, B.r, uAlt), uAlt, uAxes: { value: new THREE.Matrix3().multiplyScalar(B.r * 1.27) }, uTint: { value: new THREE.Vector4(tint[0], tint[1], tint[2], kind) } } }), order); };
  // the giant's hull: a box around its rings, flat along its axis (its axes are set in update: they turn with the frame)
  const Gt = L.giant, gAxes = new THREE.Matrix3(), gPole = new THREE.Vector3();
  add(box, worldMaterial({ vert: VERT, frag: F_GIANT, side: THREE.BackSide, ...over, uniforms: { ...U,
    uBody: seen(Gt.c, Gt.r), uAxes: { value: gAxes }, uPole: { value: gPole }, uRings: { value: new THREE.Vector2(Gt.r0, Gt.r1) } } }), -22);
  moon(L.moon2, [0.52, 0.27, 0.17], 1, -21);
  moon(L.moon, [0.47, 0.45, 0.43], 0, -20);
  // the ring sheet
  const R = L.ring, M = L.moon, rU = new THREE.Vector3(), rV = new THREE.Vector3(), rN = new THREE.Vector3(), slabAxes = new THREE.Matrix3();
  const ringU = { uRingU: { value: rU }, uRingV: { value: rV }, uRingN: { value: rN }, uRing: { value: new THREE.Vector4(R.r0 / KM, R.r1 / KM, R.lane / KM, R.laneW / KM) }, uTurn: { value: new THREE.Vector2(1, 0) } };
  add(box, worldMaterial({ vert: VERT, frag: F_SLAB, side: THREE.BackSide, ...over, depthTest: false, depthWrite: false, uniforms: { ...U, ...ringU,
    uBody: seen(M.c, M.r), uAxes: { value: slabAxes } } }), -19);

  const v = new THREE.Vector3(), ax = new THREE.Vector3(), az = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
  const cols = (m, a, ea, b, eb, c, ec) => m.set(a.x * ea, b.x * eb, c.x * ec, a.y * ea, b.y * eb, c.y * ec, a.z * ea, b.z * eb, c.z * ec);
  let rev = -1;
  // F: the frame (common.js), camU: the camera in the universe
  function update(F, camU) {
    for (const it of items) {
      v.copy(it.c).sub(camU); if (it.alt) it.alt.value = Math.max(v.length() - it.r, 0.01);
      F.dirToGame(v); it.u.value.set(v.x, v.y, v.z, it.r);
    }
    if (rev === F.rev) return;
    rev = F.rev;
    F.dirToGame(gPole.copy(Gt.n));
    ax.crossVectors(Gt.n, Z).normalize(); az.crossVectors(ax, Gt.n); F.dirToGame(ax); F.dirToGame(az);
    const e = Gt.r * Gt.r1 * 1.02; cols(gAxes, ax, e, gPole, Gt.r * 1.02, az, e);
    F.dirToGame(rU.copy(R.u)); F.dirToGame(rV.copy(R.v)); F.dirToGame(rN.copy(R.n));
    // (columns v, n, u: a right-handed set, or the hull's faces would turn inside out and vanish from inside)
    cols(slabAxes, rV, R.r1 * 1.01, rN, 1.05 * KM, rU, R.r1 * 1.01);
  }
  return { meshes, ringU, update, calls: 4, tris: 20 + 20 + 12 + 12 };
}
