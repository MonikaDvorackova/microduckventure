// ============================================================================
// Duckventure: boot, the frame loop, and the glue between the worlds, the duck, the quest, the HUD and the room.
// ============================================================================
import * as THREE from 'three';
import { pickQuality, createGL } from './core/gl.js';
import { G, lightUniforms } from './core/shaderlib.js';
import { createInput } from './core/input.js';
import { createAudio } from './core/audio.js';
import { makeNoiseTextures, chooseOrigin, terrain, O as TO, HALFW, wrapW, deltaW, setGround } from './world/terrain.js';
import { createSea } from './world/sea.js';
import { createSeaLife } from './world/sealife.js';
import { createSky } from './world/sky/index.js';
import { createLand } from './world/land/index.js';
import * as realWalk from './world/land/gait.js';
import { createSpace } from './world/space/index.js';
import { loadDuckAsset, createDuck, makePartIcon } from './duck/duck.js';
import { createPlayer, SPEED, GIANT } from './game/player.js';
import { createQuest, PARTS } from './game/quest.js';
import { sget, sset } from './core/store.js';
import { saves } from './game/saves.js';
import { createPortrait, createSlots } from './game/slots.js';
import { createRings } from './game/rings.js';
import { createSpray } from './game/spray.js';
import { createBoat } from './game/boat.js';
import { createRamps } from './game/ramps.js';
import { createPettingRoom, applyLook, lookStore as lookShop } from '#petting';
import { sin, cos, min, max, exp, damp, clamp, hypot, atan2, PI, sstep, round } from './core/math.js';

const $ = (id) => document.getElementById(id);
const body = document.body, canvas = $('c');
const params = new URLSearchParams(location.search);
const say = (m, f) => { $('status').textContent = m; $('barI').style.transform = `scaleX(${f})`; return new Promise((r) => setTimeout(r, 30)); };
const SAVE = 'duckventure.save.v1';
const loadSave = () => { try { return JSON.parse(sget(SAVE) || '{}'); } catch { return {}; } };
const store = (o) => { try { if (saves.mine()) sset(SAVE, JSON.stringify(o)); } catch {} };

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
  await say('Waking the fish', 0.5);
  const life = createSeaLife({ Q, scene, camU: sea.camU });
  const wctx = { Q, scene, gl, camU: sea.camU, G, lightUniforms };
  const sky = createSky(wctx), land = createLand(wctx), space = createSpace(wctx);
  const env = { alt: 0, under: true, space: 0, size: 1, mode: 'walk', dt: 0, home: new THREE.Vector3() };
  const solidList = []; let nFixed = 0; // the first nFixed are the landmarks; the big rocks near the duck follow
  await say('Growing kelp', 0.6);
  await loadDuckAsset();
  const duck = createDuck(); scene.add(duck.root);
  duck.setGait(realWalk);

  // ---- sound (built on the first gesture)
  const aState = { medium: 'water', speed: 0, boost: 0, depth: 46, mode: 'walk' };
  const audio = createAudio(() => aState);
  let soundOn = true;

  const toast = (t, sub, ms = 3600) => {
    const e = $('toast'); e.innerHTML = t + (sub ? `<small>${sub}</small>` : ''); e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => { e.classList.remove('on'); toast.box = null; }, ms);
    // where it is on the screen, so that the goal's arrow steps back when it would sit on the words
    toast.box = null; requestAnimationFrame(() => { if (e.classList.contains('on')) { const r = e.getBoundingClientRect(); toast.box = [r.left - 24, r.top - 30, r.right + 24, r.bottom + 14]; } });
  };
  const switched = saves.begin();
  const save = loadSave(); save.got ||= {};
  const flash = { v: 0 };
  // a short buzz in the hand on phones that can (follows the sound button; silent where it is not allowed)
  const buzz = (ms) => { try { if (soundOn && body.classList.contains('t') && navigator.vibrate) navigator.vibrate(ms); } catch {} };
  const player = createPlayer({ duck, camera, solids: () => (space.world || player.P.pos.y > 5000 ? space.bodies : player.P.pos.y < 0 && player.P.size < 1.5 ? life.solidsNear(player.P.pos.x, player.P.pos.y, player.P.pos.z, 4, solidList, nFixed) : solidList), events: {
    onBoost() { audio.boostKick(); buzz(12); },
    onGear(g) { audio.boostKick(); audio.chirp(); buzz([10, 30, 20]); gl.fx.flash = 0.5; toast('Gear ' + g, g >= player.P.gearMax ? 'Top gear' : '', 1100); },
    onSplash(s, up) { life.burst(player.P.pos.x, -0.6, player.P.pos.z, 26, 1.6, 0.16); audio.splash(s); flash.v = max(flash.v, 0.2 + 0.35 * s); if (up && player.P.can.fly) audio.quack(1.1, 1); },
    onStep(s, landing) { audio.step(s); if (landing && player.P.size > 1.5) stomp(player.P.pos.x, player.P.pos.z, 14); },
    onHop() { audio.step(0.5); },
    onTrick(turns) { audio.trail(); buzz([10, 30, 10]); flash.v = Math.max(flash.v, 0.3); toast(turns * 360 + '!', 'Speed surge', 1500); save.tricks = (save.tricks | 0) + turns; },
    onSkim() { toast('Skimming the ground', touchUI() ? 'To land: STOP, close to the ground' : 'To land: Space, close to the ground', 2600); },
    onDeep() { toast('Too deep to land here', 'Land on an island', 2600); },
    onShore() { toast('The shore', touchUI() ? 'Change vehicle to step out' : 'Key 1 (on foot) or 2 to step out', 2600); },
    onBoard() { audio.splash(0.5); audio.step(0.9); life.burst(player.P.pos.x, -0.4, player.P.pos.z, 14, 1.4, 0.14); },
    onJump(deep) { audio.step(0.8); buzz(10); if (deep) life.burst(player.P.pos.x, player.P.pos.y - 0.5 * player.P.size, player.P.pos.z, 8, 0.7, 0.1); },
    onMode() {},
  } });
  const P = player.P;
  player.place(0, 0); P.yaw = 0; P.cam.yaw = 0;
  let resumeAt = Array.isArray(save.at) && save.at.length === 5 && save.at.every((v, i) => (i === 4 ? typeof v === 'string' : Number.isFinite(v))) ? save.at : null;
  const quest = createQuest({ scene, duck, makeIcon: makePartIcon, extra: { giant: space.goal, reactor: (space.spots && space.spots.reactor) || space.goal } });
  let homeSet = false, wraps = 0, gearTold = false, blockT = 0, wasAway = false;
  const WARP = (q, t) => { player.warp(q, t); G.uSun.value.applyQuaternion(q).normalize(); quest.warped(q, t); rings.warped(q, t); lastCam.applyQuaternion(q).add(t); space.warped(q, t); warps++; };
  let warps = 0;
  if (space.setFound) space.setFound(save.places || []);
  space.onFound = (p) => { save.places = [...new Set([...(save.places || []), p.id])]; store(save); toast(p.name, 'You can land on it · a feather', 3600); audio.pickup(aState.medium === 'water' ? 0 : -2); feathers(true); };
  let aimX = 0, aimY = 0; const aimV = new THREE.Vector3();
  function aim(pos, st) {
    aimV.copy(pos).applyMatrix4(camera.matrixWorldInverse);
    const e = camera.projectionMatrix.elements, x = aimV.x * e[0], y = aimV.y * e[5];
    if (aimV.z < -1e-6) { aimX = x / -aimV.z; aimY = y / -aimV.z; return false; }
    const l = hypot(x, y) || 1, flat = hypot(aimV.x, aimV.y) / (aimV.length() || 1), b = 1 - flat; // b: 0 beside the camera, 1 straight behind
    if (Math.abs(aimV.x) > 0.08 * aimV.length() || !st.s) st.s = aimV.x >= 0 ? 1 : -1;
    const dx = st.s * max(Math.abs(x / l), b), dy = (y / l) * flat;
    aimX = dx * 100; aimY = dy * 100;
    return true;
  }
  const goalAim = { s: 0 };
  const placeEls = new Map();
  const placeEl = (p) => { let e = placeEls.get(p.id); if (!e) { e = document.createElement('div'); e.className = 'pl'; e.innerHTML = '<i></i><span></span>'; $('hud').appendChild(e); placeEls.set(p.id, e); } return e; };
  const onName = (n) => (/^the /i.test(n) ? n : /moon|giant|planet/i.test(n) ? 'the ' + n : n); // "the Ring Moon", "Snowball"
  const starItem = quest.items.find((q) => q.id === 'giant'), boatItem = quest.items.find((q) => q.id === 'boat'), reactorItem = quest.items.find((q) => q.id === 'reactor');
  let modeWas = null;
  function settleHome() {
    const j = quest.spots.jet; if (hypot(P.pos.x - j.x, P.pos.z - j.z) > 1300) return;
    const v = land.nearestVillage ? land.nearestVillage(j.x, j.z) : null; if (!v) return;
    homeSet = true; if (v.d > 2000) return;
    const h = quest.spots.home, it = quest.items.find((q) => q.id === 'home');
    h.x = v.x; h.z = v.z; h.y = terrain(v.x, v.z) + 2; it.pos.set(h.x, h.y, h.z); env.home.set(h.x, h.y, h.z);
  }
  quest.load(save.got);
  env.home.set(quest.spots.home.x, quest.spots.home.y, quest.spots.home.z);
  { // landmarks: the stone whale tail stands by the first beacon, the wreck lies on the way to the second
    const a = quest.spots.palms, b = quest.spots.wings;
    life.addSetPiece('fluke', a.x + 9, a.z - 7, 1.2);
    let best = null;
    for (let i = 0; i < 60; i++) {
      const t = 0.3 + 0.3 * (i % 10) / 9, off = (Math.floor(i / 10) - 2.5) * 22, dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
      const x = a.x + dx * t - dz / l * off, z = a.z + dz * t + dx / l * off, y = terrain(x, z), sc = Math.hypot(TO[1], TO[2]) * 30 + TO[3] * 50 + Math.abs(off) * 0.02 + (y > -30 ? 20 : 0);
      if (!best || sc < best.sc) best = { x, z, sc, yaw: Math.atan2(dx, dz) + 0.9 };
    }
    life.addSetPiece('ship', best.x, best.z, best.yaw);
    // what the duck cannot swim through: a few spheres along the hull and up the stone tail
    for (const sp of life.setPieces) {
      const c = cos(sp.yaw), sn = sin(sp.yaw);
      const add = (lx, ly, lz, r) => solidList.push({ x: sp.x + lx * c + lz * sn, y: sp.y + ly, z: sp.z - lx * sn + lz * c, r });
      if (sp.kind === 'ship') for (const lx of [-13, -6, 1, 8, 15, 21]) add(lx, -2.5, 0, lx > 18 ? 3.2 : 5.2);
      else { add(0, 2, 2, 2.3); add(0, 6, 2, 1.9); add(0, 10, 2, 2); add(-4, 13, 2, 2.2); add(4.5, 13, 2, 2.2); }
    }
    nFixed = solidList.length;
  }
  // once the story is over the duck changes size at will: a button under the nest, or the G key
  const sizeBtn = $('sizeBtn'), GROW = 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7', SHRINK = 'M20 10h-6V4M14 10l6-6M4 14h6v6M10 14l-6 6';
  const showSize = () => { sizeBtn.style.display = save.got.home ? '' : 'none'; $('sizeIco').setAttribute('d', save.got.giant && !save.small ? SHRINK : GROW); };
  const RIDES = [{ part: null, name: 'On foot', tip: 'Walks and runs everywhere' }, { part: 'palms', name: 'Webbed feet', tip: 'Swims under water' }, { part: 'boat', name: 'Boat', tip: 'Sails on the water' }, { part: 'wings', name: 'Wings', tip: 'Flies · from the ground: boost and up' }, { part: 'jet', name: 'Jetpack', tip: 'Rockets to space' }];
  const rideMax = () => { let m = 0; for (let i = 1; i < RIDES.length; i++) if (save.got[RIDES[i].part]) m = i; return m; };
  const rideNow = () => { let r = Math.min(Number.isInteger(save.ride) ? save.ride : 9, rideMax()); while (r > 0 && !save.got[RIDES[r].part]) r--; return r; };
  const applyParts = (now) => { const r = rideNow(); P.gearMax = save.got.reactor ? 5 : 3; P.can.swim = !!save.got.palms && r >= 1; P.can.boat = !!save.got.boat && r === 2; P.can.fly = !!save.got.wings && r >= 3; P.can.jet = !!save.got.jet && r >= 4; showSize(); showRide(); player.setSize(save.got.giant && !save.small ? GIANT : 1, now); duck.setParts({ palms: +!!save.got.palms, wings: +!!save.got.wings, jet: +!!save.got.jet }); };
  if ((save.got.wings || save.got.jet) && !save.got.boat) { save.got.boat = 1; store(save); } // a game from before the boat existed
  applyParts(true);
  if (resumeAt && !params.has('start')) { // come back where the duck was (a flying duck comes back gliding)
    const [x, y, z, yaw, m] = resumeAt, mode = m === 'jet' ? 'fly' : m;
    if (mode === 'walk') player.place(x, z); else player.place(x, z, Math.max(y, terrain(x, z) + 2 * P.size));
    player.setMode(mode === 'swim' && P.pos.y > 0 ? 'fly' : mode); P.yaw = P.cam.yaw = yaw; P.grounded = mode === 'walk';
  }
  const touchUI = () => body.classList.contains('t');
  // ring trails: a surge of speed and a rising note for each ring threaded
  const rings = createRings({ scene, Q, on: {
    ring(combo, sky, total) {
      P.surge = 1; P.vel.addScaledVector(P.fwd, P.top * 0.1); P.cam.lag += 0.35; P.cam.shake = max(P.cam.shake, 0.5);
      audio.ring(rings.note(min(combo, 16)), sky === 3 ? 1 : sky); flash.v = max(flash.v, sky > 1 ? 0.12 : 0.22); save.rings = total; buzz(8);
    },
    starTrail(ax, ay, az, bx, by, bz, rad) { space.clearLane?.(ax, ay, az, bx, by, bz, rad); },
    trail(n, sky, total) { P.surge = 1.5; audio.trail(); buzz([10, 40, 10, 40, 30]); setTimeout(() => audio.quack(1.25, 1), 380); flash.v = max(flash.v, 0.5); save.trails = (save.trails | 0) + 1; toast('Trail! ' + n + ' rings', 'A feather · speed surge', 2200); feathers(true); },
  } });
  rings.total = save.rings | 0;
  const spray = createSpray({ scene, Q });
  const boat = createBoat({ scene, Q });
  // jump ramps and swells for the boat; P.ride is called by the boat's driving
  const ramps = createRamps({ scene, Q, P, clear: [quest.spots.boat, quest.spots.wings], on: { ramp() { buzz(20); } } }); P.ride = ramps.ride;
  const moorBoat = () => { boat.ride(false); if (save.got.boat) boat.moor(null); else boat.moor(quest.spots.boat.x, quest.spots.boat.z); }; // not found yet: it waits at its spot
  moorBoat();
  // a giant foot lands: the land flattens what is under it (and says how many things, and when they spring back)
  let boingAt = 0, boingN = 0;
  function stomp(x, z, r) {
    const res = land.stomp(x, z, r); if (!res || !res.flattened) return;
    audio.squash(res.flattened); buzz(30);
    const at = time + res.springBack; if (!boingN || at < boingAt) boingAt = at; boingN = min(boingN + res.flattened, 5);
  }
  // a foot comes down: a tap for the little duck, a thud that shakes the ground for the giant
  const foot = new THREE.Vector3();
  function onStep(side) {
    const big = P.size > 1.5;
    if (big) { foot.set(side ? -0.04 : 0.04, 0, 0.02).applyQuaternion(duck.root.quaternion).multiplyScalar(P.size * 5).add(P.pos); stomp(foot.x, foot.z, 0.2 * P.size); P.cam.shake = max(P.cam.shake, 0.8); audio.step(1); buzz(18); }
    else if (P.grounded) audio.step(0.25 + 0.25 * P.moving);
  }
  function toggleSize() {
    if (!save.got.home || menu || inRoom || P.veh) return;
    save.small = save.small ? 0 : 1; store(save); applyParts();
    if (save.small) { audio.chirp(); toast('Tiny again', 'Thread the rings', 2200); }
    else { audio.pickup(aState.medium === 'water' ? 0 : -2); flash.v = max(flash.v, 0.6); P.cam.shake = 1; toast('GIANT', 'Mind the houses', 2200); }
  }
  sizeBtn.onclick = toggleSize;
  // the vehicle chip: the name of the vehicle, an arrow each side for the one before and the one after
  function showRide() {
    const el = $('ride'); if (!el) return; const m = rideMax(), r = rideNow();
    el.style.display = m > 0 ? '' : 'none'; $('rideName').textContent = P.veh ? P.veh.name || 'Vehicle' : RIDES[r].name;
    if (P.veh) { $('rideL').disabled = $('rideR').disabled = false; return; }
    let lo = r - 1; while (lo > 0 && !save.got[RIDES[lo].part]) lo--; let hi = r + 1; while (hi <= m && !save.got[RIDES[hi].part]) hi++;
    $('rideL').disabled = r <= 0; $('rideR').disabled = hi > m;
  }
  let nearCar = null, saidCar = null;
  function stepOut() {
    const at = player.alight(); if (!at) return;
    try { space.park && space.park(at.car.id, at.pos, -at.yaw); } catch (e) { console.warn('park', e); }
    showRide(); audio.chirp(); toast('On foot', touchUI() ? 'JUMP beside it to drive again' : 'Space beside it to drive again', 1800);
  }
  function carsNear(I) {
    nearCar = null;
    if (!space.vehicles || !space.world || P.mode !== 'walk' || P.size > 1.5 || menu) { saidCar = null; return; }
    let best = 1e9;
    for (const c of space.vehicles) { if (c.world !== space.world.id || c.ridden) continue; const d = c.pos.distanceTo(P.pos) - ((c.size && c.size.length) || 3) * 0.5; if (d < best) { best = d; nearCar = c; } }
    if (best > 3.2) { nearCar = null; if (best > 8) saidCar = null; return; }
    if (saidCar !== nearCar) { saidCar = nearCar; toast(nearCar.name || 'A vehicle', touchUI() ? 'JUMP to drive it' : 'Space to drive it', 2600); }
    if (I.jump) {
      I.jump = 0; const c = nearCar; player.drive(c); showRide(); audio.pickup(-2); buzz([15, 40, 15]);
      toast(c.name || 'Vehicle', c.rail ? (touchUI() ? 'Thumb goes · BOOST goes fast · STOP stops · the arrows top left step out' : 'Up goes · Shift goes fast · Space stops · keys 1 to 5 step out') : (touchUI() ? 'Thumb steers · BOOST drives fast · HOP hops · the arrows top left step out' : 'Arrows steer · Shift drives fast · Space hops · keys 1 to 5 step out'), 5200);
      if (!(save.drove || []).includes(c.id)) { save.drove = [...(save.drove || []), c.id]; store(save); setTimeout(() => { toast('A feather', 'First drive: ' + (c.name || c.id), 2400); feathers(true); }, 5400); }
    }
  }
  // d: one step down or up the list (the chip's arrows); to: that vehicle itself (the keys 1 to 5)
  function setRide(d, to = -1) {
    if (menu || inRoom) return;
    if (P.veh) { stepOut(); return; } // at the wheel: any choice steps out
    const m = rideMax(); let r = to >= 0 ? to : rideNow() + d;
    if (to >= 0 && (to > m || (to > 0 && !save.got[RIDES[to].part]))) { toast(RIDES[to].name + '?', 'Not found yet', 1400); return; }
    if (to >= 0 && P.dry && to > 0 && to < 3) { toast(RIDES[to].name + '?', 'No sea here', 1400); return; }
    if (to === rideNow()) { showRide(); return; }
    while (r > 0 && r <= m && (!save.got[RIDES[r].part] || (P.dry && r < 3))) r += d;
    if (r < 0 || r > m) return;
    if (r < 4 && (P.mode === 'fly' || P.mode === 'jet') && P.pos.y - terrain(P.pos.x, P.pos.z) > 12000) { toast(RIDES[r].name + '?', 'Too high: the jetpack only, up here', 1800); return; }
    // no wings any more would drop the duck out of the sky: not in mid-air
    if (r < 3 && (P.mode === 'fly' || P.mode === 'jet') && P.pos.y - Math.max(terrain(P.pos.x, P.pos.z), P.dry ? -1e9 : 0) > 12 * P.size) { toast(RIDES[r].name + '?', 'Land first', 1600); return; }
    save.ride = r; store(save); applyParts(); audio.chirp(); buzz(10);
    toast(RIDES[r].name, RIDES[r].tip + (touchUI() ? '' : ' · keys 1 to 5 change vehicle'), 2000);
  }
  $('rideL').onclick = () => setRide(-1); $('rideR').onclick = () => setRide(1);
  function give(id) {
    const it = PARTS.find((p) => p.id === id); save.got[id] = 1; if (id === 'giant') save.small = 0; delete save.ride; store(save); applyParts(); quest.load(save.got);
    // the boat: the duck climbs the chain and hops aboard, facing the wings
    if (id === 'boat') { const b = quest.spots.boat, w = quest.spots.wings, ct = boat.chainTop, on = ct.y > -100; player.board(on ? ct.x : b.x, on ? ct.z : b.z, b.x, b.z, boat.st.yaw); } // (facing the way the moored boat points, so nothing snaps)
    audio.pickup(aState.medium === 'water' ? 0 : -2); setTimeout(() => audio.quack(1.2, 1), 500); flash.v = 0.9; buzz([20, 50, 40]);
    if (P.pos.y < 0) life.burst(P.pos.x, P.pos.y + 0.5, P.pos.z, 40, 2.2, 0.14);
    toast(it.got, it.how[touchUI() ? 0 : 1], 6000);
    if (id === 'giant') { gl.fx.flash = 1; flash.v = 1.4; }
    // the duck jumps for joy and, with new webbed feet, floats up into its first swim
    if (id === 'palms') { player.setMode('swim'); P.pitch = 0.9; P.vel.y = 9; P.grounded = false; }
    P.frozen = 0.5; if (saves.mine()) slots.tick();
  }

  // ---- input
  const input = createInput(canvas, { onGesture: () => { if (soundOn) audio.start(); }, onKey: (c) => { if (c === 'KeyM') toggleSound(); if (c === 'KeyH') hudStats = !hudStats; if (c === 'Escape') ui(true); if (c === 'KeyN') enterRoom(); if (c === 'KeyG') toggleSize(); if (c === 'KeyI') toggleInv(true); if (c === 'KeyF') fullScreen(); if (c.length === 6 && c.startsWith('Digit') && +c[5] >= 1 && +c[5] <= 5) setRide(0, +c[5] - 1); /* 1 to 5: the same on every keyboard. (Q and E were beside the steering keys, and Q is where A sits on a French keyboard: a slip changed vehicle in mid-flight) */  } });
  // the small button above BOOST is the second action (Space on a keyboard): JUMP on the ground, STOP in water and air
  const jumpBtn = $('jump'); let jumpShown = null;
  const jDown = (e) => { e.preventDefault(); input.setSecondButton(1); jumpBtn.classList.add('on'); try { jumpBtn.setPointerCapture(e.pointerId); } catch {} };
  const jUp = () => { input.setSecondButton(0); jumpBtn.classList.remove('on'); };
  jumpBtn.addEventListener('pointerdown', jDown); jumpBtn.addEventListener('pointerup', jUp); jumpBtn.addEventListener('pointercancel', jUp); jumpBtn.addEventListener('lostpointercapture', jUp);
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
  const ui = (m) => { if (inRoom) return; if (m && !menu) { snap(); remember(); saves.touch(); slots.render(); } menu = m; body.className = (m ? 'm' : 'g') + (body.classList.contains('t') ? ' t' : ''); };
  let firstMove = false;
  $('go').onclick = () => {
    if (soundOn) audio.start(); ui(false); $('go').textContent = 'Resume'; if (!save.seen) { save.seen = 1; store(save); }
    // until the first step: say how to move (one line, then it never comes back)
    if (!firstMove && !save.got.palms && !DV.pilot) toast(touchUI() ? 'Hold a thumb down to walk' : 'Arrows or WASD to walk', touchUI() ? 'Slide it left or right to turn · follow the arrow' : 'Left and right turn · Shift runs · Space jumps', 9000);
  };
  $('menuBtn').onclick = () => ui(true);
  // up and down reversed, for hands used to a plane's stick (push forward to dive): in the options, or I
  const showInv = () => { $('invNo').className = save.invY ? '' : 'on'; $('invYes').className = save.invY ? 'on' : ''; };
  function toggleInv(say) { save.invY = save.invY ? 0 : 1; store(save); showInv(); if (say && !menu) toast(save.invY ? 'Up and down reversed' : 'Up and down back to normal', save.invY ? 'Push up to dive, like a plane · I to switch back' : '', 2600); }
  $('invNo').onclick = () => { if (save.invY) toggleInv(false); }; $('invYes').onclick = () => { if (!save.invY) toggleInv(false); }; showInv();
  // full screen, where the page is allowed to ask for it (a frame may not be): a button in the options, or F
  const fsOk = () => document.fullscreenEnabled || document.webkitFullscreenEnabled;
  function fullScreen() { try { const d = document, el = d.documentElement; if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d); else if (fsOk()) { const p = (el.requestFullscreen || el.webkitRequestFullscreen).call(el); if (p && p.catch) p.catch(() => {}); } } catch {} }
  if (fsOk()) { $('fsBtn').style.display = ''; $('fsBtn').onclick = fullScreen; }
  // Shift is the boost: a Shift + click must stay a click on the game, never the browser's "open in a new window"
  // or "extend the selection"
  for (const n of ['click', 'auxclick', 'mousedown', 'selectstart', 'dragstart']) addEventListener(n, (e) => { if (!menu && !inRoom && (e.shiftKey || n === 'selectstart' || n === 'dragstart' || e.button === 1)) e.preventDefault(); }, true);
  $('how').textContent = body.classList.contains('t') ? 'One thumb anywhere moves the duck: slide left and right to turn, up and down to climb and dive. Hold BOOST to go fast. The small button jumps on the ground and stops the duck in water and air; held close over the land, it lands a flier. The arrows beside the vehicle name change vehicle.' : 'Arrows or WASD steer and move, the same everywhere: left and right turn, up and down climb and dive. Hold Shift to go fast. Space jumps on the ground and stops the duck in water and air; held close over the land, it lands a flier. The keys 1 to 5 change vehicle. Mouse: drag to steer, right button to go fast.';
  // the "load" mark is cleared here and not only on pagehide: in a frame without storage, what is written while the page
  // is being left is lost, and the next load took the reload for a crash and lowered the quality
  const reload = () => { Q.keep('load', ''); location.reload(); };
  [$('qHigh'), $('qMed'), $('qLow')].forEach((b, i) => { if (i === Q.tier) b.className = 'on'; else b.onclick = () => { Q.keep('q', i); reload(); }; });
  const stamp = (iso) => { const bt = new Date(iso); return bt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' ' + bt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); };
  try { $('ver').textContent = 'Build of ' + stamp(BUILD_TIME); $('verHud').textContent = 'build ' + stamp(BUILD_TIME); } catch (e) { /* no stamp */ }
  let newer = '';
  const checkNew = async () => {
    if (newer || !/^https?:$/.test(location.protocol) || document.hidden) return;
    try {
      const r = await fetch('version.txt?' + Date.now(), { cache: 'no-store' }); if (!r.ok) return;
      const v = (await r.text()).trim(); if (!/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v) || v <= BUILD_TIME) return;
      newer = v; const go = () => { remember(); reload(); };
      for (const id of ['ver', 'verHud']) { const e = $(id); e.textContent = 'New version (' + stamp(v) + '): tap to load it'; e.classList.add('new'); e.onclick = go; }
    } catch (e) { /* offline, or a copy with no such file */ }
  };
  setTimeout(checkNew, 4000); setInterval(checkNew, 120000); document.addEventListener('visibilitychange', checkNew);
  if (typeof TALK === 'string' && TALK) $('talk').innerHTML = `<a href="${TALK}" target="_blank" rel="noopener">Talk to the agent</a> (private copy only)`;
  const panel = (id, on) => $(id).classList.toggle('on', on);
  $('optBtn').onclick = () => panel('opts', true); $('optClose').onclick = () => panel('opts', false);
  $('aboutBtn').onclick = () => panel('about', true); $('aboutClose').onclick = () => panel('about', false);
  $('gamesClose').onclick = () => panel('games', false);
  addEventListener('keydown', (e) => { if (e.code === 'Escape') { const p = ['about', 'opts', 'games'].find((id) => $(id).classList.contains('on')); if (p) panel(p, false); } });

  let inRoom = false, room = null;
  const lookStore = { get() { try { return JSON.parse(sget('duckventure.look.v1') || 'null'); } catch { return null; } } };
  const roomCtx = { THREE, renderer, canvas, createDuck, lookStore, lightUniforms, audio: { context: () => audio.context(), get out() { return audio.out; } }, quality: { tier: Q.tier }, ui: $('ui'), requestExit: () => exitRoom() };
  const worldId = () => (space.world ? 'space' : P.mode === 'walk' && P.pos.y > 0 ? 'land' : P.pos.y > 2500 ? 'space' : P.pos.y > 0 ? 'sky' : P.can.swim ? 'swim' : 'sea');
  function enterRoom() {
    if (inRoom || menu) return;
    audio.door(); $('fade').classList.add('on');
    setTimeout(() => {
      room ||= createPettingRoom(roomCtx);
      inRoom = true; body.className = 'r' + (body.classList.contains('t') ? ' t' : '');
      gl.st.fixed = true; G.uWorldFx.value = 0;
      room.enter({ world: worldId() }); room.resize(gl.st.W, gl.st.H, 1);
      $('fade').classList.remove('on');
    }, 300);
  }
  function exitRoom() {
    if (!inRoom) return;
    audio.door(); $('fade').classList.add('on');
    setTimeout(() => { room.exit(); inRoom = false; gl.st.fixed = false; G.uWorldFx.value = 1; body.className = 'g' + (body.classList.contains('t') ? ' t' : ''); redress(); snap(); $('fade').classList.remove('on'); }, 300);
  }
  $('nest').onclick = enterRoom;
  let featherN = 0; // (shown beside the rings, bottom left)
  function feathers(say) {
    if (!lookShop || !lookShop.setFound) return;
    try {
      const n = (save.trails | 0) + (save.places ? save.places.length : 0) + (save.drove ? save.drove.length : 0), news = lookShop.setFound(n, { total: 40, noun: ['feather', 'feathers'] }); featherN = n;
      if (say && news && news.length) setTimeout(() => { toast('Unlocked: ' + news.map((u) => u.label).join(', '), 'In the room · ' + n + (n > 1 ? ' feathers' : ' feather'), 4200); audio.pickup(aState.medium === 'water' ? 0 : -2); }, 2400);
    } catch (e) { console.warn('feathers', e); }
  }
  let dress = null;
  function redress() {
    if (!applyLook || !lookShop) return;
    try { if (!dress) dress = applyLook(duck, lookShop.get(), { lite: true, renderer, lightUniforms, tier: Q.tier }); else dress.setLook(lookShop.get()); }
    catch (e) { console.warn('look not applied', e); }
  }
  feathers(false);
  if (switched && switched.ok && switched.kind === 'new' && params.get('duck') !== 'plain') {
    try { if (lookShop && lookShop.randomize) lookShop.randomize(renderer); else sset('duckventure.look.v1', ''); } catch (e) { console.warn('no random duck', e); }
  }
  redress(); if (lookShop) lookShop.subscribe(() => { if (!inRoom) redress(); });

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
  const arrow = $('arrow'), arrowD = $('arrowD'), goal = $('goal'), spd = $('spd'), stick = $('stick'), fpsEl = $('fps');
  let goalText = '';

  let paused = false;
  function loop(now) { requestAnimationFrame(loop); if (!paused) frame(now); }
  function frame(now) {
    const dtr = now - last; last = now;
    let dt = dtr / 1000; if (dt > 0.1) dt = 0.1; if (!(dt > 0)) dt = 1 / 60;
    time += dt; G.uTime.value = time;
    if (perf.n < 4096) perf.list[perf.n] = dtr; perf.n++; perf.sum += dtr; if (dtr > perf.max) perf.max = dtr;
    const tDt = window.__fixedDt || 0; if (tDt) dt = tDt;

    if (inRoom) { aState.mode = 'room'; room.update(dt, time); room.render(); return; } // (the game's sound steps back in the room, and its tune stops)
    gl.adapt(dtr, menu);
    if (gl.st.W !== lastW || gl.st.H !== lastH) { lastW = gl.st.W; lastH = gl.st.H; camera.aspect = lastW / lastH; camera.updateProjectionMatrix(); }

    if (DV.pilot && !menu && !inRoom) pilot(dt);
    P.vmax = space.clearance < 1e8 ? 0.5 * space.clearance : Infinity;   // gears: no faster than half the distance to the nearest ground per second
    if (!gearTold && P.mode === 'jet' && P.pos.y > 15000 && P.boostHeld) { gearTold = true; setTimeout(() => toast('Space!', touchUI() ? 'Let go of BOOST and press again: next gear' : 'Tap Shift again: next gear', 5200), 1200); }
    const I = auto.on ? auto : menu ? IDLE : input.update(dt);
    if (I === input.state) { I.inv = save.invY ? 1 : 0; if (I.inv && P.mode !== 'walk') I.y = -I.y; }
    blockT = P.mode === 'walk' && I.go && P.grounded && P.speed < 0.7 * P.size ** 0.36 && !menu && !inRoom ? blockT + dt : 0;
    if (blockT > 2) { blockT = -12; toast('Blocked?', touchUI() ? 'JUMP over it, or turn away' : 'Space jumps over it', 3200); }
    if (!firstMove && I.go && !menu) { firstMove = true; $('toast').classList.remove('on'); }
    if (auto.on) input.update(dt);
    space.travel(P, WARP);
    const away = !!space.world;
    if (away !== wasAway) { wasAway = away; setGround(away ? space.world.ground : null); P.dry = away; P.grav = away ? space.world.g : 1; quest.away = away; rings.mesh.visible = !away; boat.group.visible = ramps.group.visible = false; life.group.visible = !away; spray.mesh.visible = !away; }
    carsNear(I);
    player.update(dt, I);
    if (!away && (Math.abs(P.pos.x) >= HALFW || Math.abs(P.pos.z) >= HALFW) && (space.shift || P.pos.y < 9000)) {
      const dx = wrapW(P.pos.x) - P.pos.x, dz = wrapW(P.pos.z) - P.pos.z;
      player.shift(dx, dz); if (space.shift) { space.shift(dx, dz); rings.shift(dx, dz); } wraps++;
    }
    if (starItem && !starItem.got && !starItem.pulled && space.goal) starItem.pos.copy(space.goal); // the star lives in space: it moves when space is shifted
    if (reactorItem && !reactorItem.named && space.places) { const w = space.places.find((p) => p.id === (space.reactorWorld || 'moon')); if (w) { reactorItem.hint = 'A reactor hums on ' + onName(w.name); reactorItem.named = true; } }
    if (reactorItem && !reactorItem.got && !reactorItem.pulled && space.spots && space.spots.reactor) { reactorItem.pos.copy(space.spots.reactor); if (away) reactorItem.pos.y += 5; }
    if (starItem && space.goalWorld && !starItem.onWorld) { starItem.onWorld = true; starItem.r = 25; starItem.mag = 90; const w = (space.places || []).find((p) => p.id === space.goalWorld); starItem.hint = 'A star waits on ' + (w ? onName(w.name) : 'another world'); }
    const sail = P.mode === 'boat';
    if (P.mode !== modeWas) { // the boat is the duck's while it rides; left, it stays moored where it was
      if (sail) boat.ride(true); else if (modeWas === 'boat') { boat.ride(false); boat.moor(P.pos.x, P.pos.z); }
      modeWas = P.mode;
    }
    if (boatItem && !boatItem.got && boat.chainTop.y > -100) { boatItem.pos.x = boat.chainTop.x; boatItem.pos.z = boat.chainTop.z; } // the find is the chain itself
    duck.animate({ onStep, mode: sail ? 'walk' : P.mode === 'climb' ? 'swim' : P.mode, size: P.size, grounded: P.grounded, gait: sail ? 0 : clamp(hypot(P.vel.x, P.vel.z) / P.top, 0, 1), dist: hypot(P.vel.x, P.vel.z) * dt / (5 * P.size), speed: P.speed / 4 / Math.pow(P.size, 0.36), moving: P.moving, boost: P.boost, turn: P.turn, climb: P.climb, dt });

    // the world's light on the duck (the same formulas as the shaders)
    const y = away ? 1 : P.pos.y, sunV = G.uSun.value; // (on another world: no sea, daylight)
    if (y < 0) {
      const dd = 0.5 + 0.5 * clamp(-y / 30, 0, 1), k = y / sunV.y;
      sun.color.setRGB(1.7 * exp(0.056 * k) * dd, 1.6 * exp(0.0245 * k) * dd, 1.45 * exp(0.017 * k) * dd);
      const a = 1.3 * (0.55 + 0.45 * clamp(-y / 30, 0, 1));
      hemi.color.setRGB(0.22 * exp(0.056 * y * 1.2) * a + 0.02, 0.60 * exp(0.0245 * y * 1.2) * a + 0.03, 0.80 * exp(0.017 * y * 1.2) * a + 0.04);
      hemi.groundColor.copy(hemi.color).multiplyScalar(0.35);
    } else { sun.color.setRGB(1.7 * 2.4, 1.6 * 2.4, 1.45 * 2.4); hemi.color.setRGB(0.8, 1.1, 1.5); hemi.groundColor.setRGB(0.45, 0.42, 0.36); }
    sun.position.copy(P.pos).addScaledVector(sunV, 50); sun.target.position.copy(P.pos);
    lightUniforms.uSunCol.value.copy(sun.color); lightUniforms.uSkyCol.value.copy(hemi.color); lightUniforms.uGroundCol.value.copy(hemi.groundColor);

    if (DV.free) { camera.position.fromArray(DV.free.pos); camera.lookAt(DV.free.look[0], DV.free.look[1], DV.free.look[2]); if (DV.free.fov) { camera.fov = DV.free.fov; } }
    camera.updateMatrixWorld();
    G.uCam.value.copy(camera.position);
    camVel.copy(camera.position).sub(lastCam).multiplyScalar(1 / dt); if (camVel.lengthSq() > 1e6) camVel.set(0, 0, 0); lastCam.copy(camera.position);
    G.uDuck.value.set(P.pos.x, P.pos.y, P.pos.z, 0.95 * P.size); G.uDuckVel.value.copy(P.vel);
    const under = camera.position.y < 0 && !away;
    { const cy = camera.position.y; camera.near = under ? 0.25 : max(clamp(0.25 + (cy - 20) * 0.01, 0.25, 1.5), 0.2 * P.size); camera.far = under ? 420 : cy > 9000 || away ? 4e6 : 70000 + cy * 4; camera.updateProjectionMatrix(); }
    if (!away) { sea.update(dt, camera, camVel); life.update(dt, camera, P); }
    if (dress && dress.update) dress.update(dt, G.uTime.value, 0);
    if (boingN && time >= boingAt) { audio.boing(boingN); boingN = 0; }
    env.alt = away ? space.earthAlt : camera.position.y + (space.earthAlt - P.pos.y); env.under = under; env.size = P.size; env.mode = P.mode; env.dt = dt;
    env.space = sstep(9000, 30000, env.alt); G.uSpace.value = env.space;
    G.uCurve.value = 1 / (2 * 600000) * sstep(1500, 12000, env.alt); // the horizon starts to curve high up
    sky.update(dt, camera, P, env); if (!away) land.update(dt, camera, P, env); space.update(dt, camera, P, env);
    { const cover = space.U && space.U.uSp ? space.U.uSp.value.x : 0, seen = cover < 0.999 && !away; sea.group.visible = seen; land.group.visible = seen; }
    const qs = quest.update(dt, P, camera, (it) => give(it.id));
    if (!homeSet && perf.n > 3) settleHome();
    if (!away) { rings.update(dt, P, camera, qs.goal); spray.update(dt, P); boat.update(dt, P, env, time); ramps.update(dt, camera, P, env); }

    // post: exposure by depth, speed blur towards where we are heading, a flash on big moments
    const ek = clamp((-camera.position.y - 8) / 26, 0, 1);
    expo = damp(expo, under ? 0.62 * (0.6 + 0.4 * ek) : 0.36, 3, dt);
    const sf = sstep(0.25, 1, P.speed / P.top);
    gl.fx.exposure = expo; gl.fx.blur = (0.018 * sf + 0.034 * P.boost * sf) * (P.mode === 'walk' ? 0 : 1);
    v3.copy(P.pos).addScaledVector(P.fwd, 60).project(camera);
    gl.fx.blurX = clamp(v3.x * 0.5 + 0.5, 0.25, 0.75); gl.fx.blurY = clamp(v3.y * 0.5 + 0.5, 0.25, 0.75);
    flash.v = damp(flash.v, 0, 6, dt); gl.fx.flash = flash.v * flash.v * 0.6;
    gl.fx.bloom = under ? 1 : 0.7; gl.fx.lift.value = under ? 1 : 0;
    gl.frame(scene, camera);

    // sound state
    aState.medium = away ? 'space' : y < 0 ? 'water' : y > 2500 ? 'space' : 'air'; aState.speed = P.speed; aState.boost = P.boost; aState.depth = -y; aState.mode = P.mode;

    // ---- HUD (DOM writes only when something changed)
    hudT += dt;
    if (hudT > 0.1) {
      hudT = 0;
      const g = qs.goal;
      const tip = g && g.far && P.mode !== 'jet' && P.mode !== 'drive' && P.pos.y < 12000 && !away ? (touchUI() ? ' · hold BOOST and climb' : ' · hold Shift and climb')
        : g && g.far && P.mode === 'jet' && P.pos.y > 30000 && qs.dist > 60000 && P.gear < P.gearMax ? (touchUI() ? ' · tap BOOST again: gear ' : ' · tap Shift again: gear ') + (P.gear + 1)
        : g && g.id === 'home' && (P.mode === 'fly' || P.mode === 'jet') && qs.dist < 4000 ? (touchUI() ? ' · STOP close to the ground to land' : ' · Space close to the ground to land') : '';
      const t = g ? `${g.hint}${tip} · <b>${qs.dist < 1000 ? round(qs.dist) + ' m' : qs.dist < 99500 ? (qs.dist / 1000).toFixed(1) + ' km' : round(qs.dist / 1000).toLocaleString('en-US') + ' km'}</b>` : P.size > 1.5 ? 'You found everything · <b>giant</b>' : 'You found everything · <b>tiny</b>';
      if (t !== goalText) { goalText = t; goal.innerHTML = t; }
      spd.innerHTML = (P.speed > 2778 ? `<b>${(P.speed / 1000).toFixed(P.speed < 99500 ? 1 : 0)}</b> km/s` : `<b>${round(P.speed * 3.6)}</b> km/h`) + (P.gear > 1 ? ` &nbsp;gear <b>${P.gear}</b>` : '') + (rings.total ? ` &nbsp;<b>${rings.total}</b> ring${rings.total > 1 ? 's' : ''}` : '') + (featherN ? ` &nbsp;<b>${featherN}</b> feather${featherN > 1 ? 's' : ''}` : '');
      if (hudStats) fpsEl.textContent = `${(1000 / (perf.sum / max(perf.n, 1))).toFixed(0)} fps  worst ${perf.max.toFixed(0)} ms\n${gl.st.W}x${gl.st.H} det ${gl.st.det.toFixed(2)}  ${renderer.info.render.calls} calls ${(renderer.info.render.triangles / 1000).toFixed(0)}k tris\n${P.mode} ${P.pos.x.toFixed(0)},${P.pos.y.toFixed(0)},${P.pos.z.toFixed(0)}`;
      if (hudStats && perf.n > 600) { perf.n = 0; perf.sum = 0; perf.max = 0; }
    }
    if (qs.goal && !menu) {
      const behind = aim(qs.goal.pos, goalAim), nx = aimX, ny = aimY;
      const on = !behind && Math.abs(nx) < 0.82 && Math.abs(ny) < 0.8;
      if (on && qs.dist < (under || P.mode === 'swim' || P.mode === 'climb' || (P.pos.y < 0 && !away) ? 14 : 140)) { arrow.style.opacity = 0; goalAim.has = false; }
      else {
        const m = max(Math.abs(nx) / 0.82, Math.abs(ny) / 0.76, 1e-3), ex = on ? nx : nx / m, ey = on ? ny : ny / m;
        const W = innerWidth, H = innerHeight, tx = (ex * 0.5 + 0.5) * W; let ty = (-ey * 0.5 + 0.5) * H;
        if (!on && tx < 210 && ty < 132) ty = 132; // (not behind the buttons and the vehicle chip, top left)
        // on the screen's edge the arrow glides to its place (when the goal is behind, the shorter turn can change
        // side: the arrow then slides across instead of leaping); on the goal itself it sticks to it
        const ak = goalAim.has ? 1 - Math.exp(-dt * (on ? 60 : 12)) : 1; goalAim.x = (goalAim.x || 0) + (tx - (goalAim.x || 0)) * ak; goalAim.y = (goalAim.y || 0) + (ty - (goalAim.y || 0)) * ak; goalAim.has = true;
        const px = goalAim.x, py = goalAim.y;
        const tb = toast.box, dim = tb && px > tb[0] && px < tb[2] && py > tb[1] && py < tb[3] ? 0.22 : 0.95;
        arrow.style.opacity = dim;
        arrow.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px) rotate(${(on ? PI : atan2(nx, ny)).toFixed(3)}rad)`;
        // how far, beside the arrow (above it when it sits on the goal, else towards the middle of the screen)
        const cx = W / 2 - px, cy = H / 2 - py, cl = hypot(cx, cy) || 1, ox = on ? 0 : cx / cl * 34, oy = on ? -36 : cy / cl * 30;
        const dTxt = qs.dist < 1000 ? round(qs.dist) + ' m' : qs.dist < 99500 ? (qs.dist / 1000).toFixed(1) + ' km' : round(qs.dist / 1000).toLocaleString('en-US') + ' km';
        if (arrowD.textContent !== dTxt) arrowD.textContent = dTxt;
        arrowD.style.opacity = dim; arrowD.style.transform = `translate(${(px + ox).toFixed(1)}px,${(py + oy).toFixed(1)}px)`;
      }
      if (arrow.style.opacity === '0') arrowD.style.opacity = 0;
    } else { arrow.style.opacity = 0; arrowD.style.opacity = 0; goalAim.has = false; }
    if (space.places) {
      const showPl = !menu && (env.alt > 9000 || away);
      for (const p of space.places) {
        const e = placeEl(p);
        if (!showPl || !p.found || (away && space.world.id === p.id) || (p.id === 'home' && qs.goal && qs.goal.id === 'home')) { if (e.on) { e.style.opacity = 0; e.on = false; } continue; }
        const behind = aim(p.pos, e), nx = aimX, ny = aimY;
        const on = !behind && Math.abs(nx) < 0.86 && Math.abs(ny) < 0.8, m = max(Math.abs(nx) / 0.86, Math.abs(ny) / 0.7, 1e-3), ex = on ? nx : nx / m, ey = on ? ny : ny / m;
        const px = (ex * 0.5 + 0.5) * innerWidth, py = (-ey * 0.5 + 0.5) * innerHeight, d = max(0, p.pos.distanceTo(P.pos) - p.r);
        e.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px)`; e.firstChild.style.transform = `rotate(${(on ? PI : atan2(nx, ny)).toFixed(3)}rad)`;
        const txt = `${p.name} · ${d < 1e6 ? round(d / 1000) + ' km' : (round(d / 1e5) * 100).toLocaleString('en-US') + ' km'}`, left = px > innerWidth * 0.6;
        if (e.txt !== txt) { e.txt = txt; e.lastChild.textContent = txt; }
        if (e.left !== left) { e.left = left; e.classList.toggle('l', left); }
        if (!e.on) { e.style.opacity = 1; e.on = true; }
      }
    }
    // (at the wheel it hops, like the boat; on the train it stops it)
    const jl = P.mode === 'walk' ? 'Jump' : P.mode === 'boat' || (P.mode === 'drive' && P.veh && !P.veh.rail) ? 'Hop' : 'Stop';
    if (jl !== jumpShown) { jumpShown = jl; jumpBtn.textContent = jl; }
    const s = input.state.stick;
    if (s.on && !menu) { stick.style.opacity = 1; stick.style.transform = `translate(${s.x0}px,${s.y0}px)`; stick.lastChild.style.transform = `translate(${clamp(s.x - s.x0, -s.r, s.r)}px,${clamp(s.y - s.y0, -s.r, s.r)}px)`; }
    else stick.style.opacity = 0;
  }
  let lastW = 0, lastH = 0;
  const IDLE = { x: 0, y: 0, go: 0, boost: 0 };

  function start(st) {
    // 'boat' starts aboard, between the first swim and the wings; the later starts own the boat too
    const order = ['sea', 'swim', 'boat', 'sky', 'jet', 'space', 'giant'], k = order.indexOf(st); if (k < 0) return;
    save.got = {}; save.small = 0; delete save.ride; ['palms', 'boat', 'wings', 'jet', 'giant'].forEach((id, i) => { if (k > i && !(st === 'space' && id === 'giant')) save.got[id] = 1; });
    if (st === 'space') delete save.got.giant;
    applyParts(true); quest.load(save.got); moorBoat(); modeWas = null;
    const isl = quest.spots.jet, w = quest.spots.wings;
    if (st === 'sea') { player.place(0, 0); player.setMode('walk'); }
    else if (st === 'swim') { player.place(0, 0, -20); player.setMode('swim'); }
    else if (st === 'boat') { const b = quest.spots.boat; player.place(b.x, b.z, 0.7); player.setMode('boat'); P.yaw = atan2(w.x - b.x, -(w.z - b.z)); }
    else if (st === 'sky') { player.place(w.x, w.z, 60); player.setMode('fly'); P.vel.set(0, 0, -50); }
    else if (st === 'jet') { player.place(isl.x - 600, isl.z, 250); player.setMode('fly'); P.yaw = PI / 2; P.vel.set(50, 0, 0); }
    else if (st === 'space') { player.place(0, 0, 40000); player.setMode('jet'); P.pitch = 0.5; }
    else if (st === 'giant') { player.place(isl.x, isl.z); player.setMode('walk'); }
    P.cam.yaw = P.yaw; P.grounded = st === 'sea' || st === 'giant';
  }
  // an autopilot that plays the quest (tests, captures, and a demo mode): it only moves the same thumb a player has
  const v5 = new THREE.Vector3();
  let stallT = 0, dodgeT = 0;
  function pilot(dt) {
    const g = quest.state.goal; auto.on = true; auto.go = 1; auto.jump = 0; auto.brake = 0;
    if (!g) { // the story is over: come down at home and stroll round the village (a giant strolls through it)
      const h = quest.spots.home; v5.set(deltaW(h.x - P.pos.x), 0, deltaW(h.z - P.pos.z));
      const hd = hypot(v5.x, v5.z), yawTo = atan2(v5.x, -v5.z) + (hd < 70 * P.size ** 0.3 ? 1.3 : 0);
      auto.boost = 0;
      let e = yawTo - P.yaw; e = atan2(sin(e), cos(e)); auto.x = clamp(e * 2.5, -1, 1);
      auto.y = P.mode === 'walk' ? 0 : clamp((-0.35 - P.pitch) * 3, -1, 1);
      auto.brake = P.mode !== 'walk' && P.mode !== 'boat' && P.pos.y - terrain(P.pos.x, P.pos.z) < 1.8 * P.size && terrain(P.pos.x, P.pos.z) > 0 ? 1 : 0; // lands: stops close over the land
      return;
    }
    v5.copy(g.pos).sub(P.pos); if (!g.far) { v5.x = deltaW(v5.x); v5.z = deltaW(v5.z); } // the short way round the Earth
    let dist = v5.length(), hd = hypot(v5.x, v5.z), yawTo = atan2(v5.x, -v5.z);
    // a ring trail just ahead is worth the detour
    // pressed against a rock (a ring can sit just behind one): forget the rings for a moment and climb over it
    stallT = (P.mode === 'swim' || P.mode === 'fly') && P.speed < 3 ? stallT + dt : 0; if (stallT > 0.5) { dodgeT = 2.2; stallT = 0; }
    dodgeT -= dt;
    const ring = P.mode === 'walk' || P.size > 1.5 || dist < 60 || dodgeT > 0 ? null : rings.nearestAhead(P, P.mode === 'swim' ? 80 : P.mode === 'boat' ? 110 : 650, P.mode === 'swim' ? 0 : P.mode === 'boat' ? 3 : 1);
    if (ring) { v5.set(ring.x, ring.y, ring.z).sub(P.pos); hd = hypot(v5.x, v5.z); yawTo = atan2(v5.x, -v5.z); }
    if (P.mode === 'walk') {
      let e = yawTo - P.yaw; e = atan2(sin(e), cos(e)); auto.x = clamp(e * 2.5, -1, 1); auto.y = P.can.fly ? 1 : 0; // up: a giant lifts off only when told to climb
      auto.boost = g.id === 'home' && P.size > 1.5 && hd < g.r * 1.6 ? 0 : P.can.swim || dist > 12 ? 1 : 0;
    } else {
      let e = yawTo - P.yaw; e = atan2(sin(e), cos(e));
      let wp = atan2(v5.y, hd);
      // do not fly into the ground on the way: look ahead along the heading
      const ahead = min(hd, P.speed * 1.5 + 12), gh = terrain(P.pos.x + sin(P.yaw) * ahead, P.pos.z - cos(P.yaw) * ahead) + 3 * P.size;
      if (!ring && ahead < hd - 5 && P.pos.y + Math.tan(wp) * ahead < gh) wp = max(wp, atan2(gh - P.pos.y, ahead) + 0.2);
      if (dodgeT > 0) wp = max(wp, 0.9);
      if (P.mode === 'swim' && !P.can.fly && !P.can.boat && P.pos.y > -4) wp = min(wp, -0.15);   // no wings, no boat: stay under the surface
      auto.jump = P.mode === 'boat' && P.pos.y < 1 && (ring ? ring.y > 5 && hd < Math.max(14, P.speed * 0.32) : hd < 45) ? 1 : 0;                      // a hop for what hovers above the waves
      if (!ring && g.id === 'home' && hd > g.r * 0.5) wp = max(wp, atan2(g.pos.y + g.r * 0.45 - P.pos.y, hd)); // come in low over the village
      auto.x = clamp(e * (ring ? 4 : 2.5), -1, 1); auto.y = clamp((wp - P.pitch) * (ring ? 4.5 : 3), -1, 1);
      auto.boost = Math.abs(e) < 0.9 && dist > P.speed * 0.9 + (g.r || 3) ? 1 : 0;
      // home, as a giant: it lands (stops close over the land) to walk among the houses
      if (g.id === 'home' && P.size > 1.5 && hd < g.r * 0.7 && P.pos.y - terrain(P.pos.x, P.pos.z) < 1.8 * P.size && terrain(P.pos.x, P.pos.z) > 0) { auto.brake = 1; auto.boost = 0; }
    }
  }
  // remember where the duck is (every few seconds, and when the page is hidden)
  const remember = () => { if (inRoom || space.world) return; save.at = [round(P.pos.x), round(P.pos.y), round(P.pos.z), +P.yaw.toFixed(2), P.mode]; store(save); };
  setInterval(() => { if (!menu) { remember(); saves.touch(); } }, 4000);
  addEventListener('pagehide', remember); document.addEventListener('visibilitychange', () => { if (document.hidden) remember(); });
  // New game, Games: the game in play is kept in the list, the page reloads, and saves.js puts the other one in place
  // (the cards, the Save button and the little picture of the duck: src/game/slots.js)
  const portrait = createPortrait({ gl, scene, camera, camU: sea.camU, duck, P, G, floor: (x, z) => (space.world ? -1e9 : terrain(x, z)) });
  const snap = () => { if (inRoom || !saves.mine()) return; try { saves.setPic(portrait()); } catch (e) { console.warn('no picture', e); } };
  const slots = createSlots({ $, saves, parts: PARTS, act: { snap, reload, go: () => $('go').click(), started: () => !!save.seen,
    save(asked) { if (asked) save.kept = 1; remember(); store(save); saves.touch(); return saves.mine() && sget(SAVE) === JSON.stringify(save); } } });
  slots.render();
  if (saves.hasProgress(save)) $('go').textContent = 'Resume';
  // debug and test hooks
  window.DV = { P, player, gl, Q, camera, scene, duck, quest, rings, spray, boat, ramps, toggleSize, TO, get wraps() { return wraps; }, get warps() { return warps; }, sea, life, sky, land, space, env, audio, auto, perf, give, save, slots, snap, renderer, enterRoom, exitRoom, ui, G, terrain, saves,
    reset() { store({}); location.reload(); }, start, pilot: params.has('pilot'),
    pause(v) { paused = v; }, step(dt) { window.__fixedDt = dt; frame(performance.now()); }, input,
    perfReset() { perf.n = 0; perf.sum = 0; perf.max = 0; },
    perfGet() { const n = min(perf.n, 4096), a = Array.from(perf.list.subarray(0, n)).sort((x, y) => x - y); return { n, avg: perf.sum / max(perf.n, 1), p50: a[n >> 1], p99: a[min(n - 1, Math.floor(n * 0.99))], max: perf.max }; } };

  const DV = window.DV;
  await say('Letting the light in', 0.95);
  // draw the first frames behind the menu so shaders are compiled before the reveal
  frame(performance.now());
  { // and draw once everything that is not shown yet (flippers, wings, rings, spray, the sky from under the sea...),
    // through the real pipeline, so that no shader is first built in mid-game (50 to 130 ms each in Safari's engine)
    const hid = [], cull = [];
    scene.traverse((o) => { if (!o.visible) { hid.push(o); o.visible = true; } if (o.frustumCulled) { cull.push(o); o.frustumCulled = false; } });
    try { gl.frame(scene, camera); } catch (e) { console.warn('prewarm', e); }
    for (const o of hid) o.visible = false; for (const o of cull) o.frustumCulled = true;
  }
  frame(performance.now()); requestAnimationFrame(loop);
  // the frame times start here: the draws above, behind the loading screen, took a second and showed up as one
  // frozen frame "at the start of play" in every tester's numbers
  perf.n = 0; perf.sum = 0; perf.max = 0;
  await say('Ready', 1);
  setTimeout(() => Q.keep('load', ''), 15e3);
  body.className = 'm' + (body.classList.contains('t') ? ' t' : '');
  if (params.has('start')) start(params.get('start'));
  if (params.has('at')) { // ?at=x,z[,height above the ground]: put the duck there (looks and tests far from home)
    const [ax, az, ah] = params.get('at').split(',').map(Number);
    if (ah > 0) { player.place(ax, az, Math.max(terrain(ax, az), 0) + ah); player.setMode(P.can.fly ? 'fly' : 'swim'); P.vel.set(0, 0, 0); } else { player.place(ax, az); player.setMode('walk'); P.grounded = true; }
    P.cam.yaw = P.yaw;
  }
  if (params.has('play') || (switched && switched.ok)) $('go').click();
  else if (switched) slots.failed(switched);
  if (menu && !saves.hasPic() && saves.current()) setTimeout(() => { if (menu && !inRoom) { snap(); slots.render(); } }, 1500); // a game from before the pictures
}

boot().catch((e) => {
  console.error(e);
  document.body.className = 'l e';
  document.getElementById('status').textContent = (e.cause ? '' : 'Failed to start: ') + e.message;
});
