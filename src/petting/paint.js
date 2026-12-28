// Paint without UVs: a voxel atlas. Each rigid part that takes paint (head, trunk, thighs, feet) owns a box of
// 1.1 mm voxels in its own local frame; the boxes are stored as rows of z-slices in one 2048 x 1024 texture.
// A shader finds a surface point's colour from its local position (two bilinear reads, blended along z), so the
// same paint shows on any mesh of the duck: the dense fur surface in the room, the light meshes in the adventure.
// The brush is drawn on the GPU: one instanced quad per touched slice, a capsule from the last point to this one.
import * as THREE from 'three';

export const VOXEL = 0.0011;
export const ATLAS_W = 2048, ATLAS_H = 1024;
// Fixed boxes (metres, part frame) around everything paintable of each part, from assets/duck/duck.glb.
// Changing a number here invalidates saved paint: bump PAINT_VERSION with it.
export const PAINT_VERSION = 2;        // 2: the atlas saved as PNG strips; 1: one PNG of the whole atlas (still read)
const BAND = 64;                         // rows per saved strip
const BOXES = [
  ['jaw_soft', [-0.0225, -0.0485, -0.0865], [0.0445, 0.0485, 0.0415]],
  ['trunk_base', [-0.0495, -0.0345, -0.0465], [0.0375, 0.0345, 0.0445]],
  ['upper_leg_left', [-0.0165, -0.0135, -0.0065], [0.0365, 0.0535, 0.0305]],
  ['upper_leg_right', [-0.0365, -0.0135, -0.0065], [0.0155, 0.0535, 0.0315]],
  ['ankle_left', [-0.0365, -0.0275, -0.0375], [0.0225, 0.0115, 0.0085]],
  ['ankle_right', [-0.0225, -0.0275, -0.0375], [0.0365, 0.0125, 0.0085]],
];

/** Deterministic layout: group index 1..6 (0 = no paint). Each part gets its own full-width band of z-slices. */
export function paintLayout() {
  const groups = [null]; let y = 0;
  for (const [node, min, max] of BOXES) {
    const dim = [0, 1, 2].map((k) => Math.ceil((max[k] - min[k]) / VOXEL));
    const cols = Math.min(dim[2], Math.floor(ATLAS_W / dim[0])), rows = Math.ceil(dim[2] / cols);
    groups.push({ node, min, dim, x: 0, y, cols, rows, w: cols * dim[0], h: rows * dim[1] });
    y += rows * dim[1];
    if (y > ATLAS_H) throw new Error('paint atlas overflow');
  }
  return groups;
}
export const PAINT_GROUPS = paintLayout();
export const paintGroupOf = (node) => { const i = PAINT_GROUPS.findIndex((g) => g && g.node === node); return i < 0 ? 0 : i; };

/** GLSL shared by every material that shows paint. */
export const PAINT_GLSL = /* glsl */`
uniform sampler2D uPaint; uniform float uPaintOn;
vec4 paintAt(vec3 g, vec3 dim, vec4 atlas) {       // g: voxel coordinates in the part's box; returns premultiplied colour
  if (uPaintOn < 0.5 || dim.z < 1.0) return vec4(0.0);
  g = clamp(g, vec3(0.5), dim - 0.5);
  float z = g.z - 0.5, k0 = floor(z), f = z - k0, k1 = min(k0 + 1.0, dim.z - 1.0);
  vec2 o0 = atlas.xy + vec2(mod(k0, atlas.z), floor(k0 / atlas.z)) * dim.xy;
  vec2 o1 = atlas.xy + vec2(mod(k1, atlas.z), floor(k1 / atlas.z)) * dim.xy;
  const vec2 inv = vec2(${(1 / ATLAS_W).toFixed(10)}, ${(1 / ATLAS_H).toFixed(10)});
  return mix(texture2D(uPaint, (o0 + g.xy) * inv), texture2D(uPaint, (o1 + g.xy) * inv), f);
}
vec3 paintOver(vec3 base, vec4 p) {                 // crisp edge from a soft field, like a distance-field font
  float a = smoothstep(0.30, 0.60, p.a);
  vec3 c = p.rgb / max(p.a, 0.002);
  return mix(base, c * c * (0.5 + 0.5 * c) , a);       // stored as sRGB bytes, shaded in linear (a close, cheap decode)
}`;
/** Coat patterns, shared by the fur and by the shell's own material. */
export const PATTERNS = ['none', 'spots', 'stripes', 'patches', 'tiger', 'zigzag'];
export const PATTERN_GLSL = /* glsl */`
uniform vec4 uPattern;                              // rgb: the pattern's colour (linear), a: its index in PATTERNS
float pHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float pNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(pHash(i), pHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(pHash(i + vec3(0.0, 1.0, 0.0)), pHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(pHash(i + vec3(0.0, 0.0, 1.0)), pHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(pHash(i + vec3(0.0, 1.0, 1.0)), pHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
float coatPattern(vec3 g) {                         // g: voxel coordinates in the part's box (so paint and pattern agree)
  float kind = uPattern.a; if (kind < 0.5) return 0.0;
  vec3 p = g * ${VOXEL.toFixed(5)};                 // metres
  if (kind < 1.5) {                                 // spots: balls on a jittered lattice, cut by the surface
    vec3 c = p / 0.0165, i = floor(c + 0.5);
    vec3 j = vec3(pHash(i), pHash(i + 7.1), pHash(i + 13.7)) - 0.5;
    return 1.0 - smoothstep(0.31, 0.35, length(c - i - j * 0.28));
  }
  if (kind < 2.5) return smoothstep(-0.10, 0.10, sin(dot(p, vec3(0.62, 0.25, 0.74)) * 6.2832 / 0.021));   // stripes
  if (kind < 3.5) return smoothstep(0.50, 0.535, 0.66 * pNoise(p / 0.032 + 3.7) + 0.34 * pNoise(p / 0.013));   // patches
  if (kind < 4.5) {                                 // tiger: wavy bands of uneven width, running round the body
    float w = dot(p, vec3(0.22, 0.94, 0.26)) / 0.0165 + 2.4 * pNoise(p / 0.030 + 9.1);
    float wide = 0.30 + 0.26 * pNoise(p / 0.022 + 1.3);
    return 1.0 - smoothstep(wide - 0.06, wide + 0.06, abs(fract(w) - 0.5) * 2.0);
  }
  float zig = abs(fract(dot(p, vec3(0.72, 0.0, 0.69)) / 0.0150) - 0.5) * 2.0;       // zigzag: chevrons round the body
  return smoothstep(-0.12, 0.12, sin((p.y + 0.0058 * zig) * 6.2832 / 0.0150));
}`;
/** Uniform arrays for the vertex stage: box origin, dims and atlas block of each group (index 0 = none). */
export function paintGroupUniforms() {
  const n = PAINT_GROUPS.length;
  return {
    uPBoxA: { value: PAINT_GROUPS.map((g) => g ? new THREE.Vector3(...g.min) : new THREE.Vector3()) },
    uPDimA: { value: PAINT_GROUPS.map((g) => g ? new THREE.Vector3(...g.dim) : new THREE.Vector3()) },
    uPAtlasA: { value: PAINT_GROUPS.map((g) => g ? new THREE.Vector4(g.x, g.y, g.cols, 1) : new THREE.Vector4()) },
    count: n,
  };
}

const STAMP_VERT = /* glsl */`
attribute vec4 iRect;      // atlas pixels: x, y, w, h of this slice's part of the stamp
attribute vec4 iOrigin;    // voxel coords of the rect's corner (x, y), slice z, unused
attribute vec4 iA, iB;     // capsule ends in voxel coords, w of iA: radius in voxels, w of iB: hardness
attribute vec4 iColor;     // premultiplied colour, a = strength
attribute vec4 iU;         // stamps only (iB.w < 0): iA = centre and radius, iB = normal and -(shape + 1), iU = right axis and depth
varying vec2 vVox; varying float vZ; varying vec4 vA, vB, vColor, vU;
void main() {
  vec2 px = iRect.xy + position.xy * iRect.zw;
  vVox = iOrigin.xy + position.xy * iRect.zw; vZ = iOrigin.z; vA = iA; vB = iB; vColor = iColor; vU = iU;
  gl_Position = vec4(px / vec2(${ATLAS_W}.0, ${ATLAS_H}.0) * 2.0 - 1.0, 0.0, 1.0);
}`;
const STAMP_FRAG = /* glsl */`
precision highp float;
varying vec2 vVox; varying float vZ; varying vec4 vA, vB, vColor, vU;
float dot2(vec2 v) { return dot(v, v); }
// signed distances (negative inside), after Inigo Quilez's 2D distance functions (MIT)
float sdHeart(vec2 p) {
  p.x = abs(p.x);
  if (p.y + p.x > 1.0) return sqrt(dot2(p - vec2(0.25, 0.75))) - 0.35355339;
  return sqrt(min(dot2(p - vec2(0.0, 1.0)), dot2(p - 0.5 * max(p.x + p.y, 0.0)))) * sign(p.x - p.y);
}
float sdStar(vec2 p, float r, float rf) {
  const vec2 k1 = vec2(0.809016994375, -0.587785252292); const vec2 k2 = vec2(-0.809016994375, -0.587785252292);
  p.x = abs(p.x); p -= 2.0 * max(dot(k1, p), 0.0) * k1; p -= 2.0 * max(dot(k2, p), 0.0) * k2;
  p.x = abs(p.x); p.y -= r;
  vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0.0, 1.0);
  float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}
float shape(vec2 q, float id) {
  if (id < 0.5) return length(q) - 0.82;                                                   // dot
  if (id < 1.5) return sdHeart(q * 0.60 + vec2(0.0, 0.56)) / 0.60;                         // heart
  if (id < 2.5) return sdStar(q, 0.98, 0.46);                                              // star
  if (id < 3.5) return length(q) - (0.63 + 0.30 * cos(5.0 * atan(q.x, q.y)));              // flower
  return abs(length(q) - 0.68) - 0.20;                                                     // ring
}
void main() {
  vec3 p = vec3(vVox, vZ + 0.5);
  float a;
  if (vB.w < 0.0) {
    vec3 q = p - vA.xyz, n = vB.xyz, u = vU.xyz;
    float d = shape(vec2(dot(q, u), dot(q, cross(n, u))) / vA.w, -vB.w - 1.0), aa = 0.9 / vA.w;
    a = (1.0 - smoothstep(-aa, aa, d)) * (1.0 - smoothstep(0.75, 1.0, abs(dot(q, n)) / vU.w));
  } else {
    vec3 ab = vB.xyz - vA.xyz;
    float t = clamp(dot(p - vA.xyz, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
    float d = length(p - vA.xyz - ab * t) / vA.w;               // 0 at the stroke's axis, 1 at its edge
    a = 1.0 - smoothstep(vB.w, 1.0, d);
  }
  if (a <= 0.0) discard;
  gl_FragColor = vColor * a;
}`;
const COPY_VERT = `varying vec2 vUv; void main(){ vUv = position.xy; gl_Position = vec4(position.xy * 2.0 - 1.0, 0.0, 1.0); }`;
const COPY_FRAG = `precision highp float; uniform sampler2D uSrc; uniform float uPremultiply; varying vec2 vUv; void main(){ vec4 c = texture2D(uSrc, vUv); gl_FragColor = uPremultiply > 0.5 ? vec4(c.rgb * c.a, c.a) : c; }`;

const MAX_INST = 1024;

export class PaintVolume {
  constructor(renderer) {
    this.renderer = renderer;
    const opts = { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, colorSpace: THREE.NoColorSpace };
    this.rt = new THREE.WebGLRenderTarget(ATLAS_W, ATLAS_H, opts);
    this.undoRT = null; this.opts = opts; this.undoStack = []; this.maxUndo = 4;
    this.uniform = { value: this.rt.texture }; this.on = { value: 0 };
    this.empty = true; this.rev = 0; this.dirty = false;
    // unit quad (0..1) instanced once per touched slice
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0]), 3));
    this.inst = {};
    for (const name of ['iRect', 'iOrigin', 'iA', 'iB', 'iColor', 'iU']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX_INST * 4), 4); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); this.inst[name] = a; }
    geo.instanceCount = 0; this.geo = geo; this.count = 0;
    const blendOver = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
    const blendErase = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
    const mk = (blend) => new THREE.ShaderMaterial({ vertexShader: STAMP_VERT, fragmentShader: STAMP_FRAG, depthTest: false, depthWrite: false, transparent: true, premultipliedAlpha: true, ...blend });
    this.matOver = mk(blendOver); this.matErase = mk(blendErase);
    this.mesh = new THREE.Mesh(geo, this.matOver); this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.mesh);
    this.cam = new THREE.Camera();
    this.copyMat = new THREE.ShaderMaterial({ vertexShader: COPY_VERT, fragmentShader: COPY_FRAG, uniforms: { uSrc: { value: null }, uPremultiply: { value: 0 } }, depthTest: false, depthWrite: false });
    this.copyMesh = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0]), 3)), this.copyMat);
    this.copyMesh.frustumCulled = false; this.copyScene = new THREE.Scene(); this.copyScene.add(this.copyMesh);
    this.erasing = false;
    this.clear(false);
  }

  _render(scene, target, clear = false) {
    const r = this.renderer, prev = r.getRenderTarget(), auto = r.autoClear, xr = r.xr.enabled;
    const prevColor = r.getClearColor(new THREE.Color()), prevAlpha = r.getClearAlpha();
    r.xr.enabled = false; r.setRenderTarget(target); r.autoClear = false;
    if (clear) { r.setClearColor(0x000000, 0); r.clear(true, false, false); }
    r.render(scene, this.cam);
    r.setRenderTarget(prev); r.autoClear = auto; r.setClearColor(prevColor, prevAlpha); r.xr.enabled = xr;
  }

  clear(count = true) {
    const r = this.renderer, prev = r.getRenderTarget(), c = r.getClearColor(new THREE.Color()), a = r.getClearAlpha();
    r.setRenderTarget(this.rt); r.setClearColor(0x000000, 0); r.clear(true, false, false); r.setRenderTarget(prev); r.setClearColor(c, a);
    this.empty = true; this.on.value = 0; if (count) { this.rev++; this.dirty = true; }
  }

  /** A load still on its way (images being decoded) will not land; the undo copies are dropped. For a new duck. */
  forget() { this.loadEpoch = (this.loadEpoch | 0) + 1; for (const u of this.undoStack) u.dispose(); this.undoStack.length = 0; }

  /** Call before a stroke: keeps a copy for undo. */
  snapshot() {
    const rt = this.undoStack.length >= this.maxUndo ? this.undoStack.shift() : new THREE.WebGLRenderTarget(ATLAS_W, ATLAS_H, this.opts);
    this.copyMat.uniforms.uSrc.value = this.rt.texture; this.copyMat.uniforms.uPremultiply.value = 0;
    this._render(this.copyScene, rt, true); rt.userData = { empty: this.empty }; this.undoStack.push(rt);
  }
  undo() {
    const rt = this.undoStack.pop(); if (!rt) return false;
    this.copyMat.uniforms.uSrc.value = rt.texture; this.copyMat.uniforms.uPremultiply.value = 0;
    this._render(this.copyScene, this.rt, true); this.empty = rt.userData.empty; this.on.value = this.empty ? 0 : 1; rt.dispose();
    this.rev++; this.dirty = true; return true;
  }

  /**
   * Queues a stroke segment. a, b: points in the part's local frame (metres); radius in metres.
   * color: THREE.Color (linear) or null to erase. strength 0..1, hardness 0..1 (1 = hard edge).
   */
  stroke(group, a, b, radius, color, strength = 1, hardness = 0.55) {
    const g = PAINT_GROUPS[group]; if (!g) return;
    const erase = !color;
    if (erase !== this.erasing) { this.flush(); this.erasing = erase; }
    const inv = 1 / VOXEL, r = Math.max(0.75, radius * inv);
    const ax = (a.x - g.min[0]) * inv, ay = (a.y - g.min[1]) * inv, az = (a.z - g.min[2]) * inv;
    const bx = (b.x - g.min[0]) * inv, by = (b.y - g.min[1]) * inv, bz = (b.z - g.min[2]) * inv;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r)), x1 = Math.min(g.dim[0], Math.ceil(Math.max(ax, bx) + r));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - r)), y1 = Math.min(g.dim[1], Math.ceil(Math.max(ay, by) + r));
    const z0 = Math.max(0, Math.floor(Math.min(az, bz) - r - 0.5)), z1 = Math.min(g.dim[2] - 1, Math.ceil(Math.max(az, bz) + r));
    if (x1 <= x0 || y1 <= y0 || z1 < z0) return;
    const srgb = erase ? null : PaintVolume._c.copy(color).convertLinearToSRGB();
    const I = this.inst, cr = erase ? 0 : srgb.r * strength, cg = erase ? 0 : srgb.g * strength, cb = erase ? 0 : srgb.b * strength;
    for (let z = z0; z <= z1; z++) {
      if (this.count >= MAX_INST) this.flush();
      const i = this.count++ * 4;
      const ox = g.x + (z % g.cols) * g.dim[0], oy = g.y + Math.floor(z / g.cols) * g.dim[1];
      I.iRect.array.set([ox + x0, oy + y0, x1 - x0, y1 - y0], i);
      I.iOrigin.array.set([x0, y0, z, 0], i);
      I.iA.array.set([ax, ay, az, r], i); I.iB.array.set([bx, by, bz, hardness], i);
      I.iColor.array.set([cr, cg, cb, strength], i);
    }
    if (!erase) { this.empty = false; this.on.value = 1; }
    this.rev++; this.dirty = true;
  }

  /**
   * Presses a flat shape onto the surface, like a sticker. centre: a point in the part's local frame (metres);
   * normal and up: unit vectors in that frame (up = the top of the shape; it need not be exactly tangent).
   * radius in metres. shape: an index into STAMPS. depth: how far it soaks in on both sides of the surface.
   */
  stamp(group, centre, normal, up, radius, shape, color, depth = 0.0045) {
    const g = PAINT_GROUPS[group]; if (!g || !color) return;
    if (this.erasing) { this.flush(); this.erasing = false; }
    const inv = 1 / VOXEL, r = Math.max(2.5, radius * inv), dz = depth * inv, n = normal;
    const u = PaintVolume._u.crossVectors(up, n); if (u.lengthSq() < 1e-6) u.set(1, 0, 0).cross(n); u.normalize();
    const c = [(centre.x - g.min[0]) * inv, (centre.y - g.min[1]) * inv, (centre.z - g.min[2]) * inv];
    const ext = [n.x, n.y, n.z].map((k) => r * Math.sqrt(Math.max(0, 1 - k * k)) + dz * Math.abs(k) + 1);
    const x0 = Math.max(0, Math.floor(c[0] - ext[0])), x1 = Math.min(g.dim[0], Math.ceil(c[0] + ext[0]));
    const y0 = Math.max(0, Math.floor(c[1] - ext[1])), y1 = Math.min(g.dim[1], Math.ceil(c[1] + ext[1]));
    const z0 = Math.max(0, Math.floor(c[2] - ext[2] - 0.5)), z1 = Math.min(g.dim[2] - 1, Math.ceil(c[2] + ext[2]));
    if (x1 <= x0 || y1 <= y0 || z1 < z0) return;
    const srgb = PaintVolume._c.copy(color).convertLinearToSRGB(), I = this.inst;
    for (let z = z0; z <= z1; z++) {
      if (this.count >= MAX_INST) this.flush();
      const i = this.count++ * 4;
      const ox = g.x + (z % g.cols) * g.dim[0], oy = g.y + Math.floor(z / g.cols) * g.dim[1];
      I.iRect.array.set([ox + x0, oy + y0, x1 - x0, y1 - y0], i);
      I.iOrigin.array.set([x0, y0, z, 0], i);
      I.iA.array.set([c[0], c[1], c[2], r], i); I.iB.array.set([n.x, n.y, n.z, -(shape + 1)], i);
      I.iU.array.set([u.x, u.y, u.z, dz], i);
      I.iColor.array.set([srgb.r, srgb.g, srgb.b, 1], i);
    }
    this.empty = false; this.on.value = 1; this.rev++; this.dirty = true;
  }

  /** Draws the queued segments. Call once per frame. */
  flush() {
    if (!this.count) return;
    for (const k in this.inst) { this.inst[k].needsUpdate = true; this.inst[k].addUpdateRange?.(0, this.count * 4); }
    this.geo.instanceCount = this.count; this.mesh.material = this.erasing ? this.matErase : this.matOver;
    this._render(this.scene, this.rt, false);
    for (const k in this.inst) this.inst[k].clearUpdateRanges?.();
    this.count = 0;
  }

  /** One strip of the atlas as a PNG data URL (straight alpha), or null when it is empty. buf: the atlas read back. */
  _stripURL(buf, y0) {
    const n = ATLAS_W * BAND * 4, o = y0 * ATLAS_W * 4, strip = buf.subarray(o, o + n);
    let any = false;
    for (let i = 0; i < n; i += 4) { const a = strip[i + 3]; if (a) { any = true; if (a < 255) { const k = 255 / a; strip[i] = Math.min(255, strip[i] * k + 0.5); strip[i + 1] = Math.min(255, strip[i + 1] * k + 0.5); strip[i + 2] = Math.min(255, strip[i + 2] * k + 0.5); } } }
    if (!any) return null;
    const c = this._stripCanvas || (this._stripCanvas = Object.assign(document.createElement('canvas'), { width: ATLAS_W, height: BAND }));
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(strip.buffer, strip.byteOffset, n), ATLAS_W, BAND), 0, 0);
    return c.toDataURL('image/png');
  }

  /**
   * The paint as data to store: [[row, PNG data URL], ...], one entry per strip that holds paint; null when nothing
   * is painted. At once: it reads the texture back and encodes it, which holds a frame (tens to hundreds of ms).
   */
  toSaved() {
    this.flush(); if (this.empty) return null;
    const buf = new Uint8Array(ATLAS_W * ATLAS_H * 4);
    this.renderer.readRenderTargetPixels(this.rt, 0, 0, ATLAS_W, ATLAS_H, buf);
    const strips = [];
    for (let y = 0; y < ATLAS_H; y += BAND) { const url = this._stripURL(buf, y); if (url) strips.push([y, url]); }
    if (!strips.length) { this.empty = true; this.on.value = 0; return null; }
    return strips;
  }

  /**
   * The same without holding a frame: the texture is read back without waiting for it, then one strip is encoded
   * per frame (nextFrame: () => Promise). Resolves undefined when the paint changed meanwhile: ask again later.
   */
  async toSavedAsync(nextFrame) {
    this.flush(); if (this.empty) return null;
    const rev = this.rev, buf = new Uint8Array(ATLAS_W * ATLAS_H * 4);
    await this.renderer.readRenderTargetPixelsAsync(this.rt, 0, 0, ATLAS_W, ATLAS_H, buf);
    const strips = [];
    for (let y = 0; y < ATLAS_H; y += BAND) {
      if (this.rev !== rev || this.count) return undefined;
      const url = this._stripURL(buf, y); if (url) { strips.push([y, url]); await nextFrame(); }
    }
    if (this.rev !== rev || this.count) return undefined;
    if (!strips.length) { this.empty = true; this.on.value = 0; return null; }
    return strips;
  }

  /** Loads what was stored: { strips } from toSaved, or { png } (the first format). Resolves true when it is in place. */
  fromSaved(saved) {
    if (!saved) return Promise.resolve(false);
    if (saved.png) return this.fromDataURL(saved.png);
    if (!Array.isArray(saved.strips) || !saved.strips.length) return Promise.resolve(false);
    const epoch = this.loadEpoch = (this.loadEpoch | 0) + 1;
    const load = ([y, url]) => new Promise((resolve) => { const img = new Image(); img.onload = () => resolve(img.width === ATLAS_W && img.height === BAND && y >= 0 && y + BAND <= ATLAS_H ? [y, img] : null); img.onerror = () => resolve(null); img.src = url; });
    return Promise.all(saved.strips.map(load)).then((list) => {
      list = list.filter(Boolean); if (!list.length || epoch !== this.loadEpoch) return false;
      this.clear(false);
      const rt = this.rt; rt.scissorTest = true;
      for (const [y, img] of list) {
        const tex = new THREE.Texture(img); tex.flipY = false; tex.premultiplyAlpha = false; tex.colorSpace = THREE.NoColorSpace; tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
        this.copyMat.uniforms.uSrc.value = tex; this.copyMat.uniforms.uPremultiply.value = 1;
        rt.viewport.set(0, y, ATLAS_W, BAND); rt.scissor.set(0, y, ATLAS_W, BAND);
        this._render(this.copyScene, rt, false); tex.dispose();
      }
      rt.viewport.set(0, 0, ATLAS_W, ATLAS_H); rt.scissor.set(0, 0, ATLAS_W, ATLAS_H); rt.scissorTest = false;
      this.empty = false; this.on.value = 1; this.rev++; return true;
    });
  }

  /** Loads one PNG of the whole atlas (the first saved format). Resolves true when the paint is in place. */
  fromDataURL(url) {
    return new Promise((resolve) => {
      if (!url) { resolve(false); return; }
      const img = new Image(), epoch = this.loadEpoch = (this.loadEpoch | 0) + 1;
      img.onload = () => {
        if (img.width !== ATLAS_W || img.height !== ATLAS_H || epoch !== this.loadEpoch) { resolve(false); return; }
        const tex = new THREE.Texture(img); tex.flipY = false; tex.premultiplyAlpha = false; tex.colorSpace = THREE.NoColorSpace; tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
        this.copyMat.uniforms.uSrc.value = tex; this.copyMat.uniforms.uPremultiply.value = 1;
        this._render(this.copyScene, this.rt, true); tex.dispose();
        this.empty = false; this.on.value = 1; this.rev++; resolve(true);
      };
      img.onerror = () => resolve(false);
      img.src = url;
    });
  }

  dispose() { this.rt.dispose(); for (const u of this.undoStack) u.dispose(); this.geo.dispose(); this.matOver.dispose(); this.matErase.dispose(); this.copyMat.dispose(); }
}

PaintVolume._c = new THREE.Color(); PaintVolume._u = new THREE.Vector3();
/** The sticker shapes, in the order of PaintVolume.stamp's shape index. */
export const STAMPS = ['dot', 'heart', 'star', 'flower', 'ring'];

const volumes = new WeakMap();
/** One paint volume per renderer, shared by the room and the adventure. */
export function paintFor(renderer) {
  let v = volumes.get(renderer);
  if (!v) { v = new PaintVolume(renderer); volumes.set(renderer, v); }
  return v;
}
