import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL, KM } from './common.js';

const sstep = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };

const VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in vec4 iA;   // its middle as seen from the camera (the game's axes); how far it has made itself (0..1)
in vec4 iB;   // half its width, as a vector; its kind (0 galaxy, 1 cloud of colours, 2 curtain of light, 3 drawing) + a random number
in vec4 iC;   // half its height, as a vector; how bright (0: not there)
in vec4 iD;   // its colour; a drawing: which one
out vec2 vUv; flat out vec4 vK; flat out vec4 vC;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.;
  // the whole card is brought nearer by one factor (its middle's): its picture is the same, and it stays this side
  // of the far plane
  float d = length(iA.xyz), k = squeeze(d) / d;
  vec4 c = projectionMatrix * vec4(mat3(viewMatrix) * ((iA.xyz + iB.xyz * q.x + iC.xyz * q.y) * k), 1.);
  c.z = min(c.z, c.w * .999999);
  if (iC.w <= 0.) c = vec4(2., 2., 2., 1.);
  gl_Position = c; vUv = q; vK = vec4(floor(iB.w), fract(iB.w), iA.w, iC.w); vC = iD;
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
in vec2 vUv; flat in vec4 vK; flat in vec4 vC;
uniform vec4 uSeg[48];   // the drawings' strokes, 16 to a drawing: from xy to zw (x = 9: no more)
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0., 1.)); }
void main() {
  vec2 p = vUv; float f = vK.z, sd = vK.y, r = length(p); vec3 col = vec3(0.);
  int kind = int(vK.x + .5);
  if (kind == 0) {
    // a galaxy seen at a slant: a bright heart, two arms that wind out of it as it makes itself
    vec2 g = vec2(p.x, p.y / (.34 + .5 * sd)); float rr = length(g), a = atan(g.y, g.x);
    float arm = pow(.5 + .5 * cos(2. * a + uTime * .02 - 7. * f * log(max(rr, .02)) + sd * 6.), 2.5);
    vec4 n = texture(uMap, g * 1.3 + sd * 7.);
    float disc = exp(-rr * 3.4) * ss(.2 + .8 * f, .05 + .65 * f, rr);
    float I = exp(-rr * rr * 70.) * 2.5 * f + disc * (.2 + 2.2 * arm * (.35 + n.g)) + pow(n.a, 9.) * disc * 6.;
    col = (mix(vC.rgb, vec3(1., .93, .8), exp(-rr * 7.)) + vec3(.9, .45, .6) * (pow(n.b, 3.) * arm)) * I;
  } else if (kind == 1) {
    // a cloud of colours, like a painting: wisps of two colours with dark lanes through them; it blooms from its middle
    vec4 n1 = texture(uMap, p * .31 + sd * 3.), n2 = texture(uMap, p * .83 + sd * 5. + vec2(uTime * .002, 0.)), n3 = texture(uMap, p * 2.3 + sd);
    float wisp = n1.b * n2.b; wisp = wisp * wisp * 3.4;
    float fall = exp(-r * r * 2.4) * ss(1., .62, r), open = ss(f * 1.3, f * 1.3 - .45, r);
    vec3 c = mix(vC.rgb, vC.brg, ss(.32, .68, n1.g)) * (wisp * (.3 + .7 * ss(.3, .62, n2.g))) + vec3(1., .82, .55) * (wisp * wisp * .35);
    col = (c * 1.5 + vec3(1., .95, .9) * (pow(n3.a, 10.) * 3. * wisp)) * fall * open;
  } else if (kind == 2) {
    // a curtain of light, as the northern lights: it unrolls along its length; folds, rays, green low, violet high
    float x = p.x * .5 + .5, y = p.y * .5 + .5;
    float fold = .16 * sin(x * 13. + uTime * .21 + sd * 9.) + .07 * sin(x * 31. - uTime * .33);
    float base = .14 + fold * .5, h = (y - base) / (1. - base);
    vec4 n = texture(uMap, vec2(x * 2.6 + fold * .4 + sd, uTime * .013));
    float rays = .10 + 1.5 * n.g * n.a + 1.1 * pow(texture(uMap, vec2(x * 9. + fold, sd + uTime * .02)).b, 3.);
    float I = ss(0., .11, h) * exp(-h * (1.7 + 2.2 * n.b)) * rays * ss(f * 1.15, f * 1.15 - .15, x) * ss(0., .06, x) * ss(1., .9, x) * ss(1., .75, y);
    vec3 low = mix(vec3(.20, 1., .48), vec3(.15, .85, .95), ss(.35, .7, n.b));
    col = (mix(low, mix(vec3(.2, .6, 1.), vec3(.78, .35, 1.), ss(.3, .9, h)), ss(.04, .5, h)) + vec3(1., .45, .7) * (.35 * ss(.55, 1., h))) * (I * .8);
  } else {
    // a drawing among the stars: its strokes trace themselves one after another, a star at every corner
    int i0 = int(vC.w + .5) * 16; float I = 0., pts = 0., w = max(.008, fwidth(p.x) * 1.3);
    for (int i = 0; i < 16; i++) {
      vec4 sg = uSeg[i0 + i]; if (sg.x > 8.) break;
      float g = sat(f * 17. - float(i)); if (g <= 0.) break;
      vec2 b = mix(sg.xy, sg.zw, g); float dl = seg(p, sg.xy, b);
      I = max(I, ss(w * 1.6, w * .4, dl) + .22 * exp(-dl * dl * 500.));
      vec2 e = p - sg.xy, e2 = p - b; float tw = .75 + .25 * sin(uTime * 2.3 + float(i) * 1.7);
      pts = max(pts, max(exp(-dot(e, e) * 1400.), exp(-dot(e2, e2) * 1400.) * (g < 1. ? 1.6 : 1.)) * tw);
    }
    col = vC.rgb * (I * .8) + vec3(1., .97, .9) * (pts * 3.2);
  }
  fragColor = vec4(min(col * (vK.w * uSp.w), vec3(12.)), 0.);
}`;

// ---- the drawings, each within -0.85..0.85 (strokes join end to end where a number is not repeated)
const line = (pts) => { const o = []; for (let i = 0; i + 1 < pts.length; i++) o.push([...pts[i], ...pts[i + 1]]); return o; };
const DRAWINGS = [
  // a boat under sail, on three waves
  [...line([[-0.70, -0.35], [0.70, -0.35], [0.50, -0.62], [-0.50, -0.62], [-0.70, -0.35]]), ...line([[0, -0.35], [0, 0.78], [0.55, -0.22], [0, -0.22]]),
    ...line([[0, 0.62], [-0.48, -0.22], [0, -0.22]]), ...line([[-0.80, -0.80], [-0.50, -0.72], [-0.20, -0.80], [0.10, -0.72], [0.40, -0.80], [0.70, -0.72]])],
  // a whale, blowing
  [...line([[-0.80, -0.05], [-0.62, 0.22], [-0.20, 0.36], [0.25, 0.24], [0.62, 0.06], [0.88, 0.36], [0.74, 0.08], [0.90, -0.14], [0.60, -0.04], [0.20, -0.28], [-0.30, -0.36], [-0.70, -0.24], [-0.80, -0.05]]),
    [-0.56, 0.02, -0.56, 0.02], [-0.30, 0.44, -0.37, 0.68], [-0.30, 0.44, -0.20, 0.70]],
  // a duck
  [...line([[-0.80, 0.12], [-0.52, -0.08], [-0.58, -0.42], [0.18, -0.52], [0.56, -0.26], [0.42, 0.12], [0.44, 0.36], [0.78, 0.40], [0.50, 0.52], [0.36, 0.74], [0.10, 0.62], [0.14, 0.20], [-0.20, 0.06], [-0.80, 0.12]]),
    [0.34, 0.56, 0.34, 0.56]],
];

// L: the layout (the hole's place). The way runs from home (the universe's origin) to the hole.
export function createSights(U, F, L) {
  const V3 = THREE.Vector3, D = L.hole.c.length(), h = L.hole.c.clone().normalize();
  const e1 = new V3().crossVectors(h, new V3(0, 1, 0)).normalize(), e2 = new V3().crossVectors(h, e1).normalize();
  // each: share of the way, bearing round the way (radians), how far off it (km), half size (km), kind, colour or
  // drawing, [a curtain: half its length along the way (km)]
  const LIST = [
    [0.13, 0.6, 1050, 500, 3, [0.55, 0.80, 1.0, 0]],
    [0.25, 0.0, 720, 520, 2, [1, 1, 1, 0], 1350],
    [0.29, 3.14, 800, 560, 2, [1, 1, 1, 0], 1500],
    [0.37, 2.2, 1900, 1300, 0, [0.55, 0.70, 1.0, 0]],
    [0.45, -1.2, 1700, 1350, 1, [1.0, 0.42, 0.62, 0]],
    [0.52, 0.35, 1250, 600, 3, [0.60, 1.0, 0.85, 1]],
    [0.60, 1.57, 760, 540, 2, [1, 1, 1, 0], 1400],
    [0.62, -1.57, 820, 520, 2, [1, 1, 1, 0], 1250],
    [0.67, 3.7, 2000, 1500, 0, [1.0, 0.80, 0.50, 0]],
    [0.73, 1.2, 1650, 1300, 1, [0.45, 0.55, 1.0, 0]],
    [0.78, -2.5, 1250, 620, 3, [1.0, 0.86, 0.45, 2]],
    [0.80, 0.4, 1500, 900, 0, [0.80, 0.60, 1.0, 0]],
  ];
  const N = LIST.length;
  const items = LIST.map(([fr, phi, off, half, kind, col, len], i) => {
    const rad = e1.clone().multiplyScalar(Math.cos(phi)).addScaledVector(e2, Math.sin(phi));
    return { c: h.clone().multiplyScalar(fr * D).addScaledVector(rad, off * KM), s: fr * D, half: half * KM, kind, col, seed: (i * 0.37 + 0.11) % 1,
      wall: kind === 2 ? { u: h.clone().multiplyScalar(len * KM), v: new V3().crossVectors(h, rad).multiplyScalar(half * KM), s0: fr * D - len * KM } : null, formed: 0, bright: 0 };
  });
  const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(N * 16), 16); buf.setUsage(THREE.DynamicDrawUsage);
  const a = buf.array, g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); g.setIndex([0, 1, 2, 1, 3, 2]);
  ['iA', 'iB', 'iC', 'iD'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
  g.instanceCount = N; g.boundingSphere = new THREE.Sphere(new V3(), 1e9);
  const seg = []; for (let k = 0; k < 3; k++) for (let i = 0; i < 16; i++) { const s = DRAWINGS[k][i]; seg.push(s ? new THREE.Vector4(...s) : new THREE.Vector4(9, 0, 0, 0)); }
  const mesh = new THREE.Mesh(g, worldMaterial({ vert: VERT, frag: FRAG, uniforms: { ...U, uSeg: { value: seg } }, transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation }));
  mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.visible = false;
  const v = new V3(), w = new V3(), UP = new V3(0, 1, 0);
  const st = { shown: 0, made: 0, out: 0 };   // out: how much the duck is out on the way to the hole (0..1)
  // dt; camU, pU: the camera and the duck in the universe; speed: the duck's (m/s)
  function update(dt, camU, pU, speed) {
    const s = pU.dot(h), lat = v.copy(pU).addScaledVector(h, -s).length();
    // out on the way: more than 900 km from home along it, less than 4,500 km to its side, not yet at the hole
    const out = sstep(900 * KM, 1500 * KM, s) * sstep(4500 * KM, 3500 * KM, lat) * sstep(D - 600 * KM, D - 1400 * KM, s);
    const lead = Math.min(9000 * KM, Math.max(1900 * KM, speed * 10));   // made 10 s before the duck reaches it
    let any = 0, made = 0;
    for (let i = 0; i < N; i++) {
      const it = items[i], o = i * 16, on = out > 0 && s > (it.wall ? it.wall.s0 : it.s) - lead ? 1 : 0;
      // it makes itself in 3.5 s (a curtain, longer, in 6), and goes in 2 s once the duck has left the way
      it.formed = Math.max(0, Math.min(1, it.formed + (on ? dt / (it.wall ? 6 : 3.5) : out > 0 ? 0 : -dt / 2)));
      it.bright = it.formed > 0 ? out * Math.min(1, it.formed * 4) : 0;
      a[o + 11] = it.bright;
      if (it.bright <= 0) continue;
      any++; if (it.formed >= 1) made++;
      v.copy(it.c).sub(camU);
      if (it.wall) { F.dirToGame(w.copy(it.wall.u)); a[o + 4] = w.x; a[o + 5] = w.y; a[o + 6] = w.z; F.dirToGame(w.copy(it.wall.v)); a[o + 8] = w.x; a[o + 9] = w.y; a[o + 10] = w.z; }
      else {
        // a card that faces the duck, upright in the universe
        w.crossVectors(UP, v); if (w.lengthSq() < 1) w.set(1, 0, 0); w.normalize().multiplyScalar(it.half);
        const ux = w.x, uy = w.y, uz = w.z;
        w.crossVectors(v, w).normalize().multiplyScalar(it.half); F.dirToGame(w); a[o + 8] = w.x; a[o + 9] = w.y; a[o + 10] = w.z;
        F.dirToGame(w.set(ux, uy, uz)); a[o + 4] = w.x; a[o + 5] = w.y; a[o + 6] = w.z;
      }
      F.dirToGame(v); a[o] = v.x; a[o + 1] = v.y; a[o + 2] = v.z; a[o + 3] = it.formed;
      a[o + 7] = it.kind + it.seed * 0.98; a[o + 12] = it.col[0]; a[o + 13] = it.col[1]; a[o + 14] = it.col[2]; a[o + 15] = it.col[3];
    }
    mesh.visible = any > 0; st.shown = any; st.made = made; st.out = out;
    if (any) buf.needsUpdate = true;
  }
  return { mesh, update, st, items, tris: N * 2 };
}
