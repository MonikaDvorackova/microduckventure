import * as THREE from 'three';
import { FurCoat } from './fur.js';
import { PointerField } from './input.js';
import { DuckPicker } from './pick.js';
import { Petting } from './pet.js';
import { buildStage } from './stage.js';

const NODES = ['trunk_base', 'yaw2roll', 'hip_l', 'upper_leg_left', 'leg', 'ankle_left', 'neck', 'neck_pitch', 'yaw_roll_motion', 'jaw_soft',
  'bearing_roll', 'hip_l_2', 'upper_leg_right', 'leg_2', 'ankle_right'];
/** The rigid body a mesh belongs to (its own name, or the first named ancestor). */
export function nodeOf(mesh) {
  if (mesh.userData.node) return mesh.userData.node;
  for (let o = mesh; o; o = o.parent) if (NODES.includes(o.name)) return (mesh.userData.node = o.name);
  return (mesh.userData.node = mesh.parent ? mesh.parent.name : mesh.name);
}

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
      R.input.attach();
      R.stage.setWorld(opts.world || 'sea');
      room.resize(size.w, size.h, size.pr);
    },
    exit() { if (!R) return; room.active = false; R.input.detach(); },

    update(dt, t) {
      if (!R || !room.active) return;
      dt = Math.min(0.075, Math.max(0.001, dt));
      R.time += dt;
      const now = R.clock ? R.clock() : performance.now();
      R.pet.update(dt, R.input.sample(now));
      R.stage.update(dt, R.time);
    },
    render() { if (R && room.active) renderer.render(R.scene, R.camera); },

    resize(w, h, pixelRatio = 1) {
      size.w = w; size.h = h; size.pr = pixelRatio;
      if (!R) return;
      R.camera.aspect = w / h; R.stage.frame(w, h); R.camera.updateProjectionMatrix();
    },
    dispose() { if (!R) return; R.input.detach(); R.fur.dispose(); R = null; },
  };

  function build() {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(26, 1, 0.02, 20);
    const light = ctx.lightUniforms || null;
    const stage = buildStage({ scene, camera, renderer });
    const duck = ctx.createDuck();
    stage.pedestal.add(duck.root);
    duck.root.position.y = duck.rig ? duck.rig.trunk_height_above_soles.standing_default_pose : 0.1171;
    scene.updateMatrixWorld(true);
    const tier = ctx.quality ? ctx.quality.tier : 0;
    const fur = new FurCoat(duck, { shells: [24, 16, 10][tier] || 16, maxEdge: [0.0028, 0.0032, 0.004][tier] || 0.0032, lightUniforms: stage.lightUniforms, nodeOf });
    const picker = new DuckPicker(duck, nodeOf);
    const input = new PointerField(canvas);
    const pet = new Petting({ duck, fur, picker, camera, canvas, stage });
    return { scene, camera, stage, duck, fur, picker, input, pet, time: 0, clock: ctx.clock || null };
  }
  return room;
}
