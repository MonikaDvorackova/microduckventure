# Light Microduck asset

Made on 27 Dec 2026 for the game (now MicroDuckventure) and its petting room.
Real visual meshes of the real robot only (no collision meshes, nothing generated), merged per rigid body and decimated.

| File | What |
|---|---|
| `duck.glb` | The duck: glTF 2.0 binary, 1.27 MB (1,272,748 bytes), 34,818 triangles, 36,905 vertices, 15 meshes, 23 draw calls |
| `duck.json` | The rig data as plain JSON (same object as the GLB's top-level `extras`): joints, default pose, attach points, paint zones |
| `preview.png` | The GLB rendered in three.js (GLTFLoader), standing pose, attach frames drawn, shell zone tinted pink in the first view |
| `LICENSE` | Apache 2.0, copied from the source repo |

Checked: loads in three.js r-current `GLTFLoader` (headless Chromium), and the Khronos glTF validator reports 0 errors and
0 warnings. No extension is used (plain float32 positions and normals, 8-bit vertex colours, 16-bit indices), so a
hand-written GLB reader for raw WebGPU needs about 60 lines. No textures, no UVs, no skin, no animation.

## Scale and axes

- Metres, real size: the duck is about 0.25 m tall. Scale the root node for the giant duck.
- The root node `microduck` turns the robot frame into the glTF frame: **+Y up, +Z forward (the beak), +X the duck's left**.
- Below the root, every node keeps the robot's own body frames (MuJoCo: x forward, y left, z up at the trunk).
- The origin is the `trunk_base` body, inside the body between the hips. It is NOT on the ground: the soles are
  0.1171 m below it in the standing pose and 0.1066 m below it in the rest pose (`trunk_height_above_soles` in
  `duck.json`). Lift the root by that much to stand on y = 0.

## Hierarchy and joints

One node per rigid body, 14 hinge joints. The node transforms in the file are the **rest pose** (all joint angles 0, legs
straight). Each joint node has `extras.joint = {name, axis, range, policy_index}`.

```
microduck (root, axis change only)
└─ trunk_base                      body shell, electronics           attach_wing_left/right, attach_jetpack
   ├─ yaw2roll        left_hip_yaw    [-0.436, 0.524]
   │  └─ hip_l        left_hip_roll   [-0.384, 0.384]
   │     └─ upper_leg_left  left_hip_pitch [-1.571, 1.571]
   │        └─ leg    left_knee       [-1.571, 1.571]
   │           └─ ankle_left  left_ankle [-1.571, 1.571]             attach_palm_left
   ├─ neck            neck_pitch      [-1.571, 1.047]
   │  └─ neck_pitch   head_pitch      [-1.571, 1.571]
   │     └─ yaw_roll_motion  head_yaw [-2.967, 2.967]
   │        └─ jaw_soft  head_roll    [-0.436, 0.436]   (the whole head) attach_hat, attach_mouth_tip
   └─ bearing_roll    right_hip_yaw   [-0.524, 0.436]
      └─ hip_l_2      right_hip_roll  [-0.384, 0.384]
         └─ upper_leg_right  right_hip_pitch [-1.571, 1.571]
            └─ leg_2  right_knee      [-1.571, 1.571]
               └─ ankle_right  right_ankle [-1.571, 1.571]           attach_palm_right
```

Node names are the robot's body names (some are odd: the head is `jaw_soft`, the right hip is `hip_l_2`); use
`duck.json` `joints[i].node` rather than guessing. Ranges are in radians.

**To set a joint angle `a`**: every joint turns about its node's local **z axis** (`axis` is always `[0, 0, 1]`), so

```js
node.quaternion.copy(restQuaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a));
```

where `restQuaternion` is the node's rotation as loaded. Keep the rest rotations; never overwrite them.

The beak does not open: the jaw has no joint on the robot (it is part of the head body).

**Standing pose** (`default_pose` in `duck.json`, in `policy_index` order, the pose the real walking policy uses):
`[0, -0.0873, -0.4579, -0.0049, 0.4530, 0.3491, 0.3491, 0, 0, 0, 0.0873, 0.4579, 0.0049, -0.4530]`.
Order: left leg (hip_yaw, hip_roll, hip_pitch, knee, ankle), neck_pitch, head_pitch, head_yaw, head_roll, right leg (same
five). The left and right leg angles have opposite signs for the same motion (mirror the sign when you copy a leg).
Useful signs, from the standing pose: head_yaw + turns the head to its left; neck_pitch and head_pitch + tip forward
and down; left_hip_pitch more negative with left_knee more positive lifts the left foot (see `preview.png` makers'
sheet in `duck-game/shots/gltf/sheet.png`, "look" pose).

Minimal three.js use (this is the code that made `preview.png`):

```js
const gltf = await new GLTFLoader().loadAsync('assets/duck/duck.glb');
const rig = gltf.parser.json.extras;                 // or fetch duck.json
const node = {}; gltf.scene.traverse(o => { node[o.name] = o; if (o.isMesh) o.material.vertexColors = true; });
const rest = Object.fromEntries(rig.joints.map(j => [j.name, node[j.node].quaternion.clone()]));
const Z = new THREE.Vector3(0, 0, 1), q = new THREE.Quaternion();
function setJoint(name, a) { const j = rig.joints.find(j => j.name === name);
  node[j.node].quaternion.copy(rest[name]).multiply(q.setFromAxisAngle(Z, a)); }
rig.joints.forEach(j => setJoint(j.name, j.default));
gltf.scene.position.y = rig.trunk_height_above_soles.standing_default_pose;
```

## Attach points

Empty nodes (no mesh), children of the body they ride on, so they follow the animation. In the rest pose each attach
frame is aligned with the duck: **local x forward, y to the duck's left, z up**. Positions below are in the duck frame
(x forward, y left, z up, metres) relative to the trunk origin, rest pose.

| Node | Parent | Position | Where |
|---|---|---|---|
| `attach_palm_left` | `ankle_left` | (-0.032, 0.050, -0.105) | under the left sole, centre of the foot |
| `attach_palm_right` | `ankle_right` | (-0.032, -0.050, -0.105) | under the right sole |
| `attach_wing_left` | `trunk_base` | (-0.010, 0.032, 0.026) | left flank of the body shell, outward is +y |
| `attach_wing_right` | `trunk_base` | (-0.010, -0.032, 0.026) | right flank, outward is -y (mirror the wing yourself) |
| `attach_jetpack` | `trunk_base` | (-0.046, 0, 0.023) | middle of the back, outward is -x |
| `attach_hat` | `jaw_soft` (head) | (0.073, 0, 0.157) | top of the head shell, +z up |
| `attach_mouth_tip` | `jaw_soft` (head) | (0.086, 0, 0.108) | tip of the beak, +x forward |

Sizes to design against: the body shell is about 81 mm long, 64 mm wide and 42 mm high; a foot is about 60 mm long
and 35 mm wide; the head is about 95 mm long. The back of the body carries a dark battery block just under the
jetpack point.

## Materials and paint

Five materials, one per paint zone, all double-sided (the shells are thin printed parts), base colour white. The
real colours are in the vertex colours (`COLOR_0`), so turn vertex colours on to get the real look, or turn them off
on one material and set its colour to repaint that zone.

| Material | Parts | Real colour |
|---|---|---|
| `shell` | body shell (two halves), top of the head, the two thigh covers | off-white |
| `beak` | beak (lower head shell, jaw, soft mouth) | orange, soft parts lilac |
| `feet` | feet, ankles, soles | orange, yellow soles |
| `eyes` | the ring around the camera lens | yellow |
| `parts` | servos, printed structure, electronics, bearings, lens | greys |

**What takes paint well (for the paint room):** the `shell` zone is the canvas: large, smooth, convex surfaces (top of
the head about 95 x 75 mm, the body, the two thigh covers), and it is where the real duck gets its colour. The beak
and the feet take a flat colour change well but are small and faceted. Leave `parts` alone: servos and brackets are
tiny, dark and busy, paint on them reads as noise.
There are **no UVs**: recolouring per zone works as is; free brush painting needs either per-vertex painting (the
shells have only about 3,500 triangles each, so strokes would be coarse), a projection (triplanar or a decal
projected from the brush), or UVs added later. Ask in an issue if you want an unwrapped, denser shell (for
example a 1024 px atlas for the four shell parts); it is a small change to the script.

## Limits, said plainly

- Decimated from the CAD export (about 815,000 triangles drawn) to 34,818: tiny details (screws, fillets, logos) are
  gone; the shells keep about 3,300 to 4,300 triangles each and look clean at game distance, with slight facets up
  close. A denser head for the petting room close-ups is possible (budget argument of the script).
- Seen in a headless desktop Chromium only; not yet on a phone.
- The duck's head is open at the front (the real one is: a camera with a yellow ring sits there).

## Licence

Meshes from `pollen-robotics/microduck_rl` (`src/mjlab_microduck/robot/microduck`, the Onshape export of the real
Microduck by Pollen Robotics), **Apache License 2.0**, see `LICENSE`. This asset is a modified copy (merged, decimated,
converted); keep the licence file with it and credit "Microduck by Pollen Robotics (Apache 2.0)" in the game's About.
