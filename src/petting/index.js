import * as THREE from 'three';
import { applyLook, lookStore, nodeOf } from './look.js';
import { paintFor, paintGroupOf } from './paint.js';
import { PointerField } from './input.js';
import { DuckPicker } from './pick.js';
import { Petting } from './pet.js';
import { buildStage } from './stage.js';
import { DuckBody, DuckBrain } from './body.js';
import { buildUI } from './ui.js';
import { RoomSound } from './sound.js';

export { applyLook, lookStore } from './look.js';

export function createPettingRoom(ctx) {
  const renderer = ctx.renderer, canvas = ctx.canvas || renderer.domElement;
  let R = null;                       // everything built on first enter
  const size = { w: 1, h: 1, pr: 1 };
  const room = {
    active: false,
    get built() { return R; },

    enter(opts = {}) {
      if (!R) R = build();
      room.active = true;
      R.input.attach(); R.ui.el.style.display = '';
      R.stage.setWorld(opts.world || 'sea');
      R.dress.setLook(lookStore.get()); R.ui.sync();
      R.ui.hint('Stroke the duck', R.pet.stats.strokeMetres < 0.05); R.hintT = 0;
      room.resize(size.w, size.h, size.pr);
    },
    exit() {
      if (!R) return; room.active = false; R.input.detach(); R.ui.el.style.display = 'none';
      R.flushSave(); R.sound.silence();
    },

    update(dt, t) {
      if (!R || !room.active) return;
      dt = Math.min(0.075, Math.max(0.001, dt));
      R.time += dt;
      const now = R.clock ? R.clock() : performance.now();
      R.pet.update(dt, R.input.sample(now));
      R.stage.update(dt, R.time);
      R.fur.setPixelScale(R.stage.pxPerMetre * size.pr);
      R.dress.update(dt, R.time, R.brain.joy);
      R.paint.flush();
      R.tick(dt);
      R.ui.update(dt);
      R.sound.update(dt, R.pet.list, R.brain);
    },
    render() { if (R && room.active) renderer.render(R.scene, R.camera); },

    resize(w, h, pixelRatio = 1) {
      size.w = w; size.h = h; size.pr = pixelRatio;
      if (!R) return;
      R.camera.aspect = w / h; R.stage.frame(w, h); R.camera.updateProjectionMatrix();
      R.fur.setPixelScale(R.stage.pxPerMetre * pixelRatio);
    },
    dispose() { if (!R) return; R.input.detach(); R.ui.dispose(); R.dress.dispose(); R.sound.dispose(); R = null; },
  };

  function build() {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(26, 1, 0.02, 20);
    const stage = buildStage({ scene, camera, renderer });
    const duck = ctx.createDuck();
    stage.pedestal.add(duck.root);
    duck.root.position.y = duck.rig ? duck.rig.trunk_height_above_soles.standing_default_pose : 0.1171;
    scene.updateMatrixWorld(true);
    const tier = ctx.quality ? ctx.quality.tier : 0;
    const dress = applyLook(duck, lookStore.get(), { lite: false, renderer, lightUniforms: stage.lightUniforms, tier });
    const fur = dress.fur, paint = paintFor(renderer);
    const picker = new DuckPicker(duck, nodeOf);
    const input = new PointerField(canvas, ctx.clock || null);
    const body = new DuckBody(duck);
    const events = [];
    const sound = new RoomSound(ctx.audio || null);
    const brain = new DuckBrain(body, { onEvent: (name, arg) => { events.push({ name, arg }); onEvent(name, arg); } });
    const pet = new Petting({ duck, fur, picker, camera, canvas, stage, brain });

    // ---- paint by finger
    const brush = { color: '#e8283c', size: 0.35, tool: 'brush' };
    const strokes = new Map(), col = new THREE.Color();
    let saveIn = -1, heartT = 0;
    const flushSave = () => { if (saveIn < 0) return; saveIn = -1; lookStore.savePaint(renderer); const l = lookStore.get(); l.paintRev = paint.rev; lookStore.set(l); };
    pet.onPointer = (p, hit) => {
      if (ui.mode !== 'paint') return;
      if (!p.down || p.track.startedOn !== 'duck' || brush.tool === 'fill') { strokes.delete(p.id); return; }
      const s0 = strokes.get(p.id);
      if (!hit) { if (s0) s0.last = null; return; }
      const g = paintGroupOf(hit.node); if (!g) return;
      const loc = hit.mesh.worldToLocal(hit.point.clone());
      let s = s0; if (!s) { paint.snapshot(); s = { group: 0, last: null }; strokes.set(p.id, s); }
      const r = 0.0013 + 0.0090 * Math.pow(brush.size, 1.5);
      const from = s.group === g && s.last && s.last.distanceTo(loc) < 0.04 ? s.last : loc;
      paint.stroke(g, from, loc, r, brush.tool === 'erase' ? null : col.set(brush.color), 1, 0.55);
      s.group = g; s.last = loc; saveIn = 0.7;
    };
    input.onTap = (x, y) => {
      if (ui.mode !== 'paint' || brush.tool !== 'fill') return;
      const hit = picker.cast(pet.rayAt(x, y)); if (!hit) return;
      const l = lookStore.get();
      if (hit.zone === 'shell' && l.coat.kind !== 'none') l.coat.color = brush.color; else l.colors[hit.zone] = brush.color;
      setLook(l); sound.pop();
    };
    const setLook = (l, quiet) => { const c = lookStore.set(l); dress.setLook(c); if (!quiet) ui.sync(); };

    const ui = buildUI(ctx.ui || document.body, {
      look: () => JSON.parse(JSON.stringify(lookStore.get())),
      setLook, brush,
      setMode(m) { pet.mode = m; stage.setShot(m === 'dress' ? 'full' : 'pet'); ui.hint(m === 'paint' ? 'Paint with your finger' : 'Stroke the duck', false); },
      undo() { if (paint.undo()) { saveIn = 0.3; sound.pop(); } },
      clear() { paint.snapshot(); paint.clear(); const l = lookStore.get(); for (const z in l.colors) l.colors[z] = null; l.coat.color = '#f2c230'; setLook(l); saveIn = 0.3; fur.ruffle(1); },
      exit() { flushSave(); (ctx.requestExit || (() => {}))(); },
      toggleView() { stage.setShot(stage.shot === 'pet' ? 'full' : 'pet'); },
      card() { ui.showCard(makeCard()); },
      sound(on) { sound.enable(on); },
    });
    if (!ctx.ui) ui.el.style.position = 'fixed';

    function onEvent(name, arg) {
      if (name === 'celebrate') {
        const p = duck.attach.hat.getWorldPosition(new THREE.Vector3()).project(camera);
        const x = (p.x * 0.5 + 0.5) * size.w, y = (-p.y * 0.5 + 0.5) * size.h;
        for (let i = 0; i < 9; i++) R.later.push({ t: i * 0.09, fn: () => ui.heart(x + (Math.random() - 0.5) * 120, y + (Math.random() - 0.5) * 60) });
        sound.quack(arg ? 1.12 : 1); fur.ruffle(0.5);
      }
    }
    function tick(dt) {
      if (saveIn >= 0) { saveIn -= dt; if (saveIn < 0) { saveIn = 0; flushSave(); } }
      for (const id of [...strokes.keys()]) if (!input.tracks.has(id) || !input.tracks.get(id).down) strokes.delete(id);
      if (pet.stats.strokeMetres > 0.05) { R.hintT += dt; if (R.hintT > 0.2) ui.hint(null, false); }
      for (let i = R.later.length - 1; i >= 0; i--) { const e = R.later[i]; e.t -= dt; if (e.t <= 0) { R.later.splice(i, 1); e.fn(); } }
      // a heart now and then while it is happy under the hand
      heartT -= dt;
      const c = pet.list.find((c) => c.touching);
      if (brain.joy > 0.6 && c && heartT < 0) {
        heartT = 0.55 + 0.6 * Math.random(); const p = c.pos.clone().project(camera);
        ui.heart((p.x * 0.5 + 0.5) * size.w, (-p.y * 0.5 + 0.5) * size.h - 20); sound.chirp(brain.joy);
      }
    }

    /** A picture of the duck as it is now, 1080 x 1350, drawn by the same renderer. Returns a PNG data URL. */
    function makeCard() {
      const W = 1080, H = 1350, prevPR = renderer.getPixelRatio(), prev = renderer.getSize(new THREE.Vector2());
      const keep = { y: stage.target.y, d: stage.distance, el: stage.elevation, aspect: camera.aspect };
      renderer.setPixelRatio(1); renderer.setSize(W, H, false);
      camera.aspect = W / H; stage.frame(W, H); stage.target.y = stage.shots.full.y; stage.distance = stage.shots.full.d * 1.04; stage.shift = 0.10; stage.elevation = 0.30; stage.place(); camera.updateProjectionMatrix();
      fur.setPixelScale(stage.pxPerMetre);
      renderer.render(scene, camera);
      const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
      g.drawImage(renderer.domElement, 0, 0, W, H);
      const v = g.createRadialGradient(W / 2, H * 0.45, H * 0.35, W / 2, H * 0.5, H * 0.85); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.28)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'; g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 18;
      g.font = '700 64px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'; g.fillText('My Microduck', 64, H - 104);
      g.font = '500 30px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'; g.globalAlpha = 0.85; g.fillText('petted, painted and dressed by me', 66, H - 58);
      const url = c.toDataURL('image/png');
      renderer.setPixelRatio(prevPR); renderer.setSize(prev.x, prev.y, false);
      camera.aspect = keep.aspect; stage.frame(size.w, size.h); stage.elevation = keep.el; stage.target.y = keep.y; stage.distance = keep.d; stage.place(); camera.updateProjectionMatrix();
      fur.setPixelScale(stage.pxPerMetre * size.pr); renderer.render(scene, camera);
      return url;
    }
    return { scene, camera, stage, duck, dress, fur, paint, picker, input, pet, body, brain, events, ui, sound, brush, tick, flushSave, makeCard, setLook, later: [], time: 0, hintT: 0, clock: ctx.clock || null };
  }
  return room;
}
