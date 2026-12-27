// The duck's look: zone colours, coat, paint, accessories. One piece of code dresses the duck in the petting room
// (full: shell fur you can comb) and in the adventure (lite: no fur shells, the coat as colour plus a soft rim).
//
//   import { lookStore, applyLook } from './petting/look.js';
//   const dress = applyLook(duck, lookStore.get(), { lite: true, renderer });
//   dress.update(dt, t)            // optional: accessories that dangle or spin
//   dress.setLook(look)            // after a change
//   dress.dispose()
//
// Saved in localStorage: `duckventure.look.v1` (small JSON) and `duckventure.paint.v1` (a PNG data URL of the
// paint atlas, on its own key so a full storage never loses the rest of the look).
import * as THREE from 'three';
import { FurCoat } from './fur.js';
import { PAINT_GLSL, paintGroupUniforms, paintGroupOf, paintFor, VOXEL, PAINT_VERSION } from './paint.js';
import { ACCESSORIES, SLOTS } from './accessories.js';

export const LOOK_KEY = 'duckventure.look.v1', PAINT_KEY = 'duckventure.paint.v1';
export const ZONES = ['shell', 'beak', 'feet', 'eyes', 'parts'];
const NODES = ['trunk_base', 'yaw2roll', 'hip_l', 'upper_leg_left', 'leg', 'ankle_left', 'neck', 'neck_pitch', 'yaw_roll_motion', 'jaw_soft',
  'bearing_roll', 'hip_l_2', 'upper_leg_right', 'leg_2', 'ankle_right'];
/** The rigid body a mesh belongs to (its own name, or the first named ancestor). */
export function nodeOf(mesh) {
  if (mesh.userData.node) return mesh.userData.node;
  for (let o = mesh; o; o = o.parent) if (NODES.includes(o.name)) return (mesh.userData.node = o.name);
  return (mesh.userData.node = mesh.parent ? mesh.parent.name : mesh.name);
}

export function defaultLook() {
  return {
    v: 1,
    colors: { shell: null, beak: null, feet: null, eyes: null, parts: null },   // null = the real robot's colour
    coat: { kind: 'plush', length: 0.45, fluff: 0.5, color: '#f2c230' },        // kind: 'none' | 'plush' | 'feather'
    accessories: [],                                                              // ids from accessories.js, one per slot
    paintRev: 0,
  };
}
function clean(look) {
  const d = defaultLook(); if (!look || typeof look !== 'object' || look.v !== 1) return d;
  const hex = (x) => (typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x) ? x : null);
  for (const z of ZONES) d.colors[z] = hex(look.colors && look.colors[z]);
  const c = look.coat || {};
  d.coat = { kind: ['none', 'plush', 'feather'].includes(c.kind) ? c.kind : 'plush', length: Math.max(0, Math.min(1, +c.length || 0)), fluff: Math.max(0, Math.min(1, c.fluff === undefined ? 0.5 : +c.fluff || 0)), color: hex(c.color) || d.coat.color };
  const seen = new Set();
  d.accessories = (Array.isArray(look.accessories) ? look.accessories : []).filter((id) => ACCESSORIES[id] && !seen.has(ACCESSORIES[id].slot) && seen.add(ACCESSORIES[id].slot));
  d.paintRev = +look.paintRev || 0;
  return d;
}

// ---- storage (falls back to memory where localStorage is closed, as in some sandboxed frames)
const mem = {};
const store = {
  get(k) { try { const v = localStorage.getItem(k); if (v !== null) return v; } catch {} return k in mem ? mem[k] : null; },
  set(k, v) { mem[k] = v; try { localStorage.setItem(k, v); return true; } catch { return false; } },
  del(k) { delete mem[k]; try { localStorage.removeItem(k); } catch {} },
};
let current = null; const subs = new Set();
export const lookStore = {
  get() { if (!current) { let raw = null; try { raw = JSON.parse(store.get(LOOK_KEY)); } catch {} current = clean(raw); } return current; },
  /** Replaces the look, saves it, and tells the subscribers. */
  set(look) { current = clean(look); store.set(LOOK_KEY, JSON.stringify(current)); for (const fn of subs) fn(current); return current; },
  subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  /** Saves the paint atlas of this renderer (call when a stroke ends; it reads the texture back, a few ms). */
  savePaint(renderer) {
    const url = paintFor(renderer).toDataURL();
    if (!url) { store.del(PAINT_KEY); return true; }
    return store.set(PAINT_KEY, JSON.stringify({ v: PAINT_VERSION, png: url }));
  },
  /** Loads the saved paint into this renderer's atlas (once per renderer). Resolves when it shows. */
  loadPaint(renderer) {
    const vol = paintFor(renderer); if (vol.loaded) return vol.loaded;
    let saved = null; try { saved = JSON.parse(store.get(PAINT_KEY)); } catch {}
    return (vol.loaded = saved && saved.v === PAINT_VERSION ? vol.fromDataURL(saved.png) : Promise.resolve(false));
  },
  reset() { store.del(LOOK_KEY); store.del(PAINT_KEY); current = null; for (const fn of subs) fn(lookStore.get()); },
};

// ---- material patch: zone colour, paint and (lite) coat rim on the duck's standard materials
const VERT_DECL = /* glsl */`
attribute float aPG;
uniform vec3 uPBoxA[7]; uniform vec3 uPDimA[7]; uniform vec4 uPAtlasA[7];
varying vec3 vPG; varying vec3 vPDim; varying vec4 vPAtlas;`;
const VERT_MAIN = /* glsl */`
{ int pg = int(aPG + 0.5); vPG = (position - uPBoxA[pg]) * ${(1 / VOXEL).toFixed(4)}; vPDim = uPDimA[pg]; vPAtlas = uPAtlasA[pg]; }`;
const FRAG_DECL = /* glsl */`
varying vec3 vPG; varying vec3 vPDim; varying vec4 vPAtlas;
uniform vec4 uZoneColor; uniform vec4 uFuzz;
${PAINT_GLSL}`;
const FRAG_COLOR = /* glsl */`
diffuseColor.rgb = mix(diffuseColor.rgb, uZoneColor.rgb, uZoneColor.a);
diffuseColor.rgb = paintOver(diffuseColor.rgb, paintAt(vPG, vPDim, vPAtlas));`;
const FRAG_FUZZ = /* glsl */`
outgoingLight += diffuseColor.rgb * uFuzz.rgb * (uFuzz.a * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.2));`;

function patchMaterial(material, shared) {
  if (material.userData.look) return material.userData.look;
  const u = { uZoneColor: { value: new THREE.Vector4(1, 1, 1, 0) }, uFuzz: { value: new THREE.Vector4(1, 1, 1, 0) } };
  const prev = material.onBeforeCompile, prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    if (prev) prev.call(this, shader, renderer);
    Object.assign(shader.uniforms, shared, u);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_DECL).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_MAIN);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_DECL)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAG_COLOR)
      .replace('#include <opaque_fragment>', FRAG_FUZZ + '\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : '') + '|duck-look-1'; };
  material.needsUpdate = true;
  return (material.userData.look = { u, roughness: material.roughness, restore() { material.onBeforeCompile = prev; material.customProgramCacheKey = prevKey; material.roughness = this.roughness; material.needsUpdate = true; delete material.userData.look; } });
}

// ---- anchors for accessories: frames with +Y up and +Z towards the beak, measured on the model
function buildAnchors(duck) {
  if (duck.userData && duck.userData.anchors) return duck.userData.anchors;
  const J = duck.joints, head = J.head_roll.node, root = duck.root;
  root.updateWorldMatrix(true, true);
  const shell = duck.meshes.find((m) => m.userData.zone === 'shell' && nodeOf(m) === 'jaw_soft');
  const eyes = duck.meshes.find((m) => m.userData.zone === 'eyes');
  const P = (shell.userData.pickGeometry || shell.geometry).attributes.position.array;
  // the top of the head over its middle (head frame: x up, y left, z towards the back)
  let top = -1; const zc = -0.024;
  for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1]) < 0.006 && Math.abs(P[i + 2] - zc) < 0.006 && P[i] > top) top = P[i];
  const basis = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1)));
  const mk = (parent, pos, quat) => { const g = new THREE.Group(); g.position.copy(pos); g.quaternion.copy(quat); parent.add(g); return g; };
  const crown = mk(head, new THREE.Vector3(top, 0, zc), basis);
  eyes.geometry.computeBoundingBox(); const eb = eyes.geometry.boundingBox;
  const eye = mk(head, new THREE.Vector3((eb.min.x + eb.max.x) / 2, (eb.min.y + eb.max.y) / 2, eb.min.z), basis);
  // the neck: two thirds up the neck link, upright in the standing pose
  const neckNode = J.neck_pitch.node, a = neckNode.getWorldPosition(new THREE.Vector3()), b = J.head_pitch.node.getWorldPosition(new THREE.Vector3());
  const wp = a.clone().lerp(b, 0.62), wq = root.getWorldQuaternion(new THREE.Quaternion());
  const neck = mk(neckNode, neckNode.worldToLocal(wp.clone()), neckNode.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(wq));
  const anchors = { crown, eye, neck, crownTop: top };
  (duck.userData || (duck.userData = {})).anchors = anchors;
  return anchors;
}

/**
 * Dresses a duck. opts: { lite, renderer, lightUniforms, tier, loadPaint = true }
 * Returns { fur (full only), anchors, setLook(look), update(dt, t, joy), dispose() }.
 */
export function applyLook(duck, look, opts = {}) {
  const { lite = false, renderer = null, lightUniforms = null, tier = 0 } = opts;
  const vol = renderer ? paintFor(renderer) : null;
  const shared = { ...paintGroupUniforms(), uPaint: vol ? vol.uniform : { value: null }, uPaintOn: vol ? vol.on : { value: 0 } };
  delete shared.count;
  if (vol && opts.loadPaint !== false) lookStore.loadPaint(renderer);
  const patches = new Map();
  for (const mesh of duck.meshes) {
    const zone = mesh.userData.zone, g = paintGroupOf(nodeOf(mesh));
    for (const geo of new Set([mesh.geometry, mesh.userData.pickGeometry].filter(Boolean))) {
      if (!geo.attributes.aPG) geo.setAttribute('aPG', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(g), 1));
    }
    if (!patches.has(zone)) patches.set(zone, { material: mesh.material, patch: patchMaterial(mesh.material, shared) });
  }
  const anchors = buildAnchors(duck);
  const fur = lite ? null : new FurCoat(duck, { shells: [24, 16, 10][tier] || 16, maxEdge: [0.0034, 0.0038, 0.0045][tier] || 0.0038, lightUniforms, nodeOf,
    alphaToCoverage: !!(renderer && renderer.getContext().getContextAttributes().antialias && !renderer.getContext().getContextAttributes().alpha), paint: shared });
  const worn = new Map();                      // slot -> { id, group }
  const sway = { v: new THREE.Vector3(), s: new THREE.Vector3(), sv: new THREE.Vector3(), last: null, lastV: new THREE.Vector3(), tmp: new THREE.Vector3(), inv: new THREE.Matrix4() };
  const tmpC = new THREE.Color();
  let cur = null;

  const dress = {
    fur, anchors, lite,
    setLook(next) {
      cur = clean(next);
      const coatOn = cur.coat.kind !== 'none';
      for (const [zone, { material, patch }] of patches) {
        let hex = cur.colors[zone], fuzz = 0;
        if (zone === 'shell' && coatOn) { hex = cur.coat.color; fuzz = lite ? 0.55 : 0; }     // under the coat the shell takes its colour
        if (hex) { tmpC.set(hex); patch.u.uZoneColor.value.set(tmpC.r, tmpC.g, tmpC.b, 1); } else patch.u.uZoneColor.value.w = 0;
        patch.u.uFuzz.value.set(1.15, 1.1, 1.0, fuzz);
        material.roughness = zone === 'shell' && coatOn ? 0.96 : patch.roughness;
      }
      if (fur) fur.setCoat(cur.coat);
      // accessories: one per slot
      const want = new Map(cur.accessories.map((id) => [ACCESSORIES[id].slot, id]));
      for (const slot of SLOTS) {
        const have = worn.get(slot), id = want.get(slot);
        if (have && have.id !== id) { have.group.parent.remove(have.group); have.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); worn.delete(slot); }
        if (id && !worn.has(slot)) { const def = ACCESSORIES[id], group = def.build(); group.name = 'acc_' + id; anchors[def.anchor].add(group); worn.set(slot, { id, group, def }); }
      }
      // a hat sits on the coat, not in it
      const lift = coatOn && !lite && fur ? fur.shared.uLength.value * 0.55 : 0;
      for (const w of worn.values()) if (w.def.anchor === 'crown') w.group.position.y = lift;
      return cur;
    },
    get look() { return cur; },
    /** Accessories that dangle or spin. sway: how the head is being thrown about. */
    update(dt, t = 0, joy = 0) {
      if (!worn.size) return;
      const head = duck.joints.head_roll.node; head.updateWorldMatrix(true, false);
      const p = sway.tmp.setFromMatrixPosition(head.matrixWorld);
      if (sway.last) {
        const h = Math.max(dt, 1e-4), vel = p.clone().sub(sway.last).divideScalar(h), acc = vel.clone().sub(sway.lastV).divideScalar(h); sway.lastV.copy(vel);
        const mag = Math.min(acc.length(), 40); acc.transformDirection(sway.inv.copy(anchors.crown.matrixWorld).invert()).multiplyScalar(0.03 * mag);
        sway.v.lerp(acc, Math.min(1, dt * 12));
      } else sway.last = new THREE.Vector3();
      sway.last.copy(p);
      for (const w of worn.values()) if (w.group.userData.update) w.group.userData.update(dt, t, sway.v, joy);
    },
    dispose() {
      if (fur) fur.dispose();
      for (const w of worn.values()) w.group.parent.remove(w.group);
      for (const { patch } of patches.values()) patch.restore();
    },
  };
  dress.setLook(look || lookStore.get());
  return dress;
}
