// Standalone demo of the petting room: builds the ctx the game will pass, then runs the room.
//   ?manual=1  no own frame loop (the capture tool steps it: __demo.step(dt))
//   ?world=sea|swim|sky|space|land|studio   ?tier=0|1|2   ?debug=1
import * as THREE from 'three';
import { createPettingRoom } from '../index.js';
import { loadDuckFactory } from './duck_loader.js';

const q = new URLSearchParams(location.search);
const canvas = document.querySelector('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
const ui = document.querySelector('#ui');
const manual = q.get('manual') === '1';
let now = 0;                                      // virtual clock (ms) when stepped by hand
const createDuck = await loadDuckFactory(q.get('duck') || '../../../assets/duck/duck.glb');
const room = createPettingRoom({
  THREE, renderer, canvas, createDuck, ui, lightUniforms: null,
  quality: { tier: +(q.get('tier') || 0) }, audio: { context: () => null, out: null },
  requestExit: () => console.log('exit requested'),
  clock: manual ? () => now : null,
});
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight, pr = Math.min(devicePixelRatio || 1, +(q.get('pr') || 2));
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false); room.resize(w, h, pr);
}
addEventListener('resize', resize);
room.enter({ world: q.get('world') || 'sea' }); resize();
if (q.get('debug')) room.built.fur.shared.uDebug.value = 1;

const frames = []; let last = 0;
function loop(ms) {
  requestAnimationFrame(loop);
  const dt = last ? (ms - last) / 1000 : 1 / 60; last = ms;
  frames.push(ms - (frames.lastMs || ms)); frames.lastMs = ms; if (frames.length > 240) frames.shift();
  room.update(dt, ms / 1000); room.render();
}
if (!manual) requestAnimationFrame(loop);
window.__demo = {
  room, renderer, THREE, ready: true,
  step(dt = 1 / 60) { now += dt * 1000; room.update(dt, now / 1000); room.render(); },
  setNow(ms) { now = ms; },
  get now() { return now; },
  frameStats() { const f = frames.slice(1).sort((a, b) => a - b); return f.length ? { n: f.length, median: f[f.length >> 1], p95: f[Math.floor(f.length * 0.95)], max: f[f.length - 1] } : null; },
  info() { const R = room.built; return { verts: R.fur.vertexCount, tris: R.fur.triangleCount, shells: R.fur.shells, calls: renderer.info.render.calls, drawnTris: renderer.info.render.triangles }; },
};
