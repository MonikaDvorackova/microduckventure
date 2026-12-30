// An optional, short-range discovery pulse in the sea. One ring and shared
// shader uniforms; no creature changes, save fields, maps or network requests.
import * as THREE from 'three';
import { G, GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';

export const SONAR_GLSL = /* glsl */`
uniform vec4 uSonar;
uniform float uSonarStrength;
vec3 sonarGlow(vec3 wp) {
  if (uSonarStrength <= 0. || wp.y >= 0.) return vec3(0.);
  float d = length(wp - uSonar.xyz);
  float trail = uSonar.w - d;
  float echo = smoothstep(-1.4, .2, trail) * (1. - smoothstep(0., 5., trail));
  return vec3(.16, .64, .75) * echo * uSonarStrength;
}
`;

const DURATION = 2.4, COOLDOWN = 4, RANGE = 28;
const V_RING = /* glsl */`
out vec3 vWp;
out float vR;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vWp = w.xyz; vR = length(position.xy);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const F_RING = /* glsl */`
${GLSL_COMMON}
layout(location = 0) out highp vec4 fragColor;
uniform float uSonarStrength;
in vec3 vWp;
in float vR;
void main() {
  float edge = smoothstep(.91, .958, vR) * (1. - smoothstep(.963, 1., vR));
  float a = edge * uSonarStrength * .36;
  vec3 c = applyMedium(vec3(.12, .95, 1.25), vWp);
  fragColor = vec4(c, a);
}`;

export function createSonar({ scene, player, audio, button, available, soundOn }) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(.91, 1, 80),
    worldMaterial({ vert: V_RING, frag: F_RING, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  scene.add(ring);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let age = DURATION, cooldown = 0;
  let ready = false;
  const strength = () => Math.min(1, age / .12, (DURATION - age) / .55) * (reduced ? .55 : 1);
  function hide() { ring.visible = false; G.uSonarStrength.value = 0; age = DURATION; }
  function syncButton(on) {
    button.hidden = !on;
    const can = on && cooldown === 0;
    if (can !== ready) { ready = can; button.disabled = !can; }
    button.classList.toggle('cooling', on && cooldown > 0);
  }
  function pulse() {
    if (!available() || cooldown > 0) return false;
    ring.position.copy(player.pos);
    ring.position.y += .35;
    age = 0; cooldown = COOLDOWN;
    G.uSonar.value.set(ring.position.x, ring.position.y, ring.position.z, .7);
    ring.scale.setScalar(.7); ring.visible = true;
    if (soundOn()) { audio.start(); audio.sonar(); }
    syncButton(true);
    return true;
  }
  button.addEventListener('click', () => { pulse(); button.blur(); });
  addEventListener('keydown', (event) => {
    if (event.code !== 'KeyP' || event.repeat || event.metaKey || event.ctrlKey || event.altKey ||
        event.target?.matches?.('input, textarea, select, [contenteditable=true]')) return;
    if (pulse()) event.preventDefault();
  });
  return {
    pulse,
    update(dt) {
      if (!available()) { hide(); syncButton(false); return; }
      cooldown = Math.max(0, cooldown - dt);
      age = Math.min(DURATION, age + dt);
      if (age === DURATION) hide();
      else {
        const radius = .7 + (RANGE - .7) * age / DURATION;
        ring.scale.setScalar(radius);
        G.uSonar.value.w = radius;
        G.uSonarStrength.value = strength();
      }
      syncButton(true);
    },
    shift(dx, dz) {
      ring.position.x += dx; ring.position.z += dz;
      G.uSonar.value.x += dx; G.uSonar.value.z += dz;
    },
  };
}
