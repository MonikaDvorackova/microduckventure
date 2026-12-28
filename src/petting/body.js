// The duck answers with its real joints: 4 in the neck and head, 5 per leg. The trunk can sink, sway and lean
// while a small numeric IK keeps both soles planted. Every channel goes through a damped spring (0.8 to 0.9),
// as in the cat study: soft, one hint of overshoot, never a bounce.
import * as THREE from 'three';
import { follow, spring, clamp, smooth } from './pet.js';

const HEAD = ['neck_pitch', 'head_pitch', 'head_yaw', 'head_roll'];
const LEG = ['hip_yaw', 'hip_roll', 'hip_pitch', 'knee', 'ankle'];
const UP = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler(0, 0, 0, 'YXZ');

function solve4(A, b) {            // Gaussian elimination, 4x4, in place
  for (let i = 0; i < 4; i++) {
    let p = i; for (let r = i + 1; r < 4; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    const d = A[i][i] || 1e-12;
    for (let r = i + 1; r < 4; r++) { const f = A[r][i] / d; for (let c = i; c < 4; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; }
  }
  const x = [0, 0, 0, 0];
  for (let i = 3; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < 4; c++) s -= A[i][c] * x[c]; x[i] = s / (A[i][i] || 1e-12); }
  return x;
}

export class DuckBody {
  constructor(duck) {
    this.duck = duck; const J = duck.joints;
    const root = this.rootNode = duck.model || duck.root;
    this.base = {}; for (const j of duck.rig.joints) this.base[j.name] = j.default;
    for (const n in J) { if (this.base[n] === undefined) this.base[n] = J[n].value || 0; J[n].set(this.base[n]); }
    this.rootPos = root.position.clone(); this.rootQuat = root.quaternion.clone();
    root.updateWorldMatrix(true, true);
    const parentInv = new THREE.Matrix4().copy(root.parent.matrixWorld).invert();
    this.legs = ['left', 'right'].map((side) => {
      const foot = duck.attach[`palm_${side}`];
      const names = LEG.map((n) => `${side}_${n}`);
      const pos = foot.getWorldPosition(new THREE.Vector3()).applyMatrix4(parentInv);       // in the cushion's frame
      const quat = foot.getWorldQuaternion(new THREE.Quaternion()).premultiply(root.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
      return { side, foot, names, hip: J[names[0]].node, rest: pos.clone(), target: pos.clone(), lift: 0, quat0inv: quat.invert(), a: names.slice(1).map((n) => this.base[n]), yaw: 0 };
    });
    // trunk channels (metres, radians) relative to the standing pose, each with its own spring
    this.trunk = { x: 0, y: 0, z: 0, pitch: 0, roll: 0, yaw: 0 }; this.trunkV = { x: 0, y: 0, z: 0, pitch: 0, roll: 0, yaw: 0 };
    this.head = { neck_pitch: 0, head_pitch: 0, head_yaw: 0, head_roll: 0 }; this.headV = { neck_pitch: 0, head_pitch: 0, head_yaw: 0, head_roll: 0 };
    this.want = { trunk: { x: 0, y: 0, z: 0, pitch: 0, roll: 0, yaw: 0 }, head: { neck_pitch: 0, head_pitch: 0, head_yaw: 0, head_roll: 0 }, lift: [0, 0] };
    this.liftS = [{ x: 0, v: 0 }, { x: 0, v: 0 }];
    this.headNode = J.head_roll.node; this.trunkNode = root.children[0] || root;
    this.ikError = 0;
    // signs, measured on the model instead of assumed: which way does +head_roll tip the top of the head, and
    // which way does the head's local +y point (the duck's left is +x in its root frame)
    const hat = duck.attach.hat, inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const at = () => { root.updateWorldMatrix(true, true); return hat.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv); };
    const p0 = at(); J.head_roll.set(this.base.head_roll + 0.2); const p1 = at(); J.head_roll.set(this.base.head_roll);
    J.head_yaw.set(this.base.head_yaw + 0.2); const beak = duck.attach.mouth_tip; root.updateWorldMatrix(true, true);
    const b1 = beak.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv); J.head_yaw.set(this.base.head_yaw); root.updateWorldMatrix(true, true);
    const b0 = beak.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
    const yAxis = new THREE.Vector3(0, 1, 0).transformDirection(this.headNode.matrixWorld).transformDirection(inv);
    const zAxis = new THREE.Vector3(0, 0, 1).transformDirection(this.headNode.matrixWorld).transformDirection(inv);
    this.sign = { roll: Math.sign(p1.x - p0.x) || 1, yaw: Math.sign(b1.x - b0.x) || 1, headY: Math.sign(yAxis.x) || 1, headZback: Math.sign(-zAxis.z) || 1 };
  }

  /** A push on one channel (a head joint or a trunk channel): it swings and its spring brings it back. */
  kick(channel, speed) { if (channel in this.headV) this.headV[channel] += speed; else if (channel in this.trunkV) this.trunkV[channel] += speed; }

  /** Call once per frame after filling this.want. */
  apply(dt) {
    const J = this.duck.joints, root = this.rootNode, w = this.want;
    for (const k in this.trunk) { const s = { x: this.trunk[k], v: this.trunkV[k] }; spring(s, 'x', 'v', w.trunk[k], dt, k === 'y' ? 3.4 : 2.9, 0.84); this.trunk[k] = s.x; this.trunkV[k] = s.v; }
    for (const k of HEAD) {
      const s = { x: this.head[k], v: this.headV[k] }; spring(s, 'x', 'v', w.head[k], dt, 3.6, 0.8); this.head[k] = s.x; this.headV[k] = s.v;
      const r = J[k].range; J[k].set(clamp(this.base[k] + s.x, r[0], r[1]));
    }
    const t = this.trunk;
    root.position.set(this.rootPos.x + t.x, this.rootPos.y + t.y, this.rootPos.z + t.z);
    root.quaternion.copy(this.rootQuat).multiply(q1.setFromEuler(e1.set(t.pitch, t.yaw, t.roll)));
    root.updateWorldMatrix(true, false);
    for (let i = 0; i < 2; i++) {
      const leg = this.legs[i]; spring(this.liftS[i], 'x', 'v', w.lift[i], dt, 5.5, 0.75);
      leg.target.copy(leg.rest); leg.target.y += Math.max(0, this.liftS[i].x);
      this.solveLeg(leg);
    }
    root.updateWorldMatrix(false, true);
  }

  residual(leg, out) {
    leg.hip.updateWorldMatrix(false, true);
    const parent = this.rootNode.parent;
    v1.copy(leg.target).applyMatrix4(parent.matrixWorld);
    leg.foot.getWorldPosition(v2);
    out[0] = v2.x - v1.x; out[1] = v2.y - v1.y; out[2] = v2.z - v1.z;
    // sole flat: its up axis stays up
    leg.foot.getWorldQuaternion(q2); parent.getWorldQuaternion(q1);
    q2.premultiply(q1.invert()).multiply(leg.quat0inv);
    v1.copy(UP).applyQuaternion(q2);
    out[3] = v1.x * 0.02; out[4] = v1.z * 0.02;
    return out;
  }

  solveLeg(leg) {
    const J = this.duck.joints, names = leg.names, a = leg.a, h = 1e-3;
    const set = () => { for (let k = 0; k < 4; k++) { const j = J[names[k + 1]]; j.set(clamp(a[k], j.range[0], j.range[1])); } };
    J[names[0]].set(this.base[names[0]] + leg.yaw);
    const e = [0, 0, 0, 0, 0], ek = [0, 0, 0, 0, 0], Jm = [[], [], [], [], []];
    for (let it = 0; it < 3; it++) {
      set(); this.residual(leg, e);
      const err = Math.hypot(e[0], e[1], e[2]);
      if (err < 2e-5 && Math.hypot(e[3], e[4]) < 2e-5) break;
      for (let k = 0; k < 4; k++) { a[k] += h; set(); this.residual(leg, ek); a[k] -= h; for (let r = 0; r < 5; r++) Jm[r][k] = (ek[r] - e[r]) / h; }
      const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], b = [0, 0, 0, 0];
      for (let i = 0; i < 4; i++) { for (let j = 0; j < 4; j++) { let s = 0; for (let r = 0; r < 5; r++) s += Jm[r][i] * Jm[r][j]; A[i][j] = s; } A[i][i] += 1e-8; let s = 0; for (let r = 0; r < 5; r++) s += Jm[r][i] * e[r]; b[i] = -s; }
      const dp = solve4(A, b);
      for (let k = 0; k < 4; k++) { a[k] += clamp(dp[k], -0.25, 0.25); const r = J[names[k + 1]].range; a[k] = clamp(a[k], r[0], r[1]); }
    }
    set(); this.residual(leg, e); this.ikError = Math.max(this.ikError * 0.98, Math.hypot(e[0], e[1], e[2]));
  }
}

/**
 * The duck's mind: turns contacts into wishes for the body. Additive layers:
 * compliance (it gives under the hand), lean-in (it pushes back into the hand after a moment), following the
 * stroke, attention to a hovering hand, idle life, and joy (a wiggle, then a little dance at the top).
 */
export class DuckBrain {
  constructor(body, { onEvent = null } = {}) {
    this.body = body; this.onEvent = onEvent || (() => {});
    this.boopT = 0;
    this.t = 0; this.joy = 0; this.calm = 0; this.attention = 0; this.look = { yaw: 0, pitch: 0, until: 0, next: 2 };
    this.s = { load: 0, loadV: 0, bulk: 0, bulkV: 0, lift: 0, liftV: 0, held: 0, side: 0, fore: 0, strokeX: 0, strokeZ: 0, bodyLoad: 0, bodyLoadV: 0, bodySide: 0 };
    this.dance = { t: -1, kind: 0 }; this.wiggle = 0; this.tickle = [0, 0]; this.celebrations = 0; this.hover = null;
    this.inv = new THREE.Matrix4(); this.p = new THREE.Vector3(); this.d = new THREE.Vector3();
  }

  /** A tap on the beak. */
  boop() { this.boopT = 0.42; }
  /** hover: null or { yaw, pitch } direction of a hand near the duck but not on it, in the duck's frame */
  update(dt, contacts, hover = null) {
    const b = this.body, w = b.want, s = this.s; this.t += dt; const t = this.t;
    for (const k in w.trunk) w.trunk[k] = 0; for (const k in w.head) w.head[k] = 0; w.lift[0] = w.lift[1] = 0;
    let headP = 0, bodyP = 0, side = 0, fore = 0, glide = 0, bside = 0, sx = 0, sz = 0, touching = 0, soft = 0;
    const root = b.rootNode;
    for (const c of contacts) {
      if (!c.touching) continue; touching++;
      const onHead = c.node === 'jaw_soft';
      if (onHead) {
        // where on the head, in the head's own frame: x up, y lateral, z towards the back
        this.p.copy(c.pos).applyMatrix4(this.inv.copy(b.headNode.matrixWorld).invert());
        this.d.copy(c.vel).transformDirection(this.inv).multiplyScalar(c.vel.length());
        headP = Math.max(headP, c.pressure); side += clamp(this.p.y * b.sign.headY / 0.04, -1, 1) * c.pressure; fore += clamp(-(this.p.z * b.sign.headZback + 0.02) / 0.05, -1, 1) * c.pressure;
        sx += this.d.y * b.sign.headY; sz += -this.d.z * b.sign.headZback;      // side: + the duck's left, fore/sz: + towards the face
      } else if (c.zone === 'feet') {
        this.tickle[c.node === 'ankle_left' ? 0 : 1] = 1;
      } else {
        this.p.copy(c.pos).applyMatrix4(this.inv.copy(root.matrixWorld).invert());       // duck frame: x left, y up, z forward
        bodyP = Math.max(bodyP, c.pressure); bside += clamp(this.p.x / 0.04, -1, 1) * c.pressure;
      }
      if (c.zone === 'shell') { glide = Math.max(glide, c.glide * Math.min(1, c.pressure * 1.4)); soft++; }   // a hovering mouse (0.72) counts in full
    }
    const p = headP, active = p > 0.025;
    s.held = active ? s.held + dt : 0;
    s.side = follow(s.side, active ? clamp(side, -1, 1) : 0, dt, active ? 0.12 : 0.4); s.fore = follow(s.fore, active ? clamp(fore, -1, 1) : 0, dt, 0.15);
    s.strokeX = follow(s.strokeX, active ? clamp(sx / 0.25, -1, 1) : 0, dt, 0.09); s.strokeZ = follow(s.strokeZ, active ? clamp(sz / 0.25, -1, 1) : 0, dt, 0.09);
    s.bodySide = follow(s.bodySide, bodyP > 0.025 ? clamp(bside, -1, 1) : 0, dt, 0.2);
    spring(s, 'load', 'loadV', 0.77 * Math.pow(p, 0.75) + 0.23 * smooth(0.56, 1, p), dt, 4.35, 0.83);
    spring(s, 'bulk', 'bulkV', p, dt, 2.65, 0.9);
    spring(s, 'lift', 'liftV', active ? smooth(0.19, 0.78, s.held) * Math.sqrt(p) : 0, dt, 2.75, 0.87);
    spring(s, 'bodyLoad', 'bodyLoadV', bodyP, dt, 3.2, 0.85);

    // joy: gentle strokes fill it, it drains when the hand is gone
    const rate = glide * (0.5 + 0.5 * this.calm);
    this.calm = follow(this.calm, touching ? 1 : 0, dt, 1.2);
    this.joy = clamp(this.joy + dt * (0.20 * rate + 0.012 * (soft ? 1 : 0)) - dt * (touching ? 0 : 0.035));
    if (this.joy >= 1 && this.dance.t < 0) { this.dance.t = 0; this.dance.kind = this.celebrations++ % 2; this.onEvent('celebrate', this.dance.kind); }

    // 1. it gives under the hand: the head dips, the legs take the weight
    w.head.head_pitch += 0.09 * s.load * clamp(0.6 + s.fore) - 0.07 * s.load * clamp(-s.fore);     // pressed near the face it nods, near the back it lifts its beak
    w.head.neck_pitch += 0.05 * s.load;
    w.trunk.y -= 0.0042 * s.bulk + 0.0055 * s.bodyLoad;
    w.trunk.pitch += 0.02 * s.bulk;
    // 2. then it pushes back into the hand: rolls and turns its head towards the palm, stretches its neck
    w.head.head_roll += 0.24 * s.side * (0.35 * s.load + 0.65 * s.lift) * b.sign.roll;
    w.head.head_yaw += 0.10 * s.side * s.lift * b.sign.yaw;
    w.head.neck_pitch -= 0.085 * s.lift; w.head.head_pitch -= 0.05 * s.lift;
    w.trunk.y += 0.0030 * s.lift;
    // 3. the head follows the stroke a little, like skin dragged by the hand
    w.head.head_yaw += 0.16 * s.strokeX * s.load * b.sign.yaw; w.head.head_pitch += 0.10 * s.strokeZ * s.load;
    // a hand on the body: it leans into it
    w.trunk.roll += 0.06 * s.bodySide * s.bodyLoad; w.trunk.x += 0.004 * s.bodySide * s.bodyLoad;
    // 4. attention: it looks at a hand that hovers near
    this.hover = hover; this.attention = follow(this.attention, hover && !touching ? 1 : 0, dt, 0.25);
    if (hover) { this.look.yaw = follow(this.look.yaw, clamp(hover.yaw, -0.7, 0.7), dt, 0.18); this.look.pitch = follow(this.look.pitch, clamp(hover.pitch, -0.35, 0.35), dt, 0.18); }
    else if (!touching) {
      // idle: a glance now and then
      if (t > this.look.next) { this.look.ty = (Math.random() - 0.5) * 0.9; this.look.tp = (Math.random() - 0.5) * 0.25; this.look.until = t + 0.9 + Math.random() * 1.6; this.look.next = this.look.until + 1.5 + Math.random() * 4; }
      const on = t < this.look.until;
      this.look.yaw = follow(this.look.yaw, on ? this.look.ty : 0, dt, 0.22); this.look.pitch = follow(this.look.pitch, on ? this.look.tp : 0, dt, 0.25);
    } else { this.look.yaw = follow(this.look.yaw, 0, dt, 0.3); this.look.pitch = follow(this.look.pitch, 0, dt, 0.3); }
    w.head.head_yaw += this.look.yaw * b.sign.yaw; w.head.head_pitch += this.look.pitch; w.head.head_roll += 0.06 * this.attention * Math.sin(t * 0.9);
    // 5. idle life: a slow, slightly irregular breath in the legs
    const phase = t * 1.66 + 0.14 * Math.sin(0.61 * t) + 0.08 * Math.sin(0.37 * t);
    this.breath = Math.sin(phase) + 0.115 * Math.sin(2 * phase - 0.07);
    w.trunk.y += 0.0011 * this.breath; w.head.neck_pitch += 0.012 * this.breath;
    // a tap on the beak: the head recoils, beak up, then nods back
    if (this.boopT > 0) {
      const u = 1 - this.boopT / 0.42; this.boopT -= dt;
      const k = u < 0.38 ? -1 : u < 0.8 ? 0.42 : 0;
      w.head.head_pitch += 0.34 * k; w.head.neck_pitch += 0.12 * k; w.trunk.y += -0.004 * Math.max(0, -k);
    }
    // 6. joy: past 0.55 the hips start to wiggle
    this.wiggle = follow(this.wiggle, smooth(0.5, 0.95, this.joy) * (touching ? 1 : 0.4), dt, 0.3);
    const wg = this.wiggle, ph = t * 2 * Math.PI * 2.6;
    w.trunk.x += 0.0045 * wg * Math.sin(ph); w.trunk.roll += 0.035 * wg * Math.sin(ph); w.trunk.yaw += 0.05 * wg * Math.sin(ph + 1.2);
    w.head.head_roll += -0.05 * wg * Math.sin(ph - 0.6) * b.sign.roll;
    // tickled feet: the foot steps up
    for (let i = 0; i < 2; i++) { this.tickle[i] = Math.max(0, this.tickle[i] - dt * 3.2); w.lift[i] += 0.012 * smooth(0, 1, this.tickle[i]); if (this.tickle[i] > 0) w.trunk.x += (i === 0 ? -1 : 1) * 0.006 * smooth(0, 1, this.tickle[i]); }
    // 7. the little dance at the top of joy
    const d = this.dance;
    if (d.t >= 0) {
      d.t += dt; const T = 1.9, f = d.t / T, env = Math.sin(Math.min(1, f) * Math.PI) ** 0.6;
      const beat = d.t * 2 * Math.PI * 3.0;
      if (d.kind === 0) {             // bounce and nod
        w.trunk.y += -0.007 * env * (0.5 + 0.5 * Math.cos(beat)); w.head.head_roll += 0.20 * env * Math.sin(beat / 2) * b.sign.roll; w.head.neck_pitch += -0.10 * env; w.trunk.roll += 0.05 * env * Math.sin(beat / 2);
      } else {                        // stomp left, right
        const sL = Math.max(0, Math.sin(beat / 2)), sR = Math.max(0, -Math.sin(beat / 2));
        w.lift[0] += 0.014 * env * sL; w.lift[1] += 0.014 * env * sR; w.trunk.x += 0.008 * env * (sR - sL); w.head.head_yaw += 0.25 * env * Math.sin(beat / 2); w.head.neck_pitch += -0.08 * env;
      }
      if (f >= 1) { d.t = -1; this.joy = 0.3; this.onEvent('settle'); }
    }
    b.apply(dt);
  }
}
