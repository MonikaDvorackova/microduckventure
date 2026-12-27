// ============================================================================
// Duckventure: boot, the frame loop, and the glue between the worlds, the duck, the quest, the HUD and the room.
// ============================================================================
import * as THREE from 'three';
import { pickQuality, createGL } from './core/gl.js';
import { G, lightUniforms } from './core/shaderlib.js';
import { createInput } from './core/input.js';
import { createAudio } from './core/audio.js';
import { makeNoiseTextures, chooseOrigin, terrain } from './world/terrain.js';
import { createSea } from './world/sea.js';
import { loadDuckAsset, createDuck, makePartIcon } from './duck/duck.js';
import { createPlayer, SPEED } from './game/player.js';
import { createQuest, PARTS } from './game/quest.js';
import { createPettingRoom } from '#petting';
import { sin, cos, min, max, exp, damp, clamp, hypot, atan2, PI, sstep, round } from './core/math.js';

const $ = (id) => document.getElementById(id);
const body = document.body, canvas = $('c');
const params = new URLSearchParams(location.search);
const say = (m, f) => { $('status').textContent = m; $('barI').style.transform = `scaleX(${f})`; return new Promise((r) => setTimeout(r, 30)); };
const SAVE = 'duckventure.save.v1';
const loadSave = () => { try { return JSON.parse(localStorage[SAVE] || '{}'); } catch { return {}; } };
const store = (o) => { try { localStorage[SAVE] = JSON.stringify(o); } catch {} };

async function boot() {
  const Q = pickQuality();
  Q.keep('load', 1); addEventListener('pagehide', () => Q.keep('load', ''));
  await say('Waking the duck', 0.1);
  const gl = createGL(canvas, Q);
  const { renderer } = gl;
  const nt = makeNoiseTextures(); G.uNoiseF.value = nt.exact; G.uNoiseH.value = nt.smooth;
  const off = chooseOrigin(); G.uTerrOff.value.set(off.x, off.z);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, 1, 0.25, 600);
  const sun = new THREE.DirectionalLight(0xffffff, PI), hemi = new THREE.HemisphereLight(0xffffff, 0x444444, PI);
  scene.add(sun, sun.target, hemi);

  await say('Sculpting the seabed', 0.3);
  const sea = createSea({ Q, scene, gl });
  await say('Growing kelp', 0.6);
  await loadDuckAsset();
  const duck = createDuck(); scene.add(duck.root);

  // ---- sound (built on the first gesture)
  const aState = { medium: 'water', speed: 0, boost: 0, depth: 46, mode: 'walk' };
  const audio = createAudio(() => aState);
  let soundOn = true;

  const toast = (t, sub, ms = 3600) => { const e = $('toast'); e.innerHTML = t + (sub ? `<small>${sub}</small>` : ''); e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), ms); };
  const save = loadSave(); save.got ||= {};
  const flash = { v: 0 };
  const player = createPlayer({ duck, camera, events: {
    onBoost() { audio.boostKick(); },
    onSplash(s, up) { audio.splash(s); flash.v = max(flash.v, 0.25 + 0.5 * s); if (up && player.P.can.fly) audio.quack(1.1, 1); },
    onStep(s) { audio.step(s); },
    onHop() { audio.step(0.5); },
    onMode() {},
  } });
  const P = player.P;
  player.place(0, 0); P.yaw = 0; P.cam.yaw = 0;
  const quest = createQuest({ scene, duck, makeIcon: makePartIcon });
  quest.load(save.got);
  const applyParts = () => { P.can.swim = !!save.got.palms; P.can.fly = !!save.got.wings; P.can.jet = !!save.got.jet; duck.setParts({ palms: +!!save.got.palms, wings: +!!save.got.wings, jet: +!!save.got.jet }); };
  applyParts();
  const touchUI = () => body.classList.contains('t');
  function give(id) {
    const it = PARTS.find((p) => p.id === id); save.got[id] = 1; store(save); applyParts(); quest.load(save.got);
    audio.pickup(); setTimeout(() => audio.quack(1.2, 1), 500); flash.v = 0.9;
    toast(it.got, it.how[touchUI() ? 0 : 1], 6000);
    // the duck jumps for joy and, with new webbed feet, floats up into its first swim
    if (id === 'palms') { player.setMode('swim'); P.pitch = 0.9; P.vel.y = 9; P.grounded = false; }
    P.frozen = 0.5;
  }

  // ---- input
  const input = createInput(canvas, { onGesture: () => { if (soundOn) audio.start(); }, onKey: (c) => { if (c === 'KeyM') toggleSound(); if (c === 'KeyH') hudStats = !hudStats; if (c === 'Escape') ui(true); if (c === 'KeyN') enterRoom(); } });
  const boostBtn = $('boost');
  const bDown = (e) => { e.preventDefault(); input.setBoostButton(1); boostBtn.classList.add('on'); try { boostBtn.setPointerCapture(e.pointerId); } catch {} };
  const bUp = () => { input.setBoostButton(0); boostBtn.classList.remove('on'); };
  boostBtn.addEventListener('pointerdown', bDown); boostBtn.addEventListener('pointerup', bUp); boostBtn.addEventListener('pointercancel', bUp); boostBtn.addEventListener('lostpointercapture', bUp);
  if (matchMedia('(pointer:coarse)').matches || params.has('touch')) body.classList.add('t');
  addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') body.classList.add('t'); }, true);
  const toggleSound = () => { soundOn = !soundOn; if (soundOn) audio.start(); audio.setMuted(!soundOn); $('sndOn').style.display = soundOn ? '' : 'none'; };
  $('snd').onclick = toggleSound;

  // ---- menu
  let menu = true, hudStats = params.has('stats');
  const ui = (m) => { if (inRoom) return; menu = m; body.className = (m ? 'm' : 'g') + (body.classList.contains('t') ? ' t' : ''); };
  $('go').onclick = () => { if (soundOn) audio.start(); ui(false); $('go').textContent = 'Resume'; if (!save.seen) { save.seen = 1; store(save); } };
  $('menuBtn').onclick = () => ui(true);
  $('how').textContent = body.classList.contains('t') ? 'One thumb anywhere steers and moves. Hold BOOST to go fast.' : 'Arrows or WASD steer and move, Space goes straight, hold Shift to boost. A mouse drag or a gamepad works too.';
  [$('qHigh'), $('qMed'), $('qLow')].forEach((b, i) => { if (i === Q.tier) b.className = 'on'; else b.onclick = () => { Q.keep('q', i); location.reload(); }; });
  $('aboutBtn').onclick = () => $('about').classList.add('on'); $('aboutClose').onclick = () => $('about').classList.remove('on');

  let inRoom = false, room = null;
  const lookStore = { get() { try { return JSON.parse(localStorage['duckventure.look.v1'] || 'null'); } catch { return null; } } };
  const roomCtx = { THREE, renderer, canvas, createDuck, lookStore, lightUniforms, audio: { context: () => audio.context(), get out() { return audio.out; } }, quality: { tier: Q.tier }, ui: $('ui'), requestExit: () => exitRoom() };
  const worldId = () => (P.mode === 'walk' && P.pos.y > 0 ? 'land' : P.pos.y > 2500 ? 'space' : P.pos.y > 0 ? 'sky' : P.can.swim ? 'swim' : 'sea');
  function enterRoom() {
    if (inRoom || menu) return;
    audio.door(); $('fade').classList.add('on');
    setTimeout(() => {
      room ||= createPettingRoom(roomCtx);
      inRoom = true; body.className = 'r' + (body.classList.contains('t') ? ' t' : '');
      gl.st.fixed = true;
      room.enter({ world: worldId() }); room.resize(gl.st.W, gl.st.H, 1);
      $('fade').classList.remove('on');
    }, 300);
  }
  function exitRoom() {
    if (!inRoom) return;
    audio.door(); $('fade').classList.add('on');
    setTimeout(() => { room.exit(); inRoom = false; gl.st.fixed = false; body.className = 'g' + (body.classList.contains('t') ? ' t' : ''); redress(); $('fade').classList.remove('on'); }, 300);
  }
  $('nest').onclick = enterRoom;
  let dress = null;
  function redress() { /* wired when src/petting/look.js lands */ }

  // ---- resize
  function resize() {
    gl.resize();
    camera.aspect = gl.st.W / gl.st.H; camera.updateProjectionMatrix();
    if (inRoom && room) room.resize(gl.st.W, gl.st.H, 1);
  }
  addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 200));
  resize();

  // ---- frame
  const camVel = new THREE.Vector3(), lastCam = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
  const auto = { on: false, x: 0, y: 0, go: 0, boost: 0 };
  const perf = { n: 0, sum: 0, max: 0, list: new Float32Array(4096) };
  let last = 0, time = 0, hudT = 0, expo = 0.62, stepPhase = 0;
  const arrow = $('arrow'), goal = $('goal'), spd = $('spd'), stick = $('stick'), fpsEl = $('fps');
  let goalText = '';

  function frame(now) {
    requestAnimationFrame(frame);
    const dtr = now - last; last = now;
    let dt = dtr / 1000; if (dt > 0.1) dt = 0.1; if (!(dt > 0)) dt = 1 / 60;
    time += dt; G.uTime.value = time;
    if (perf.n < 4096) perf.list[perf.n] = dtr; perf.n++; perf.sum += dtr; if (dtr > perf.max) perf.max = dtr;
    const tDt = window.__fixedDt || 0; if (tDt) dt = tDt;

    if (inRoom) { room.update(dt, time); room.render(); return; }
    gl.adapt(dtr, menu);
    if (gl.st.W !== lastW || gl.st.H !== lastH) { lastW = gl.st.W; lastH = gl.st.H; camera.aspect = lastW / lastH; camera.updateProjectionMatrix(); }

    const I = auto.on ? auto : menu ? IDLE : input.update(dt);
    player.update(dt, I);
    // footsteps and waddle
    if (P.mode === 'walk' && P.moving > 0.1 && P.grounded) { stepPhase += dt * (2.2 + P.speed * 3.4); if (stepPhase > PI) { stepPhase -= PI; audio.step(0.35 + 0.3 * P.moving); } }
    duck.animate({ mode: P.mode, speed: P.speed / 4, moving: P.moving, boost: P.boost, turn: P.turn, climb: P.climb, dt });

    // the world's light on the duck (the same formulas as the shaders)
    const y = P.pos.y, sunV = G.uSun.value;
    if (y < 0) {
      const dd = 0.5 + 0.5 * clamp(-y / 30, 0, 1), k = y / sunV.y;
      sun.color.setRGB(1.7 * exp(0.056 * k) * dd, 1.6 * exp(0.0245 * k) * dd, 1.45 * exp(0.017 * k) * dd);
      const a = 1.3 * (0.55 + 0.45 * clamp(-y / 30, 0, 1));
      hemi.color.setRGB(0.22 * exp(0.056 * y * 1.2) * a + 0.02, 0.60 * exp(0.0245 * y * 1.2) * a + 0.03, 0.80 * exp(0.017 * y * 1.2) * a + 0.04);
      hemi.groundColor.copy(hemi.color).multiplyScalar(0.35);
    } else { sun.color.setRGB(1.7 * 2.4, 1.6 * 2.4, 1.45 * 2.4); hemi.color.setRGB(0.8, 1.1, 1.5); hemi.groundColor.setRGB(0.45, 0.42, 0.36); }
    sun.position.copy(P.pos).addScaledVector(sunV, 50); sun.target.position.copy(P.pos);
    lightUniforms.uSunCol.value.copy(sun.color); lightUniforms.uSkyCol.value.copy(hemi.color); lightUniforms.uGroundCol.value.copy(hemi.groundColor);

    camera.updateMatrixWorld();
    G.uCam.value.copy(camera.position);
    camVel.copy(camera.position).sub(lastCam).multiplyScalar(1 / dt); if (camVel.lengthSq() > 1e6) camVel.set(0, 0, 0); lastCam.copy(camera.position);
    G.uDuck.value.set(P.pos.x, P.pos.y, P.pos.z, 0.95); G.uDuckVel.value.copy(P.vel);
    const under = camera.position.y < 0;
    camera.near = under ? 0.25 : clamp(0.25 + (camera.position.y - 20) * 0.01, 0.25, 8); camera.far = under ? 420 : 70000; camera.updateProjectionMatrix();
    sea.update(dt, camera, camVel);
    const qs = quest.update(dt, P, camera, (it) => give(it.id));

    // post: exposure by depth, speed blur towards where we are heading, a flash on big moments
    const ek = clamp((-camera.position.y - 8) / 26, 0, 1);
    expo = damp(expo, under ? 0.62 * (0.6 + 0.4 * ek) : 0.3, 3, dt);
    const sf = sstep(0.25, 1, P.speed / SPEED[P.mode][1]);
    gl.fx.exposure = expo; gl.fx.blur = (0.035 * sf + 0.05 * P.boost * sf) * (P.mode === 'walk' ? 0 : 1);
    v3.copy(P.pos).addScaledVector(P.fwd, 60).project(camera);
    gl.fx.blurX = clamp(v3.x * 0.5 + 0.5, 0.25, 0.75); gl.fx.blurY = clamp(v3.y * 0.5 + 0.5, 0.25, 0.75);
    flash.v = damp(flash.v, 0, 4, dt); gl.fx.flash = flash.v * flash.v * 0.6;
    gl.fx.bloom = under ? 1 : 0.7;
    gl.frame(scene, camera);

    // sound state
    aState.medium = y < 0 ? 'water' : y > 2500 ? 'space' : 'air'; aState.speed = P.speed; aState.boost = P.boost; aState.depth = -y; aState.mode = P.mode;

    // ---- HUD (DOM writes only when something changed)
    hudT += dt;
    if (hudT > 0.1) {
      hudT = 0;
      const g = qs.goal;
      const t = g ? `${g.hint} · <b>${qs.dist < 1000 ? round(qs.dist) + ' m' : (qs.dist / 1000).toFixed(1) + ' km'}</b>` : 'You found everything. Fly!';
      if (t !== goalText) { goalText = t; goal.innerHTML = t; }
      spd.innerHTML = `<b>${round(P.speed * 3.6)}</b> km/h`;
      if (hudStats) fpsEl.textContent = `${(1000 / (perf.sum / max(perf.n, 1))).toFixed(0)} fps  worst ${perf.max.toFixed(0)} ms\n${gl.st.W}x${gl.st.H} det ${gl.st.det.toFixed(2)}  ${renderer.info.render.calls} calls ${(renderer.info.render.triangles / 1000).toFixed(0)}k tris\n${P.mode} ${P.pos.x.toFixed(0)},${P.pos.y.toFixed(0)},${P.pos.z.toFixed(0)}`;
      if (hudStats && perf.n > 600) { perf.n = 0; perf.sum = 0; perf.max = 0; }
    }
    if (qs.goal && !menu) {
      v4.copy(qs.goal.pos).project(camera);
      const behind = v4.z > 1; let nx = v4.x, ny = v4.y;
      if (behind) { nx = -nx; ny = -ny; }
      const on = !behind && Math.abs(nx) < 0.82 && Math.abs(ny) < 0.8;
      if (on && qs.dist < 140) arrow.style.opacity = 0;
      else {
        const m = max(Math.abs(nx) / 0.82, Math.abs(ny) / 0.76, 1e-3), ex = on ? nx : nx / m, ey = on ? ny : ny / m;
        const W = innerWidth, H = innerHeight, px = (ex * 0.5 + 0.5) * W, py = (-ey * 0.5 + 0.5) * H;
        arrow.style.opacity = 0.95;
        arrow.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px) rotate(${(on ? PI : atan2(nx, ny)).toFixed(3)}rad)`;
      }
    } else arrow.style.opacity = 0;
    const s = input.state.stick;
    if (s.on && !menu) { stick.style.opacity = 1; stick.style.transform = `translate(${s.x0}px,${s.y0}px)`; stick.lastChild.style.transform = `translate(${clamp(s.x - s.x0, -s.r, s.r)}px,${clamp(s.y - s.y0, -s.r, s.r)}px)`; }
    else stick.style.opacity = 0;
  }
  let lastW = 0, lastH = 0;
  const IDLE = { x: 0, y: 0, go: 0, boost: 0 };

  // debug and test hooks
  window.DV = { P, player, gl, Q, camera, scene, duck, quest, sea, audio, auto, perf, give, save, renderer, enterRoom, exitRoom, ui, G, terrain,
    reset() { store({}); location.reload(); },
    perfReset() { perf.n = 0; perf.sum = 0; perf.max = 0; },
    perfGet() { const n = min(perf.n, 4096), a = Array.from(perf.list.subarray(0, n)).sort((x, y) => x - y); return { n, avg: perf.sum / max(perf.n, 1), p50: a[n >> 1], p99: a[min(n - 1, Math.floor(n * 0.99))], max: perf.max }; } };

  await say('Letting the light in', 0.95);
  // draw the first frames behind the menu so shaders are compiled before the reveal
  frame(performance.now()); renderer.compile(scene, camera);
  await say('Ready', 1);
  setTimeout(() => Q.keep('load', ''), 15e3);
  body.className = 'm' + (body.classList.contains('t') ? ' t' : '');
  if (params.has('play')) $('go').click();
}

boot().catch((e) => {
  console.error(e);
  document.body.className = 'l e';
  document.getElementById('status').textContent = (e.cause ? '' : 'Failed to start: ') + e.message;
});
