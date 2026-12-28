// ============================================================================
// Renderer, render targets, post chain and adaptive resolution.
// The pipeline follows Abyssal Garden (MIT, Maksymilian Dendura): HDR scene target, animated water texture
// (caustics + surface slope), half-resolution light shafts, bloom chain, filmic composite; and its way of holding
// 60 fps: fewer pixels first, then a shorter draw distance. Shaders ported from its WGSL to GLSL ES 3.00.
// ============================================================================
import * as THREE from 'three';
import { sget, sset } from './store.js';
import { G, GLSL_COMMON, FS_VERT } from './shaderlib.js';
import { min, max, round, sqrt } from './math.js';

// ---------------------------------------------------------------- quality level, chosen before anything is built
// tier: 0 High, 1 Medium, 2 Low. localStorage.duckventure.q = "tier,pixels,detail"; .load is set while the world
// is built: still set on the next visit means that load crashed the tab, so this one runs a tier lower.
export function pickQuality() {
  const mob = matchMedia('(pointer:coarse)').matches, mem = navigator.deviceMemory;
  const keep = (k, v) => sset('duckventure.' + k, v);
  let sv = (sget('duckventure.q') || '').split(','), tier, bad = sget('duckventure.load');
  const forced = new URLSearchParams(location.search).get('q');
  tier = forced !== null ? +forced : sv[0] ? +sv[0] : mob ? (mem && mem <= 4 ? 2 : 1) : mem && mem <= 4 ? 2 : 0;
  if (bad && tier < 2 && forced === null) { sv = [++tier]; keep('q', tier); }
  return { tier, mob, keep, saved: sv, AA: tier > 1 ? 0 : tier ? 2 : 4, WATER: tier > 1 ? 256 : 512, RAYN: tier > 1 ? 10 : tier ? 16 : 28, DETAIL: tier > 1 ? 512 : 1024 };
}

const NOISE = /* glsl */`
float h31(vec3 p) { vec3 q = fract(p * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 h33(vec3 p) { vec3 q = fract(p * vec3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yxx) * q.zyx); }
`;
const HEAD = /* glsl */`precision highp float; precision highp int; in vec2 vUv; layout(location = 0) out highp vec4 fragColor;`;

// animated water texture: r = caustic, ba = surface slope
const F_WATER = (size) => HEAD + /* glsl */`
uniform float uTime;
const float TAU = 6.2831853;
float caus(vec2 uv, float t) {
  vec2 p = uv * TAU; vec2 i = p; float c = 0.;
  for (int n = 1; n <= 5; n++) {
    float tt = t * (1. - 3.5 / float(n));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    float s = sin(i.x + tt), k = cos(i.y + tt);
    c += abs(s * k) / (1.25 * sqrt(s * s + k * k) + 1e-4);
  }
  c = 1.17 - pow(c / 5., 1.4);
  return pow(abs(c), 8.);
}
const vec3 WK[10] = vec3[10](vec3(1., 2., 1.), vec3(-2., 1., .9), vec3(3., 1., .6), vec3(1., -4., .5), vec3(4., 3., .4),
  vec3(-3., 5., .32), vec3(6., -2., .28), vec3(5., 7., .2), vec3(-8., 3., .18), vec3(2., 11., .14));
void main() {
  vec2 uv = gl_FragCoord.xy / ${size}.; float t = uTime;
  float c = caus(uv, t * .45 + 23.);
  vec2 wu = uv + .02 * vec2(sin(TAU * (uv.y * 2. + .1 * t)), cos(TAU * (uv.x * 3. - .07 * t)));
  vec2 s = vec2(0.);
  for (int i = 0; i < 10; i++) {
    vec3 k = WK[i];
    s += k.xy * k.z * cos(dot(k.xy, wu) * TAU + t * (.5 + .35 * sqrt(length(k.xy))) * ((i & 1) == 0 ? 1. : -1.) + float(i) * 1.7);
  }
  fragColor = vec4(c, c, s * .06);
}`;

// rock detail texture (tileable): rg = slope, b = height, a = mottling
const F_DETAIL = (size) => HEAD + NOISE + /* glsl */`
float ss(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
float hp(vec2 p, float per) { return h31(vec3(p - per * floor(p / per), per)); }
float tn(vec2 p, float per) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
  return mix(mix(hp(i, per), hp(i + vec2(1., 0.), per), u.x), mix(hp(i + vec2(0., 1.), per), hp(i + vec2(1., 1.), per), u.x), u.y);
}
float tf(vec2 uv, float per, int n) { float a = .5, s = 0., pr = per; for (int i = 0; i < n; i++) { s += a * tn(uv * pr + float(i) * 7.3, pr); pr *= 2.; a *= .5; } return s / (1. - 2. * a); }
vec3 tw(vec2 p, float per) {
  vec2 i = floor(p), f = fract(p); vec2 d = vec2(9.); float id = 0.;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    vec2 o = vec2(float(x), float(y)); vec2 c = i + o; vec2 cw = c - per * floor(c / per);
    vec3 hh = h33(vec3(cw, per)); vec2 r = o + hh.xy - f; float l = dot(r, r);
    if (l < d.x) { d.y = d.x; d.x = l; id = hh.z; } else if (l < d.y) { d.y = l; }
  }
  return vec3(sqrt(d), id);
}
float H(vec2 uv) {
  vec2 wq = uv + .11 * (vec2(tf(uv, 3., 4), tf(uv + .5, 3., 4)) - .5);
  float f = tf(wq, 3., 8);
  float r1 = 1. - abs(tf(wq + 1.7, 5., 6) * 2. - 1.);
  float cr = min(abs(tf(wq + 4.1, 4., 5) * 2. - 1.) * 7., 1.);
  float cr2 = min(abs(tf(wq.yx + 2.3, 9., 4) * 2. - 1.) * 9., 1.);
  vec3 pt = tw(wq * 29., 29.);
  float pit = (1. - ss(.0, .34, pt.x)) * step(.62, pt.z);
  return f * .50 + r1 * r1 * .24 + cr * cr2 * .26 - pit * .07;
}
void main() {
  vec2 uv = gl_FragCoord.xy / ${size}.; float e = 1. / ${size}.;
  float h = H(uv);
  float gx = H(uv + vec2(e, 0.)) - H(uv - vec2(e, 0.)), gy = H(uv + vec2(0., e)) - H(uv - vec2(0., e));
  vec2 s = clamp(vec2(gx, gy) * ${size}. * .5 * .075, vec2(-1.), vec2(1.));
  fragColor = vec4(-s * .5 + .5, h, tf(uv + 3.7, 3., 5));
}`;

// bloom chain
const F_DOWN0 = HEAD + /* glsl */`
uniform sampler2D t; uniform vec2 e;
// a NaN or Inf texel (one bad pixel of any scene shader) would be smeared by the chain into a black square: dropped
// here with a bit test (an all-ones exponent), which no fast-math compiler can fold away as it may isnan()
bool bad(vec3 c) { return any(equal(floatBitsToUint(c) & uvec3(0x7f800000u), uvec3(0x7f800000u))); }
// and a negative colour (alpha over 1 under premultiplied blending makes one) is clamped to 0: with its largest
// channel at -1 or below, 1 / (1 + max) is infinite or negative and the chain made a NaN square from finite pixels
vec4 kar(vec3 c) { if (bad(c)) return vec4(0.); c = clamp(c, vec3(0.), vec3(24.)); float w = 1. / (1. + max(c.r, max(c.g, c.b))); return vec4(c * w, w); }
void main() {
  vec4 m = kar(texture(t, vUv + e * vec2(-1., -1.)).rgb) + kar(texture(t, vUv + e * vec2(1., -1.)).rgb)
         + kar(texture(t, vUv + e * vec2(-1., 1.)).rgb) + kar(texture(t, vUv + e * vec2(1., 1.)).rgb);
  if (m.a <= 0.) { fragColor = vec4(0., 0., 0., 1.); return; }
  fragColor = vec4(m.rgb / m.a, 1.);
}`;
const F_DOWN = HEAD + /* glsl */`
uniform sampler2D t; uniform vec2 e;
void main() { fragColor = (texture(t, vUv + e * vec2(-1., -1.)) + texture(t, vUv + e * vec2(1., -1.)) + texture(t, vUv + e * vec2(-1., 1.)) + texture(t, vUv + e * vec2(1., 1.))) * .25; }`;

// volumetric light shafts under water (half resolution): the caustic pattern carried down the sun direction
const F_RAYS = (n) => HEAD + GLSL_COMMON + /* glsl */`
uniform sampler2D tDepth;
uniform vec3 uCR, uCU, uCF;
uniform vec2 uNF;
uniform float uRays;
void main() {
  float dp = texture(tDepth, vUv).r;
  vec2 nd = vUv * 2. - 1.;
  vec3 rv = uCF + uCR * nd.x + uCU * nd.y; float rl = length(rv); vec3 rd = rv / rl;
  float zl = uNF.x * uNF.y / (uNF.y - dp * (uNF.y - uNF.x));
  float tm = min(zl * rl, 110.);
  if (rd.y > 1e-4) tm = min(tm, -uCam.y / rd.y);
  tm = max(tm, 0.);
  float dt = tm / ${n}.; float j = ign(gl_FragCoord.xy);
  vec3 acc = vec3(0.);
  for (int i = 0; i < ${n}; i++) {
    float t = (float(i) + j) * dt; vec3 p = uCam + rd * t;
    vec2 q = p.xz - uSun.xz * (p.y / uSun.y);
    float pat = ss(.95, 1.5, textureLod(uWaterTex, q / 27., 2.5).r) * ss(.8, 1.35, textureLod(uWaterTex, q.yx / 11. + .3, 2.).r);
    acc += exp(-SIG * t + KD * (p.y / uSun.y)) * (.02 + pat * 9.);
  }
  float mu = max(dot(rd, uSun), 0.); float ph = .2 + 2. * mu * mu * mu;
  fragColor = vec4(min(acc * dt * SIG * (WCOL + vec3(.04, .07, .05)) * SUNC * ph * uRays, vec3(20.)), zl);
}`;

// final composite: shafts, bloom, speed blur, exposure, vignette, filmic curve, dither
const F_POST = HEAD + /* glsl */`
uniform sampler2D tS, tR, tB;
uniform vec4 uFx;      // exposure, rays on, speed blur amount, flash
uniform vec4 uFx2;     // blur centre xy, bloom strength, vignette
uniform vec3 uRush;    // speed lines: strength, time, the picture's width over its height
float h11(float n) { return fract(sin(n * 127.1) * 43758.5453); }
uniform vec3 uTint;
uniform float uLift;  // the deep sea's warm blacks (0 above the water and in space)
uniform float uSat;   // FROM LAB: how much colour is kept (0.93; less in the storm)
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
vec3 tmap(vec3 x) { return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
void main() {
  vec2 uv = vUv;
  vec3 c;
  if (uFx.z > .002) {
    // speed: smear along the lines that run out from where we are heading
    vec2 dir = (uv - uFx2.xy) * uFx.z; float j = ign(gl_FragCoord.xy) - .5;
    c = vec3(0.);
    // the near end of the smear leans blue, the far end red: a little colour fringe that reads as speed
    for (int i = 0; i < 6; i++) { float t = (float(i) + .5) / 6.; c += texture(tS, uv - dir * ((float(i) + j) / 6.)).rgb * mix(vec3(1.), vec3(2. * t, 1., 2. - 2. * t), .6); }
    c /= 6.;
  } else c = texture(tS, uv).rgb;
  c += texture(tR, uv).rgb * uFx.y;
  vec3 bl = texture(tB, uv).rgb;
  // a NaN or Inf pixel left by a scene shader shows as a black or white dot: the bloom (made finite) stands in for it
  if (any(equal(floatBitsToUint(c) & uvec3(0x7f800000u), uvec3(0x7f800000u)))) c = bl;
  c = mix(c, bl, .06 * uFx2.z) + bl * .03 * uFx2.z;
  c = c * uFx.x * uTint + uFx.w;
  if (uRush.x > .01) {
    // speed lines: thin bright strokes that run out from where we are heading, more of them, longer and nearer the
    // middle as the speed and the gear go up
    vec2 p = (uv - uFx2.xy) * vec2(uRush.z, 1.);
    float r = length(p), a = atan(p.y, p.x) / 6.2831853 + .5, k = min(uRush.x, 1.6), s = 0.;
    for (int i = 0; i < 2; i++) {
      float n = i == 0 ? 64. : 117., q = a * n, id = floor(q), f = fract(q) - .5;
      float h = h11(id * 1.7 + float(i) * 7.), h2 = h11(id * 3.1 + 2.), h3 = h11(id * 5.3 + 9.);
      // each stroke flies outwards from the middle and fades (no flicker: it moves)
      float ph = fract(uRush.y * mix(1.1, 2.4, h) * (.7 + .5 * k) + h2 * 7.);
      float on = step(h3, .16 + .3 * min(k, 1.3));
      float head = mix(.16, 1.25, ph), tail = head - (.1 + .34 * k) * (.5 + ph);
      float len = smoothstep(tail, mix(tail, head, .7), r) * (1. - smoothstep(head, head + .03, r));
      float w = 1. - smoothstep(0., mix(.05, .15, h2), abs(f));
      s += on * len * w * sin(3.14159 * ph) * (i == 0 ? 1. : .6);
    }
    c += vec3(.9, .96, 1.) * s * (.26 + .3 * min(k, 1.5));
  }
  vec2 q = uv - .5;
  c *= 1. - dot(q, q) * uFx2.w;
  c = tmap(c);
  float l0 = dot(c, vec3(.2126, .7152, .0722));
  float l = mix(l0, l0 * l0 * (3. - 2. * l0), .55);
  c *= l / max(l0, 1e-4);
  c = mix(c, vec3(l), smoothstep(.55, 1., l) * .1);
  c = mix(vec3(l), c, uSat) + vec3(.008, .002, 0.) * uLift;
  c = pow(max(c, vec3(0.)), vec3(1. / 2.2));
  float n = ign(gl_FragCoord.xy) + ign(gl_FragCoord.xy + 37.) - 1.;
  fragColor = vec4(c + n / 255., 1.);
}`;

export function createGL(canvas, Q) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  const gl = renderer.getContext();
  if (!renderer.capabilities.isWebGL2) throw new Error('This game needs WebGL 2.', { cause: 1 });
  const hdrOK = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  if (!hdrOK) throw new Error('This device cannot draw to HDR textures.', { cause: 1 });
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = false;
  renderer.info.autoReset = false;
  renderer.setPixelRatio(1);
  renderer.sortObjects = true;

  const fsGeo = new THREE.BufferGeometry();
  fsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  const fsMesh = new THREE.Mesh(fsGeo); fsMesh.frustumCulled = false;
  const fsCam = new THREE.Camera();
  const mat = (frag, uniforms = {}, extra = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FS_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, ...extra });
  const pass = (m, target) => { fsMesh.material = m; renderer.setRenderTarget(target); renderer.render(fsMesh, fsCam); };
  const HF = THREE.HalfFloatType;
  const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: HF, format: THREE.RGBAFormat, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false, ...o });

  // ---- static + animated textures
  const waterRT = rt(Q.WATER, Q.WATER, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const mWater = mat(F_WATER(Q.WATER), { uTime: G.uTime });
  G.uWaterTex.value = waterRT.texture;
  const detailRT = new THREE.WebGLRenderTarget(Q.DETAIL, Q.DETAIL, { type: THREE.UnsignedByteType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  detailRT.texture.anisotropy = Q.tier > 1 ? 1 : min(8, renderer.capabilities.getMaxAnisotropy());
  pass(mat(F_DETAIL(Q.DETAIL)), detailRT);
  G.uDetailTex.value = detailRT.texture;

  // ---- resolution: the scene is drawn at `pix` pixels and scaled up to the window; frame() tunes it and the
  // draw distance scale `det` for 60 fps; both start where the last visit left them.
  // The most pixels each level draws (adapt() climbs to it whenever frames are short): before, every level shared
  // High's ceiling, so on a computer Medium drew the same 3.7 million pixels as High and Low climbed back to them.
  // Computer: High 2560 x 1440, Medium 1920 x 1080, Low 1280 x 720; phone: 1600 x 900, 1600 x 900, 960 x 540.
  const TI = min(max(Q.tier | 0, 0), 2), PIXMAX = Q.mob ? [1600 * 900, 1600 * 900, 960 * 540][TI] : [2560 * 1440, 1920 * 1080, 1280 * 720][TI], PIXMIN = Q.mob ? 22e4 : 4e5, DETMIN = 0.45;
  const st = { W: 0, H: 0, DW: 0, DH: 0, pix: min(PIXMAX, +Q.saved[1] || (Q.tier > 1 ? 41e4 : Q.mob ? 1280 * 720 : PIXMAX)), det: +Q.saved[2] || 1, fixed: false };
  let dynN = 0, dynT = 0, dynBad = 0, dynOk = 0, dynWait = 3, dynLong = 0, dynCool = 0, dynMiss = 0, dynFast = null;
  let sceneRT = null, raysRT = null, bloom = [];
  const NB = Q.tier > 1 ? 4 : 5;
  const mRays = mat(F_RAYS(Q.RAYN), { ...G, tDepth: { value: null }, uCR: { value: new THREE.Vector3() }, uCU: { value: new THREE.Vector3() }, uCF: { value: new THREE.Vector3() }, uNF: { value: new THREE.Vector2(0.2, 500) }, uRays: { value: 0.54 } });
  const mDown0 = mat(F_DOWN0, { t: { value: null }, e: { value: new THREE.Vector2() } });
  const mDown = mat(F_DOWN, { t: { value: null }, e: { value: new THREE.Vector2() } });
  const mUp = mat(F_DOWN, { t: { value: null }, e: { value: new THREE.Vector2() } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true });
  const mPost = mat(F_POST, { tS: { value: null }, tR: { value: null }, tB: { value: null }, uFx: { value: new THREE.Vector4(0.62, 1, 0, 0) }, uFx2: { value: new THREE.Vector4(0.5, 0.5, 1, 0.55) }, uRush: { value: new THREE.Vector3(0, 0, 1) }, uLift: { value: 1 }, uSat: { value: 0.93 }, uTint: { value: new THREE.Vector3(1, 1, 1) } });

  function resize() {
    const dpr = min(devicePixelRatio || 1, 3);
    st.DW = max(2, round(canvas.clientWidth * dpr)); st.DH = max(2, round(canvas.clientHeight * dpr));
    const s = min(1, sqrt(st.pix / (st.DW * st.DH)));
    const w = max(2, round(st.DW * s) & ~1), h = max(2, round(st.DH * s) & ~1);
    if (w === st.W && h === st.H) return false;
    dynN = 0; dynT = -300; // let the new size settle before measuring again
    st.W = w; st.H = h;
    renderer.setSize(w, h, false);
    for (const t of [sceneRT, raysRT, ...bloom]) if (t) { t.depthTexture?.dispose(); t.dispose(); }
    const depthTexture = new THREE.DepthTexture(w, h); depthTexture.type = THREE.UnsignedIntType;
    depthTexture.minFilter = depthTexture.magFilter = THREE.NearestFilter;
    sceneRT = rt(w, h, { depthBuffer: true, depthTexture, samples: Q.AA });
    raysRT = rt(w >> 1, h >> 1);
    bloom = [];
    for (let i = 0; i < NB; i++) bloom.push(rt(max(1, w >> (i + 1)), max(1, h >> (i + 1))));
    G.uRes.value.set(w, h, 1 / w, 1 / h);
    return true;
  }

  // Dynamic resolution for 60 fps, after Abyssal Garden's frame(): every second, scale the load by k.
  // Slow for two periods in a row means fewer pixels (and twice as long before trying to go back up); at the
  // display's rate there is no telling if there is room, so try a little more now and then.
  // step: when play is capped (one callback in 2 at 120 Hz), the cap's interval. A capped frame is then judged by
  // whether it missed that step (a gap over 1.4 steps), not by the window's average: an even 16.7 ms frame is only
  // 0.9 ms under the 17.6 ms line, and a busy computer's jitter around it took the picture down to its floor.
  function adapt(dtr, fast, step = 0) {
    if (st.fixed || dtr >= 1e3) return;
    if (fast !== dynFast) { dynFast = fast; dynN = dynMiss = dynBad = 0; dynT = -1500; dynLong = 0; }
    if (dynCool > 0) { dynCool -= dtr; return; }
    if (dtr > 60 && ++dynLong < 4) return;
    if (step && dtr > step * 1.4 && dynT >= 0) dynMiss++;
    if ((dynT += dtr) > 0 && (dynN++, dynT > (fast ? 400 : 1000))) {
      const a = dynT / dynN, miss = dynMiss / dynN; let k = 1;
      if (step ? miss > 0.1 : a > 17.6) { dynOk = 0; if (++dynBad > 1) { k = step ? max(0.7, 1 - miss) : 15 / a; dynBad = 0; dynWait = min(dynWait * 2, 60); } }
      else { dynBad = 0; if (!step && a < 12.5) k = 15 / a; else if (++dynOk > dynWait) { k = 1.17; dynOk = 0; } }
      k = k < 0.5 ? 0.5 : k > 1.7 ? 1.7 : k;
      const top = min(PIXMAX, st.DW * st.DH), mid = max(top / 2, PIXMIN), was = st.pix + st.det;
      // too slow: pixels down to `mid` first, then draw distance, then the remaining pixels; faster goes back the same way
      if (k < 1 ? st.pix > mid || st.det <= DETMIN : st.pix < mid || st.det >= 1) {
        const end = k < 1 ? (st.det > DETMIN ? mid : PIXMIN) : st.det < 1 ? mid : top;
        st.pix *= k; if (k < 1 ? st.pix < end : st.pix > end) st.pix = end;
      } else { st.det *= sqrt(k); st.det = st.det < DETMIN ? DETMIN : st.det > 1 ? 1 : st.det; }
      if (was !== st.pix + st.det) Q.keep('q', [Q.tier, st.pix < top ? st.pix | 0 : '', st.det]);
      dynN = dynT = dynMiss = 0; dynLong = 0; if (resize()) dynCool = 500;
    }
    G.uDet.value = st.det;
  }

  const fx = { water: true, exposure: 0.62, rays: 1, raysAmt: 0.54, blur: 0, blurX: 0.5, blurY: 0.5, rush: 0, flash: 0, bloom: 1, vignette: 0.55, tint: mPost.uniforms.uTint.value, lift: mPost.uniforms.uLift, sat: mPost.uniforms.uSat };
  const v3 = new THREE.Vector3();

  // one frame: water texture, the scene into the HDR target, then the post chain to the canvas
  let waterN = 0;
  function frame(scene, camera) {
    renderer.info.reset();
    // the animated water texture (512 px, 5 caustic loops + 10 waves a texel, then its mipmaps): every other frame is
    // enough for its slow drift, and none while the sea is not drawn (another world, or the planet covers it)
    if (fx.water && (waterN++ & 1) === 0) pass(mWater, waterRT);
    renderer.setRenderTarget(sceneRT);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    renderer.render(scene, camera);
    const under = camera.position.y < 0 && fx.rays > 0;
    if (under) {
      const u = mRays.uniforms, e = camera.matrixWorld.elements, th = Math.tan(camera.fov * Math.PI / 360);
      u.tDepth.value = sceneRT.depthTexture;
      u.uCR.value.set(e[0], e[1], e[2]).multiplyScalar(th * camera.aspect);
      u.uCU.value.set(e[4], e[5], e[6]).multiplyScalar(th);
      u.uCF.value.set(-e[8], -e[9], -e[10]);
      u.uNF.value.set(camera.near, camera.far);
      u.uRays.value = fx.raysAmt;
      pass(mRays, raysRT);
    }
    // bloom: scene -> b0 -> ... -> bN ; up: bN -> bN-1 (additive) ... -> b0
    for (let i = 0; i < NB; i++) {
      const src = i ? bloom[i - 1] : sceneRT, m = i ? mDown : mDown0;
      m.uniforms.t.value = src.texture; m.uniforms.e.value.set(0.5 / bloom[i].width, 0.5 / bloom[i].height);
      pass(m, bloom[i]);
    }
    for (let i = NB - 1; i > 0; i--) {
      mUp.uniforms.t.value = bloom[i].texture; mUp.uniforms.e.value.set(0.75 / bloom[i].width, 0.75 / bloom[i].height);
      pass(mUp, bloom[i - 1]);
    }
    const p = mPost.uniforms;
    p.tS.value = sceneRT.texture; p.tR.value = raysRT.texture; p.tB.value = bloom[0].texture;
    p.uFx.value.set(fx.exposure, under ? 1 : 0, fx.blur, fx.flash);
    p.uFx2.value.set(fx.blurX, fx.blurY, fx.bloom, fx.vignette);
    p.uRush.value.set(fx.rush, (performance.now() * 0.001) % 600, st.W / max(st.H, 1));
    pass(mPost, null);
  }
  // a plain pass-through frame for a scene that draws straight to the canvas (the petting room)
  function toScreen() { renderer.setRenderTarget(null); }

  resize();
  return { renderer, gl, st, fx, resize, adapt, frame, toScreen, pass, mat, rt, v3 };
}
