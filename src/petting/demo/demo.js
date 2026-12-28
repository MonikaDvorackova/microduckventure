// Standalone demo of the petting room: builds the ctx the game will pass, then runs the room.
//   ?manual=1  no own frame loop (the capture tool steps it: __demo.step(dt))
//   ?world=sea|swim|sky|space|land|studio   ?tier=0|1|2   ?debug=1   ?found=n&gain=k (rewards)   ?mood=plain
import * as THREE from 'three';
import embeddedDuck from '#duck-glb';      // null on the dev page, the duck's bytes in the single-file build
import { createPettingRoom } from '../index.js';
import { loadDuckFactory } from './duck_loader.js';
import * as look from '../look.js';

const q = new URLSearchParams(location.search);
const canvas = document.querySelector('#c');
// the same canvas as the game's (src/core/gl.js): no depth, no antialiasing, no tone mapping, buffer pixels
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = false; renderer.setPixelRatio(1);
const ui = document.querySelector('#ui');
const manual = q.get('manual') === '1';
let now = 0;                                      // virtual clock (ms) when stepped by hand
const createDuck = await loadDuckFactory(embeddedDuck || q.get('duck') || '../../../assets/duck/duck.glb');
const room = createPettingRoom({
  THREE, renderer, canvas, createDuck, ui, lightUniforms: null,
  quality: { tier: +(q.get('tier') || 0) }, audio: null,          // the demo has no game around it: the room opens its own sound when its button is tapped
  requestExit: () => console.log('exit requested'),
  clock: manual ? () => now : null,
});
function resize() {
  const pr = Math.min(devicePixelRatio || 1, +(q.get('pr') || 2)), w = Math.round(canvas.clientWidth * pr), h = Math.round(canvas.clientHeight * pr);
  renderer.setSize(w, h, false); room.resize(w, h, 1);
}
addEventListener('resize', resize);
// ?found=n: as if the game had counted n finds (locks the rewards above n); ?gain=k: k more were found since the last visit
if (q.get('found') !== null) { look.lookStore.setFound(+q.get('found'), { total: +(q.get('total') || 40), noun: ['feather', 'feathers'] }); if (q.get('gain')) look.lookStore.setFound(+q.get('found') + +q.get('gain')); }
room.enter({ world: q.get('world') || 'sea', mood: q.get('mood') || undefined }); resize();
if (q.get('debug')) room.built.fur.shared.uDebug.value = 1;
if (q.get('yaw')) room.built.stage.yaw = +q.get('yaw');
if (q.get('el')) { room.built.stage.elevation = +q.get('el'); room.built.stage.place(); }
if (q.get('shot')) room.built.stage.setShot(q.get('shot'), true);
if (q.get('furonly')) for (const m of room.built.duck.meshes) m.visible = false;

const frames = []; let last = 0;
function loop(ms) {
  requestAnimationFrame(loop);
  const dt = last ? (ms - last) / 1000 : 1 / 60; last = ms;
  frames.push(ms - (frames.lastMs || ms)); frames.lastMs = ms; if (frames.length > 240) frames.shift();
  room.update(dt, ms / 1000); room.render();
}
if (!manual) requestAnimationFrame(loop);
window.__demo = {
  room, renderer, THREE, look, ready: true,
  step(dt = 1 / 60) { now += dt * 1000; room.update(dt, now / 1000); room.render(); },
  setNow(ms) { now = ms; },
  get now() { return now; },
  frameStats() { const f = frames.slice(1).sort((a, b) => a - b); return f.length ? { n: f.length, median: f[f.length >> 1], p95: f[Math.floor(f.length * 0.95)], max: f[f.length - 1] } : null; },
  /** Screen position (CSS px) of a point ON the duck: part 'head' | 'body' | 'foot' | 'air', u = side (-1 right .. 1 left), v = 0 front .. 1 back. */
  at(part, u, v) {
    const R = room.built, b = R.body, p = new THREE.Vector3(), o = new THREE.Vector3(), dir = new THREE.Vector3(), rc = new THREE.Raycaster();
    const drop = (node, origin, down) => {          // the surface point under `origin`, looking along `down` (node frame)
      node.updateWorldMatrix(true, false);
      o.copy(origin).applyMatrix4(node.matrixWorld); dir.copy(down).transformDirection(node.matrixWorld);
      const hit = R.picker.cast(new THREE.Ray(o, dir));
      return hit ? p.copy(hit.point).addScaledVector(hit.normal, 0.0005) : p.copy(origin).addScaledVector(down, 0.15).applyMatrix4(node.matrixWorld);
    };
    const seen = () => { const q = p.clone().project(R.camera); rc.setFromCamera(new THREE.Vector2(q.x, q.y), R.camera); const h = R.picker.cast(rc.ray); return !!h && h.point.distanceTo(p) < 0.008; };
    for (let k = 0; k < 9; k++) {
      const uu = u * (1 - 0.1 * k), vv = v + (0.42 - v) * 0.12 * k;
      if (part === 'head') drop(b.headNode, new THREE.Vector3(0.2, uu * 0.036 * b.sign.headY, (-0.066 + 0.094 * vv) * b.sign.headZback), new THREE.Vector3(-1, 0, 0));
      else if (part === 'body') drop(R.duck.joints.neck_pitch.node.parent, new THREE.Vector3(0.028 - 0.066 * vv, uu * 0.027, 0.2), new THREE.Vector3(0, 0, -1));
      else break;
      if (seen()) break;
    }
    if (part === 'head' || part === 'body') { /* placed above */ }
    else if (part === 'foot') { R.duck.attach[u > 0 ? 'palm_left' : 'palm_right'].getWorldPosition(p); p.y += 0.022; }
    else if (part === 'air') { R.duck.attach.hat.getWorldPosition(p); p.x += u * 0.16; p.y += 0.02 - v * 0.1; }
    p.project(R.camera);
    return { x: (p.x * 0.5 + 0.5) * canvas.clientWidth, y: (-p.y * 0.5 + 0.5) * canvas.clientHeight };
  },
  state() { const R = room.built; return { joy: +R.brain.joy.toFixed(3), wiggle: +R.brain.wiggle.toFixed(3), ik: +R.body.ikError.toExponential(2), contacts: R.pet.list.length, active: R.fur.surfaces.map(s => s.list.length), events: R.events.map(e => e.name), sign: R.body.sign, strokeM: +R.pet.stats.strokeMetres.toFixed(3) }; },
  info() { const R = room.built; return { verts: R.fur.vertexCount, tris: R.fur.triangleCount, shells: R.fur.activeShells, target: [R.rt.width, R.rt.height, R.rt.samples], calls: renderer.info.render.calls, drawnTris: renderer.info.render.triangles }; },
};
