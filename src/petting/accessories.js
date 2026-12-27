// Accessories: small procedural props built from primitives, at the duck's real size (metres).
// Each builder returns a Group in the frame of its anchor: +Y up, +Z towards the beak, origin on the surface.
// Some move: `group.userData.update(dt, t, sway)` is called by the dress (sway = the part's inertia lean).
import * as THREE from 'three';

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...o });
const mesh = (geo, m, p = [0, 0, 0], r = [0, 0, 0], s = 1) => { const x = new THREE.Mesh(geo, m); x.position.set(...p); x.rotation.set(...r); if (Array.isArray(s)) x.scale.set(...s); else x.scale.setScalar(s); return x; };
const group = (...kids) => { const g = new THREE.Group(); for (const k of kids) g.add(k); return g; };

export const ACCESSORIES = {
  // ---- head top (anchor 'crown': centre of the top of the head)
  tophat: { slot: 'hat', anchor: 'crown', label: 'Top hat', build() {
    const felt = mat('#23242b', { roughness: 0.85 }), band = mat('#c0392b', { roughness: 0.5 });
    return group(
      mesh(new THREE.CylinderGeometry(0.030, 0.030, 0.0025, 40), felt, [0, 0.0015, 0]),
      mesh(new THREE.CylinderGeometry(0.0185, 0.0170, 0.030, 40), felt, [0, 0.0175, 0]),
      mesh(new THREE.CylinderGeometry(0.0176, 0.0174, 0.006, 40), band, [0, 0.0058, 0]));
  } },
  party: { slot: 'hat', anchor: 'crown', label: 'Party hat', build() {
    const g = group(mesh(new THREE.ConeGeometry(0.020, 0.046, 40, 1, true), mat('#ff5d8f', { side: THREE.DoubleSide, roughness: 0.45 }), [0, 0.023, 0]));
    const dots = mat('#ffe14d', { roughness: 0.4 });
    for (let i = 0; i < 9; i++) { const a = i * 2.4, h = 0.006 + 0.0038 * i, r = 0.020 * (1 - h / 0.046) + 0.0004; g.add(mesh(new THREE.SphereGeometry(0.0022, 10, 8), dots, [Math.cos(a) * r, h, Math.sin(a) * r])); }
    const pom = mesh(new THREE.SphereGeometry(0.0062, 16, 12), mat('#ffffff', { roughness: 0.95 }), [0, 0.048, 0]); g.add(pom);
    g.userData.update = (dt, t, sway) => { pom.position.x = -sway.x * 0.004; pom.position.z = -sway.z * 0.004; };
    return g;
  } },
  crown: { slot: 'hat', anchor: 'crown', label: 'Crown', build() {
    const gold = mat('#f5c542', { roughness: 0.28, metalness: 0.85 }), g = group();
    g.add(mesh(new THREE.CylinderGeometry(0.0200, 0.0190, 0.010, 36, 1, true), new THREE.MeshStandardMaterial({ color: '#f5c542', roughness: 0.28, metalness: 0.85, side: THREE.DoubleSide }), [0, 0.005, 0]));
    const gems = ['#e74c3c', '#3fa7ff', '#2ecc71', '#b36bff'];
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.add(mesh(new THREE.ConeGeometry(0.0052, 0.013, 4), gold, [Math.cos(a) * 0.0195, 0.0165, Math.sin(a) * 0.0195], [0, -a + Math.PI / 4, 0])); g.add(mesh(new THREE.SphereGeometry(0.0021, 10, 8), mat(gems[i % 4], { roughness: 0.15 }), [Math.cos(a) * 0.0203, 0.0052, Math.sin(a) * 0.0203])); }
    return g;
  } },
  propeller: { slot: 'hat', anchor: 'crown', label: 'Propeller cap', build() {
    const g = group(), cols = ['#ff4d4d', '#ffd23f', '#3fa7ff', '#3ddc84'];
    for (let i = 0; i < 4; i++) g.add(mesh(new THREE.SphereGeometry(0.0215, 24, 12, i * Math.PI / 2, Math.PI / 2, 0, Math.PI / 2), mat(cols[i], { side: THREE.DoubleSide, roughness: 0.7 }), [0, 0, 0], [0, 0, 0], [1, 0.62, 1]));
    g.add(mesh(new THREE.CylinderGeometry(0.0225, 0.0225, 0.0022, 32, 1, false, -Math.PI / 2 - 0.9, 1.8), mat('#3fa7ff', { roughness: 0.7 }), [0, 0.0011, 0.010], [0, 0, 0], [1, 1, 1.25]));
    g.add(mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 0.008, 10), mat('#f4f4f4'), [0, 0.0172, 0]));
    const prop = group(); prop.position.y = 0.0215;
    for (let i = 0; i < 2; i++) prop.add(mesh(new THREE.SphereGeometry(0.008, 12, 8), mat(i ? '#ffd23f' : '#ff4d4d', { roughness: 0.4 }), [(i ? 1 : -1) * 0.0078, 0, 0], [0.35 * (i ? 1 : -1), 0, 0], [1, 0.12, 0.42]));
    prop.add(mesh(new THREE.SphereGeometry(0.0022, 10, 8), mat('#f4f4f4'))); g.add(prop);
    let speed = 3;
    g.userData.update = (dt, t, sway, joy = 0) => { speed += ((4 + 34 * joy + 60 * sway.length()) - speed) * Math.min(1, dt * 2.5); prop.rotation.y += speed * dt; };
    return g;
  } },
  flower: { slot: 'hat', anchor: 'crown', label: 'Flower', build() {
    const g = group(), petal = mat('#ff8fb1', { roughness: 0.55, side: THREE.DoubleSide });
    const head = group(); head.position.set(0.012, 0.014, 0.004); head.rotation.set(0.5, 0, -0.55);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; head.add(mesh(new THREE.SphereGeometry(0.0062, 12, 8), petal, [Math.cos(a) * 0.0072, 0, Math.sin(a) * 0.0072], [0, -a, 0], [1, 0.28, 0.7])); }
    head.add(mesh(new THREE.SphereGeometry(0.0042, 12, 10), mat('#ffd23f', { roughness: 0.8 }), [0, 0.001, 0], [0, 0, 0], [1, 0.6, 1]));
    g.add(head, mesh(new THREE.CylinderGeometry(0.0007, 0.0007, 0.016, 8), mat('#3ba55d'), [0.006, 0.007, 0.002], [0, 0, -0.75]));
    g.userData.update = (dt, t, sway) => { head.rotation.z = -0.55 - sway.x * 0.5; head.rotation.x = 0.5 + sway.z * 0.5; };
    return g;
  } },
  // ---- face (anchor 'eye': centre of the eye ring, +Z out of the face)
  monocle: { slot: 'face', anchor: 'eye', label: 'Monocle', build() {
    const gold = mat('#e6b422', { roughness: 0.25, metalness: 0.9 }), g = group();
    g.add(mesh(new THREE.TorusGeometry(0.0172, 0.0011, 10, 48), gold, [0, 0, 0.0085]));
    g.add(mesh(new THREE.CircleGeometry(0.0168, 40), new THREE.MeshPhysicalMaterial({ color: '#dff4ff', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.22, clearcoat: 1 }), [0, 0, 0.0085]));
    const chain = new THREE.CatmullRomCurve3([new THREE.Vector3(0.0165, -0.004, 0.0085), new THREE.Vector3(0.026, -0.022, 0.004), new THREE.Vector3(0.036, -0.016, -0.012), new THREE.Vector3(0.040, 0.004, -0.024)]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(chain, 24, 0.00045, 6), gold));
    return g;
  } },
  shades: { slot: 'face', anchor: 'eye', label: 'Shades', build() {
    const black = mat('#101014', { roughness: 0.18 }), g = group();
    const lens = new THREE.Shape(); lens.absellipse(0, 0, 0.023, 0.0125, 0, Math.PI * 2);
    g.add(mesh(new THREE.ExtrudeGeometry(lens, { depth: 0.0016, bevelEnabled: true, bevelSize: 0.0008, bevelThickness: 0.0008, bevelSegments: 2, curveSegments: 32 }), black, [0, 0.0015, 0.0085]));
    for (const s of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.0016, 0.0022, 0.034), black, [s * 0.0238, 0.004, -0.008], [0, s * -0.12, 0]));
    return g;
  } },
  // ---- neck (anchor 'neck': around the neck, +Z forward)
  scarf: { slot: 'neck', anchor: 'neck', label: 'Scarf', build() {
    const wool = mat('#d7263d', { roughness: 0.95 }), stripe = mat('#f7f3e3', { roughness: 0.95 }), g = group();
    g.add(mesh(new THREE.TorusGeometry(0.0165, 0.0058, 12, 36), wool, [0, 0, 0], [Math.PI / 2, 0, 0], [1, 1.1, 0.85]));
    const tail = group(); tail.position.set(0.011, -0.003, 0.014);
    tail.add(mesh(new THREE.BoxGeometry(0.0105, 0.030, 0.0032), wool, [0, -0.015, 0]), mesh(new THREE.BoxGeometry(0.0107, 0.0045, 0.0034), stripe, [0, -0.024, 0]), mesh(new THREE.BoxGeometry(0.0107, 0.0045, 0.0034), stripe, [0, -0.0155, 0]));
    tail.rotation.set(0.25, 0, 0.18); g.add(tail);
    const st = { x: 0, vx: 0, z: 0, vz: 0 };
    g.userData.update = (dt, t, sway) => {     // the loose end swings
      const w = 2 * Math.PI * 1.9, zeta = 0.22, n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
      for (let i = 0; i < n; i++) { st.vx += (w * w * (-sway.x * 0.9 - st.x) - 2 * w * zeta * st.vx) * h; st.x += st.vx * h; st.vz += (w * w * (-sway.z * 0.9 - st.z) - 2 * w * zeta * st.vz) * h; st.z += st.vz * h; }
      tail.rotation.z = 0.18 + Math.max(-0.9, Math.min(0.9, st.x)); tail.rotation.x = 0.25 + Math.max(-0.9, Math.min(0.9, st.z));
    };
    return g;
  } },
  bowtie: { slot: 'neck', anchor: 'neck', label: 'Bow tie', build() {
    const silk = mat('#7b2ff7', { roughness: 0.35 }), g = group();
    for (const s of [-1, 1]) g.add(mesh(new THREE.ConeGeometry(0.0075, 0.014, 4), silk, [s * 0.0078, 0, 0.0185], [0, 0, s * Math.PI / 2], [1, 1, 0.45]));
    g.add(mesh(new THREE.SphereGeometry(0.0034, 12, 10), silk, [0, 0, 0.0185], [0, 0, 0], [1, 1, 0.8]));
    return g;
  } },
};
export const ACCESSORY_IDS = Object.keys(ACCESSORIES);
export const SLOTS = ['hat', 'face', 'neck'];
