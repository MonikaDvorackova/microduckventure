// ============================================================================
// The quest: one goal at a time. Each body part waits in a glowing beacon; finding it opens the next world.
//   webbed feet (swim)  ->  wings (fly)  ->  jetpack (space)
// ============================================================================
import * as THREE from 'three';
import { G } from '../core/shaderlib.js';
import { terrain, O as TO } from '../world/terrain.js';
import { sin, cos, hypot, PI, TAU, max, min, damp } from '../core/math.js';

const V_BEAM = /* glsl */`
out vec3 vP; out vec3 vW;
void main() { vP = position; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const F_BEAM = /* glsl */`
precision highp float; in vec3 vP; in vec3 vW; uniform float uTime; uniform vec3 uCol; uniform vec3 uCam; uniform float uOn;
layout(location = 0) out highp vec4 fragColor;
void main() {
  float h = clamp(vP.y / 90., 0., 1.);
  float a = atan(vP.z, vP.x);
  float streak = .55 + .45 * sin(a * 7. + uTime * 1.3 + vP.y * .12) * sin(a * 3. - uTime * .7);
  float pulse = .75 + .25 * sin(uTime * 2.2 - vP.y * .25);
  float d = length(vW - uCam);
  float fade = (1. - h) * (1. - h) * smoothstep(0., .03, h) * exp(-d * .012) * (.6 + 3.2 * exp(-d * .03));
  fragColor = vec4(uCol * streak * pulse * fade * uOn * 1.6, 0.);
}`;
const F_HALO = /* glsl */`
precision highp float; in vec3 vP; in vec3 vW; uniform float uTime; uniform vec3 uCol; uniform vec3 uCam; uniform float uOn;
layout(location = 0) out highp vec4 fragColor;
void main() {
  float r = length(vP.xy); float ring = exp(-pow((r - .62 - .08 * sin(uTime * 3.)) * 9., 2.)) + exp(-r * r * 5.) * .9;
  float d = length(vW - uCam);
  fragColor = vec4(uCol * ring * uOn * (1.2 + 2.5 * exp(-d * .03)) * exp(-d * .01), 0.);
}`;

export const PARTS = [
  { id: 'palms', label: 'webbed feet', can: 'swim', color: [1.0, 0.62, 0.12], hint: 'Something glows on the sea floor', got: 'Webbed feet! Now you can swim', how: ['Hold BOOST to push off and swim', 'Press Shift to push off and swim'] },
  { id: 'wings', label: 'wings', can: 'fly', color: [0.55, 0.95, 1.0], hint: 'A light shines high on the rocks', got: 'Wings! Burst out of the water', how: ['Swim up and BOOST through the surface', 'Swim up and boost through the surface'] },
  { id: 'jet', label: 'jetpack', can: 'jet', color: [1.0, 0.35, 0.3], hint: 'Something waits on the island peak', got: 'Jetpack! The sky is not the limit', how: ['Hold BOOST in the air to rocket up', 'Hold Shift in the air to rocket up'] },
];

export function createQuest({ scene, duck, makeIcon }) {
  const addBlend = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide };
  const items = [];
  // where each part waits (found by reading the terrain around the start)
  const spots = {};
  { // webbed feet: a walk away on open sea floor, straight ahead of where the duck first looks
    let best = null;
    for (let a = -0.5; a <= 0.5; a += 0.1) for (const r of [95, 110, 125]) {
      const x = sin(a) * r, z = -cos(a) * r, y = terrain(x, z), sl = hypot(TO[1], TO[2]) + TO[3] * 5 + Math.abs(a) * 0.3;
      if (!best || sl < best.s) best = { x, y: y + 1.4, z, s: sl };
    }
    spots.palms = best;
  }
  { // wings: on top of the nearest tall rock mesa, a good swim away
    let best = null;
    for (let i = 0; i < 2400; i++) {
      const a = i * 2.39996, r = 220 + 500 * Math.sqrt(i / 2400), x = sin(a) * r, z = -cos(a) * r, y = terrain(x, z);
      if (TO[3] < 0.97 || TO[4] > 0.01 || y > -9 || y < -32) continue;
      const s = r * 0.02 - y * 0.6;
      if (!best || s < best.s) best = { x, y: y + 2.2, z, s };
    }
    spots.wings = best || { x: 300, y: -15, z: -300 };
  }
  { // jetpack: the top of the nearest island
    let best = null;
    for (let i = 0; i < 6000; i++) {
      const a = i * 2.39996, r = 600 + 9000 * Math.sqrt(i / 6000), x = sin(a) * r, z = -cos(a) * r, y = terrain(x, z);
      if (y < 28) continue;
      const s = r * 0.01 - y * 0.25;
      if (!best || s < best.s) best = { x, y, z, s };
    }
    if (best) { // climb to the local summit
      for (let k = 0; k < 200; k++) { terrain(best.x, best.z); const g = hypot(TO[1], TO[2]); if (g < 0.02) break; best.x += TO[1] / g * 6; best.z += TO[2] / g * 6; }
      best.y = terrain(best.x, best.z) + 2.5;
    }
    spots.jet = best || { x: 2000, y: 60, z: -2000 };
  }
  for (const p of PARTS) {
    const s = spots[p.id], g = new THREE.Group(); g.position.set(s.x, s.y, s.z);
    const u = { uTime: G.uTime, uCam: G.uCam, uCol: { value: new THREE.Vector3(...p.color) }, uOn: { value: 0 } };
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 0.9, 90, 20, 8, true).translate(0, 45, 0), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_BEAM, fragmentShader: F_BEAM, uniforms: u, ...addBlend }));
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_BEAM, fragmentShader: F_HALO, uniforms: u, ...addBlend }));
    halo.scale.setScalar(3.2);
    const icon = makeIcon(p.id); icon.scale.setScalar(9);
    beam.frustumCulled = halo.frustumCulled = false; beam.renderOrder = 30; halo.renderOrder = 31;
    g.add(beam, halo, icon); scene.add(g);
    items.push({ ...p, group: g, icon, halo, u, got: false, pos: g.position });
  }
  let current = 0;
  const state = { goal: null, dist: 0, justGot: null };
  function load(got) { for (const it of items) if (got[it.id]) { it.got = true; it.group.visible = false; } current = items.findIndex((i) => !i.got); }
  function update(dt, P, camera, onGot) {
    const it = items[current];
    for (let i = 0; i < items.length; i++) {
      const o = items[i]; if (o.got) continue;
      o.u.uOn.value = damp(o.u.uOn.value, i === current ? 1 : 0, 2, dt);
      o.group.visible = o.u.uOn.value > 0.01;
      o.icon.rotation.y += dt * 1.6; o.icon.position.y = 0.25 * sin(G.uTime.value * 1.7);
      o.halo.quaternion.copy(camera.quaternion);
    }
    if (!it) { state.goal = null; return state; }
    const d = it.pos.distanceTo(P.pos);
    state.goal = it; state.dist = d;
    if (d < 3.2) { it.got = true; it.group.visible = false; current = items.findIndex((i) => !i.got); onGot(it); }
    return state;
  }
  return { items, update, load, state, spots };
}
