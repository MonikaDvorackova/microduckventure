import * as THREE from 'three';
import { applyLook, lookStore, nodeOf } from './look.js';
import { paintFor, paintGroupOf, STAMPS } from './paint.js';
import { PointerField } from './input.js';
import { DuckPicker } from './pick.js';
import { Petting } from './pet.js';
import { buildStage } from './stage.js';
import { DuckBody, DuckBrain } from './body.js';
import { buildUI } from './ui.js';
import { RoomSound } from './sound.js';
import { Hand, BrushRing } from './hand.js';

export { applyLook, lookStore } from './look.js';

const BLIT_VERT = `varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const BLIT_FRAG = /* glsl */`
precision highp float; uniform sampler2D tScene; uniform float uExposure, uVig; varying vec2 vUv;
vec3 fit(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
vec3 aces(vec3 c){        // the ACES filmic curve (as in three.js), then sRGB
  const mat3 I = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 O = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  return clamp(O * fit(I * (c / 0.6)), 0.0, 1.0);
}
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main(){
  vec3 c = aces(texture2D(tScene, vUv).rgb * uExposure);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  vec2 q = vUv - 0.5; c *= 1.0 - uVig * dot(q, q);                       // a breath of vignette (more in the warm mood)
  gl_FragColor = vec4(c + (ign(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;

export function createPettingRoom(ctx) {
  const renderer = ctx.renderer, canvas = ctx.canvas || renderer.domElement;
  let R = null;                       // everything built on first enter
  // w, h: the view in CSS pixels (controls, hearts). bw, bh: the canvas's drawing buffer. scale: how much of the
  // buffer's resolution the room draws at (it drops when frames run long, as the cat's page does).
  const size = { w: 1, h: 1, bw: 1, bh: 1, scale: 1 };
  // Quality ladder: when frames run long the room steps down (fewer fur layers, then fewer pixels) and climbs back
  // when there is room. It starts where the device is likely to hold 60 fps and never climbs above that.
  const LADDER = [[24, 1], [20, 1], [16, 1], [14, 0.88], [12, 0.78], [10, 0.68], [8, 0.60], [6, 0.52]];
  const tier0 = ctx.quality ? ctx.quality.tier | 0 : 0;
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const perf = { acc: 0, n: 0, slow: 0, start: [coarse ? 2 : 0, 2, 4][tier0] ?? 2, level: 0, calm: 0, upWait: 6, since: 0, means: [], locked: false, skip: 0 };
  perf.level = perf.start;
  // On a touch screen the thumb drives the glove from below: the glove's pads are LIFT CSS pixels above the finger, so
  // that the stroke shows (a thumb hides what is under it). Paint stays under the finger.
  const LIFT = 88, strokeHint = coarse ? 'Slide your thumb to stroke the duck' : 'Stroke the duck';
  const room = {
    active: false,
    get built() { return R; },
    get quality() { return { level: perf.level, start: perf.start, shells: LADDER[perf.level][0], scale: LADDER[perf.level][1], locked: perf.locked }; },

    enter(opts = {}) {
      if (!R) R = build();
      room.active = true; R.visited = true;
      R.input.attach(); R.ui.el.style.display = ''; R.pad.style.display = '';
      if (opts.mood) R.stage.mood = opts.mood === 'warm' ? 'warm' : 'plain';
      R.stage.setWorld(opts.world || 'sea');
      R.dress.setLook(lookStore.get()); R.ui.sync();
      R.ui.hint(strokeHint, R.pet.stats.strokeMetres < 0.05); R.hintT = 0; R.hintAge = 0;
      const got = lookStore.fresh(); if (got.length) { R.ui.hint(null, false); R.ui.say('Unlocked: ' + got.map((u) => u.label).join(', '), 4200); R.later.push({ t: 0.35, fn: () => { R.sound.pop(); R.fur.ruffle(0.5); } }); }
      // sound follows the game: on when the game's sound is already open
      const live = !!(ctx.audio && ctx.audio.context && ctx.audio.context()); if (live) { R.sound.enable(true); R.ui.setSound(true); }
      perf.acc = perf.n = perf.slow = 0; perf.skip = 0.8;
      room.resize(size.bw, size.bh, 1);
    },
    exit() {
      if (!R) return; room.active = false; R.input.detach(); R.ui.el.style.display = 'none'; R.pad.style.display = 'none';
      R.flushSave(); R.sound.silence(); lookStore.seenFresh();
      R.rt.dispose();                     // its memory goes back to the adventure; it is rebuilt on the next enter
    },

    update(dt, t) {
      if (!R || !room.active) return;
      if (!R.clock && dt < 0.2 && !perf.locked) {       // real frames only
        if (perf.skip > 0) perf.skip -= dt;              // the first frames compile shaders: not counted
        else { perf.acc += dt; perf.n++; if (dt > 0.0205) perf.slow++; }
        if (perf.acc >= 0.75) {
          const mean = 1000 * perf.acc / perf.n, slow = perf.slow / perf.n; perf.since += perf.acc; perf.acc = perf.n = perf.slow = 0;
          perf.means[perf.level] = mean;
          if (mean > 19.5 && slow > 0.3) {
            // two steps down that changed nothing: the display itself is capped (a phone in low power mode runs at
            // 30 fps): go back up and stop adapting
            const m2 = perf.means[perf.level - 2];
            if (perf.level - 2 >= perf.start && m2 && mean > 0.92 * m2) { perf.locked = true; setLevel(perf.level - 2); }
            else if (perf.level < LADDER.length - 1) { if (perf.since < 4) perf.upWait = Math.min(60, perf.upWait * 2); setLevel(perf.level + 1); }
            perf.calm = 0;
          } else if (mean < 17.3 && slow < 0.05) {
            perf.calm += 0.75;
            if (perf.calm >= perf.upWait && perf.level > perf.start) { setLevel(perf.level - 1); perf.calm = 0; perf.since = 0; }
          } else perf.calm = 0;
        }
      }
      dt = Math.min(0.075, Math.max(0.001, dt));
      R.time += dt;
      const now = R.clock ? R.clock() : performance.now();
      R.input.lift = R.ui.mode === 'paint' ? 0 : LIFT;
      const pointers = R.input.sample(now);
      R.pet.update(dt, pointers);
      R.cursor(dt, pointers);
      R.stage.update(dt, R.time);
      R.fur.setPixelScale(R.stage.pxPerMetre);
      R.dress.update(dt, R.time, R.brain.joy);
      R.paint.flush();
      R.tick(dt);
      R.ui.update(dt);
      R.sound.update(dt, R.pet.list, R.brain);
    },
    render() { if (R && room.active) R.draw(); },
    /** Optional: build the room and compile its shaders ahead of the first enter (about a second of work). */
    prewarm() {
      if (!R) { R = build(); R.ui.el.style.display = 'none'; R.pad.style.display = 'none'; }
      // compiled for where the room really draws, its own target: for the canvas three.js makes other programs (another
      // colour space, tone mapping), and the first entry still built 6 programs, 0.6 s on a first visit. Compiled
      // without waiting where the browser can (KHR_parallel_shader_compile); once ready, drawn once into that target
      // (still 4 x 4 here) at a later idle moment, the hand and the ring too, so that the GPU's pipelines for it are
      // built as well (the first draws, 0.1 s on a first visit). The last pass to the canvas is compiled too.
      const was = renderer.getRenderTarget(), idle = (f) => (globalThis.requestIdleCallback || ((g) => setTimeout(g, 1)))(f, { timeout: 1500 });
      let ready = null;
      // (Firefox has no KHR_parallel_shader_compile, and asking three.js for it there writes a console warning: it
      // compiles at once, as the room did before, and the idle draw follows the same way)
      const par = renderer.extensions.has('KHR_parallel_shader_compile');
      try { renderer.setRenderTarget(R.rt); if (par) ready = renderer.compileAsync(R.scene, R.camera); else { renderer.compile(R.scene, R.camera); ready = Promise.resolve(); } renderer.setRenderTarget(null); renderer.compile(R.blitScene, R.blitCam); } catch {} finally { renderer.setRenderTarget(was); }
      if (ready) ready.then(() => idle(() => {
        if (room.active || !R || R.visited) return;       // (not after a visit: this draw would take the room's target, freed on exit, back from the adventure)
        const shown = [R.hand.group, R.ring.group].filter((g) => g && !g.visible), at = renderer.getRenderTarget();
        try { for (const g of shown) g.visible = true; renderer.setRenderTarget(R.rt); renderer.render(R.scene, R.camera); } catch {}
        finally { for (const g of shown) g.visible = false; renderer.setRenderTarget(at); }
      }));
    },

    /** w, h: the canvas's size as the game gives it; pixelRatio 1 when they are already buffer pixels. */
    resize(w, h, pixelRatio = 1) {
      size.bw = Math.max(1, Math.round(w * pixelRatio)); size.bh = Math.max(1, Math.round(h * pixelRatio));
      const r = canvas.getBoundingClientRect(); size.w = r.width || size.bw; size.h = r.height || size.bh;
      if (!R) return;
      setLevel(perf.level);
    },
    dispose() { if (!R) return; R.flushSave(); R.unlisten(); R.input.detach(); R.ui.dispose(); R.pad.remove(); R.dress.dispose(); R.sound.dispose(); R.rt.dispose(); R = null; },
  };
  if (typeof location !== 'undefined' && /[?&](stats|debug)\b/.test(location.search)) globalThis.__room = room;   // test hook
  function setLevel(level) {
    perf.level = Math.max(0, Math.min(LADDER.length - 1, level)); perf.skip = 0.25;
    const [shells, scale] = LADDER[perf.level];
    size.scale = scale; R.fur.setShells(shells);
    R.rt.setSize(Math.max(2, Math.round(size.bw * scale)), Math.max(2, Math.round(size.bh * scale)));
    R.camera.aspect = size.w / size.h; R.stage.frame(size.w, size.h, size.bh * scale); R.camera.updateProjectionMatrix();
    R.fur.setPixelScale(R.stage.pxPerMetre);
  }

  function build() {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(26, 1, 0.02, 20);
    const stage = buildStage({ scene, camera, renderer });
    const tier = ctx.quality ? ctx.quality.tier : 0;
    // The room draws into its own target (depth, 4x multisampling, linear HDR) and shows it through one filmic
    // pass, so it looks the same whatever the game's canvas is (the game's has no depth buffer, no tone mapping).
    const samples = [4, 4, 0][tier] ?? 4;
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true, stencilBuffer: false, samples, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    const blitMat = new THREE.ShaderMaterial({ vertexShader: BLIT_VERT, fragmentShader: BLIT_FRAG, uniforms: { tScene: { value: rt.texture }, uExposure: { value: 1.0 }, uVig: { value: 0.22 } }, depthTest: false, depthWrite: false, toneMapped: false });
    const blit = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), blitMat); blit.frustumCulled = false;
    const blitScene = new THREE.Scene(); blitScene.add(blit); const blitCam = new THREE.Camera();
    const draw = () => {
      const auto = renderer.autoClear; renderer.autoClear = false;
      renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 1); renderer.clear(true, true, false); renderer.render(scene, camera);
      blitMat.uniforms.uVig.value = stage.vignette; renderer.setRenderTarget(null); renderer.render(blitScene, blitCam);
      renderer.autoClear = auto;
    };
    const duck = ctx.createDuck();
    stage.pedestal.add(duck.root);
    // stand it on the cushion whatever its origin is (the trunk in the asset, the ground in the game's duck)
    scene.updateMatrixWorld(true);
    const soleY = Math.min(duck.attach.palm_left.getWorldPosition(new THREE.Vector3()).y, duck.attach.palm_right.getWorldPosition(new THREE.Vector3()).y);
    duck.root.position.y -= soleY - 0.0004;
    scene.updateMatrixWorld(true);
    const dress = applyLook(duck, lookStore.get(), { lite: false, renderer, lightUniforms: stage.lightUniforms, tier, alphaToCoverage: samples > 0 });
    const fur = dress.fur, paint = paintFor(renderer);
    const picker = new DuckPicker(duck, nodeOf);
    // The room's own touch layer, under its controls: it takes the pointers whatever the host's overlay does (the
    // game's overlay covers the canvas), and the game's own input never sees a stroke meant for the room.
    const host = ctx.ui || document.body;
    const pad = document.createElement('div');
    pad.style.cssText = `position:${ctx.ui ? 'absolute' : 'fixed'};inset:0;pointer-events:auto;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent`;
    host.appendChild(pad);
    const input = new PointerField(pad, ctx.clock || null, canvas);
    const body = new DuckBody(duck);
    const events = [];
    const sound = new RoomSound(ctx.audio || null);
    const brain = new DuckBrain(body, { onEvent: (name, arg) => { events.push({ name, arg }); onEvent(name, arg); } });
    const pet = new Petting({ duck, fur, picker, camera, canvas, stage, brain });

    // ---- paint by finger
    const brush = { color: '#e8283c', size: 0.35, tool: 'brush', shape: 'heart' };
    const buzz = (pattern) => { try { if (navigator.vibrate) navigator.vibrate(pattern); } catch {} };      // a tick in the hand, where phones allow it (Android)
    const brushRadius = () => 0.0013 + 0.0090 * Math.pow(brush.size, 1.5), stampRadius = () => 0.0070 + 0.0150 * brush.size;
    // ---- what strokes: a glove under the mouse, or above each thumb (two at most); in paint mode, the brush's ring
    const hand = new Hand({ scene, camera }), ring = new BrushRing({ scene }), headPos = new THREE.Vector3(), mRay = new THREE.Ray();
    const hands = [hand, null], owner = [null, null], rays = [mRay, new THREE.Ray()];
    function cursor(dt, pointers) {
      const m = pointers.find((p) => p.type === 'mouse'), painting = ui.mode === 'paint';
      const len = fur.on ? fur.shared.uLength.value : 0;
      const thumbs = m || painting ? [] : pointers.filter((p) => p.lift && p.down && p.track.startedOn === 'duck');
      for (let i = 0; i < 2; i++) if (owner[i] !== null && !thumbs.some((p) => p.id === owner[i])) owner[i] = null;
      for (const p of thumbs) if (!owner.includes(p.id)) { const i = owner.indexOf(null); if (i >= 0) owner[i] = p.id; }
      if (owner[1] !== null && !hands[1]) hands[1] = new Hand({ scene, camera, mirror: true });
      // a thumb's glove is sized for the screen: about 100 CSS pixels long, its cuff at the thumb's tip
      const ppm = size.h * camera.projectionMatrix.elements[5] / (2 * Math.max(0.05, camera.position.distanceTo(stage.target)));
      const big = Math.max(1, Math.min(1.7, 100 / (0.0504 * ppm)));
      const reach = camera.position.distanceTo(duck.attach.hat.getWorldPosition(headPos)) - 0.025, lift = 0.0004 + 0.12 * len;
      for (let i = 0; i < 2; i++) {
        const h = hands[i]; if (!h) continue;
        const p = i === 0 && m ? m : thumbs.find((q) => q.id === owner[i]) || null, thumb = !!p && p !== m;
        if (p) rays[i].copy(pet.rayAt(p.x, p.y));
        h.update(dt, { show: !!p && !painting, ray: p ? rays[i] : null, contact: p ? pet.contacts.get(p.id) : null, pressed: !!p && p.down, reach, lift, upright: thumb, scale: thumb ? big : 1 });
      }
      fur.shared.uHand.value.copy(hand.shadow); fur.shared.uHandK.value = hand.shade;
      const hit = m && painting ? pet.hitOf.get(m.id) : null;
      ring.update(hit, brush.tool === 'stamp' ? stampRadius() : brush.tool === 'fill' ? 0.0035 : brushRadius(), brush.tool === 'erase' ? '#ffffff' : brush.color, len + 0.0008);
      const want = m && !painting ? 'none' : painting ? 'crosshair' : '';
      if (pad.style.cursor !== want) pad.style.cursor = want;
    }
    const strokes = new Map(), col = new THREE.Color();
    let saveIn = -1, saving = false, asyncSave = true, heartT = 0;     // saveIn: seconds until the paint is saved (-1: nothing waits)
    const nextFrame = () => new Promise((done) => requestAnimationFrame(() => done()));
    const savedMark = () => { const l = lookStore.get(); if (l.paintRev !== paint.rev) { l.paintRev = paint.rev; l.mine = true; lookStore.set(l); } };
    /** Saves the paint at once. It holds a frame, so only where nobody sees it: on the way out, or when the page goes away. */
    const flushSave = () => { if (saveIn < 0 && !saving) return; saveIn = -1; lookStore.savePaint(renderer); savedMark(); };
    /** Saves the paint while the room runs: the texture is read back without waiting and encoded one strip per frame. */
    const saveSoon = () => {
      saving = true; saveIn = -1;
      lookStore.savePaintAsync(renderer, nextFrame).then(
        (ok) => { saving = false; if (ok) savedMark(); else if (saveIn < 0) saveIn = 0.5; },
        () => { saving = false; asyncSave = false; saveIn = 0.7; });
    };
    const onHide = () => { if (document.visibilityState === 'hidden') flushSave(); }, onLeave = () => flushSave();
    document.addEventListener('visibilitychange', onHide); addEventListener('pagehide', onLeave);
    const unlisten = () => { document.removeEventListener('visibilitychange', onHide); removeEventListener('pagehide', onLeave); };
    pet.onPointer = (p, hit) => {
      if (ui.mode !== 'paint') return;
      if (!p.down || p.track.startedOn !== 'duck' || brush.tool === 'fill' || brush.tool === 'stamp') { strokes.delete(p.id); return; }
      const s0 = strokes.get(p.id);
      if (!hit) { if (s0) s0.last = null; return; }
      const g = paintGroupOf(hit.node); if (!g) return;
      const loc = hit.mesh.worldToLocal(hit.point.clone());
      let s = s0; if (!s) { paint.snapshot(); s = { group: 0, last: null }; strokes.set(p.id, s); }
      const r = brushRadius();
      const from = s.group === g && s.last && s.last.distanceTo(loc) < 0.04 ? s.last : loc;
      paint.stroke(g, from, loc, r, brush.tool === 'erase' ? null : col.set(brush.color), 1, 0.55);
      s.group = g; s.last = loc; saveIn = 0.7;
    };
    input.onTap = (x, y, t) => {
      if (ui.mode !== 'paint') {                              // a tap on the beak (under the finger, or under its glove): a nod and one quack
        const beak = (yy) => { const h0 = picker.cast(pet.rayAt(x, yy)); return !!h0 && h0.zone === 'beak'; }, up = (t && t.lift0) || 0;
        const at = beak(y) ? y : up && beak(y - up) ? y - up : null;
        if (at !== null) { brain.boop(); sound.quack(1.25, 1); buzz(12); ui.heart(x, at - 24); brain.joy = Math.min(1, brain.joy + 0.04); }
        return;
      }
      if (brush.tool !== 'fill' && brush.tool !== 'stamp') return;
      const hit = picker.cast(pet.rayAt(x, y)); if (!hit) return;
      if (brush.tool === 'stamp') {                         // a sticker, upright as seen from here
        const g = paintGroupOf(hit.node); if (!g) return;
        const m = hit.mesh, c = m.worldToLocal(hit.point.clone());
        const dir = (v) => m.worldToLocal(hit.point.clone().add(v)).sub(c).normalize();
        paint.snapshot();
        paint.stamp(g, c, dir(hit.normal), dir(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion)), stampRadius(), STAMPS.indexOf(brush.shape), col.set(brush.color));
        saveIn = 0.7; sound.pop(); buzz(10); return;
      }
      const l = lookStore.get();
      if (hit.zone === 'shell' && l.coat.kind !== 'none') l.coat.color = brush.color; else l.colors[hit.zone] = brush.color;
      setLook(l); sound.pop();
    };
    const closeShot = (m) => (m === 'dress' ? 'full' : m === 'pet' ? 'hug' : 'pet');      // pet: nothing over the duck, so it is framed whole and large
    const setLook = (l, quiet) => { l.mine = true; const c = lookStore.set(l); dress.setLook(c); if (!quiet) ui.sync(); };      // changed here: the player's own duck

    let exitAt = -1e9;
    const ui = buildUI(ctx.ui || document.body, {
      look: () => JSON.parse(JSON.stringify(lookStore.get())),
      locked: (kind, id) => lookStore.locked(kind, id), rewards: () => lookStore.rewards(), fresh: () => lookStore.fresh(), nope() { buzz(6); },
      setLook, brush,
      setMode(m) { pet.mode = m === 'coat' ? 'pet' : m; stage.setShot(closeShot(m)); ui.hint(m === 'paint' ? 'Paint with your finger' : strokeHint, false); },
      undo() { if (paint.undo()) { saveIn = 0.3; sound.pop(); } },
      clear() { paint.snapshot(); paint.clear(); const l = lookStore.get(); for (const z in l.colors) l.colors[z] = null; l.coat.color = '#f2c230'; l.coat.pattern = 'none'; setLook(l); saveIn = 0.3; fur.ruffle(1); },
      exit() { const now = performance.now(); if (now - exitAt < 600) return; exitAt = now; flushSave(); (ctx.requestExit || (() => {}))(); },
      toggleView() { stage.setShot(stage.shot === 'full' ? (ui.mode === 'pet' ? 'hug' : 'pet') : 'full'); },
      card() { ui.showCard(makeCard()); },
      // the dice: another random duck. The player's own duck, if this one is, is kept aside and can come back.
      random() { flushSave(); dress.setLook(lookStore.randomize(renderer)); ui.sync(); fur.ruffle(1); sound.pop(); buzz(12); },
      hasKept: () => lookStore.hasKept(),
      restoreKept() { flushSave(); lookStore.restoreKept(renderer); dress.setLook(lookStore.get()); ui.sync(); fur.ruffle(0.6); sound.pop(); },
      sound(on) { sound.enable(on); },
    });
    if (!ctx.ui) ui.el.style.position = 'fixed';

    function onEvent(name, arg) {
      if (name === 'celebrate') {
        const p = duck.attach.hat.getWorldPosition(new THREE.Vector3()).project(camera);
        const x = (p.x * 0.5 + 0.5) * size.w, y = (-p.y * 0.5 + 0.5) * size.h;
        for (let i = 0; i < 9; i++) R.later.push({ t: i * 0.09, fn: () => ui.heart(x + (Math.random() - 0.5) * 120, y + (Math.random() - 0.5) * 60) });
        sound.quack(arg ? 1.12 : 1); fur.ruffle(0.5); buzz([14, 60, 14, 60, 22]);
      }
    }
    function tick(dt) {
      if (saveIn >= 0 && !saving) { saveIn -= dt; if (saveIn < 0) { if (asyncSave) saveSoon(); else { saveIn = 0; flushSave(); } } }
      for (const id of [...strokes.keys()]) if (!input.tracks.has(id) || !input.tracks.get(id).down) strokes.delete(id);
      R.hintAge += dt;
      if (pet.stats.strokeMetres > 0.05 || R.hintAge > 7) { R.hintT += dt; if (R.hintT > 0.2) ui.hint(null, false); }
      for (let i = R.later.length - 1; i >= 0; i--) { const e = R.later[i]; e.t -= dt; if (e.t <= 0) { R.later.splice(i, 1); e.fn(); } }
      // a heart now and then while it is happy under the hand
      heartT -= dt;
      const c = pet.list.find((c) => c.touching);
      if (brain.joy > 0.22 && c && heartT < 0) {          // the first one comes after about a second of stroking, then more and more often
        heartT = (0.5 + 0.6 * Math.random()) * (1 + 2.2 * (1 - brain.joy)); const p = c.pos.clone().project(camera);
        ui.heart((p.x * 0.5 + 0.5) * size.w, (-p.y * 0.5 + 0.5) * size.h - 20); sound.chirp(brain.joy);
      }
    }

    /** A picture of the duck as it is now, 1080 x 1350, drawn by the same renderer. Returns a PNG data URL. */
    function makeCard() {
      const W = 1080, H = 1350, prev = renderer.getSize(new THREE.Vector2()), prevPR = renderer.getPixelRatio();
      const keep = { y: stage.target.y, d: stage.distance, el: stage.elevation };
      renderer.setPixelRatio(1); renderer.setSize(W, H, false); rt.setSize(W, H); fur.setShells(fur.shells);
      camera.aspect = W / H; stage.frame(W, H, H, false); stage.target.y = stage.shots.full.y; stage.distance = stage.shots.full.d; stage.elevation = 0.30; stage.place(); camera.updateProjectionMatrix();
      fur.setPixelScale(stage.pxPerMetre);
      for (const h of hands) if (h) h.group.visible = false;
      ring.group.visible = false; fur.shared.uHandK.value = 0;      // a clean portrait
      draw();
      const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
      g.drawImage(renderer.domElement, 0, 0, W, H);
      const v = g.createRadialGradient(W / 2, H * 0.45, H * 0.35, W / 2, H * 0.5, H * 0.85); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.28)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'; g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 18;
      g.font = '700 64px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'; g.fillText('My Microduck', 64, H - 104);
      g.font = '500 30px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'; g.globalAlpha = 0.85; g.fillText('petted, painted and dressed by me', 66, H - 58);
      const url = c.toDataURL('image/png');
      renderer.setPixelRatio(prevPR); renderer.setSize(prev.x, prev.y, false);
      stage.elevation = keep.el; setLevel(perf.level); stage.target.y = keep.y; stage.distance = keep.d; stage.place();
      draw();
      return url;
    }
    return { scene, camera, stage, duck, dress, fur, paint, picker, input, pad, pet, body, brain, events, ui, sound, brush, tick, cursor, hand, hands, ring, flushSave, unlisten, makeCard, setLook, rt, draw, blitScene, blitCam, later: [], time: 0, hintAge: 0, hintT: 0, calm: 0, clock: ctx.clock || null };
  }
  return room;
}
