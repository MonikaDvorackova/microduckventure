import * as THREE from 'three';
import { G, GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL, DEPTH_GLSL, KM, EARTH_W } from './common.js';
import { BODY_VERT } from './bodies.js';

const sstep = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };

const F_HOLE = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${DEPTH_GLSL}${OUT}
in vec3 vRay;
uniform vec4 uBody;     // the hole's centre from the camera; the radius of its shadow
uniform vec3 uPole;     // the axis of its disc
uniform vec4 uDisc;     // the disc's inner and outer radius (in radii of the shadow)
// the disc of fire at q (a place counted from the hole's centre), seen along rd: colour, how much it hides
vec4 disc(vec3 q, vec3 rd) {
  float r = length(q) / uBody.w;
  float a = ss(uDisc.x, uDisc.x * 1.15, r) * ss(uDisc.y, uDisc.y * .6, r);
  if (a <= 0.) return vec4(0.);
  vec3 e1 = normalize(cross(uPole, qrot(uFQ, vec3(.31, .2, .93)))), e2 = cross(uPole, e1);
  float ang = atan(dot(q, e2), dot(q, e1)) / TAU;
  // the inner parts go round faster: two copies of the pattern, each wound up for a while then let go in turn
  float ph = uTime * .045, f1 = fract(ph), f2 = fract(ph + .5), w1 = 1. - abs(1. - 2. * f1);
  float wind = 5. / pow(r, 1.5), turn = uTime * .012;
  vec4 n = textureLod(uMap, vec2(ang * 3. + (f1 - .5) * wind + turn, r * 1.1), 0.) * w1
         + textureLod(uMap, vec2(ang * 3. + (f2 - .5) * wind + turn + .37, r * 1.1 + .21), 0.) * (1. - w1);
  float fine = textureLod(uMap, vec2(ang * 9. + turn * 3., r * 3.7), 0.).a;
  float T = pow(uDisc.x / r, 1.5);                              // hot inside, cooler outside
  vec3 hue = mix(vec3(1., .20, .025), vec3(1., .62, .24), sat(T * 1.6));
  hue = mix(hue, vec3(1., .95, .86), ss(.6, 1.05, T));
  float dop = 1. + .6 * dot(normalize(cross(uPole, q)), -rd);   // the side that turns towards the eye is brighter
  float lum = (.06 + 2.3 * n.g * n.a * n.g + .8 * fine * n.g * n.g) * (.16 + 2.6 * T * T) * dop * dop * dop;
  return vec4(hue * lum, a * sat(.3 + 1.3 * n.g + .8 * T));
}
void main() {
  vec3 rd = normalize(vRay), oc = -uBody.xyz;
  float Rs = uBody.w, dc = length(oc), b = dot(oc, rd);
  vec3 perp = oc - b * rd; float dp = length(perp), x = dp / Rs;
  bool toward = b < 0.;
  // from inside the shadow there is only the dark, all round and far away (the duck and the veil show against it)
  if (dc < Rs) { gl_FragDepth = .9999999; fragColor = vec4(0., 0., 0., 1.); return; }
  vec4 o = vec4(0.); float tt = 1e30;
  // the straight part of the ray, as far as its nearest point to the hole: the disc on this side of it
  float dn = dot(rd, uPole), t1 = -dot(oc, uPole) / (abs(dn) > 1e-5 ? dn : 1e-5);
  if (t1 > 0. && (!toward || t1 < -b)) { vec4 d1 = disc(oc + rd * t1, rd); o = vec4(d1.rgb * d1.a, d1.a); tt = t1; }
  if (toward) {
    float sh = sat(.5 + (Rs - dp) / max(fwidth(dp), 1e-3));
    if (x > 1.) {
      // light that grazes the hole is bent round it: the far side of the disc shows above and below the shadow
      float al = min(1.2 / (x * x), 2.4);
      vec3 r2 = rd * cos(al) - perp / dp * sin(al);
      float d2 = dot(r2, uPole), t2 = -dot(perp, uPole) / (abs(d2) > 1e-5 ? d2 : 1e-5);
      if (t2 > 0.) { vec4 dd = disc(perp + r2 * t2, r2); o += (1. - o.a) * vec4(dd.rgb * dd.a, dd.a); }
      // the thin ring of light at the shadow's edge, and starlight smeared into arcs round it
      float ring = exp(-(x - 1.035) * (x - 1.035) / .0009);
      o += (1. - o.a) * vec4(vec3(1., .9, .74) * 2.6, 1.) * ring * .9;
      vec3 ea = normalize(cross(oc, uPole) + vec3(1e-6)), eb = normalize(cross(oc, ea));
      float arc = pow(textureLod(uMap, vec2(atan(dot(perp, eb), dot(perp, ea)) / TAU * 6., x * 1.4), 0.).a, 9.) * ss(1.04, 1.14, x) * ss(2.3, 1.2, x);
      o += (1. - o.a) * vec4(vec3(.7, .82, 1.) * 1.3, 1.) * arc * .5;
    }
    o += (1. - o.a) * vec4(0., 0., 0., 1.) * sh;
    if (sh > .5) tt = min(tt, max(-b - sqrt(max(Rs * Rs - dp * dp, 0.)), 0.));
  }
  if (o.a < .003) discard;
  gl_FragDepth = o.a > .5 && tt < 1e29 ? depthAt(rd * squeeze(tt)) : .9999999;
  fragColor = vec4(min(throughAir(o.rgb / max(o.a, 1e-4), rd), vec3(40.)), 1.) * o.a;
}`;

// The veil: one triangle over the whole picture, drawn after space and before the duck. It is the dark that
// closes as the duck falls in, the tunnel of light, and the white the tunnel ends in.
const V_VEIL = /* glsl */`
${GLSL_COMMON}
out vec3 vDir;
void main() {
  vec2 p = vec2(float(gl_VertexID == 1) * 4. - 1., float(gl_VertexID == 2) * 4. - 1.);
  vDir = vec3(p.x / projectionMatrix[0][0], p.y / projectionMatrix[1][1], -1.);
  gl_Position = vec4(p, .99999, 1.);   // far away: the duck and anything solid show in front of it
}`;
const F_VEIL = /* glsl */`
${GLSL_COMMON}${OUT}
in vec3 vDir;
uniform sampler2D uMap;
uniform vec4 uTun;      // x the dark, y the tunnel's light, z how far along it (0..1), w the light it ends in
uniform vec4 uTun2;     // x how much of the tunnel has made itself, y the radius of the sky at its end (0: none), z how far the end's light has cleared (0..1)
void main() {
  vec3 d = normalize(vDir);
  vec2 q = d.xy / max(-d.z, .05);
  float k = uTun.z, tm = uTime;
  // the tunnel bends: the point it runs to wanders
  vec2 ctr = vec2(sin(tm * .83) + .5 * sin(tm * 1.9 + 1.), cos(tm * .61) + .5 * cos(tm * 1.37)) * (.17 * uTun.y * ss(1.2, 0., uTun2.y));
  vec2 r = q - ctr;
  float s = max(length(r), .02), z = 1. / s;                    // how far down a tube of radius 1 this pixel looks
  float tw = atan(r.y, r.x) / TAU, t = tm * (1.1 + 2.6 * k);
  float st = pow(textureLod(uMap, vec2(tw * 3. + z * .05, z * .045 + t * .9), 0.).a, 3.) * 1.9
           + pow(textureLod(uMap, vec2(tw * 8. - z * .03, z * .11 + t * 2.3), 0.).b, 5.) * 2.6;
  float rg = pow(.5 + .5 * sin(z * 1.7 + t * 11.), 14.);        // rings of light rushing past
  // it makes itself from its far end: the rings first, nearer and nearer, then the light between them
  float f = uTun2.x, zmin = 30. * (1. - f) * (1. - f), there = ss(zmin * .8, zmin * 1.2 + .05, z);
  float front = exp(-(z - zmin) * (z - zmin) / ((.2 * zmin + .3) * (.2 * zmin + .3))) * (1. - f) * ss(0., .08, f);
  float wall = 1. / (1. + .10 * z), core = exp(-s * s * (16. - 9. * k));
  vec3 hue = mix(vec3(.50, .22, 1.), vec3(.20, .78, 1.), sat(.5 + .5 * sin(tw * TAU * 2. + z * .35 + t * .7)));
  hue = mix(hue, vec3(1., .78, .42), .5 * ss(.5, .9, k));       // warmer as the end comes
  vec3 c = (hue * ((st * 1.5 * ss(.4, 1., f) + rg * .8 + .05) * there + front * 1.4) * wall + vec3(.86, .93, 1.) * core * (.8 + 3.2 * k) * f) * uTun.y;
  if (uTun2.y > 0.) {
    // its end: a round of blue sky that grows from the far point, clouds streaming out of it, a rim of light
    float R = uTun2.y, cl = ss(.50, .76, textureLod(uMap, vec2(tw * 3., log(max(s / R, .02)) * .35 - tm * .4), 0.).b);
    vec3 sky = mix(mix(vec3(.16, .42, .98), vec3(.50, .74, 1.), ss(0., 1., s / R)), vec3(1.), cl * .8);
    float e = (s - R) / (.05 + .12 * R);
    c = mix(c, sky, ss(R, R * .82, s)) + vec3(.9, .97, 1.) * (1.6 * exp(-e * e));
  }
  // the light it ends in; then that light clears like a cloud the duck flies out of
  float cover = max(uTun.x, uTun.w);
  if (uTun2.z > 0.) cover *= ss(uTun2.z * 1.6 - .55, uTun2.z * 1.6 - .1, textureLod(uMap, q * .28 + vec2(tm * .03, 0.), 0.).b * .7 + textureLod(uMap, q * .9, 0.).g * .3);
  c = mix(c, vec3(.93, .97, 1.), uTun.w);
  fragColor = vec4(c, 1.) * cover;
}`;

export function createHole(ctx, U, L, F) {
  const H = L.hole, RS = H.rs, V3 = THREE.Vector3;
  const over = { depthTest: true, depthWrite: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation };
  const box = new THREE.BoxGeometry(2, 2, 2); box.boundingSphere = new THREE.Sphere(new V3(), 1e9);
  const uBody = { value: new THREE.Vector4(0, 0, 0, RS) }, axes = new THREE.Matrix3(), pole = new V3();
  const mesh = new THREE.Mesh(box, worldMaterial({ vert: BODY_VERT, frag: F_HOLE, side: THREE.BackSide, ...over, uniforms: { ...U,
    uBody, uAxes: { value: axes }, uPole: { value: pole }, uDisc: { value: new THREE.Vector4(H.r0, H.r1, 0, 0) } } }));
  mesh.frustumCulled = false; mesh.renderOrder = -29;
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); tri.boundingSphere = new THREE.Sphere(new V3(), 1e9);
  const uTun = { value: new THREE.Vector4() }, uTun2 = { value: new THREE.Vector4() };
  // drawn with the see-through things, after the stars and the far glows; while the white fades it covers all
  const veil = new THREE.Mesh(tri, worldMaterial({ vert: V_VEIL, frag: F_VEIL, uniforms: { uMap: U.uMap, uTun, uTun2 }, transparent: true, depthTest: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation }));
  veil.frustumCulled = false; veil.renderOrder = 8; veil.visible = false;

  // what the game reads (space.hole): where the duck stands with the hole
  const st = { state: 'far', pull: 0, tunnel: 0 };
  // (the pull reaches 9,000 km: the hole hangs 11,400 km over the Earth's ground, which it must never touch)
  const VP = 2400 * KM, REACH = 30 * RS, TF = 1.5, TT = 5.6, TW = 1.4;
  const e0 = new V3(), e = new V3(), dir = new V3(), tan = new V3(), tmp = new V3(), flow = new V3(), qz = new THREE.Quaternion();
  const wq = new THREE.Quaternion(), wt = new V3();   // handed to warp(): never used as scratch
  const ax = new V3(), az = new V3(), Z = new V3(0, 0, 1);
  let phase = 0, sT = 0, rev = -1, host = null;   // phase: 0 free, 1 falling to the heart, 2 in the tunnel, 3 the light at its end clears

  // Once a frame, before the player moves (index.js, travel). pU: the duck in the universe; dt: seconds since
  // the last call; homeG: the game's home, in its coordinates. flow is left as the current's velocity (game axes).
  function travel(P, pU, dt, warp, api, homeG) {
    flow.set(0, 0, 0); host = api;
    e.copy(pU).sub(H.c); const d = e.length();
    if (phase === 0) {
      st.tunnel = 0;
      if (d >= REACH) { st.state = 'far'; st.pull = 0; return; }
      if (d <= RS) {   // swallowed: nothing comes back from here
        phase = 1; sT = 0; e0.copy(e); st.state = 'fall'; st.pull = 1; api.scene = 'hole';
        if (api.onSwallowed) api.onSwallowed();
        return;
      }
      const k = RS / d, v = VP * k * k * sstep(REACH, REACH * 0.75, d);
      dir.copy(e).multiplyScalar(-1 / d); tan.crossVectors(H.n, e); if (tan.lengthSq() > 1) tan.normalize(); else tan.set(0, 0, 0);
      // towards the heart and a little round it, the way the disc turns; a step never jumps over the heart
      const sr = Math.min(v * dt, d - 0.5 * RS), sq = Math.min(0.45 * v * dt, 0.2 * d);
      tmp.copy(dir).multiplyScalar(sr).addScaledVector(tan, sq);
      if (dt > 0) flow.copy(tmp).multiplyScalar(1 / dt);
      P.pos.add(F.dirToGame(tmp)); F.dirToGame(flow);
      st.state = 'pull'; st.pull = Math.min(1, v / (1944 * KM));
    } else if (phase === 1) {
      sT += dt; const s = Math.min(1, sT / TF), k = (1 - s) * (1 - s);
      qz.setFromAxisAngle(H.n, 5.5 * s * s); e.copy(e0).applyQuaternion(qz).multiplyScalar(k);
      P.pos.copy(F.toGame(tmp.copy(H.c).add(e)));
      if (P.vel) P.vel.multiplyScalar(Math.max(0, 1 - 6 * dt));
      if (s >= 1) { phase = 2; sT = 0; st.state = 'tunnel'; }
    } else if (phase === 2) {
      sT += dt; st.tunnel = Math.min(1, sT / TT);
      P.pos.copy(F.toGame(tmp.copy(H.c)));
      if (P.vel) P.vel.set(0, 0, 0);
      if (P.fwd) flow.copy(P.fwd).multiplyScalar((500 + 1400 * st.tunnel) * KM);   // the dust rushes past
      if (sT >= TT) {
        phase = 3; sT = 0; st.state = 'far'; st.pull = 0; st.tunnel = 0; flow.set(0, 0, 0);
        if (Math.abs(F.t.y) > 1) warp(wq.identity(), wt.set(0, -F.t.y, 0));   // the game's height is the true height again
        if (api.onTunnelEnd) api.onTunnelEnd();
        else { P.pos.set(homeG.x, 30000, homeG.z); if (P.vel) P.vel.set(0, 0, 0); }
        F.toUniverse(tmp.copy(P.pos));
        const sx = EARTH_W * Math.round(tmp.x / EARTH_W), sz = EARTH_W * Math.round(tmp.z / EARTH_W);
        if (sx || sz) { if (api.recentre) api.recentre(sx, sz); else api.shift(sx, sz); }
      }
    } else { sT += dt; if (sT >= TW) { phase = 0; api.scene = null; if (api.onSceneEnd) api.onSceneEnd('hole'); } }
  }

  // every frame, whatever the height (the white still fades once the duck is back low over the Earth)
  function veilUpdate() {
    const u = uTun.value, u2 = uTun2.value, k = st.tunnel;
    u2.set(0, 0, 0, 0);
    if (phase === 1) u.set(sstep(0.2, 1, sT / TF), 0, 0, 0);
    else if (phase === 2) { u.set(1, sstep(0, 0.06, k), k, sstep(0.95, 1, k)); u2.set(sstep(0, 0.26, k), k > 0.6 ? 4 * Math.pow((k - 0.6) / 0.4, 3) : 0, 0, 0); }
    else if (phase === 3) { u.set(0, 0, 0, 1); u2.set(1, 0, Math.max(0.001, sstep(0, 1, sT / TW)), 0); }
    else u.set(0, 0, 0, 0);
    veil.visible = u.x > 0.001 || u.w > 0.001;
    veil.material.depthTest = phase !== 3; veil.renderOrder = phase === 3 ? 70 : 8;
  }
  // From afar the hole is drawn smaller than it is (0.3 of its size beyond 13,000 km: from home, a small thing in
  // the sky) and it grows faster than the distance shrinks as the duck comes near: its true size within 4,000 km.
  let size = 1;
  function update(camU) {
    tmp.copy(H.c).sub(camU); size = 1 - 0.7 * sstep(4000 * KM, 13000 * KM, tmp.length());
    F.dirToGame(tmp); uBody.value.set(tmp.x, tmp.y, tmp.z, RS * size);
    if (rev !== F.rev) {
      rev = F.rev;
      F.dirToGame(pole.copy(H.n));
      ax.crossVectors(H.n, Z).normalize(); az.crossVectors(ax, H.n); F.dirToGame(ax); F.dirToGame(az);
    }
    const a = RS * size * H.r1 * 1.03, b = RS * size * 2.7;
    axes.set(ax.x * a, pole.x * b, az.x * a, ax.y * a, pole.y * b, az.y * a, ax.z * a, pole.z * b, az.z * a);
  }
  const reset = () => { phase = 0; sT = 0; st.state = 'far'; st.pull = 0; st.tunnel = 0; if (host) host.scene = null; };   // (tests)
  return { mesh, veil, st, flow, travel, update, veilUpdate, reset, get busy() { return phase === 1 || phase === 2; }, get size() { return size; } };
}
