import * as THREE from 'three';
export function createPettingRoom(ctx) {
  let scene, camera, duck, yaw = 0.6, drag = null, built = false;
  const down = (e) => { drag = e.clientX; }, move = (e) => { if (drag !== null) { yaw += (e.clientX - drag) * 0.01; drag = e.clientX; } }, up = () => { drag = null; };
  function build() {
    scene = new THREE.Scene(); scene.background = new THREE.Color(0xf4e3c8);
    camera = new THREE.PerspectiveCamera(40, 1, 0.05, 20); camera.position.set(0, 0.22, 0.95); camera.lookAt(0, 0.12, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd8b890, 2.2));
    const sun = new THREE.DirectionalLight(0xfff2dd, 2.5); sun.position.set(1, 2, 1.5); scene.add(sun);
    duck = ctx.createDuck(); duck.model.position.y = duck.rig.trunk_height_above_soles.standing_default_pose; scene.add(duck.root);
    const nest = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.022, 10, 32).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xa97b45, roughness: 0.9 }));
    nest.position.y = 0.01; scene.add(nest);
    built = true;
  }
  return {
    enter() {
      if (!built) build();
      ctx.ui.innerHTML = '<div style="position:absolute;left:0;right:0;top:max(18px,env(safe-area-inset-top));text-align:center;font:700 18px system-ui;color:#5b3d1c">The petting and paint room is being built<br><span style="font-weight:500;font-size:14px">drag to turn the duck</span></div><button id="roomBack" style="position:absolute;left:50%;transform:translateX(-50%);bottom:max(28px,env(safe-area-inset-bottom));padding:14px 26px;border:0;border-radius:999px;font:800 16px system-ui;background:#5b3d1c;color:#fff">Back to the adventure</button>';
      ctx.ui.querySelector('#roomBack').onclick = () => ctx.requestExit();
      ctx.canvas.addEventListener('pointerdown', down); ctx.canvas.addEventListener('pointermove', move); addEventListener('pointerup', up);
    },
    exit() { ctx.ui.innerHTML = ''; ctx.canvas.removeEventListener('pointerdown', down); ctx.canvas.removeEventListener('pointermove', move); removeEventListener('pointerup', up); },
    update(dt, t) { if (duck) { duck.root.rotation.y = yaw; duck.animate({ mode: 'walk', speed: 0, moving: 0, boost: 0, turn: 0, climb: 0, dt }); } },
    render() { const r = ctx.renderer; r.setRenderTarget(null); r.setClearColor(0xf4e3c8, 1); r.clear(); r.render(scene, camera); },
    resize(w, h) { if (camera) { camera.aspect = w / h; camera.fov = w < h ? 46 : 32; camera.updateProjectionMatrix(); } },
    dispose() {},
  };
}

// the real room exports the code that dresses the duck; the stand-in has none
export const applyLook = null, lookStore = null;
