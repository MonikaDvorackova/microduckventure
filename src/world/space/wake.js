import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT } from './common.js';

const NS = 32;            // lengths of ribbon
const STERN = 1.45, DECK = 0.585;   // the hull's stern behind the duck, its deck under the duck's trunk (the game's boat, size 1)

const VERT = /* glsl */`
${GLSL_COMMON}
in vec2 aU;            // along the wake 0..1, across it -1..1
out vec2 vU;
void main() {
  vU = aU;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.);
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}${OUT}
in vec2 vU;
uniform vec4 uWake;    // amount, the wake's length over its width at the end, the boat's speed 0..1, a phase
// one small star in some of the cells of a grid
float sparks(vec2 q, float keep) {
  vec2 c = floor(q), f = fract(q);
  float h = hs(c.x * 17.3 + c.y * 71.7), h2 = hs(h * 91.3 + 3.1), h3 = hs(h2 * 37.1 + 1.7);
  vec2 d = f - (vec2(h, h2) * .64 + .18);
  float tw = .55 + .45 * sin(uTime * (5. + 9. * h3) + h * 60.);
  return step(1. - keep, h3) * exp(-dot(d, d) * 105.) * tw * (.35 + .65 * h2);
}
void main() {
  float u = sat(vU.x), v = clamp(vU.y, -1., 1.), av = abs(v);   // (kept inside their range: under 4x MSAA a quad thinner than a pixel gets its varyings from far outside it)
  float fade = ss(0., .02, u) * ss(1., .3, u);
  // the two lines of the V: thin and bright at the stern, breaking up into dashes down the wake
  float w = mix(.07, .2, u);
  float line = ss(1. - w, 1. - w * .5, av) * ss(1., 1. - w * .1, av);
  float dash = .35 + .65 * ss(.3 + .5 * u, .75, texture(uDetailTex, vec2(u * 2.3 - uWake.w * .35, v * .13 + .4)).b);
  // star dust between and along them: two layers of sparks that drift back, thicker near the lines
  float a = uWake.y;
  float s1 = sparks(vec2(u * 9. * a - uWake.w * 3., v * (2. + 5. * u)), .55);
  float s2 = sparks(vec2(u * 17. * a - uWake.w * 5. + 7.3, v * (3. + 9. * u) + 3.7), .4);
  float dust = (s1 + .8 * s2) * (.3 + .7 * av * av) * ss(1.02, .9, av);
  float veil = .22 * (1. - av * av) * ss(.45, .0, u);                     // a faint glow right behind the stern
  vec3 col = mix(vec3(1., .80, .46), vec3(.56, .79, 1.), ss(0., .65, u));
  float k = .3 + .7 * uWake.z;
  float I = uWake.x * fade * (1.5 * line * dash * exp(-u * 1.6) * k + 6.5 * dust * k + veil * uWake.z);
  fragColor = vec4(col * I, 0.);
}`;

// F: the frame (universe <-> game), so that the wake keeps its shape when the game moves or turns its coordinates
export function createWake(F) {
  const V3 = THREE.Vector3;
  const pos = new Float32Array((NS + 1) * 2 * 3), uv = new Float32Array((NS + 1) * 2 * 2), idx = [];
  for (let i = 0; i <= NS; i++) { uv[i * 4] = uv[i * 4 + 2] = i / NS; uv[i * 4 + 1] = -1; uv[i * 4 + 3] = 1; }
  for (let i = 0; i < NS; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  const pa = new THREE.BufferAttribute(pos, 3); pa.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', pa); g.setAttribute('aU', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new V3(), 1e9);
  const uWake = { value: new THREE.Vector4(0, 1, 0, 0) };
  const mat = worldMaterial({ vert: VERT, frag: FRAG, uniforms: { uWake }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 27; mesh.visible = false;

  // the boat's last headings, newest first, in the universe: which way it pointed and where its right side was
  const NH = 48, hist = Array.from({ length: NH }, () => ({ f: new V3(0, 0, -1), r: new V3(1, 0, 0), dt: 0 }));
  let head = 0, filled = 0, amount = 0, phase = 0;
  const f = new V3(), r = new V3(), up = new V3(), p = new V3(), d = new V3(), s = new V3(), UP = new V3(0, 1, 0), rPrev = new V3(1, 0, 0);

  // on: 0..1, how much of it shows (the boat is out, in space); P: the game's duck (pos, fwd, vel, top, gear, size)
  function update(dt, P, on) {
    amount += (on - amount) * Math.min(1, dt * 3);
    mesh.visible = amount > 0.01;
    // the heading and the right side, now (game coordinates), kept in the universe
    f.copy(P.fwd); if (f.lengthSq() < 1e-6) f.set(0, 0, -1); f.normalize();
    r.crossVectors(f, UP); if (r.lengthSq() < 0.01) r.copy(F.dirToGame(d.copy(rPrev))); r.normalize();
    head = (head + NH - 1) % NH; const h = hist[head];
    F.dirToUniverse(h.f.copy(f)); F.dirToUniverse(h.r.copy(r)); h.dt = dt; rPrev.copy(h.r); filled = Math.min(NH, filled + 1);
    if (!mesh.visible) return;
    const S = P.size || 1, sp = Math.min(1, Math.hypot(P.vel.x, P.vel.y, P.vel.z) / (P.top || 160)), gear = Math.max(0, (P.gear || 1) - 1);
    const len = S * (3.2 + 4.6 * sp + 0.5 * gear * sp), seg = len / NS, tau = 0.5 / NS;   // the ribbon spans half a second of headings; it ends before the camera, 9 m behind
    // from the stern, just under the deck
    up.crossVectors(r, f);
    p.copy(f).multiplyScalar(-STERN * S).addScaledVector(up, -DECK * 0.8 * S);
    let k = head, age = 0, t = 0;
    for (let i = 0; i <= NS; i++) {
      // the heading the boat had `i * tau` seconds ago
      while (t < i * tau && age < filled - 1) { t += hist[k].dt; k = (k + 1) % NH; age++; }
      const hh = hist[k];
      F.dirToGame(d.copy(hh.f)); F.dirToGame(s.copy(hh.r));
      const u = i / NS, w = S * (0.42 + 1.9 * Math.pow(u, 0.8) * (0.55 + 0.45 * sp));
      const o = i * 6;
      pos[o] = p.x - s.x * w; pos[o + 1] = p.y - s.y * w; pos[o + 2] = p.z - s.z * w;
      pos[o + 3] = p.x + s.x * w; pos[o + 4] = p.y + s.y * w; pos[o + 5] = p.z + s.z * w;
      p.addScaledVector(d, -seg);
    }
    pa.needsUpdate = true;
    mesh.position.copy(P.pos);
    phase += dt * (0.25 + 1.3 * sp); if (phase > 512) phase -= 512;
    uWake.value.set(amount, len / (S * 2 * (0.42 + 1.9 * (0.55 + 0.45 * sp))), sp, phase);
  }
  return { mesh, update, tris: NS * 2 };
}
