import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import glb from '../../assets/duck/duck.glb';
import { G, GLSL_COMMON } from '../core/shaderlib.js';
import { sin, cos, max, min, abs, PI, damp, clamp, sstep } from '../core/math.js';

let asset = null;
export async function loadDuckAsset() {
  if (asset) return asset;
  const gltf = await new Promise((res, rej) => new GLTFLoader().parse(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '', res, rej));
  asset = { scene: gltf.scene, rig: gltf.parser.json.extras };
  return asset;
}

// Lets a three.js standard material live in the game's worlds: the water (or air) between it and the camera, and
// caustics dancing on it under water. Chains any onBeforeCompile already set.
const COMMON_NP = GLSL_COMMON.replace(/precision highp \w+;/g, '');
export function patchWorld(mat) {
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.call(mat, shader, renderer);
    for (const k in G) shader.uniforms[k] = G[k];
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDvWp;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvDvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDvWp;\n' + COMMON_NP)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nif (vDvWp.y < 0.) { reflectedLight.directDiffuse *= (.3 + caus(vDvWp, length(vDvWp - uCam)) * 1.5); }')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = applyMedium(gl_FragColor.rgb, vDvWp);');
  };
  mat.customProgramCacheKey = () => 'dvworld|' + (prevKey ? prevKey() : '');
  return mat;
}

const Z = new THREE.Vector3(0, 0, 1), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
const std = (color, o = {}) => patchWorld(new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0, ...o }));

// ---------------------------------------------------------------- the parts the duck finds (attach frames: x forward, y left, z up; metres)
function makePalm() {
  // a webbed foot: three toes fanned from the heel, scalloped webbing between the tips
  const s = new THREE.Shape(), hx = -0.034, R = [0.112, 0.122, 0.112], A = [-0.5, 0, 0.5];
  const tip = (i) => [hx + R[i] * cos(A[i]), R[i] * sin(A[i])], dip = (a) => [hx + 0.092 * cos(a), 0.092 * sin(a)];
  s.moveTo(hx, -0.011);
  s.quadraticCurveTo(hx + 0.05, -0.03, ...tip(0));
  s.quadraticCurveTo(...dip(-0.25), ...tip(1));
  s.quadraticCurveTo(...dip(0.25), ...tip(2));
  s.quadraticCurveTo(hx + 0.05, 0.03, hx, 0.011);
  s.quadraticCurveTo(hx - 0.012, 0, hx, -0.011);
  const g = new THREE.Group();
  const web = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.0035, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0012, bevelSegments: 2, curveSegments: 8 }), std(0xf5981a, { roughness: 0.7 }));
  web.position.z = -0.006; g.add(web);
  const toeM = std(0xd97c08, { roughness: 0.6 });
  for (let i = 0; i < 3; i++) {
    const t = new THREE.Mesh(new THREE.CapsuleGeometry(0.0042, R[i] - 0.012, 3, 8), toeM);
    t.rotation.z = -PI / 2 + A[i]; t.position.set(hx + (R[i] / 2) * cos(A[i]), (R[i] / 2) * sin(A[i]), -0.002); g.add(t);
  }
  return g;
}
function makeWing(side) {
  // a small feathered wing: root at the origin, span along +y (mirrored for the right side), chord along x
  const outline = (k) => {
    const s = new THREE.Shape();
    s.moveTo(0.026 * k, 0);
    s.quadraticCurveTo(0.034 * k, 0.075 * k, 0.002, 0.12 * k);
    const pts = [[-0.02, 0.113], [-0.012, 0.094], [-0.036, 0.091], [-0.023, 0.07], [-0.048, 0.066], [-0.031, 0.046], [-0.054, 0.04], [-0.035, 0.022], [-0.052, 0.013], [-0.03, 0]];
    for (let i = 0; i < pts.length; i += 2) s.quadraticCurveTo(pts[i][0] * k * 1.05, pts[i][1] * k * 1.04, pts[i + 1][0] * k, pts[i + 1][1] * k);
    s.lineTo(0.026 * k, 0);
    return s;
  };
  const g = new THREE.Group(), ex = (sh, d) => new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelSize: 0.0012, bevelThickness: 0.001, bevelSegments: 1, curveSegments: 6 });
  const main = new THREE.Mesh(ex(outline(1), 0.0026), std(0xf7f4ec, { roughness: 0.8, side: THREE.DoubleSide }));
  const cov = new THREE.Mesh(ex(outline(0.6), 0.0026), std(0xffb238, { roughness: 0.7, side: THREE.DoubleSide }));
  cov.position.set(0.004, 0, 0.0028);
  const bone = new THREE.Mesh(new THREE.CapsuleGeometry(0.005, 0.07, 3, 8), std(0xf08a12));
  bone.position.set(0.02, 0.04, 0.003); bone.rotation.z = 0.12;
  g.add(main, cov, bone);
  if (side < 0) g.scale.y = -1;
  const pivot = new THREE.Group(); pivot.add(g);
  return pivot;
}
const V_FLAME = /* glsl */`
uniform float uTime; uniform float uPow; out vec3 vP;
void main() { vP = position; vec3 p = position; float k = clamp(-p.z / .09, 0., 1.);
  p.xy *= 1. + .25 * sin(uTime * 40. + p.z * 80.) * k; p.z *= .35 + uPow * 1.6 * (1. + .12 * sin(uTime * 53.));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`;
const F_FLAME = /* glsl */`
precision highp float; in vec3 vP; uniform float uPow; layout(location = 0) out highp vec4 fragColor;
void main() { float k = clamp(-vP.z / .09, 0., 1.); vec3 c = mix(vec3(.6, .85, 1.) * 9., vec3(1., .45, .08) * 5., smoothstep(0., .6, k));
  fragColor = vec4(c * (1. - k) * (1. - k) * uPow, 0.); }`;
function makeJetpack() {
  const g = new THREE.Group(), red = std(0xe2413c, { roughness: 0.35, metalness: 0.2 }), dark = std(0x30343a, { roughness: 0.5, metalness: 0.6 }), white = std(0xf3f0e8, { roughness: 0.5 });
  const flames = [];
  const fu = { uTime: G.uTime, uPow: { value: 0 } };
  const fm = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_FLAME, fragmentShader: F_FLAME, uniforms: fu, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.0115, 0.03, 4, 12), red); tank.rotation.x = PI / 2; tank.position.set(-0.016, s * 0.0145, 0.004);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0122, 0.0122, 0.006, 12), white); band.rotation.x = PI / 2; band.position.set(-0.016, s * 0.0145, 0.012);
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.0105, 0.012, 12, 1, true), dark); noz.rotation.x = PI / 2; noz.position.set(-0.016, s * 0.0145, -0.026);
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.09, 10, 4, true).rotateX(-PI / 2).translate(0, 0, -0.045), fm); fl.position.set(-0.016, s * 0.0145, -0.03);
    g.add(tank, band, noz, fl); flames.push(fl);
  }
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.04, 0.034), dark); plate.position.set(-0.004, 0, 0.004); g.add(plate);
  g.userData.flame = fu.uPow;
  return g;
}

// ---------------------------------------------------------------- a duck
export function createDuck() {
  const { scene, rig } = asset;
  const root = new THREE.Group(), model = scene.clone(true);
  root.add(model);
  const node = {}, meshes = [], mats = {};
  model.traverse((o) => {
    node[o.name] = o;
    if (o.isMesh) {
      const zone = o.material.name || 'parts';
      mats[zone] ||= patchWorld(new THREE.MeshStandardMaterial({ name: zone, vertexColors: true, roughness: zone === 'parts' ? 0.5 : 0.62, metalness: zone === 'parts' ? 0.25 : 0, side: THREE.DoubleSide }));
      o.material = mats[zone]; o.userData.zone = zone; o.frustumCulled = false;
      meshes.push(o);
    }
  });
  const rest = {}, joints = {}, angle = new Float32Array(14), target = new Float32Array(14);
  rig.joints.forEach((j) => {
    const n = node[j.node]; rest[j.name] = n.quaternion.clone();
    joints[j.name] = { node: n, index: j.policy_index, range: j.range, set(a) { n.quaternion.copy(rest[j.name]).multiply(q.setFromAxisAngle(Z, a)); } };
    angle[j.policy_index] = target[j.policy_index] = j.default; joints[j.name].set(j.default);
  });
  const jByIndex = []; for (const k in joints) jByIndex[joints[k].index] = joints[k];
  const attach = {};
  for (const a of rig.attach_points) attach[a.name.replace('attach_', '')] = node[a.name];
  // stand on y = 0
  model.position.y = rig.trunk_height_above_soles.standing_default_pose;

  // the found parts
  const palms = [makePalm(), makePalm()], wings = [makeWing(1), makeWing(-1)], jet = makeJetpack();
  attach.palm_left.add(palms[0]); attach.palm_right.add(palms[1]);
  attach.wing_left.add(wings[0]); attach.wing_right.add(wings[1]);
  attach.jetpack.add(jet);
  const parts = { palms: 0, wings: 0, jet: 0 }, shown = { palms: 0, wings: 0, jet: 0 };
  for (const o of [...palms, ...wings, jet]) { o.visible = false; o.traverse((m) => { m.frustumCulled = false; }); }

  const D = rig.default_pose;
  const st = { walk: 0, kick: 0, flap: 0, t: 0, look: 0, lookT: 0, squash: 0 };
  // Procedural motion. s = { mode: 'walk'|'swim'|'fly'|'jet', speed (m/s, world), moving 0..1, boost 0..1, turn -1..1, climb -1..1, dt }
  function animate(s) {
    const dt = s.dt; st.t += dt;
    const T = target;
    for (let i = 0; i < 14; i++) T[i] = D[i];
    let headYaw = 0, headPitch = 0;
    if (s.mode === 'walk') {
      // a waddle on the real leg joints: the foot lifts while its leg swings forward
      st.walk += dt * (2.2 + s.speed * 3.4) * (s.moving > 0.05 ? 1 : 0);
      const amp = sstep(0, 0.4, s.moving);
      for (const side of [0, 1]) {
        const ph = st.walk + side * PI, sw = sin(ph), lift = max(0, cos(ph)) * amp, sg = side ? -1 : 1, o = side ? 9 : 0;
        const hip = -0.4579 - 0.42 * sw * amp - 0.5 * lift, knee = -0.0049 + 0.95 * lift;
        T[o + 2] = sg * hip; T[o + 3] = sg * knee; T[o + 4] = sg * (-(hip + knee) - 0.01 + 0.25 * lift);
        T[o + 1] = (side ? 0.0873 : -0.0873) + 0.07 * sin(st.walk) * amp;
        T[o] = 0.12 * s.turn * amp * (lift > 0 ? 1 : 0.3);
      }
      headPitch = -0.1 * amp * abs(sin(st.walk * 2)) * 0.6;
      // idle: the head looks around
      st.lookT -= dt; if (st.lookT < 0) { st.lookT = 1.2 + Math.random() * 2.5; st.look = (Math.random() - 0.5) * 1.3; }
      headYaw = st.look * (1 - amp) + 0.5 * s.turn * amp;
    } else {
      // prone in the water or the air: legs trail, feet paddle (or tuck), the head holds the heading
      const air = s.mode !== 'swim';
      st.kick += dt * (air ? 3 : 7 + 16 * s.boost + 6 * s.moving);
      const ka = air ? 0.08 : 0.25 + 0.5 * s.moving + 0.25 * s.boost;
      for (const side of [0, 1]) {
        const sg = side ? -1 : 1, o = side ? 9 : 0, k = sin(st.kick + side * PI);
        T[o + 2] = sg * (air ? 0.95 : 0.45 + 0.35 * k * ka);
        T[o + 3] = sg * (air ? -0.5 : -0.25 - 0.3 * k * ka);
        T[o + 4] = sg * (air ? 1.1 : 0.75 + 1.0 * k * ka);
        T[o + 1] = side ? 0.05 : -0.05; T[o] = 0;
      }
      T[5] = -0.62; headPitch = -0.55 - 0.35 * s.climb;
      headYaw = 0.6 * s.turn;
    }
    T[6] = D[6] + headPitch - (s.mode === 'walk' ? 0 : D[6]); T[7] = headYaw; T[8] = -0.25 * s.turn;
    const k = s.mode === 'walk' ? 22 : 14;
    for (let i = 0; i < 14; i++) { angle[i] = damp(angle[i], T[i], k, dt); jByIndex[i].set(angle[i]); }

    // parts: pop in when found, then move
    for (const key of ['palms', 'wings', 'jet']) {
      shown[key] = damp(shown[key], parts[key], 6, dt);
      const v = shown[key], sc = v < 0.002 ? 0 : v * (1 + 0.35 * sin(v * PI));
      const list = key === 'palms' ? palms : key === 'wings' ? wings : [jet];
      for (const o of list) { o.visible = sc > 0; o.scale.setScalar(max(sc, 1e-3)); }
    }
    // wings: folded along the body unless in the air; flap in flight, sweep back in a boost
    const fly = s.mode === 'fly' || s.mode === 'jet' ? 1 : 0;
    st.flapOpen = damp(st.flapOpen || 0, fly, 8, dt);
    st.flap += dt * (s.mode === 'jet' ? 5 : 15 + 9 * s.boost - 6 * (1 - s.moving));
    const open = st.flapOpen, beat = sin(st.flap) * (s.mode === 'jet' ? 0.12 : 0.75 - 0.35 * s.boost) * open;
    for (let i = 0; i < 2; i++) {
      const sg = i ? -1 : 1, w = wings[i];
      // folded: tips down and back along the flank; open: spread, beating about the forward axis
      w.rotation.set(sg * ((1 - open) * -1.25 + beat + 0.15 * open), 0, sg * (-(1 - open) * 1.0 - 0.45 * s.boost * open));
    }
    jet.userData.flame.value = damp(jet.userData.flame.value, s.mode === 'jet' ? 0.35 + 0.65 * s.boost : fly ? s.boost * parts.jet : 0, 12, dt);
  }
  const setParts = (p) => Object.assign(parts, p);
  return { root, model, joints, attach, meshes, materials: mats, rig, animate, setParts, parts, palms, wings, jet };
}
