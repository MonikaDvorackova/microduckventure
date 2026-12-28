import * as THREE from 'three';
import { G } from '../core/shaderlib.js';
import { WORLD } from '../world/terrain.js';
import { sin, max, min, damp } from '../core/math.js';

// color: what the crystal and its beam glow with; css: the same for the screen's row and card
export const GEMS = [
  { id: 'pressure', name: 'Pressure', unit: 'pascal', css: '#2f62ff', color: [0.12, 0.3, 1.0], where: 'In a pit under the sea, near where you started', power: 'You swim half as fast again' },
  { id: 'freedom', name: 'Freedom', unit: '', css: '#7fe8d8', color: [0.42, 0.95, 0.82], farCol: [0.05, 0.85, 0.62], where: 'High above a jump ramp, out at sea: take the boat', power: 'A third hop for the boat' },
  { id: 'current', name: 'Current', unit: 'ampere', css: '#ffe23a', color: [1.0, 0.86, 0.16], where: 'Inside a storm cloud', power: 'Rings pull you in from further' },
  { id: 'temperature', name: 'Temperature', unit: 'kelvin', css: '#e9fbff', color: [0.8, 0.96, 1.0], farCol: [0.0, 0.5, 1.0], where: 'On the highest snowy summit', power: 'Hot feet: you run half as fast again' },
  { id: 'distance', name: 'Distance', unit: 'metre', css: '#2fc46b', color: [0.16, 0.9, 0.4], where: 'On the far side of the Earth', power: 'A compass to the nearest gem' },
  { id: 'time', name: 'Time', unit: 'second', css: '#a45cf0', color: [0.62, 0.34, 1.0], where: 'One full lap on the Cheese Moon’s train', power: 'A ring’s speed surge lasts twice as long' },
  { id: 'energy', name: 'Energy', unit: 'joule', css: '#ff6a1f', color: [1.0, 0.4, 0.08], where: 'At the bottom of a volcano on Ember', power: 'A dash: each press of the boost gives a burst' },
  { id: 'mass', name: 'Mass', unit: 'kilogram', css: '#8a5cff', color: [0.45, 0.28, 1.0], where: 'Inside the black hole', power: 'A stomp: the giant’s landing shakes the ground' },
];

const V = /* glsl */`
out vec3 vP; out vec3 vW;
void main() { vP = position; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
// the crystal: flat facets that catch the light as it turns, a bright edge, lit from inside
const F_GEM = /* glsl */`
precision highp float; in vec3 vP; in vec3 vW; uniform float uTime; uniform vec3 uCol; uniform vec3 uCam; uniform float uOn;
layout(location = 0) out highp vec4 fragColor;
void main() {
  vec3 n = normalize(cross(dFdx(vW), dFdy(vW))), v = normalize(uCam - vW);
  if (dot(n, v) < 0.) n = -n;
  vec3 l = normalize(vec3(.4, .8, .45));
  float fr = pow(1. - max(dot(n, v), 0.), 2.5), sp = pow(max(dot(reflect(-l, n), v), 0.), 24.), fac = .5 + .5 * dot(n, l);
  vec3 c = uCol * (.6 + 1.6 * fac * fac) + vec3(1.) * (fr * .8 + sp * 2.2);
  fragColor = vec4(c * (2. + .4 * sin(uTime * 2.4)) * uOn, 1.);
}`;
// the beam: a tall column of the gem's colour; uZone: from how far it shows
const F_BEAM = /* glsl */`
precision highp float; in vec3 vP; in vec3 vW; uniform float uTime; uniform vec3 uCol; uniform vec3 uCam; uniform float uOn; uniform float uH; uniform float uZone; uniform float uAxis; uniform float uSolid; uniform vec3 uFar;
layout(location = 0) out highp vec4 fragColor;
void main() {
  float h = clamp(vP.y, 0., 1.), a = atan(vP.z, vP.x); // (the column is 1 high, stretched to uH metres)
  float streak = .6 + .4 * sin(a * 5. + uTime * 1.1 + vP.y * abs(uH) * .07) * sin(a * 2. - uTime * .6);
  float d = length(vW - uCam);
  float fade = (1. - h * h) * smoothstep(0., .015, h) * (1. - smoothstep(uZone * .75, uZone, d)) * (1. + 1.2 * exp(-d * .02));
  // bright enough to read against a daytime sky (the picture is in HDR: the sky is about 2.5 there), with a pale core
  // (uAxis: dim when the eye is in the column, looking along it. uSolid: from far in daylight the column also hides
  // the sky behind it, so that its own colour shows instead of white)
  float I = streak * fade * uOn * uAxis;
  fragColor = vec4(mix(mix(uCol, vec3(1.), .25) * 4.2, uFar * 3.4, uSolid) * I, uSolid * clamp(I * 2.2, 0., .92));
}`;
const F_HALO = /* glsl */`
precision highp float; in vec3 vP; in vec3 vW; uniform float uTime; uniform vec3 uCol; uniform vec3 uCam; uniform float uOn; uniform float uZone;
layout(location = 0) out highp vec4 fragColor;
void main() {
  float r = length(vP.xy), d = length(vW - uCam);
  float g = exp(-r * r * 5.) * .9 + exp(-pow((r - .7 - .06 * sin(uTime * 2.6)) * 8., 2.)) * .5;
  fragColor = vec4(uCol * g * uOn * (1. - smoothstep(uZone * .8, uZone * 1.1, d)) * (1.6 + .6 * exp(-d * .02)), 0.);
}`;

export function createGems({ scene, on = {} }) {
  const addBlend = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide };
  const geo = new THREE.OctahedronGeometry(1, 0); { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * 1.45); }
  const group = new THREE.Group(); scene.add(group);
  const items = GEMS.map((def) => {
    const g = new THREE.Group(); g.visible = false; group.add(g);
    const u = { uTime: G.uTime, uCam: G.uCam, uCol: { value: new THREE.Vector3(...def.color) }, uOn: { value: 0 }, uH: { value: 160 }, uZone: { value: 1500 }, uAxis: { value: 1 }, uSolid: { value: 0 }, uFar: { value: new THREE.Vector3(...(def.farCol || def.color)) } };
    const mat = (frag, extra) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V, fragmentShader: frag, uniforms: u, ...extra });
    const crystal = new THREE.Mesh(geo, mat(F_GEM, { transparent: true })); // (in the see-through pass, after the storm's puffs: it shows inside its cloud)
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat(F_HALO, addBlend));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 1, 1, 16, 6, true).translate(0, 0.5, 0), mat(F_BEAM, { ...addBlend, blendDst: THREE.OneMinusSrcAlphaFactor })); // (alpha 0 = light added)
    crystal.frustumCulled = halo.frustumCulled = beam.frustumCulled = false; crystal.renderOrder = 29; beam.renderOrder = 30; halo.renderOrder = 31;
    g.add(beam, halo, crystal);
    return { def, id: def.id, group: g, crystal, halo, beam, u, pos: g.position, home: new THREE.Vector3(), placed: false, got: false, earth: true, live: null, upv: null, aim: null, need: null, r: 3.4, mag: 16, zone: 1500, beamH: 160, lift: 0, pulled: false, pullT: 0, saidT: 0, seen: false };
  });
  const by = (id) => items.find((o) => o.id === id), tmp = new THREE.Vector3(), AY = new THREE.Vector3(0, 1, 0);

  // put(id, { x, y, z, ... }): a gem on the Earth (its nearest image is the one met).
  // track(id, () => Vector3 | null, { ... }): a gem whose place is given every frame, in the game's coordinates
  // (the worlds' spots move with the frame); up: () => true when a beam straight up makes sense there.
  // need: the only way of moving that can take it ('boat'); r: touched within r metres; mag: it flies to the duck
  // from mag metres; zone: its beam shows from that far.
  function put(id, { x, y, z, ...opt }) { const o = by(id); Object.assign(o, { placed: true, earth: true, live: null }, opt); o.home.set(x, y, z); o.pos.copy(o.home); o.pulled = false; }
  function track(id, live, opt = {}) { const o = by(id); Object.assign(o, { placed: true, earth: false, live }, opt); o.pulled = false; }
  function load(got = {}) { for (const o of items) { o.got = !!got[o.id]; if (o.got) o.group.visible = false; o.pulled = false; if (o.earth && o.placed) o.pos.copy(o.home); } }
  const count = () => items.reduce((n, o) => n + (o.got ? 1 : 0), 0);
  function give(id) { const o = by(id); if (!o || o.got) return false; o.got = true; o.group.visible = false; on.got?.(o.def, count()); return true; }
  // the nearest gem not taken yet that has a place and can be pointed at now (for the Distance gem's compass)
  // (a gem with no place of its own, the train's lap or the black hole, is pointed at through its `aim`)
  function nearest(P, away) {
    let best = null, bd = 1e30, bp = null;
    for (const o of items) {
      if (o.got) continue;
      const p = o.placed ? (o.here && !(o.earth && away) ? o.pos : null) : o.aim ? o.aim() : null; if (!p) continue;
      const d = p.distanceTo(P.pos); if (d < bd) { bd = d; best = o; bp = p; }
    }
    return best ? { item: best, dist: bd, pos: bp } : null;
  }

  function update(dt, camera, P, away) {
    for (const o of items) {
      let here = o.placed && !o.got;
      // (on a world the way up is not +y everywhere: upv gives it where the gem is)
      const upv = here && o.upv ? o.upv() : null;
      if (here && o.live) { const p = o.live(); if (p) { if (!o.pulled) { o.pos.copy(p); if (upv) o.pos.addScaledVector(upv, o.lift); else o.pos.y += o.lift; } } else here = false; }
      if (here && o.earth) {
        if (away) here = false;
        else if (!o.pulled) { o.pos.copy(o.home); o.pos.x += WORLD * Math.round((P.pos.x - o.pos.x) / WORLD); o.pos.z += WORLD * Math.round((P.pos.z - o.pos.z) / WORLD); }
      }
      o.here = here;
      if (!here) { o.group.visible = false; o.u.uOn.value = 0; continue; }
      const d = o.pos.distanceTo(P.pos), dc = o.pos.distanceTo(camera.position);
      o.group.visible = true; o.u.uOn.value = damp(o.u.uOn.value, 1, 2.5, dt); o.u.uZone.value = o.zone; o.u.uH.value = o.beamH;
      // from far it stays a bright point a few pixels wide; close, it is the size of the duck
      const k = min(max(1, dc / 55), 40) * (0.8 + 0.25 * max(1, P.size * 0.3));
      o.crystal.scale.setScalar(k); o.crystal.rotation.y += dt * 1.5; o.crystal.position.y = 0.35 * k * sin(G.uTime.value * 1.6 + o.pos.x);
      o.halo.scale.setScalar(3.4 * k); o.halo.quaternion.copy(camera.quaternion); o.halo.position.copy(o.crystal.position);
      const up = o.up ? !!o.up() : true;
      // (a negative height: the beam goes down, from a gem in the sky to the sea)
      if (upv) o.beam.quaternion.setFromUnitVectors(AY, upv); else o.beam.quaternion.identity();
      o.beam.visible = up && o.beamH !== 0;
      if (o.beam.visible) {
        const w = min(max(1, dc / 170), 12); o.beam.scale.set(w, o.beamH, w);
        // how far the eye is from the column's axis
        tmp.copy(camera.position).sub(o.pos); const along = upv ? tmp.dot(upv) : tmp.y, side = Math.sqrt(max(0, tmp.lengthSq() - along * along));
        o.u.uAxis.value = 0.06 + 0.94 * min(1, max(0, (side - 3.5 * w) / (22 * w)));
        // in the Earth's daylight only: under the sea and in space the added light is what shows
        { const t = min(1, max(0, (dc - 200) / 500)); o.u.uSolid.value = !away && camera.position.y > 0 && camera.position.y < 9000 ? t * t * (3 - 2 * t) : 0; }
      }
      if (!o.seen && dc < o.zone * 0.8 && (!o.earth || (o.pos.y < 0) === (camera.position.y < 0))) {
        tmp.copy(o.pos).project(camera); if (tmp.z < 1 && Math.abs(tmp.x) < 0.8 && Math.abs(tmp.y) < 0.8) { o.seen = true; on.seen?.(o.def, d); }
      }
      // touched, or close enough for it to come to the duck by itself
      // (fast: it is taken only at that speed or more, in metres a second: the Freedom gem wants the ramp flat out)
      const size = max(1, P.size * 0.5), way = !o.need || P.mode === o.need, slow = way && o.fast && Math.hypot(P.vel.x, P.vel.y, P.vel.z) < o.fast, can = way && !slow;
      if (can && !o.pulled && d < o.mag * size) { o.pulled = true; o.pullT = 0; }
      if (o.pulled) { o.pullT += dt; o.pos.lerp(P.pos, 1 - Math.exp(-dt * (2 + 9 * o.pullT))); }
      if (can && o.pos.distanceTo(P.pos) < o.r * size) { give(o.id); continue; }
      if (!can && d < max(o.mag, o.near || 0) * size) { o.saidT -= dt; if (o.saidT <= 0) { o.saidT = 6; on.refused?.(o.def, slow ? 'slow' : o.need); } }
    }
    crownStep(dt, P);
  }
  const crown = new THREE.Group(); crown.visible = false; scene.add(crown);
  const crownGems = GEMS.map((def) => {
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V, fragmentShader: F_GEM, uniforms: { uTime: G.uTime, uCam: G.uCam, uCol: { value: new THREE.Vector3(...def.color) }, uOn: { value: 0.55 } } })); // (0.55: at full light the small gems all read white)
    m.frustumCulled = false; crown.add(m); return m;
  });
  let crownOn = false, crownT = 9;
  function setCrown(yes, arrive) { crownOn = !!yes; crownT = arrive ? 0 : 9; if (!yes) crown.visible = false; }
  function crownStep(dt, P) {
    if (!crownOn) return;
    crownT += dt; crown.visible = true;
    const S = P.size, k = min(1, crownT / 5), e = 1 - (1 - k) * (1 - k), t = G.uTime.value;
    // (the duck is 1.1 m tall in the game; on foot its place is at its feet, in flight at its middle)
    const r = (2.4 - 2.1 * e) * S, up = ((P.mode === 'walk' || P.mode === 'drive' || P.mode === 'boat' || P.mode === 'climb' ? 1.28 : 0.74) + 0.5 * (1 - e)) * S, sc = (0.13 - 0.075 * e) * S;
    crown.position.copy(P.pos);
    for (let i = 0; i < crownGems.length; i++) {
      const m = crownGems[i], a = t * (1.1 + 2.4 * (1 - e)) + i * 6.2832 / crownGems.length;
      m.position.set(Math.cos(a) * r, up + 0.03 * S * sin(t * 2.3 + i), Math.sin(a) * r); m.scale.setScalar(sc); m.rotation.y = t * 1.8 + i;
    }
  }
  // the game's coordinates turned and moved (a world's frame): the Earth's gems keep their own; the pulled ones follow
  const api = { group, items, put, track, load, give, count, nearest, update, by, total: GEMS.length, crown: setCrown,
    warped(q, t) { for (const o of items) if (o.pulled) o.pos.applyQuaternion(q).add(t); } };
  return api;
}
