import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const Z = new THREE.Vector3(0, 0, 1);

/** src: a URL of the .glb, or its bytes (Uint8Array) when the page carries the duck inside itself. */
export async function loadDuckFactory(src) {
  const gltf = typeof src === 'string' ? await new GLTFLoader().loadAsync(src)
    : await new GLTFLoader().parseAsync(src.buffer.slice(src.byteOffset, src.byteOffset + src.byteLength), '');
  const rig = gltf.parser.json.extras;
  const zoneOf = (name) => name;      // materials are named after their paint zone
  return function createDuck() {
    const root = gltf.scene.clone(true);
    const nodes = {}; const meshes = [];
    const mats = {};
    root.traverse((o) => {
      nodes[o.name] = o;
      if (o.isMesh) {
        const zone = zoneOf(o.material.name);
        if (!mats[zone]) {
          mats[zone] = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: zone === 'parts' || zone === 'eyes' ? 0.7 : 0.5, metalness: 0, side: THREE.DoubleSide });
          mats[zone].name = zone;
        }
        o.material = mats[zone]; o.userData.zone = zone;
        meshes.push(o);
      }
    });
    const joints = {};
    for (const j of rig.joints) {
      const node = nodes[j.node], rest = node.quaternion.clone(), q = new THREE.Quaternion();
      const joint = {
        node, range: j.range, value: 0, default: j.default,
        set(a) { this.value = a; node.quaternion.copy(rest).multiply(q.setFromAxisAngle(Z, a)); },
      };
      joint.set(j.default); joints[j.name] = joint;
    }
    const attach = {};
    for (const a of rig.attach_points) attach[a.name.replace(/^attach_/, '')] = nodes[a.name];
    return { root, joints, attach, meshes, rig, materials: mats };
  };
}
