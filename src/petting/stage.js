// The room around the duck: a soft backdrop tinted by the world you came from, a cushion on a turntable,
// product-photo light (a key light, a sky dome, a studio environment for the plastic), and the camera framing.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const WORLDS = {
  //         backdrop top / bottom      cushion     key light   sky        ground
  sea:   { top: '#0f6f8f', bottom: '#052436', cushion: '#f0a47c', sun: '#fff1d8', sky: '#8fd0e6', ground: '#3b4a52' },
  swim:  { top: '#1a8fb0', bottom: '#06304a', cushion: '#f3b071', sun: '#fff4dc', sky: '#9bdcf0', ground: '#3b5560' },
  sky:   { top: '#8fc6f2', bottom: '#f6cfa8', cushion: '#f7f0e6', sun: '#fff0d0', sky: '#bcd9f5', ground: '#6b5a55' },
  space: { top: '#1b1440', bottom: '#05030f', cushion: '#7c6cf0', sun: '#f0e8ff', sky: '#6a6ad0', ground: '#2a2140' },
  land:  { top: '#bfe3a8', bottom: '#f2e2b4', cushion: '#e8765a', sun: '#fff2cc', sky: '#cfe6c0', ground: '#5c5a3c' },
  studio: { top: '#f4ecdf', bottom: '#d9c9b4', cushion: '#e98d6b', sun: '#fff3df', sky: '#cfd8e6', ground: '#6a5a4c' },
};

const BG_VERT = /* glsl */`varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`;
const BG_FRAG = /* glsl */`
precision highp float; varying vec3 vDir; uniform vec3 uTop, uBottom; uniform float uTime;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  vec3 d = normalize(vDir);
  float h = smoothstep(-0.35, 0.55, d.y);
  vec3 c = mix(uBottom, uTop, h);
  c += 0.06 * uTop * exp(-8.0 * abs(d.y - 0.05));              // a soft horizon glow
  c += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 160.0;     // no banding
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function blobTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(0,0,0,0.85)'); grad.addColorStop(0.45, 'rgba(0,0,0,0.42)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function buildStage({ scene, camera, renderer }) {
  const lightUniforms = {
    uSunDir: { value: new THREE.Vector3(-0.42, 0.78, 0.46).normalize() }, uSunCol: { value: new THREE.Color() },
    uSkyCol: { value: new THREE.Color() }, uGroundCol: { value: new THREE.Color() },
  };
  // studio environment for the plastic parts
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; pmrem.dispose();
  scene.environment = env; scene.environmentIntensity = 0.55;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.9); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.copy(lightUniforms.uSunDir.value).multiplyScalar(2); scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 0.35); fill.position.set(0.8, 0.3, -0.6); scene.add(fill);

  const bgU = { uTop: { value: new THREE.Color() }, uBottom: { value: new THREE.Color() }, uTime: { value: 0 } };
  const bg = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.ShaderMaterial({ vertexShader: BG_VERT, fragmentShader: BG_FRAG, uniforms: bgU, side: THREE.BackSide, depthWrite: false, depthTest: false }));
  bg.frustumCulled = false; bg.renderOrder = -10; scene.add(bg);

  // turntable: the cushion and the duck turn together
  const pedestal = new THREE.Group(); scene.add(pedestal);
  const prof = [];
  const Rr = 0.17, Hh = 0.055;
  for (let i = 0; i <= 28; i++) {            // a soft pouf: flat top, rounded side
    const a = i / 28, ang = a * Math.PI;      // 0 top centre .. pi bottom centre
    const r = Rr * Math.pow(Math.sin(Math.min(Math.PI / 2, ang * 1.0)), 0.42) * (ang > Math.PI / 2 ? Math.pow(Math.sin(ang), 0.42) / 1 : 1);
    const y = -Hh / 2 + (Hh / 2) * Math.cos(ang) * (1 - 0.0 * a);
    prof.push(new THREE.Vector2(Math.max(0.0001, r), y - Hh / 2));
  }
  prof.reverse();
  const cushionMat = new THREE.MeshStandardMaterial({ color: '#f0a47c', roughness: 0.95, metalness: 0 });
  const cushion = new THREE.Mesh(new THREE.LatheGeometry(prof, 72), cushionMat); pedestal.add(cushion);
  const blobTex = blobTexture();
  const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.55, toneMapped: false });
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), blobMat); blob.rotation.x = -Math.PI / 2; blob.position.y = 0.0006; blob.scale.set(0.2, 0.17, 1); blob.renderOrder = 1; pedestal.add(blob);
  // floor shadow of the cushion
  const floorBlob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.5, toneMapped: false }));
  floorBlob.rotation.x = -Math.PI / 2; floorBlob.position.y = -Hh - 0.001; floorBlob.scale.set(0.56, 0.5, 1); scene.add(floorBlob);

  const target = new THREE.Vector3(0, 0.118, 0);
  const stage = {
    lightUniforms, pedestal, cushion, blob, target, yaw: -0.5, yawV: 0, world: 'sea', distance: 1, uiBottom: 0.2,
    setWorld(id) {
      const w = WORLDS[id] || WORLDS.sea; stage.world = id;
      bgU.uTop.value.set(w.top); bgU.uBottom.value.set(w.bottom); cushionMat.color.set(w.cushion);
      lightUniforms.uSunCol.value.set(w.sun).multiplyScalar(1.15); lightUniforms.uSkyCol.value.set(w.sky).multiplyScalar(0.62); lightUniforms.uGroundCol.value.set(w.ground).multiplyScalar(0.55);
      key.color.set(w.sun); hemi.color.set(w.sky); hemi.groundColor.set(w.ground);
    },
    /** Fits the duck (about 0.20 wide, 0.30 tall with a hat) in the part of the screen the controls leave free. */
    frame(w, h) {
      const aspect = w / h, portrait = aspect < 0.9;
      const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const freeH = portrait ? 0.70 : 0.84;                    // share of the height left to the duck
      const dV = (0.30 / 2) / (tan * freeH), dH = (0.235 / 2) / (tan * aspect * 0.9);
      stage.distance = Math.max(dV, dH);
      stage.shiftY = portrait ? -0.105 : -0.03;                // the duck sits above the controls
      stage.place();
    },
    place() {
      const el = 0.20, d = stage.distance;
      camera.position.set(0, target.y + Math.sin(el) * d, Math.cos(el) * d);
      camera.lookAt(target.x, target.y + stage.shiftY * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 2, target.z);
      camera.updateMatrixWorld();
    },
    update(dt, t) {
      bgU.uTime.value = t;
      pedestal.rotation.y = stage.yaw;
    },
  };
  stage.setWorld('sea');
  return stage;
}
