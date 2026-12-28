// The coat: shell fur on the outside of the duck's shells, with a comb field the hand writes into.
// Mechanisms copied from the cat study (NOTES.md): the fur keeps the trace of the hand (comb vector per vertex),
// lays flat with the grain and stands against it, is pressed flat under a pad and springs back (6.8 Hz, damping
// 0.71), and heals over seconds, faster at the end.
import * as THREE from 'three';
import { outerMask, splitOuter, buildFurSurface, VertexGrid } from './furgeo.js';
import { PAINT_GLSL, PAINT_GROUPS, paintGroupOf, VOXEL , PATTERN_GLSL, PATTERNS } from './paint.js';

export const MAX_CONTACTS = 4;

const VERT = /* glsl */`
attribute vec4 aFur;        // xyz: comb vector in local space (lean of the strands), w: compression (1 = flat)
attribute vec3 aGrain;      // rest lean
attribute float aLift;      // ruffle: stroked against the grain, the strands stand up and open
attribute float aShell;     // instanced, 0 root .. 1 tip
uniform float uLength, uSpread;
uniform vec4 uContact[${MAX_CONTACTS}];   // local position, radius
uniform vec4 uPush[${MAX_CONTACTS}];      // local drag vector, depth
uniform vec3 uSway;                       // local inertia lean
uniform mat3 uNormalWorld;
uniform vec3 uPBox;
varying vec3 vRoot, vWorld, vN, vT3, vPG;
varying float vT, vDent, vLift, vRuffle;
void main() {
  vec3 p = position, n = normal;
  float dent = 0.0;
  for (int i = 0; i < ${MAX_CONTACTS}; i++) {
    float r = uContact[i].w;
    if (r > 0.0) {
      vec3 d = p - uContact[i].xyz;
      float w = exp(-dot(d, d) / (r * r));
      p += uPush[i].xyz * w - n * (uPush[i].w * w);
      dent += w * step(0.00001, uPush[i].w);
    }
  }
  float t = aShell;
  float press = clamp(aFur.w, -0.35, 1.0);
  float h = uLength * (1.0 - 0.82 * press) * (1.0 + 0.24 * aLift);
  vec3 comb = aFur.xyz + uSway * (0.3 + 0.7 * t);
  float bend = min(length(comb), 1.4);
  // a strand leaves the skin along the normal and bends towards its comb vector
  vec3 dir = normalize(n * (1.0 - 0.42 * bend * t) + comb * (0.30 + 0.70 * t));
  vec3 tip = normalize(n * (1.0 - 0.42 * bend) + comb);
  p += dir * (h * t);
  vRoot = position; vT = t; vDent = dent; vLift = bend; vRuffle = aLift;
  vPG = (position - uPBox) * ${(1 / VOXEL).toFixed(4)};
  vec4 w4 = modelMatrix * vec4(p, 1.0);
  vWorld = w4.xyz;
  vN = normalize(uNormalWorld * n);
  vT3 = normalize(uNormalWorld * mix(dir, tip, 0.5));
  gl_Position = projectionMatrix * viewMatrix * w4;
}`;

const FRAG = /* glsl */`
precision highp float;
uniform float uDensity, uThick, uGloss, uSheen, uRootDark, uTime, uA2C;
uniform vec3 uCoat, uCoatTip;
uniform vec3 uSunDir, uSunCol, uSkyCol, uGroundCol;
uniform float uDebug, uHandK;
uniform vec4 uHand;
uniform vec3 uPDim; uniform vec4 uPAtlas;
varying vec3 vRoot, vWorld, vN, vT3, vPG;
varying float vT, vDent, vLift, vRuffle;
${PAINT_GLSL}
${PATTERN_GLSL}
float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
// One lattice of strands. A strand is a blob around a jittered point of its cell; because every shell reads the
// lattice at the strand's ROOT position, the blob becomes a column that follows the shells when they are combed.
float strand(vec3 q, float t, float k, float thick, out float sid) {
  vec3 cell = floor(q), f = fract(q) - 0.5;
  float h1 = hash13(cell + k * 17.0);
  vec3 j = (vec3(hash13(cell + 1.3), hash13(cell + 7.1), hash13(cell + 4.7)) - 0.5) * 0.5;
  float x = t / (0.45 + 0.55 * h1);                 // strands are not all the same length
  sid = h1;
  return x > 1.0 ? -1.0 : thick * (1.0 - 0.80 * x * x) - length(f - j);
}
void main() {
  float t = vT, sid = 0.5, alpha = 1.0;
  if (t > 0.0005) {
    float s1, s2;
    // the two lattices are turned by odd angles so that no flat face of the CAD shell lines up with their rows
    vec3 q = mat3(0.36, -0.80, 0.48, 0.48, 0.60, 0.64, -0.80, 0.0, 0.60) * vRoot * uDensity;
    vec3 q2 = mat3(0.60, 0.0, 0.80, -0.48, 0.80, 0.36, -0.64, -0.60, 0.48) * vRoot * (uDensity * 1.13) + vec3(0.5, 0.37, 0.71);
    float thick = uThick * (1.0 - 0.30 * vRuffle);
    float d1 = strand(q, t, 0.0, thick, s1), d2 = strand(q2, t, 1.0, thick, s2);
    float d = max(d1, d2); sid = d1 > d2 ? s1 : s2;
    float px = max(1e-4, length(fwidth(q)) * 0.6);
    alpha = clamp(d / px + 0.5, 0.0, 1.0);
    if (alpha < (uA2C > 0.5 ? 0.04 : 0.5)) discard;
  }
  vec3 N = normalize(vN), T = normalize(vT3), V = normalize(cameraPosition - vWorld), L = normalize(uSunDir);
  float occ = mix(uRootDark, 1.0, pow(t, 0.7));                        // strands shade each other near the skin
  occ *= 1.0 - 0.34 * clamp(vDent, 0.0, 1.0) * (1.0 - t * 0.4);
  occ *= 1.0 - 0.26 * vRuffle * (1.0 - 0.5 * t);                        // a ruffled coat shows its roots        // the pad darkens its dent
  vec3 coat = paintOver(mix(uCoat, uPattern.rgb, coatPattern(vPG)), paintAt(vPG, uPDim, uPAtlas));   // dyed strands: pattern and paint are read at the root
  vec3 albedo = mix(coat, coat * uCoatTip, t * t) * (0.88 + 0.24 * sid);
  float NdL = dot(N, L), wrap = clamp((NdL + 0.6) / 1.6, 0.0, 1.0);
  float TdL = dot(T, L), TdV = dot(T, V);
  float sTL = sqrt(max(0.0, 1.0 - TdL * TdL)), sTV = sqrt(max(0.0, 1.0 - TdV * TdV));
  // nap, the velvet effect: strands leaning towards the eye show their dark roots, strands leaning away show their
  // lit flanks. A stroke away from you leaves a light trail, a stroke towards you a dark one.
  vec3 leanT = T - N * dot(T, N), viewT = V - N * dot(V, N);
  float lean = length(leanT);
  float nap = 1.0 - 0.42 * dot(leanT, viewT / max(0.08, length(viewT))) + 0.10 * lean;
  float spec = pow(clamp(sTL * sTV - TdL * TdV, 0.0, 1.0), uGloss) * smoothstep(-0.2, 0.3, NdL) * (0.5 + 1.8 * lean);
  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.6);
  vec3 hemi = mix(uGroundCol, uSkyCol, 0.5 + 0.5 * N.y);
  vec3 col = albedo * hemi * occ
           + albedo * uSunCol * wrap * (0.50 + 0.50 * sTL) * occ * nap
           + uSunCol * spec * uSheen * t * (0.5 + 0.5 * sid)
           + albedo * (uSkyCol + 0.35 * uSunCol) * rim * 0.5 * (0.35 + 0.65 * t);
  vec3 hd = vWorld - uHand.xyz; col *= 1.0 - uHandK * exp(-dot(hd, hd) / (uHand.w * uHand.w));
  if (uDebug > 0.5) col = vec3(vLift, 0.5 + 0.5 * T.xy);
  gl_FragColor = vec4(col, uA2C > 0.5 ? alpha : 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const COAT_KINDS = {
  //            length m (at slider 0..1)   density (x the screen-fitted one)  thick  gloss sheen rootDark heal s  rest lean
  plush:   { len: [0.0018, 0.0100], density: 1.0, thick: 0.60, gloss: 14, sheen: 0.10, rootDark: 0.34, heal: 5.5, lean: 0.38 },
  feather: { len: [0.0035, 0.0150], density: 0.40, thick: 0.66, gloss: 34, sheen: 0.30, rootDark: 0.34, heal: 2.2, lean: 0.92 },
};

export class FurCoat {
  /**
   * @param duck the duck object ({ root, meshes })
   * @param opts { shells, maxEdge, lightUniforms, nodeOf(mesh) -> node name }
   */
  constructor(duck, opts = {}) {
    this.duck = duck;
    this.shells = opts.shells || 20;
    this.a2c = !!opts.alphaToCoverage;
    this.surfaces = [];
    this.kind = 'plush'; this.length = 0.5; this.fluff = 0.5;
    this.time = 0;
    const light = opts.lightUniforms || {
      uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.45).normalize() }, uSunCol: { value: new THREE.Color(1, 0.96, 0.9) },
      uSkyCol: { value: new THREE.Color(0.5, 0.55, 0.62) }, uGroundCol: { value: new THREE.Color(0.25, 0.22, 0.2) },
    };
    this.shared = {
      uLength: { value: 0.006 }, uSpread: { value: 0.5 }, uDensity: { value: 1250 }, uThick: { value: 0.46 },
      uGloss: { value: 14 }, uSheen: { value: 0.1 }, uRootDark: { value: 0.34 }, uTime: { value: 0 },
      uCoat: { value: new THREE.Color('#f2c230') }, uCoatTip: { value: new THREE.Color(1.2, 1.2, 1.2) },
      uPaint: (opts.paint && opts.paint.uPaint) || { value: null }, uPaintOn: (opts.paint && opts.paint.uPaintOn) || { value: 0 },
      uDebug: { value: 0 }, uA2C: { value: 0 },
      uHand: { value: new THREE.Vector4(0, 0, 0, 0.03) }, uHandK: { value: 0 },
      uPattern: { value: new THREE.Vector4(1, 1, 1, 0) },      // a hand's soft shadow (world position, radius; strength)
      uSunDir: light.uSunDir, uSunCol: light.uSunCol, uSkyCol: light.uSkyCol, uGroundCol: light.uGroundCol,
    };
    for (const mesh of duck.meshes) {
      if (mesh.userData.zone !== 'shell') continue;
      const node = opts.nodeOf ? opts.nodeOf(mesh) : (mesh.userData.node || mesh.parent.name);
      this.surfaces.push(this._buildSurface(mesh, node, opts.maxEdge || 0.003));
    }
    this.shared.uA2C.value = this.a2c ? 1 : 0;
    this.setCoat({ kind: 'plush', length: 0.45, fluff: 0.5, color: '#f2c230' });
  }

  _buildSurface(mesh, node, maxEdge) {
    const src = mesh.geometry, mask = outerMask(mesh, node, 'shell');
    mesh.userData.pickGeometry = src;      // picking keeps using the whole shell
    const { outer, rest } = splitOuter(mesh, mask);
    const surf = buildFurSurface(src.attributes.position.array, src.attributes.normal.array, outer, maxEdge);
    const n = surf.count;
    // the plastic mesh keeps only its inside and rim faces while the coat is on
    const plastic = src.clone(); plastic.setIndex(rest);
    // rest grain: towards the tail and down, in the tangent plane. Node frames differ, so the grain is defined in
    // the duck's frame and brought into this mesh's frame once.
    mesh.updateWorldMatrix(true, false); this.duck.root.updateWorldMatrix(true, false);
    const toLocal = new THREE.Matrix4().copy(mesh.matrixWorld).invert().multiply(this.duck.root.matrixWorld);
    const g = new THREE.Vector3(0, -0.55, -0.85).transformDirection(toLocal);   // duck frame: y up, z forward
    const grain = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) {
      const nx = surf.normal[3 * v], ny = surf.normal[3 * v + 1], nz = surf.normal[3 * v + 2];
      const d = g.x * nx + g.y * ny + g.z * nz;
      let x = g.x - d * nx, y = g.y - d * ny, z = g.z - d * nz; const l = Math.hypot(x, y, z);
      if (l > 0.05) { x /= l; y /= l; z /= l; } else { x = y = z = 0; }
      // a little disorder so the coat is not a perfect field
      const s = 0.82 + 0.36 * Math.abs(Math.sin(431.7 * surf.position[3 * v] + 77.1 * surf.position[3 * v + 1] + 613.3 * surf.position[3 * v + 2]));
      grain[3 * v] = x * s; grain[3 * v + 1] = y * s; grain[3 * v + 2] = z * s;
    }
    // a fixed random direction in the tangent plane per vertex: the disorder of a fluffy coat (tufts a few mm wide)
    const mess = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) {
      const a = Math.sin(v * 12.9898) * 43758.5453, th = (a - Math.floor(a)) * 6.2832, nx = surf.normal[3 * v], ny = surf.normal[3 * v + 1], nz = surf.normal[3 * v + 2];
      let tx = ny * 0.31 - nz * 0.95, ty = nz * 0.05 - nx * 0.31, tz = nx * 0.95 - ny * 0.05; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx, c = Math.cos(th), d = Math.sin(th);
      mess[3 * v] = tx * c + bx * d; mess[3 * v + 1] = ty * c + by * d; mess[3 * v + 2] = tz * c + bz * d;
    }
    const fur = new Float32Array(n * 4);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(surf.position, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(surf.normal, 3));
    geo.setAttribute('aGrain', new THREE.BufferAttribute(grain, 3));
    const furAttr = new THREE.BufferAttribute(fur, 4); furAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aFur', furAttr);
    const lift = new Float32Array(n), liftAttr = new THREE.BufferAttribute(lift, 1); liftAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aLift', liftAttr);
    geo.setIndex(new THREE.BufferAttribute(surf.index, 1));
    const shell = new Float32Array(this.shells);
    for (let i = 0; i < this.shells; i++) shell[i] = 1 - i / (this.shells - 1);   // tips first: early depth rejection
    geo.setAttribute('aShell', new THREE.InstancedBufferAttribute(shell, 1));
    geo.instanceCount = this.shells;
    geo.boundingSphere = src.boundingSphere ? src.boundingSphere.clone() : null;
    if (!geo.boundingSphere) { src.computeBoundingSphere(); geo.boundingSphere = src.boundingSphere.clone(); }
    geo.boundingSphere.radius += 0.03;
    const pg = PAINT_GROUPS[paintGroupOf(node)];
    const uniforms = {
      ...this.shared,
      uContact: { value: Array.from({ length: MAX_CONTACTS }, () => new THREE.Vector4()) },
      uPush: { value: Array.from({ length: MAX_CONTACTS }, () => new THREE.Vector4()) },
      uSway: { value: new THREE.Vector3() }, uNormalWorld: { value: new THREE.Matrix3() },
      uPBox: { value: new THREE.Vector3(...(pg ? pg.min : [0, 0, 0])) }, uPDim: { value: new THREE.Vector3(...(pg ? pg.dim : [0, 0, 0])) }, uPAtlas: { value: new THREE.Vector4(pg ? pg.x : 0, pg ? pg.y : 0, pg ? pg.cols : 1, 1) },
    };
    const material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, side: THREE.FrontSide, alphaToCoverage: !!this.a2c });
    const furMesh = new THREE.Mesh(geo, material);
    furMesh.name = `fur_${node}`; furMesh.frustumCulled = false;
    furMesh.position.copy(mesh.position); furMesh.quaternion.copy(mesh.quaternion); furMesh.scale.copy(mesh.scale);
    furMesh.onBeforeRender = () => { uniforms.uNormalWorld.value.getNormalMatrix(furMesh.matrixWorld); };
    mesh.parent.add(furMesh);
    return {
      node, mesh, furMesh, plastic, original: src, surf, n, grain, mess, rest: new Float32Array(n * 3), fur, furAttr, lift, liftAttr, uniforms,
      grid: new VertexGrid(surf.position, 0.005),
      press: new Float32Array(n), pressV: new Float32Array(n), target: new Float32Array(n),
      active: new Uint8Array(n), list: [], recovery: (() => { const r = new Float32Array(n); for (let v = 0; v < n; v++) r[v] = 1 + 0.25 * Math.sin(97.3 * surf.position[3 * v] + 311.7 * surf.position[3 * v + 2]); return r; })(),
      inv: new THREE.Matrix4(), sway: new THREE.Vector3(), swayV: new THREE.Vector3(), lastPos: null, lastVel: new THREE.Vector3(),
      dirty: true, visible: true,
    };
  }

  get vertexCount() { return this.surfaces.reduce((s, x) => s + x.n, 0); }
  get triangleCount() { return this.surfaces.reduce((s, x) => s + x.surf.index.length / 3, 0); }

  /** Strand size follows the screen: about 2.6 pixels per strand cell, so the coat never turns into sub-pixel noise. */
  setPixelScale(pxPerMetre) {
    this.pxPerMetre = pxPerMetre;
    const cells = Math.max(520, Math.min(2400, pxPerMetre / 2.6));
    this.shared.uDensity.value = cells * (this.densityScale || 1);
  }

  setShells(count) {
    count = Math.max(4, Math.min(this.shells, Math.round(count)));
    for (const s of this.surfaces) {
      const a = s.furMesh.geometry.attributes.aShell;
      for (let i = 0; i < count; i++) a.array[i] = 1 - i / (count - 1);
      a.needsUpdate = true; s.furMesh.geometry.instanceCount = count;
    }
    this.activeShells = count;
  }

  setCoat({ kind = this.kind, length = this.length, fluff = this.fluff, color, pattern, color2 } = {}) {
    const on = kind !== 'none';
    const k = COAT_KINDS[kind] || COAT_KINDS.plush;
    this.kind = kind; this.length = length; this.fluff = fluff; this.params = k;
    const u = this.shared;
    // fluff: 0 = sleek (strands lie flat along the grain, fine and glossy, they stay where the hand combs them),
    // 0.5 = the plain coat, 1 = puffed up (strands stand, longer and thicker, in messy tufts, and spring back fast)
    const sgn = 2 * fluff - 1, sleek = Math.max(0, -sgn), puff = Math.max(0, sgn);
    u.uLength.value = (k.len[0] + (k.len[1] - k.len[0]) * length) * (1 - 0.15 * sleek + 0.36 * puff);
    this.densityScale = k.density * (1 + 0.25 * sleek - 0.28 * puff); this.setPixelScale(this.pxPerMetre || 2200);
    u.uThick.value = k.thick * (1 - 0.08 * sleek + 0.16 * puff);
    u.uGloss.value = k.gloss * (1 + 1.2 * sleek - 0.3 * puff); u.uSheen.value = k.sheen * (1 + 0.5 * sleek - 0.7 * puff) + 0.04 * sleek;
    u.uRootDark.value = Math.min(0.8, k.rootDark * (1 + 0.55 * sleek - 0.30 * puff));
    this.healScale = 1 - 0.45 * sleek + 0.9 * puff;
    if (color) {
      const c = new THREE.Color(color); u.uCoat.value.copy(c);
      const hsl = {}; c.getHSL(hsl); const g = hsl.l < 0.25 ? 1.5 : 1.2; u.uCoatTip.value.setRGB(g, g, g);       // tips catch more light, dark coats more so
    }
    if (pattern !== undefined) { const c2 = new THREE.Color(color2 || '#ffffff'); u.uPattern.value.set(c2.r, c2.g, c2.b, Math.max(0, PATTERNS.indexOf(pattern))); }
    const restLean = Math.min(1.25, k.lean * (1 - puff) + Math.max(0, 1.15 - k.lean) * sleek), restMess = 0.10 * (1 - sleek) + 0.40 * puff;
    for (const s of this.surfaces) {
      s.furMesh.visible = on;
      s.mesh.geometry = on ? s.plastic : s.original;
      if (s.restLean !== restLean || s.restMess !== restMess) {
        s.restLean = restLean; s.restMess = restMess;
        const { rest, grain, mess, fur } = s;
        for (let i = 0; i < 3 * s.n; i++) rest[i] = grain[i] * restLean + mess[i] * restMess;
        for (let v = 0; v < s.n; v++) if (!s.active[v]) { fur[4 * v] = rest[3 * v]; fur[4 * v + 1] = rest[3 * v + 1]; fur[4 * v + 2] = rest[3 * v + 2]; }
        s.dirty = true;
      }
    }
    this.on = on;
  }

  /** Fluff everything up (the duck shakes itself, or the paint is washed off): every strand stands, then settles. */
  ruffle(amount = 1) {
    for (const s of this.surfaces) {
      const N = s.surf.normal, fur = s.fur;
      for (let v = 0; v < s.n; v++) {
        // a random tangent direction per strand
        const a = Math.sin(v * 12.9898) * 43758.5453, r = a - Math.floor(a), th = r * 6.2832;
        const nx = N[3 * v], ny = N[3 * v + 1], nz = N[3 * v + 2];
        let tx = ny * 0.31 - nz * 0.95, ty = nz * 0.05 - nx * 0.31, tz = nx * 0.95 - ny * 0.05; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
        const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx, c = Math.cos(th) * 0.55, d = Math.sin(th) * 0.55;
        fur[4 * v] += (tx * c + bx * d - fur[4 * v]) * amount; fur[4 * v + 1] += (ty * c + by * d - fur[4 * v + 1]) * amount; fur[4 * v + 2] += (tz * c + bz * d - fur[4 * v + 2]) * amount;
        s.lift[v] = Math.max(s.lift[v], 0.8 * amount); s.pressV[v] -= 7 * amount;
        if (!s.active[v]) { s.active[v] = 1; s.list.push(v); }
      }
      s.dirty = true;
    }
  }

  /**
   * @param contacts [{ pos: Vector3 world, travel: Vector3 world (movement since last frame), radius m, pressure 0..1,
   *                    depth m, drag: Vector3 world (skin shear) }]
   */
  update(dt, contacts) {
    if (!this.on) return;
    this.time += dt; this.shared.uTime.value = this.time;
    const k = this.params, tmp = FurCoat._v || (FurCoat._v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]);
    // compression spring, exact step (damped 0.71 at 43 rad/s, as the cat's short coat)
    const phase = dt * 43, damping = 0.71, freq = Math.sqrt(1 - damping * damping);
    const decay = Math.exp(-damping * phase), cs = decay * Math.cos(phase * freq), sn = decay * Math.sin(phase * freq) / freq;
    const pressIn = -Math.expm1(-dt / 0.032);
    for (const s of this.surfaces) {
      s.furMesh.updateWorldMatrix(true, false);
      s.inv.copy(s.furMesh.matrixWorld).invert();
      const scale = Math.cbrt(Math.abs(s.inv.determinant()));    // world -> local length factor
      const { fur, grain, grid, press, pressV, target, active, list, lift } = s;
      const N = s.surf.normal;
      // inertia: the coat lags when its body part moves (a loose spring driven by the part's own acceleration)
      const wp = tmp[2].copy(s.furMesh.geometry.boundingSphere.center).applyMatrix4(s.furMesh.matrixWorld);
      if (s.lastPos) {
        const h0 = Math.max(dt, 1e-4);
        const vel = tmp[0].copy(wp).sub(s.lastPos).divideScalar(h0);
        const acc = tmp[1].copy(vel).sub(s.lastVel).divideScalar(h0); s.lastVel.copy(vel);
        const mag = Math.min(acc.length(), 40);
        acc.transformDirection(s.inv).multiplyScalar(-0.028 * mag);          // local lean the coat is thrown to
        const w = 2 * Math.PI * 3.1, z = 0.32, steps = Math.max(1, Math.ceil(dt * 240)), h = dt / steps;
        for (let i = 0; i < steps; i++) {
          s.swayV.x += (w * w * (acc.x - s.sway.x) - 2 * w * z * s.swayV.x) * h; s.sway.x += s.swayV.x * h;
          s.swayV.y += (w * w * (acc.y - s.sway.y) - 2 * w * z * s.swayV.y) * h; s.sway.y += s.swayV.y * h;
          s.swayV.z += (w * w * (acc.z - s.sway.z) - 2 * w * z * s.swayV.z) * h; s.sway.z += s.swayV.z * h;
        }
        s.sway.clampLength(0, 0.9);
        s.uniforms.uSway.value.copy(s.sway);
      } else s.lastPos = new THREE.Vector3();
      s.lastPos.copy(wp);

      const uC = s.uniforms.uContact.value, uP = s.uniforms.uPush.value;
      for (let i = 0; i < MAX_CONTACTS; i++) { uC[i].set(0, 0, 0, 0); uP[i].set(0, 0, 0, 0); }
      let ci = 0;
      for (const c of contacts) {
        if (ci >= MAX_CONTACTS) break;
        const p = tmp[0].copy(c.pos).applyMatrix4(s.inv), r = c.radius * scale;
        // quick reject: outside this surface's box
        if (p.x < grid.min[0] - 3 * r || p.x > grid.max[0] + 3 * r || p.y < grid.min[1] - 3 * r || p.y > grid.max[1] + 3 * r || p.z < grid.min[2] - 3 * r || p.z > grid.max[2] + 3 * r) continue;
        const drag = tmp[1].copy(c.drag || tmp[1].set(0, 0, 0)).transformDirection(s.inv).multiplyScalar((c.drag ? c.drag.length() : 0) * scale);
        uC[ci].set(p.x, p.y, p.z, r * (c.dentRadius || 1.6));
        uP[ci].set(drag.x, drag.y, drag.z, (c.depth || 0) * scale);
        ci++;
        const tr = tmp[1].copy(c.travel).transformDirection(s.inv); const travel = c.travel.length() * scale;
        const tx = tr.x, ty = tr.y, tz = tr.z, sliding = travel > 1e-7;
        const pres = c.pressure, r2 = r * r;
        // a fast stroke is laid down as several stamps, so its trail has no gaps
        const stamps = sliding ? Math.min(8, Math.max(1, Math.ceil(travel / (0.55 * r)))) : 1, work0 = sliding ? travel / r / stamps : 0;
        for (let st = 0; st < stamps; st++) {
          const back = (stamps - 1 - st) / stamps * travel, last = st === stamps - 1;
          grid.query(p.x - tx * back, p.y - ty * back, p.z - tz * back, 2.3 * r, (v, d2) => {
            const w = Math.exp(-d2 / r2) * pres;
            if (w < 0.01) return;
            if (last && w > target[v]) target[v] = w;
            if (!active[v]) { active[v] = 1; list.push(v); }
            if (!sliding) return;
            // stroke direction in this vertex's tangent plane
            const nx = N[3 * v], ny = N[3 * v + 1], nz = N[3 * v + 2], dn = tx * nx + ty * ny + tz * nz;
            let ux = tx - dn * nx, uy = ty - dn * ny, uz = tz - dn * nz; const ul = Math.hypot(ux, uy, uz);
            if (ul < 0.2) return;
            ux /= ul; uy /= ul; uz /= ul;
            const gx = grain[3 * v], gy = grain[3 * v + 1], gz = grain[3 * v + 2];
            const along = ux * gx + uy * gy + uz * gz;                 // + with the grain, - against it
            const against = Math.max(0, Math.min(1, -1.035 * along));
            const kk = -Math.expm1(-work0 * w * (1.9 + 1.4 * Math.max(0, along)));
            // with the grain the strands are laid flat along the stroke; against it they are stood up and ruffled
            const flat = 1.05 - 0.72 * against, side = against * 2.2 * (s.recovery[v] - 1);
            const cx = ux * flat + (uy * nz - uz * ny) * side, cy = uy * flat + (uz * nx - ux * nz) * side, cz = uz * flat + (ux * ny - uy * nx) * side;
            lift[v] += (against - lift[v]) * kk;
            fur[4 * v] += (cx - fur[4 * v]) * kk; fur[4 * v + 1] += (cy - fur[4 * v + 1]) * kk; fur[4 * v + 2] += (cz - fur[4 * v + 2]) * kk;
          });
        }
      }
      // settle every active vertex
      const heal = (this.healScale || 1) / k.heal, rest = s.rest;
      let w = 0;
      for (let i = 0; i < list.length; i++) {
        const v = list[i], tg = target[v]; target[v] = 0;
        let c = press[v], cv = pressV[v];
        if (tg > 0.02 && tg > c) { c += (tg - c) * pressIn; cv = 0; }
        else { const d = c - tg; c = tg + d * cs + (cv + damping * d) * sn; cv = cv * cs - (d + damping * cv) * sn; }
        press[v] = c; pressV[v] = cv; fur[4 * v + 3] = c;
        let still = Math.abs(c) < 0.002 && Math.abs(cv) < 0.02;
        if (tg < 0.02) {
          const rx = rest[3 * v], ry = rest[3 * v + 1], rz = rest[3 * v + 2];
          const dx = fur[4 * v] - rx, dy = fur[4 * v + 1] - ry, dz = fur[4 * v + 2] - rz, dl = Math.hypot(dx, dy, dz);
          const relax = Math.exp(-dt * heal * s.recovery[v] * (1 + 4.6 * Math.max(0, 1 - 3 * dl)));
          if (dl > 0.004) { fur[4 * v] = rx + dx * relax; fur[4 * v + 1] = ry + dy * relax; fur[4 * v + 2] = rz + dz * relax; still = false; }
          else { fur[4 * v] = rx; fur[4 * v + 1] = ry; fur[4 * v + 2] = rz; }
          if (lift[v] > 0.004) { lift[v] *= relax; still = false; } else lift[v] = 0;
        } else still = false;
        if (still) { active[v] = 0; fur[4 * v + 3] = 0; press[v] = 0; pressV[v] = 0; lift[v] = 0; } else list[w++] = v;
        s.dirty = true;
      }
      list.length = w;
      if (s.dirty) { s.furAttr.needsUpdate = true; s.liftAttr.needsUpdate = true; s.dirty = false; }
    }
  }

  dispose() {
    for (const s of this.surfaces) {
      s.mesh.geometry = s.original; s.furMesh.parent?.remove(s.furMesh);
      s.furMesh.geometry.dispose(); s.furMesh.material.dispose(); s.plastic.dispose();
    }
    this.surfaces.length = 0;
  }
}
