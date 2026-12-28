import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL, EARTH_W } from './common.js';
import { radiusAt } from './surface.js';

const NW = 8;   // wheels a vehicle can have
const VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in vec4 aC;      // colour, stuff (0 paint, 1 rubber, 2 metal, 3 gold foil, 4 lamp, 5 solar cells, 6 beacon, 7 dark mat)
in vec4 aW;      // the wheel this belongs to: its centre, its number (0 = the body)
uniform vec4 uWh[${NW}];   // per wheel: steer (left is positive), roll, lift
uniform float uEar;        // 1: it stands on the Earth (the game's own light, haze and curve)
out vec3 vWp; out vec3 vN; out vec3 vL; out vec4 vC; flat out vec3 vUp;
void main() {
  vec3 p = position, n = normal;
  if (aW.w > .5) {
    vec4 w = uWh[int(aW.w - .5)];
    vec3 q = p - aW.xyz; float c = cos(w.y), s = sin(w.y);
    q = vec3(q.x, c * q.y - s * q.z, s * q.y + c * q.z); n = vec3(n.x, c * n.y - s * n.z, s * n.y + c * n.z);
    c = cos(w.x); s = sin(w.x);
    q = vec3(c * q.x + s * q.z, q.y, c * q.z - s * q.x); n = vec3(c * n.x + s * n.z, n.y, c * n.z - s * n.x);
    p = aW.xyz + q + vec3(0., w.z, 0.);
  }
  mat4 mm = modelMatrix;
  #ifdef USE_INSTANCING
  mm = modelMatrix * instanceMatrix;
  #endif
  vec4 wp = mm * vec4(p, 1.);
  vWp = wp.xyz - uCam; vN = mat3(mm) * n; vL = position; vC = aC;
  vUp = normalize(mat3(mm) * vec3(0., 1., 0.));
  if (uEar > .5) wp.xyz = bend(wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
in vec3 vWp; in vec3 vN; in vec3 vL; in vec4 vC; flat in vec3 vUp;
uniform float uEar;
void main() {
  vec3 n = normalize(vN); float d = length(vWp); vec3 rd = vWp / d;
  if (!gl_FrontFacing) n = -n;
  int k = int(vC.a + .5);
  vec3 alb = vC.rgb, em = vec3(0.); float gloss = .32, shin = 46.;
  if (k == 1) { gloss = .05; shin = 8.; }
  else if (k == 2) { gloss = .85; shin = 70.; }
  else if (k == 3) {   // crinkled foil
    vec3 t = texture(uDetailTex, vL.xz * 1.7 + vL.y * 1.3).rgb * 2. - 1.;
    n = normalize(n + t * .55); gloss = 1.3; shin = 26.;
  } else if (k == 4) em = vec3(1., .93, .74) * 2.4;
  else if (k == 5) {   // solar cells: a dark blue sheet ruled in squares
    vec2 g = abs(fract(vL.xz * 5.5) - .5);
    alb = mix(vec3(.02, .045, .16), vec3(.42, .46, .52), ss(.455, .485, max(g.x, g.y)));
    gloss = 1.5; shin = 110.;
  } else if (k == 6) em = vec3(1., .22, .04) * (.5 + 7. * ss(.86, .97, sin(uTime * 3.3)));
  else if (k == 7) { gloss = .12; shin = 14.; }
  if (uEar > .5) {   // on the Earth: lit like the game's own things (sun, sky, sea), seen through its air or water
    vec3 wp = vWp + uCam, E = sunE(wp.y); float nl = dot(n, uSun);
    vec3 ce = alb * (E * sat(nl) + amb(wp, n, .8) + vec3(.03));
    ce += E * (.5 * gloss) * pow(max(dot(n, normalize(uSun - rd)), 0.), shin) * sat(nl * 3.);
    fragColor = fin(applyMedium(ce + em, wp));
    return;
  }
  float day = nearShade(vWp);
  float sh = day * ss(-.25, .2, dot(n, uSun));
  // a toy among the stars: besides the sun and the planet's shine, a soft light from all round (the duck has one too)
  vec3 c = alb * (spaceLight(n, sh) + vec3(.15, .17, .21) * (.75 + .25 * dot(n, vUp)));
  // the light the sunlit ground throws back up under it
  c += alb * uStone.rgb * (1.1 * day * max(dot(vUp, uSun), 0.) * (.5 - .5 * dot(n, vUp)));
  vec3 Hh = normalize(uSun - rd);
  c += SUNC * 2.4 * sh * gloss * pow(max(dot(n, Hh), 0.), shin);
  c += SHINE * .08 * pow(1. - max(dot(n, -rd), 0.), 3.);
  fragColor = fin(throughAir(c + em, rd));
}`;

// On the Earth the game's ground knows nothing of these toys: each carries its own soft round shadow, a flat disc
// just over the ground under it (on the other worlds bodies.js draws it into the ground itself).
const SH_VERT = /* glsl */`
${GLSL_COMMON}
out vec2 vU;
void main() {
  vU = uv * 2. - 1.;
  vec4 wp = modelMatrix * vec4(position, 1.);
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(wp.xyz), 1.);
}`;
const SH_FRAG = /* glsl */`
${GLSL_COMMON}${OUT}
in vec2 vU;
void main() { fragColor = vec4(0., 0., 0., .5 * ss(1., .5, length(vU)) * ss(-.05, .25, uSun.y)); }`;

const BEAM_VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in vec2 aQ;            // the column: up it 0..1, across it -1..1. The spark at its foot: -1, then nothing
in vec2 aH;            // the spark's corner, -1..1 (0 for the column)
uniform vec3 uBase;    // its foot, counted from the camera
uniform vec3 uAxis;    // up
uniform vec4 uBeam;    // height, width at the foot, amount
out vec2 vQ; out vec2 vH;
void main() {
  float pix = 2. / (projectionMatrix[1][1] * uRes.y);
  vec3 p;
  if (aQ.x < -.5) {
    // a spark that stays a few pixels wide: it shows the place when the column is seen end on, from above
    vec3 c = uBase + uAxis * 2.; float d = length(c), sz = max(3., d * pix * 9.);
    p = c + (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * aH.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * aH.y) * sz;
  } else {
    vec3 c = uBase + uAxis * (aQ.x * uBeam.x);
    float w = max(uBeam.y * (1. + 2.5 * aQ.x), length(c) * pix * 5.);
    p = c + normalize(cross(uAxis, c) + vec3(1e-6)) * (aQ.y * w);
  }
  float dd = length(p); p *= squeeze(dd) / dd;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.);
  vQ = aQ; vH = aH;
}`;
const BEAM_FRAG = /* glsl */`
${GLSL_COMMON}${OUT}
in vec2 vQ; in vec2 vH;
uniform vec4 uBeam;
void main() {
  float I;
  if (vQ.x < -.5) {
    float r2 = dot(vH, vH), ray = max(exp(-abs(vH.x) * 14.) * exp(-abs(vH.y) * 2.2), exp(-abs(vH.y) * 14.) * exp(-abs(vH.x) * 2.2));
    I = (exp(-r2 * 9.) * 1.3 + .7 * ray) * (1. - sat(r2)) * (.75 + .25 * sin(uTime * 3.1)) * uBeam.z;
  } else {
    float h = vQ.x, x = vQ.y;
    float pulse = .72 + .28 * sin(h * uBeam.x * .045 - uTime * 2.2);          // light that climbs
    I = (exp(-x * x * 14.) + .3 * exp(-x * x * 3.)) * (1. - x * x) * pulse * ss(0., .012, h) * (1. - h * h) * uBeam.z;
  }
  // warm light: added over the dark, and a tint of amber over a pale ground, where added light would not show
  fragColor = vec4(vec3(1., .66, .2) * (3.2 * I), .6 * sat(I));
}`;

// ---------------------------------------------------------------- a model, built from plain shapes
function builder() {
  const P = [], N = [], C = [], W = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), t = new THREE.Vector3(), v = new THREE.Vector3(), nm = new THREE.Matrix3();
  let wheel = 0, pv = [0, 0, 0];
  const B = {
    // what follows belongs to wheel k (1..NW), turning about (x, y, z); 0 = the body again
    part(k, x = 0, y = 0, z = 0) { wheel = k; pv = [x, y, z]; return B; },
    add(geo, col, stuff = 0, at = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) {
      const g = geo.index ? geo.toNonIndexed() : geo;
      m.compose(t.fromArray(at), q.setFromEuler(e.set(rot[0], rot[1], rot[2])), s.fromArray(scl)); nm.getNormalMatrix(m);
      const p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(m); P.push(v.x, v.y, v.z);
        v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z);
        C.push(col[0], col[1], col[2], stuff); W.push(pv[0], pv[1], pv[2], wheel);
      }
      if (g !== geo) g.dispose();
      geo.dispose();
      return B;
    },
    box(w, h, d, r, col, stuff, at, rot) { return B.add(r > 0 ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d), col, stuff, at, rot); },
    cyl(r1, r2, h, seg, col, stuff, at, rot) { return B.add(new THREE.CylinderGeometry(r1, r2, h, seg), col, stuff, at, rot); },
    ball(r, col, stuff, at, scl) { return B.add(new THREE.SphereGeometry(r, 14, 9), col, stuff, at, [0, 0, 0], scl); },
    // a fat wheel on the x axis: tyre, lugs (so that its turning shows), hub and bolts
    wheel(k, x, y, z, r, w, hub) {
      B.part(k, x, y, z);
      const side = x < 0 ? -1 : 1, Z = [0, 0, Math.PI / 2];
      B.cyl(r * 0.94, r * 0.94, w, 18, TYRE, 1, [x, y, z], Z);
      for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; B.box(w * 1.04, r * 0.16, r * 0.3, 0, TYRE2, 1, [x, y + Math.cos(a) * r * 0.93, z + Math.sin(a) * r * 0.93], [a, 0, 0]); }
      B.cyl(r * 0.56, r * 0.5, w * 1.1, 12, hub, 0, [x, y, z], Z);
      B.cyl(r * 0.2, r * 0.2, w * 1.22, 8, STEEL, 2, [x, y, z], Z);
      for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; B.cyl(r * 0.07, r * 0.07, w * 1.16, 6, STEEL, 2, [x, y + Math.cos(a) * r * 0.37, z + Math.sin(a) * r * 0.37], Z); }
      return B.part(0);
    },
    done() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 4));
      g.setAttribute('aW', new THREE.Float32BufferAttribute(W, 4));
      g.computeBoundingSphere();
      return g;
    },
  };
  return B;
}
const WHITE = [0.82, 0.82, 0.80], ORANGE = [0.90, 0.33, 0.05], STEEL = [0.42, 0.44, 0.47], TYRE = [0.045, 0.045, 0.05], TYRE2 = [0.075, 0.075, 0.08],
  GOLD = [0.80, 0.52, 0.12], MAT = [0.10, 0.10, 0.11], YELLOW = [0.95, 0.72, 0.08], LAMP = [1, 1, 1],
  MINT = [0.16, 0.66, 0.55], CREAM = [0.88, 0.82, 0.68], RED = [0.78, 0.07, 0.05], BLUE = [0.07, 0.26, 0.66], CHROME = [0.72, 0.74, 0.78],
  CHEESE = [0.95, 0.70, 0.12];

// ---------------------------------------------------------------- the kinds
// build(B) lays the model; wheels: [x, z, radius, how much it steers (1 front, 0 none, below 0 the other way)];
// seat: where the duck's feet stand; size: for the game's driving; top: the top speed imagined, m/s
const KINDS = {
  // a six-wheeled moon rover: an open deck between two rails, a dish and a blinking mast at the back
  rover: {
    name: 'Moon Rover', top: 16, sits: false, seat: [0, 0.99, 0.2], blob: 1.75,
    size: { length: 3.4, width: 2.46, wheelbase: 2.3, track: 2.06, wheel: 0.46 },
    wheels: [[-1.03, -1.15, 0.46, 1], [1.03, -1.15, 0.46, 1], [-1.03, 0, 0.46, 0], [1.03, 0, 0.46, 0], [-1.03, 1.15, 0.46, -0.6], [1.03, 1.15, 0.46, -0.6]],
    build(B) {
      B.box(1.5, 0.36, 3.0, 0.12, WHITE, 0, [0, 0.78, 0]);                       // the tub
      B.box(1.08, 0.26, 1.9, 0.05, GOLD, 3, [0, 0.55, 0.1]);                     // foil-wrapped belly
      B.box(1.34, 0.05, 1.5, 0, MAT, 7, [0, 0.965, 0.2]);                        // the deck the duck stands on
      for (const sx of [-1, 1]) {
        B.box(0.1, 0.1, 1.72, 0.04, ORANGE, 0, [sx * 0.72, 1.42, 0.22]);         // rails
        for (const z of [-0.55, 0.22, 0.98]) B.cyl(0.035, 0.035, 0.46, 6, STEEL, 2, [sx * 0.72, 1.17, z]);
        B.box(0.09, 0.1, 2.62, 0.03, STEEL, 2, [sx * 0.84, 0.56, 0]);            // the rocker the wheels hang from
        for (const z of [-1.15, 0, 1.15]) B.box(0.2, 0.1, 0.12, 0, STEEL, 2, [sx * 0.9, 0.48, z]);
        B.ball(0.13, LAMP, 4, [sx * 0.5, 1.0, -1.5], [1, 1, 0.5]);               // headlights
        B.add(new THREE.TorusGeometry(0.14, 0.03, 6, 14), STEEL, 2, [sx * 0.5, 1.0, -1.5]);
        B.box(0.16, 0.07, 0.03, 0, [0.9, 0.05, 0.03], 4, [sx * 0.55, 0.86, 1.5]); // tail lights
      }
      B.box(1.5, 0.4, 0.78, 0.12, WHITE, 0, [0, 1.06, -1.1]);                    // the nose
      B.box(1.2, 0.08, 0.5, 0.03, ORANGE, 0, [0, 1.27, -1.1]);
      B.cyl(0.03, 0.03, 0.5, 6, STEEL, 2, [0, 1.42, -0.66], [0.6, 0, 0]);        // the wheel on its column
      B.add(new THREE.TorusGeometry(0.2, 0.03, 6, 16), MAT, 7, [0, 1.62, -0.52], [-0.97, 0, 0]);
      B.cyl(0.05, 0.05, 1.86, 8, STEEL, 2, [0, 0.72, -1.6], [0, 0, Math.PI / 2]);  // bumper
      B.box(1.34, 0.52, 0.1, 0.04, ORANGE, 0, [0, 1.22, 1.02]);                  // the back board
      B.box(1.46, 0.05, 0.86, 0, [0.05, 0.08, 0.2], 5, [0, 1.0, 1.52], [0.1, 0, 0]);   // solar cells over the tail
      B.cyl(0.035, 0.035, 1.9, 6, STEEL, 2, [-0.58, 1.95, 1.12]);                // the mast, its beacon and its pennant
      B.ball(0.1, [1, 0.3, 0.1], 6, [-0.58, 2.95, 1.12]);
      B.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, -0.3, 0, 0, -0.15, 0.55], 3)).setAttribute('normal', new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3)), YELLOW, 0, [-0.58, 2.78, 1.16]);
      B.cyl(0.03, 0.03, 0.34, 6, STEEL, 2, [0.5, 1.44, -1.22]);                  // the dish, on the nose (out of the way of the camera behind)
      B.add(new THREE.SphereGeometry(0.4, 16, 6, 0, Math.PI * 2, 0, 1.0), WHITE, 0, [0.5, 1.86, -1.36], [2.5, 0, 0], [1, 0.55, 1]);
      B.cyl(0.018, 0.018, 0.3, 5, STEEL, 2, [0.5, 1.84, -1.34], [-0.64, 0, 0]);
      B.ball(0.045, ORANGE, 0, [0.5, 1.96, -1.43]);
      this.wheels.forEach((w, i) => B.wheel(i + 1, w[0], w[2], w[1], w[2], 0.42, ORANGE));
    },
  },
  // a little open car: a tub with a bonnet and a boot, frog-eye lamps, a roll bar, a spare wheel on the back
  car: {
    name: 'Bubble Car', top: 30, sits: false, seat: [0, 0.5, 0.12], blob: 1.45,
    size: { length: 3.0, width: 1.76, wheelbase: 1.84, track: 1.46, wheel: 0.34 },
    wheels: [[-0.73, -0.92, 0.34, 1], [0.73, -0.92, 0.34, 1], [-0.73, 0.92, 0.34, 0], [0.73, 0.92, 0.34, 0]],
    build(B) {
      B.box(1.36, 0.12, 2.7, 0.04, MINT, 0, [0, 0.42, 0]);                        // the floor pan
      B.box(1.2, 0.04, 1.2, 0, MAT, 7, [0, 0.49, 0.12]);
      B.box(1.44, 0.52, 0.92, 0.16, MINT, 0, [0, 0.72, -0.98]);                   // bonnet
      B.box(1.44, 0.5, 0.66, 0.16, MINT, 0, [0, 0.71, 1.06]);                     // boot
      B.box(1.2, 0.05, 0.7, 0.02, CREAM, 0, [0, 0.99, -0.98]);                    // a stripe down the bonnet
      for (const sx of [-1, 1]) {
        B.box(0.13, 0.46, 1.26, 0.05, MINT, 0, [sx * 0.66, 0.7, 0.1]);            // doors
        B.box(0.36, 0.1, 0.86, 0.05, CREAM, 0, [sx * 0.73, 0.75, -0.92]);         // wings over the wheels
        B.box(0.36, 0.1, 0.86, 0.05, CREAM, 0, [sx * 0.73, 0.75, 0.92]);
        B.cyl(0.03, 0.03, 0.2, 6, STEEL, 2, [sx * 0.46, 1.05, -1.2]);             // frog-eye lamps on stalks
        B.ball(0.15, LAMP, 4, [sx * 0.46, 1.2, -1.24], [1, 1, 0.7]);
        B.add(new THREE.TorusGeometry(0.155, 0.03, 6, 14), STEEL, 2, [sx * 0.46, 1.2, -1.26]);
        B.box(0.16, 0.08, 0.03, 0, [0.9, 0.05, 0.03], 4, [sx * 0.5, 0.74, 1.4]);  // tail lights
        B.cyl(0.025, 0.025, 0.52, 6, STEEL, 2, [sx * 0.62, 1.2, -0.5], [0.3, 0, 0]);   // windscreen posts
      }
      B.cyl(0.025, 0.025, 1.26, 6, STEEL, 2, [0, 1.45, -0.42], [0, 0, Math.PI / 2]);
      B.add(new THREE.TorusGeometry(0.62, 0.04, 6, 18, Math.PI), CREAM, 0, [0, 0.95, 0.74]);   // the roll bar
      B.cyl(0.028, 0.028, 0.5, 6, STEEL, 2, [0, 1.12, -0.42], [0.6, 0, 0]);        // the wheel on its column
      B.add(new THREE.TorusGeometry(0.19, 0.03, 6, 16), MAT, 7, [0, 1.32, -0.28], [-0.97, 0, 0]);
      for (const z of [-1.5, 1.44]) B.cyl(0.045, 0.045, 1.5, 8, STEEL, 2, [0, 0.5, z], [0, 0, Math.PI / 2]);   // bumpers
      B.add(new THREE.TorusGeometry(0.24, 0.1, 8, 16), TYRE, 1, [0, 0.86, 1.44]);  // the spare
      B.cyl(0.13, 0.13, 0.1, 10, CREAM, 0, [0, 0.86, 1.46], [Math.PI / 2, 0, 0]);
      B.cyl(0.012, 0.012, 1.1, 5, STEEL, 2, [0.6, 1.5, 1.2]);                      // an aerial and its pennant
      B.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, -0.2, 0, 0, -0.1, 0.38], 3)).setAttribute('normal', new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3)), ORANGE, 0, [0.6, 2.04, 1.21]);
      this.wheels.forEach((w, i) => B.wheel(i + 1, w[0], w[2], w[1], w[2], 0.26, CREAM));
    },
  },
  // a scooter: a board to stand on behind a shield, a saddle over the engine, a lamp on the bars
  scooter: {
    name: 'Scooter', top: 22, sits: false, seat: [0, 0.34, 0.02], blob: 0.9,
    size: { length: 1.9, width: 0.72, wheelbase: 1.3, track: 0.3, wheel: 0.24 },
    wheels: [[0, -0.65, 0.24, 1], [0, 0.65, 0.24, 0]],
    build(B) {
      B.box(0.5, 0.08, 0.86, 0.03, RED, 0, [0, 0.3, 0.0]);                         // the board
      B.box(0.4, 0.02, 0.6, 0, MAT, 7, [0, 0.345, 0.0]);
      B.box(0.56, 0.78, 0.1, 0.04, RED, 0, [0, 0.66, -0.46], [0.18, 0, 0]);        // the shield
      B.box(0.2, 0.1, 0.5, 0.04, RED, 0, [0, 0.52, -0.66]);                        // the front mudguard
      B.cyl(0.03, 0.03, 0.95, 6, STEEL, 2, [0, 0.82, -0.52], [0.18, 0, 0]);        // the column and the bars
      B.cyl(0.022, 0.022, 0.72, 6, STEEL, 2, [0, 1.28, -0.44], [0, 0, Math.PI / 2]);
      for (const sx of [-1, 1]) {
        B.cyl(0.035, 0.035, 0.14, 6, MAT, 7, [sx * 0.33, 1.28, -0.44], [0, 0, Math.PI / 2]);
        B.cyl(0.01, 0.01, 0.26, 5, STEEL, 2, [sx * 0.25, 1.4, -0.44]);             // mirrors
        B.cyl(0.07, 0.07, 0.015, 10, STEEL, 2, [sx * 0.25, 1.55, -0.44], [Math.PI / 2, 0, 0]);
      }
      B.ball(0.12, LAMP, 4, [0, 1.17, -0.56], [1, 1, 0.7]);                        // the lamp
      B.add(new THREE.TorusGeometry(0.125, 0.025, 6, 14), STEEL, 2, [0, 1.17, -0.58]);
      B.box(0.5, 0.46, 0.8, 0.14, RED, 0, [0, 0.5, 0.64]);                         // the engine's cover
      B.box(0.36, 0.1, 0.62, 0.04, CREAM, 0, [0, 0.77, 0.6]);                      // the saddle
      B.box(0.14, 0.06, 0.03, 0, [0.9, 0.05, 0.03], 4, [0, 0.62, 1.05]);           // tail light
      B.cyl(0.03, 0.04, 0.4, 6, STEEL, 2, [0.2, 0.3, 0.86], [1.4, 0, 0]);          // the exhaust
      this.wheels.forEach((w, i) => B.wheel(i + 1, w[0], w[2], w[1], w[2], 0.13, CREAM));
    },
  },
  // a semi-trailer: a long-nosed cab with two chrome stacks; behind it a flatbed carrying one giant wrapped sweet
  truck: {
    name: 'Sweet Truck', top: 26, sits: false, seat: [0, 1.1, -0.72], blob: 2.1, hitch: [0, 1.0, 1.55],
    size: { length: 4.9, width: 2.4, wheelbase: 3.3, track: 1.96, wheel: 0.5 },
    wheels: [[-0.98, -1.7, 0.5, 1], [0.98, -1.7, 0.5, 1], [-0.98, 1.15, 0.5, 0], [0.98, 1.15, 0.5, 0], [-0.98, 2.2, 0.5, 0], [0.98, 2.2, 0.5, 0]],
    build(B) {
      B.box(1.0, 0.22, 4.6, 0.04, MAT, 7, [0, 0.72, 0.3]);                        // the frame
      B.box(2.1, 0.95, 1.1, 0.22, BLUE, 0, [0, 1.32, -1.78]);                     // the long nose
      B.box(1.3, 0.66, 0.06, 0, CHROME, 2, [0, 1.3, -2.34]);                      // grille
      B.box(2.4, 0.24, 0.22, 0.06, CHROME, 2, [0, 0.6, -2.4]);                    // bumper
      B.box(1.94, 0.06, 1.14, 0, MAT, 7, [0, 1.07, -0.72]);                       // the cab's floor
      B.box(2.2, 1.3, 0.14, 0.05, BLUE, 0, [0, 1.72, -0.08]);                     // its back wall
      B.cyl(0.03, 0.03, 0.5, 6, CHROME, 2, [0, 1.62, -1.12], [0.6, 0, 0]);        // the wheel on its column
      B.add(new THREE.TorusGeometry(0.24, 0.035, 6, 16), MAT, 7, [0, 1.84, -0.98], [-0.97, 0, 0]);
      B.cyl(0.03, 0.03, 2.0, 6, CHROME, 2, [0, 2.36, -1.2], [0, 0, Math.PI / 2]);  // the top of the windscreen
      for (const sx of [-1, 1]) {
        B.box(0.14, 0.8, 1.2, 0.05, BLUE, 0, [sx * 1.03, 1.46, -0.72]);           // doors
        B.box(0.5, 0.14, 1.2, 0.06, BLUE, 0, [sx * 0.98, 1.08, -1.7]);            // wings over the front wheels
        B.ball(0.17, LAMP, 4, [sx * 0.82, 1.12, -2.32], [1, 1, 0.6]);             // lamps
        B.add(new THREE.TorusGeometry(0.18, 0.035, 6, 14), CHROME, 2, [sx * 0.82, 1.12, -2.34]);
        B.cyl(0.03, 0.03, 0.62, 6, CHROME, 2, [sx * 0.98, 2.06, -1.2], [0.1, 0, 0]);  // windscreen posts
        B.cyl(0.075, 0.075, 2.0, 10, CHROME, 2, [sx * 0.92, 2.2, 0.12]);          // the stacks
        B.cyl(0.11, 0.09, 0.5, 10, CHROME, 2, [sx * 0.92, 1.5, 0.12]);
        B.cyl(0.3, 0.3, 1.0, 14, CHROME, 2, [sx * 0.86, 0.72, 0.42], [Math.PI / 2, 0, 0]);  // tanks
        B.box(0.16, 0.08, 0.03, 0, [0.9, 0.05, 0.03], 4, [sx * 0.4, 0.8, 2.62]);  // tail lights
        for (const k of [-0.6, -0.2, 0.2, 0.6]) B.ball(0.05, [1, 0.6, 0.1], 4, [k * 1.5, 2.42, -0.1]);  // a row of marker lamps
      }
      B.cyl(0.52, 0.52, 0.08, 16, MAT, 7, [0, 0.96, 1.55]);                       // the plate the trailer sits on
      this.wheels.forEach((w, i) => B.wheel(i + 1, w[0], w[2], w[1], w[2], 0.36, CHROME));
    },
    // what it pulls: the kingpin is at (0, hk, 0), the body runs back along +z; len = kingpin to the middle of the axles
    tail: [{
      len: 5.5, hk: 1.0, blob: 2.6, mid: 3.3,
      wheels: [[-0.98, 5.0, 0.5, 0], [0.98, 5.0, 0.5, 0], [-0.98, 6.0, 0.5, 0], [0.98, 6.0, 0.5, 0]],
      build(B) {
        B.box(2.4, 0.18, 7.2, 0.04, CREAM, 0, [0, 1.14, 3.2]);                     // the bed
        for (const sx of [-1, 1]) { B.box(0.14, 0.24, 6.6, 0, MAT, 7, [sx * 0.5, 0.94, 3.4]); B.cyl(0.05, 0.05, 0.86, 6, STEEL, 2, [sx * 0.7, 0.55, 1.3]); B.box(0.2, 0.1, 0.03, 0, [0.9, 0.05, 0.03], 4, [sx * 0.9, 0.98, 6.82]); }
        B.box(2.4, 0.12, 0.1, 0, STEEL, 2, [0, 0.72, 6.8]);
        // one giant sweet in its wrapper: a striped barrel, a twist of paper at each end
        for (let i = 0; i < 10; i++) B.add(new THREE.SphereGeometry(1.05, 4, 10, i * Math.PI / 5, Math.PI / 5), i & 1 ? CREAM : RED, 0, [0, 2.28, 3.2], [Math.PI / 2, 0, 0], [1, 1.75, 1]);
        for (const e of [-1, 1]) { B.add(new THREE.CylinderGeometry(0.16, 0.9, 1.0, 12, 1, true), CREAM, 0, [0, 2.28, 3.2 + e * 2.3], [e * Math.PI / 2, 0, 0]); B.add(new THREE.TorusGeometry(0.2, 0.07, 6, 12), RED, 0, [0, 2.28, 3.2 + e * 1.84]); }
        for (const z of [2.3, 4.1]) B.add(new THREE.TorusGeometry(1.08, 0.035, 5, 20), MAT, 7, [0, 2.28, z]);   // straps
        this.wheels.forEach((w, i) => B.wheel(i + 1, w[0], w[2], w[1], w[2], 0.36, CHROME));
      },
    }],
  },
  // a little steam train on a rail that goes round its world: an engine and two wagons of cheese
  train: {
    name: 'Cheese Express', top: 30, sits: false, seat: [0, 1.02, 1.7], blob: 2.3, rail: true,
    size: { length: 5.4, width: 2.2, wheelbase: 2.8, track: 1.5, wheel: 0.5 },
    wheels: [[-0.75, -1.4, 0.5, 0], [0.75, -1.4, 0.5, 0], [-0.75, 0, 0.5, 0], [0.75, 0, 0.5, 0], [-0.75, 1.4, 0.5, 0], [0.75, 1.4, 0.5, 0]],
    build(B) {
      B.box(1.9, 0.26, 5.0, 0.05, RED, 0, [0, 0.82, 0.1]);                         // the frame and the buffer beams
      B.cyl(0.74, 0.74, 3.0, 18, BLUE, 0, [0, 1.72, -0.85], [Math.PI / 2, 0, 0]);  // the boiler
      for (const z of [-2.2, -1.3, -0.4, 0.5]) B.add(new THREE.TorusGeometry(0.75, 0.035, 5, 20), GOLD, 3, [0, 1.72, z]);
      B.cyl(0.78, 0.78, 0.3, 18, MAT, 7, [0, 1.72, -2.42], [Math.PI / 2, 0, 0]);   // the smokebox door
      B.ball(0.16, LAMP, 4, [0, 1.72, -2.6], [1, 1, 0.5]);
      B.cyl(0.2, 0.2, 0.7, 12, MAT, 7, [0, 2.7, -1.9]);                            // the chimney
      B.cyl(0.34, 0.2, 0.3, 12, MAT, 7, [0, 3.1, -1.9]);
      B.ball(0.34, GOLD, 3, [0, 2.44, -0.75]);                                     // the dome
      B.cyl(0.07, 0.07, 0.3, 6, GOLD, 3, [0, 2.5, 0.1]);                           // the whistle
      B.box(2.0, 0.06, 1.5, 0, MAT, 7, [0, 0.98, 1.7]);                            // the footplate the duck stands on
      B.box(2.0, 1.5, 0.12, 0.04, BLUE, 0, [0, 1.74, 0.82]);                       // the cab's front
      for (const sx of [-1, 1]) {
        B.box(0.1, 0.72, 1.5, 0.04, BLUE, 0, [sx * 0.96, 1.36, 1.7]);              // its sides
        B.box(0.34, 0.06, 4.4, 0, MAT, 7, [sx * 0.95, 0.98, -0.9]);                // running boards
        B.cyl(0.11, 0.11, 0.2, 10, STEEL, 2, [sx * 0.7, 0.86, -2.62], [Math.PI / 2, 0, 0]);   // buffers
      }
      B.add(new THREE.CylinderGeometry(0.05, 1.0, 0.9, 4, 1), RED, 0, [0, 0.42, -2.9], [-Math.PI / 2, Math.PI / 4, 0], [1, 1, 0.55]);   // the cow-catcher
      this.wheels.forEach((w, i) => B.wheel(i + 1, w[0], w[2], w[1], w[2], 0.2, RED));
    },
    // wagons: how far behind the engine's middle their own middle rides
    tail: [0, 1].map((k) => ({
      gap: 5.5 + k * 4.4, blob: 1.9, mid: 0,
      wheels: [[-0.75, -1.2, 0.4, 0], [0.75, -1.2, 0.4, 0], [-0.75, 1.2, 0.4, 0], [0.75, 1.2, 0.4, 0]],
      build(B) {
        B.box(1.9, 0.2, 3.9, 0.04, RED, 0, [0, 0.72, 0]);
        B.box(2.0, 0.1, 3.7, 0, CREAM, 0, [0, 0.87, 0]);
        for (const sx of [-1, 1]) B.box(0.1, 0.5, 3.7, 0.03, BLUE, 0, [sx * 0.96, 1.16, 0]);
        for (const z of [-1.82, 1.82]) B.box(2.0, 0.5, 0.1, 0.03, BLUE, 0, [0, 1.16, z]);
        // wedges of cheese
        const W = [[0, 0.0, -0.9, 0.3], [0.1, 0, 0.75, 2.4]];
        for (const [x, y, z, t] of (k ? W.slice(0, 1) : W)) B.add(new THREE.CylinderGeometry(1.25, 1.25, 0.8, 10, 1, false, 0, 0.95), CHEESE, 0, [x - 0.3, 1.32 + y, z], [0, t, 0]);
        if (k) B.add(new THREE.CylinderGeometry(0.8, 0.8, 0.7, 16), CHEESE, 0, [0, 1.27, 0.85]);
        this.wheels.forEach((w, i) => B.wheel(i + 1, w[0], w[2], w[1], w[2], 0.18, RED));
      },
    })),
  },
};
// a length of track: two rails on sleepers on two girders; the rails' tops at y = 0, it runs along z
const TRACK = { len: 8, up: 0.55, build(B) {
  for (const sx of [-1, 1]) { B.box(0.07, 0.14, 8.02, 0, STEEL, 2, [sx * 0.75, -0.07, 0]); B.box(0.16, 0.3, 8.02, 0, [0.35, 0.12, 0.08], 0, [sx * 0.86, -0.39, 0]); }
  for (let i = 0; i < 10; i++) B.box(2.0, 0.1, 0.24, 0, [0.30, 0.20, 0.12], 7, [0, -0.19, -3.6 + 0.8 * i]);
} };

// ---------------------------------------------------------------- the vehicles
// worlds: index.js's list (id, c, r, lat); spot(wd, dir): a free place near a direction (index.js knows the stones)
export function createVehicles(U, F, worlds, bodies) {
  const V3 = THREE.Vector3;
  const list = [], groups = [];
  const a = new V3(), b = new V3(), c = new V3(), d = new V3(), up = new V3(), fw = new V3(), sd = new V3(), o = new V3();
  const pf = new V3(), pr = new V3(), pl = new V3(), pq = new V3(), mB = new THREE.Matrix4(), qt = new THREE.Quaternion(), ONE = new V3(1, 1, 1);
  const damp = (x, y, k, dt) => x + (y - x) * (1 - Math.exp(-k * dt));
  const sstepJ = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  // the point of wd's ground along the direction of e (counted from its centre), into out
  // The Earth, as a world a vehicle can stand on: flat (up is +y), its ground the game's own terrain, which repeats
  // every EARTH_W metres; the universe's x and z are the game's, give or take whole periods.
  const EARTH = { id: 'earth', name: 'the Earth', flat: true, c: new V3(), r: 0, g: 1, lat: null, ground: null };
  const wrapE = (x) => x - EARTH_W * Math.round(x / EARTH_W);
  const groundE = (x, z) => (EARTH.ground ? EARTH.ground(wrapE(x), wrapE(z)) : 0);
  const upAt = (wd, e, out) => (wd.flat ? out.set(0, 1, 0) : out.copy(e).normalize());
  let camG = null;   // the camera, in the game's coordinates (a thing on the Earth is drawn at its nearest copy)
  const onGround = (wd, e, out) => { if (wd.flat) return out.set(e.x, groundE(e.x, e.z), e.z); const l = 1 / e.length(); const x = e.x * l, y = e.y * l, z = e.z * l; return out.set(x, y, z).multiplyScalar(radiusAt(x, y, z, wd.r, wd.lat)); };
  // the light column of one vehicle (see BEAM_VERT)
  const beams = [];
  const beamGeo = (() => { const NB = 6, NV = (NB + 1) * 2 + 4, q = new Float32Array(NV * 2), hh = new Float32Array(NV * 2), idx = [];
    for (let i = 0; i <= NB; i++) { q[i * 4] = q[i * 4 + 2] = i / NB; q[i * 4 + 1] = -1; q[i * 4 + 3] = 1; }
    for (let i = 0; i < NB; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    const h0 = (NB + 1) * 2; [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach((c, i) => { q[(h0 + i) * 2] = -1; hh[(h0 + i) * 2] = c[0]; hh[(h0 + i) * 2 + 1] = c[1]; });
    idx.push(h0, h0 + 1, h0 + 2, h0 + 1, h0 + 3, h0 + 2);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NV * 3), 3));
    g.setAttribute('aQ', new THREE.BufferAttribute(q, 2)); g.setAttribute('aH', new THREE.BufferAttribute(hh, 2)); g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new V3(), 1e12); return g; })();
  function makeBeam(v) {
    const uBase = { value: new V3() }, uAxis = { value: new V3(0, 1, 0) }, uBeam = { value: new THREE.Vector4(Math.max(220, Math.min(5000, 0.3 * v.wd.r)), 2.4, 0, 0) };
    const m = new THREE.Mesh(beamGeo, worldMaterial({ vert: BEAM_VERT, frag: BEAM_FRAG, uniforms: { ...U, uBase, uAxis, uBeam }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation }));
    m.frustumCulled = false; m.renderOrder = 28; m.visible = false; beams.push(m);
    v.beam = { mesh: m, uBase, uAxis, uBeam, on: 0 };
  }
  const shadeGeo = new THREE.PlaneGeometry(1, 1);
  const shadeMat = worldMaterial({ vert: SH_VERT, frag: SH_FRAG, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });
  const material = (uWh, uEar = { value: 0 }) => worldMaterial({ vert: VERT, frag: FRAG, side: THREE.DoubleSide, uniforms: { ...U, uWh, uEar } });
  // one rigid piece with its wheels (the vehicle itself, a trailer, a wagon): K = { build, wheels }
  function piece(K) {
    const B = builder(); K.build(B); const geo = B.done();
    const uWh = { value: Array.from({ length: NW }, () => new THREE.Vector4()) }, uEar = { value: 0 };
    const group = new THREE.Group(); group.add(new THREE.Mesh(geo, material(uWh, uEar))); group.visible = false; groups.push(group);
    const shade = new THREE.Mesh(shadeGeo, shadeMat); shade.rotation.x = -Math.PI / 2; shade.position.set(0, 0.07, K.mid || 0);
    shade.scale.setScalar(3.4 * (K.blob || 1.5)); shade.visible = false; shade.renderOrder = 2; group.add(shade);
    return { group, uWh, uEar, shade, wheels: K.wheels.map((w) => ({ x: w[0], z: w[1], r: w[2], steer: w[3] })), lift: new Float32Array(NW), roll: 0,
      uPos: new V3(), uQuat: new THREE.Quaternion(), tris: geo.attributes.position.count / 3, blob: K.blob };
  }
  // the pose kept in the universe, into the game's coordinates of this instant
  const pose = (p, wd) => { const g = F.toGame(p.group.position.copy(p.uPos));
    if (wd && wd.flat && camG) { g.x += EARTH_W * Math.round((camG.x - g.x) / EARTH_W); g.z += EARTH_W * Math.round((camG.z - g.z) / EARTH_W); }
    if (F.turned) p.group.quaternion.copy(F.q).multiply(p.uQuat); else p.group.quaternion.copy(p.uQuat); };
  // forward f and up u (unit, at right angles) into a piece's turn
  const turnTo = (q, f, u) => { c.crossVectors(f, u).normalize(); d.crossVectors(c, f); return q.setFromRotationMatrix(mB.makeBasis(c, d, a.copy(f).multiplyScalar(-1))); };

  function make(id, kind, wd, dir, heading) {
    const K = KINDS[kind], p = piece(K);
    const v = Object.assign(p, {
      id, kind, name: K.name, world: wd.id, ridden: false,
      pos: new V3(), yaw: 0, seat: new V3(), seatLocal: new V3().fromArray(K.seat), sits: K.sits, size: K.size, top: K.top,
      wd, steer: 0, pPrev: new V3(), fPrev: new V3(0, 0, -1), fresh: true, tail: [], rail: null, s: 0,
      body: { x: 0, y: -1e9, z: 0, r: 0 },   // parked, it is a thing the duck bumps into (one of the game's solid spheres)
    });
    bodies.push(v.body);
    if (K.rail) {
      // a rail all the way round the world, through the point at `dir`, setting off along `heading`
      const n0 = dir.clone().normalize(), e1 = heading.clone().addScaledVector(n0, -heading.dot(n0)).normalize(), R = wd.r + TRACK.up;
      v.rail = { n0, e1, R, length: 2 * Math.PI * R,
        // s metres along it: where (pos), which way (tan), which way is up; all in the game's coordinates of this instant
        point(s, pos, tan, upv) { const t = s / R, cs = Math.cos(t), sn = Math.sin(t); a.copy(n0).multiplyScalar(cs).addScaledVector(e1, sn); if (upv) F.dirToGame(upv.copy(a)); if (tan) F.dirToGame(tan.copy(e1).multiplyScalar(cs).addScaledVector(n0, -sn)); if (pos) F.toGame(pos.copy(a).multiplyScalar(R).add(wd.c)); },
        // puts the engine there (what the game calls while it is ridden)
        place(s) { v.s = s; onRail(v, s); pose(v); },
      };
      onRail(v, 0);
    } else settle(v, dir, heading);
    for (const T of K.tail || []) { const t = piece(T); t.T = T; t.fresh = true; t.axle = new V3(); t.aPrev = new V3(); v.tail.push(t); }
    // with what it pulls: how far its end is behind its middle (for the camera)
    v.size = { ...K.size, behind: K.tail && K.tail.length ? (K.rail ? K.tail[K.tail.length - 1].gap + 2.2 : K.hitch[2] + 7.0) : K.size.length / 2 };
    v.hitch = K.hitch ? new V3().fromArray(K.hitch) : null;
    v.drove = false; makeBeam(v);
    list.push(v);
    return v;
  }
  // a piece on v's rail, its middle s metres along it
  function onRail(p, s, v = p) {
    const R = v.rail.R, t = s / R, cs = Math.cos(t), sn = Math.sin(t);
    up.copy(v.rail.n0).multiplyScalar(cs).addScaledVector(v.rail.e1, sn); fw.copy(v.rail.e1).multiplyScalar(cs).addScaledVector(v.rail.n0, -sn);
    p.uPos.copy(up).multiplyScalar(R).add(v.wd.c); turnTo(p.uQuat, fw, up);
  }
  // stand it on the ground of its world at the direction e (from the world's centre), heading along h as nearly as
  // the ground allows: four points under its wheels give how it lies
  function settle(v, e, h) {
    const wd = v.wd, S = v.size;
    upAt(wd, e, up); fw.copy(h).addScaledVector(up, -h.dot(up)).normalize(); sd.crossVectors(fw, up);
    onGround(wd, a.copy(e), o);
    onGround(wd, a.copy(o).addScaledVector(fw, S.wheelbase / 2), pf);
    onGround(wd, a.copy(o).addScaledVector(fw, -S.wheelbase / 2), pr);
    onGround(wd, a.copy(o).addScaledVector(sd, -S.track / 2), pl);
    onGround(wd, a.copy(o).addScaledVector(sd, S.track / 2), pq);
    b.copy(pf).sub(pr).normalize(); c.copy(pq).sub(pl).normalize(); d.crossVectors(c, b).normalize(); c.crossVectors(b, d);
    v.uQuat.setFromRotationMatrix(mB.makeBasis(c, d, a.copy(b).multiplyScalar(-1)));
    v.uPos.copy(pf).add(pr).add(pl).add(pq).multiplyScalar(0.25).add(wd.c);
    v.fresh = true;
  }
  // the game hands a vehicle back: pos = where its middle is, in the game's coordinates of this instant (left out:
  // where its group is). It keeps the way its group looks (the yaw is not read: no question of its sign), and
  // settles on the ground there.
  function park(id, pos, yaw) {
    const v = list.find((x) => x.id === id); if (!v) return;
    v.ridden = false;
    F.toUniverse(a.copy(pos || v.group.position)).sub(v.wd.c); const e = new V3().copy(a);
    if (v.rail) { v.s = Math.atan2(e.dot(v.rail.e1), e.dot(v.rail.n0)) * v.rail.R; onRail(v, v.s); return; }
    F.dirToUniverse(b.set(0, 0, -1).applyQuaternion(v.group.quaternion));
    settle(v, e, new V3().copy(b));
  }
  function summon(id, cur, pos, yaw) {
    const v = list.find((x) => x.id === id); if (!v || v.rail || !cur) return null;
    v.wd = cur; v.world = cur.id; v.ridden = false; v.speed = 0; v.drove = true;   // (brought along: no light column)
    v.uEar.value = cur.flat ? 1 : 0; v.shade.visible = !!cur.flat;
    for (const t of v.tail) { t.uEar.value = v.uEar.value; t.shade.visible = !!cur.flat; }
    F.toUniverse(a.copy(pos)).sub(cur.c); const e = new V3().copy(a);
    F.dirToUniverse(b.set(-Math.sin(yaw), 0, -Math.cos(yaw)));
    settle(v, e, new V3().copy(b));
    for (const t of v.tail) t.fresh = true;
    pose(v, cur);
    return v;
  }
  // a piece's wheels: they roll by `run` metres and each rides on the ground under it (not on a rail)
  function wheels(p, wd, run, steer, dt, rail) {
    if (Math.abs(run) < 40) p.roll -= run;
    for (let i = 0; i < p.wheels.length; i++) {
      const w = p.wheels[i]; let t = 0;
      if (!rail) {
        a.set(w.x, w.r, w.z).applyQuaternion(p.uQuat).add(p.uPos).sub(wd.c);
        const l = a.length(); t = Math.max(-0.3, Math.min(0.3, wd.flat ? groundE(a.x, a.z) + w.r - a.y : radiusAt(a.x / l, a.y / l, a.z / l, wd.r, wd.lat) + w.r - l));
      }
      p.lift[i] = dt > 0 ? damp(p.lift[i], t, 18, dt) : t;
      p.uWh.value[i].set(w.steer * steer, p.roll / w.r, p.lift[i], 0);
    }
  }

  // ---- the rail's track, drawn round the camera: lengths of track, and a pier under each where the ground falls away
  const NT = 150;
  let track = null;
  function makeTrack() {
    const B = builder(); TRACK.build(B);
    const none = { value: Array.from({ length: NW }, () => new THREE.Vector4()) };
    const m = new THREE.InstancedMesh(B.done(), material(none), NT); m.frustumCulled = false; m.visible = false;
    const B2 = builder(); B2.box(0.6, 1, 0.6, 0, [0.35, 0.12, 0.08], 0, [0, -0.5, 0]);
    const p = new THREE.InstancedMesh(B2.done(), material(none), NT); p.frustumCulled = false; p.visible = false;
    groups.push(m, p);
    return { m, p, at: 1e30, rev: -1, v: null };
  }
  const tm = new THREE.Matrix4(), tq = new THREE.Quaternion(), tp = new V3(), ts = new V3();
  function drawTrack(v, camera) {
    const wd = v.wd, R = v.rail.R, L = TRACK.len;
    F.toUniverse(a.copy(camera.position)).sub(wd.c);
    const side = Math.abs(a.dot(b.crossVectors(v.rail.n0, v.rail.e1)));
    if (side > 2500 || a.length() > R + 2500) { track.m.visible = track.p.visible = false; return; }
    const k0 = Math.round(Math.atan2(a.dot(v.rail.e1), a.dot(v.rail.n0)) * R / L);
    track.m.visible = true;
    if (k0 === track.at && F.rev === track.rev && track.v === v) return;
    track.at = k0; track.rev = F.rev; track.v = v;
    let np = 0;
    for (let i = 0; i < NT; i++) {
      const t = (k0 + i - NT / 2) * L / R, cs = Math.cos(t), sn = Math.sin(t);
      up.copy(v.rail.n0).multiplyScalar(cs).addScaledVector(v.rail.e1, sn); fw.copy(v.rail.e1).multiplyScalar(cs).addScaledVector(v.rail.n0, -sn);
      const gap = R - 0.5 - radiusAt(up.x, up.y, up.z, wd.r, wd.lat);
      turnTo(tq, fw, up); if (F.turned) tq.premultiply(F.q);
      F.toGame(tp.copy(up).multiplyScalar(R).add(wd.c));
      track.m.setMatrixAt(i, tm.compose(tp, tq, ONE));
      if (gap > 0.6) { F.toGame(tp.copy(up).multiplyScalar(R - 0.5).add(wd.c)); track.p.setMatrixAt(np++, tm.compose(tp, tq, ts.set(1, gap, 1))); }
    }
    track.m.instanceMatrix.needsUpdate = true; track.p.count = np; track.p.visible = np > 0; track.p.instanceMatrix.needsUpdate = true;
  }

  const cars = U.uCars.value;
  // cur: the world whose frame the game is in (or null); once a frame, after the game has moved what it rides
  // earth: the camera is low over the Earth, where the vehicles brought there show
  // driven: the ids of the vehicles the player has driven (a Set or an array from the game's save), or nothing
  function update(dt, camera, cur, earth = false, driven = null) {
    let nc = 0, railed = false, lampD = 1e9;
    camG = camera.position;
    U.uLamp.value.w = 0;
    // the light columns of the vehicles never driven
    for (const v of list) {
      const B = v.beam; if (!B) continue;
      if (v.ridden || (driven && (driven.has ? driven.has(v.id) : driven.includes(v.id)))) v.drove = true;
      let want = 0;
      if (v.wd.flat) { B.on = 0; B.mesh.visible = false; continue; }
      F.toGame(a.copy(v.uPos)).sub(camera.position);
      if (!v.drove) {
        const dist = a.length(), far = 4 * v.wd.r + 30000;   // it shows from where the world is a disc in the sky
        want = sstepJ(far, far * 0.6, dist) * sstepJ(18, 70, dist);
      }
      B.on = dt > 0 ? damp(B.on, want, 3, dt) : want;
      B.mesh.visible = B.on > 0.004;
      if (B.mesh.visible) { B.uBase.value.copy(a); F.dirToGame(B.uAxis.value.copy(v.uPos).sub(v.wd.c).normalize()); B.uBeam.value.z = B.on; }
    }
    for (const v of list) {
      const g = v.group;
      v.body.r = 0; v.body.y = -1e9;
      if (v.wd.flat ? !earth : (!cur || cur.id !== v.world)) { g.visible = false; v.fresh = true; for (const t of v.tail) { t.group.visible = false; t.fresh = true; } continue; }
      if (!v.ridden) pose(v, v.wd);
      else {   // where the game has taken it
        F.toUniverse(v.uPos.copy(g.position)); v.uQuat.copy(F.qi).multiply(g.quaternion);
        if (v.rail) { a.copy(v.uPos).sub(v.wd.c); v.s = Math.atan2(a.dot(v.rail.e1), a.dot(v.rail.n0)) * v.rail.R; }
      }
      if (v.rail) { railed = true; drawTrack(v, camera); }
      v.pos.copy(g.position);
      fw.set(0, 0, -1).applyQuaternion(g.quaternion); v.yaw = Math.atan2(fw.x, -fw.z);
      v.seat.copy(v.seatLocal).applyQuaternion(g.quaternion).add(g.position);
      const dist = g.position.distanceTo(camera.position);
      g.visible = dist < 3000;
      if (!g.visible) { v.fresh = true; for (const t of v.tail) { t.group.visible = false; t.fresh = true; } continue; }
      // ---- the wheels, from how the group has moved since the last frame (in the universe: the game's
      // coordinates may have been re-based in between)
      F.dirToUniverse(fw); up.set(0, 1, 0).applyQuaternion(v.uQuat);
      if (v.fresh) { v.pPrev.copy(v.uPos); v.fPrev.copy(fw); v.fresh = false; }
      const run = a.copy(v.uPos).sub(v.pPrev).dot(fw), turn = b.crossVectors(v.fPrev, fw).dot(up);
      v.pPrev.copy(v.uPos); v.fPrev.copy(fw);
      if (dt > 0 && Math.abs(run) > 0.004 && !v.rail) v.steer = damp(v.steer, Math.max(-0.6, Math.min(0.6, Math.atan(v.size.wheelbase * 0.5 * turn / run))), 10, dt);
      else if (dt > 0 && v.ridden) v.steer = damp(v.steer, 0, 1.5, dt);
      wheels(v, v.wd, run, v.steer, dt, !!v.rail);
      // its shadow on the ground (bodies.js), and its headlamps' light
      up.set(0, 1, 0).applyQuaternion(g.quaternion);
      if (dist < lampD) { lampD = dist; fw.set(0, 0, -1).applyQuaternion(g.quaternion); const h = v.size.length * 0.5;
        U.uLamp.value.set(g.position.x + fw.x * h + up.x, g.position.y + fw.y * h + up.y, g.position.z + fw.z * h + up.z, 1);
        U.uLampDir.value.copy(fw).addScaledVector(up, -0.16).normalize(); }
      if (nc < cars.length) cars[nc++].set(g.position.x + up.x * 0.7, g.position.y + up.y * 0.7, g.position.z + up.z * 0.7, v.blob);
      if (!v.ridden) { const bd = v.body, h = v.size.wheel + 0.55; bd.x = g.position.x + up.x * h; bd.y = g.position.y + up.y * h; bd.z = g.position.z + up.z * h; bd.r = v.size.width * 0.5; }
      // ---- what follows it
      for (const t of v.tail) {
        const T = t.T, wd = v.wd; let moved = 0;
        if (v.rail) { onRail(t, v.s - T.gap, v); moved = run; }
        else {
          // a trailer: its kingpin is held by the hitch; the middle of its axles is dragged after it along the ground
          const H = pf.copy(v.hitch).applyQuaternion(v.uQuat).add(v.uPos);
          if (t.fresh || H.distanceToSquared(t.axle) > 250000) { t.axle.set(0, 0, 1).applyQuaternion(v.uQuat).multiplyScalar(T.len).add(H); t.fresh = true; }
          o.copy(H).sub(t.axle); o.normalize(); t.axle.copy(H).addScaledVector(o, -T.len);
          onGround(wd, a.copy(t.axle).sub(wd.c), pr); upAt(wd, pr, up); t.axle.copy(pr).add(wd.c);
          if (t.fresh) t.aPrev.copy(t.axle);
          fw.copy(H).sub(t.axle).addScaledVector(up, -T.hk).normalize();
          turnTo(t.uQuat, fw, up.addScaledVector(fw, -up.dot(fw)).normalize());
          t.uPos.copy(H).addScaledVector(up, -T.hk);
          moved = a.copy(t.axle).sub(t.aPrev).dot(fw); t.aPrev.copy(t.axle);
        }
        t.fresh = false; t.group.visible = true; pose(t, wd);
        wheels(t, wd, moved, 0, dt, !!v.rail);
        if (nc < cars.length) { a.set(0, 0.7, T.mid).applyQuaternion(t.group.quaternion).add(t.group.position); cars[nc++].set(a.x, a.y, a.z, t.blob); }
      }
    }
    for (; nc < cars.length; nc++) cars[nc].w = 0;
    if (!railed && track) track.m.visible = track.p.visible = false;
  }
  // a plain drive, for tests (the game has its own): gas -1..1, steer -1..1 (left is positive)
  function drive(v, dt, steer, gas) {
    v.ridden = true; v.speed = damp(v.speed || 0, gas * v.top, 1.6, dt);
    if (v.rail) { v.rail.place(v.s + v.speed * dt); return; }
    fw.set(0, 0, -1).applyQuaternion(v.uQuat); upAt(v.wd, a.copy(v.uPos).sub(v.wd.c), up);
    fw.applyAxisAngle(up, steer * 0.55 * v.speed / v.size.wheelbase * dt);
    const e = new V3().copy(v.uPos).addScaledVector(fw, v.speed * dt).sub(v.wd.c), q0 = qt.copy(v.uQuat);
    settle(v, e, new V3().copy(fw)); v.fresh = false;
    v.uQuat.copy(q0.slerp(v.uQuat, Math.min(1, dt * 14)));
    pose(v, v.wd);
  }
  // the game's coordinates have just been turned by q, then moved by t: what the game holds (a ridden vehicle's
  // group) follows, like the duck; the parked ones are posed afresh every frame
  function warped(q, t) { for (const v of list) if (v.ridden) { v.group.position.applyQuaternion(q).add(t); v.group.quaternion.premultiply(q); } }
  const api = { list, groups, make: (...A) => { const v = make(...A); if (v.rail && !track) track = makeTrack(); return v; }, park, summon, update, drive, warped, kinds: KINDS, beams, earth: EARTH, onEarth: () => list.some((v) => v.wd.flat) };
  return api;
}
