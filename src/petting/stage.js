// The room around the duck: a soft backdrop tinted by the world you came from, a cushion on a turntable,
// product-photo light (a key light, a sky dome, a studio environment for the plastic), and the camera framing.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const WORLDS = {
  //         backdrop top / bottom      cushion     key light   sky        ground
  sea:   { top: '#1787a8', bottom: '#06293d', cushion: '#efe3d0', sun: '#fff1d8', sky: '#8fd0e6', ground: '#3b4a52' },
  swim:  { top: '#1a8fb0', bottom: '#06304a', cushion: '#f2dcc0', sun: '#fff4dc', sky: '#9bdcf0', ground: '#3b5560' },
  sky:   { top: '#56aaf0', bottom: '#1f5fae', cushion: '#fdf6ec', sun: '#fff0d0', sky: '#bcd9f5', ground: '#6b5a55' },
  space: { top: '#1b1440', bottom: '#05030f', cushion: '#7c6cf0', sun: '#f0e8ff', sky: '#6a6ad0', ground: '#2a2140' },
  land:  { top: '#5cb86a', bottom: '#1f6a3c', cushion: '#d9604a', sun: '#fff2cc', sky: '#cfe6c0', ground: '#5c5a3c' },
  studio: { top: '#f4ecdf', bottom: '#d9c9b4', cushion: '#c9553f', sun: '#fff3df', sky: '#cfd8e6', ground: '#6a5a4c' },
};

const BG_VERT = /* glsl */`varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`;
const BG_FRAG = /* glsl */`
precision highp float; varying vec3 vDir; uniform vec3 uTop, uBottom, uLamp; uniform vec2 uHalo; uniform vec4 uMotes[9]; uniform float uTime, uWarm;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  vec3 d = normalize(vDir);
  float h = smoothstep(-0.35, 0.55, d.y);
  vec3 c = mix(uBottom, uTop, h);
  c += 0.10 * uTop * exp(-8.0 * abs(d.y - 0.05));              // a soft horizon glow
  c += 0.55 * uTop * exp(-5.5 * (1.0 - dot(d, normalize(vec3(0.0, -0.32, -1.0)))));   // a pool of light behind the duck
  if (uWarm > 0.0) {
    // the warm mood: the same wall in the world's colour, but lit by one lamp: a halo right behind the duck that
    // falls off to dim corners (sized to this narrow view), a darker foot, and a few soft motes of light
    vec3 fw = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec2 p = vec2(dot(d, rt), dot(d, up)) / max(1e-3, dot(d, fw));       // the view's own plane: the screen is about 0.46 tall
    vec2 q = p - uHalo; float r2 = dot(q, q);
    float g1 = exp(-r2 / 0.030), g2 = exp(-r2 / 0.0065);
    vec3 albedo = mix(uBottom, uTop, 0.8);
    albedo += 0.05 * albedo / max(1e-3, max(albedo.r, max(albedo.g, albedo.b)));     // a dark wall (space) still takes the light
    vec3 lamp = uLamp / max(uLamp.r, max(uLamp.g, uLamp.b));
    vec3 w = albedo * (0.34 + lamp * (1.30 * g1 + 0.75 * g2));
    w *= mix(0.72, 1.0, smoothstep(-0.26, -0.02, p.y));
    for (int i = 0; i < 9; i++) { vec4 m = uMotes[i]; w += albedo * lamp * smoothstep(m.z, m.z * 0.55, length(p - m.xy)) * m.w; }
    c = mix(c, w, uWarm);
  }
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
  scene.environment = env; scene.environmentIntensity = 0.32;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.5); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.copy(lightUniforms.uSunDir.value).multiplyScalar(2); scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 0.2); fill.position.set(0.8, 0.3, -0.6); scene.add(fill);

  const bgU = { uTop: { value: new THREE.Color() }, uBottom: { value: new THREE.Color() }, uTime: { value: 0 }, uLamp: { value: new THREE.Color('#ffd7a3') }, uWarm: { value: 0 }, uHalo: { value: new THREE.Vector2(0, 0.03) }, uMotes: { value: [] } };
  // nine soft motes of light on the wall (x, y in the view's plane, radius, brightness); they drift a little
  let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const motes = []; for (let i = 0; i < 9; i++) { const m = { x: (rnd() * 2 - 1) * 0.26, y: (rnd() * 2 - 1) * 0.24, r: 0.010 + 0.016 * rnd(), b: 0.10 + 0.16 * rnd(), ph: rnd() * 6.283 }; motes.push(m); bgU.uMotes.value.push(new THREE.Vector4(m.x, m.y, m.r, m.b)); }
  // a light from behind, for the warm mood: it outlines the plastic parts and the cushion
  const back = new THREE.DirectionalLight(0xffe6c4, 0); back.position.set(0.5, 0.9, -1.4); scene.add(back);
  const tmpA = new THREE.Color(), tmpB = new THREE.Color();
  const bg = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.ShaderMaterial({ vertexShader: BG_VERT, fragmentShader: BG_FRAG, uniforms: bgU, side: THREE.BackSide, depthWrite: false, depthTest: false }));
  bg.frustumCulled = false; bg.renderOrder = -10; scene.add(bg);

  // turntable: the cushion and the duck turn together
  const pedestal = new THREE.Group(); scene.add(pedestal);
  const Rr = 0.150, Hh = 0.058, LOBES = 10;
  const cushionMat = new THREE.MeshStandardMaterial({ color: '#f0a47c', roughness: 0.93, metalness: 0 });
  // a tufted pouf: a squashed round cushion pinched by a button in the middle, with soft lobes around it
  const pouf = new THREE.SphereGeometry(1, 96, 40), pp = pouf.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    const x = pp.getX(i), y = pp.getY(i), z = pp.getZ(i), rad = Math.hypot(x, z), th = Math.atan2(z, x);
    const side = Math.pow(rad, 0.62);                                        // fuller sides than a sphere
    const crease = Math.pow(Math.abs(Math.cos(th * LOBES / 2)), 6);          // 0 on a lobe, 1 in a crease
    const r = Rr * side * (1 - 0.022 * crease * rad);
    const pinch = y > 0 ? 0.22 * Math.exp(-rad * rad / 0.010) + 0.07 * crease * (1 - rad) * rad * 3 : 0;
    pp.setXYZ(i, r * Math.cos(th), (y > 0 ? 1 : 0.8) * Hh * 0.5 * Math.sign(y) * Math.pow(Math.abs(y), 0.55) * (1 - pinch) - Hh * 0.5, r * Math.sin(th));
  }
  pouf.computeVertexNormals();
  const cushion = new THREE.Mesh(pouf, cushionMat); pedestal.add(cushion);
  const button = new THREE.Mesh(new THREE.SphereGeometry(0.008, 16, 10), cushionMat); button.scale.y = 0.45; button.position.y = -Hh * 0.5 * 0.22 + 0.001; pedestal.add(button);
  const padTop = -0.0005;
  const blobTex = blobTexture();
  const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.55, toneMapped: false });
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), blobMat); blob.rotation.x = -Math.PI / 2; blob.position.y = 0.0012; blob.scale.set(0.19, 0.16, 1); blob.renderOrder = 1; pedestal.add(blob);
  // floor shadow of the cushion
  const floorBlob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.5, toneMapped: false }));
  floorBlob.rotation.x = -Math.PI / 2; floorBlob.position.y = -Hh - 0.001; floorBlob.scale.set(0.50, 0.44, 1); scene.add(floorBlob);

  const target = new THREE.Vector3(0, 0.128, 0);
  const stage = {
    lightUniforms, pedestal, cushion, blob, target, vignette: 0.22, yaw: -0.62, yawV: 0, world: 'sea', distance: 1, shift: 0.05, elevation: 0.50, pxPerMetre: 2200, shot: 'hug', zoom: 1, placed: false,
    mood: 'warm',
    setMood(m) { stage.mood = m === 'warm' ? 'warm' : 'plain'; stage.setWorld(stage.world); },
    setWorld(id) {
      const w = WORLDS[id] || WORLDS.sea, warm = stage.mood === 'warm' ? 1 : 0; stage.world = id;
      bgU.uTop.value.set(w.top); bgU.uBottom.value.set(w.bottom); cushionMat.color.set(w.cushion); bgU.uWarm.value = warm;
      // warm: the key light turns golden, the sky's blue cast gives way to a soft warm fill, the floor bounces warm
      const sun = tmpA.set(w.sun).lerp(tmpB.set('#ffcf96'), 0.55 * warm), sunK = 1.15 + 0.20 * warm;
      lightUniforms.uSunCol.value.copy(sun).multiplyScalar(sunK); key.color.copy(sun); key.intensity = 1.5 + 0.25 * warm;
      const sky = tmpA.set(w.sky).lerp(tmpB.set('#ffe4c4'), 0.62 * warm);
      lightUniforms.uSkyCol.value.copy(sky).multiplyScalar(0.62 - 0.08 * warm); hemi.color.copy(sky);
      const ground = tmpA.set(w.ground).lerp(tmpB.set('#8a6444'), 0.7 * warm);
      lightUniforms.uGroundCol.value.copy(ground).multiplyScalar(0.55); hemi.groundColor.copy(ground);
      back.intensity = 1.1 * warm; blobMat.opacity = 0.55 + 0.17 * warm; stage.vignette = 0.22 + 0.20 * warm;
    },
    /** Two shots: 'full' (the whole duck, for dressing and the card) and 'pet' (head and body fill the screen).
     *  w, h: the view in CSS pixels. In landscape the controls sit on the right and the duck takes the rest. */
    frame(w, h, bufferH = h, dock = true) {
      stage.w = w; stage.h = h; stage.bufferH = bufferH;
      const aspect = w / h, portrait = aspect < 1;
      const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const side = dock && !portrait ? Math.min(372, w * 0.43) : 0;        // width taken by the side dock
      const free = !dock ? 0.9 : portrait ? 0.70 : 0.90;                   // share of the height left to the duck
      const fit = (tall, wide) => Math.max((tall / 2) / (tan * free), (wide / 2) / (tan * aspect * (1 - side / w))) * 1.06;
      const s = !dock ? 0.04 : portrait ? 0.24 : 0.0;                      // the duck sits above the bottom dock
      stage.shots = { full: { y: 0.146, d: fit(0.325, 0.22), s }, pet: { y: 0.180, d: fit(0.235, 0.21), s } };
      // 'hug': petting on a phone with nothing over the duck but the tabs: the whole duck, as large as the width allows
      stage.shots.hug = dock && portrait ? { y: 0.150, d: Math.max(0.150 / (tan * 0.80), 0.0925 / (tan * aspect)) * 1.06, s: 0.10 } : stage.shots.pet;
      if (!stage.placed || !dock) stage.shift = (stage.shots[stage.shot] || stage.shots.pet).s;
      if (side) camera.setViewOffset(w, h, side / 2, 0, w, h); else camera.clearViewOffset();
      if (!stage.placed) { stage.placed = true; target.y = stage.shots[stage.shot].y; stage.distance = stage.shots[stage.shot].d; }
      stage.place();
    },
    setShot(name, instant = false) {
      stage.shot = name;
      if (instant && stage.shots) { target.y = stage.shots[name].y; stage.distance = stage.shots[name].d; stage.shift = stage.shots[name].s; stage.place(); }
    },
    place() {
      const el = stage.elevation, d = stage.distance * stage.zoom, tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      camera.position.set(0, target.y + Math.sin(el) * d, Math.cos(el) * d);
      camera.lookAt(target.x, target.y - stage.shift * d * tan, target.z);
      camera.updateMatrixWorld(); bgU.uHalo.value.set(0, stage.shift * tan + 0.022);       // the lamp's halo sits behind the duck's chest and head
      stage.pxPerMetre = (stage.bufferH || stage.h || 720) / (2 * tan * d);
    },
    update(dt, t) {
      bgU.uTime.value = t;
      if (bgU.uWarm.value > 0) for (let i = 0; i < 9; i++) bgU.uMotes.value[i].y = motes[i].y + 0.012 * Math.sin(t * 0.25 + motes[i].ph);
      const sh = stage.shots && stage.shots[stage.shot];
      if (sh) { const k = -Math.expm1(-dt / 0.22); target.y += (sh.y - target.y) * k; stage.distance += (sh.d - stage.distance) * k; stage.shift += (sh.s - stage.shift) * k; stage.place(); }
      pedestal.rotation.y = stage.yaw;
    },
  };
  stage.setWorld('sea');
  return stage;
}
