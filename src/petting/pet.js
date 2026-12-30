// From pointers to contacts: each finger (or the mouse) becomes a pad on the duck with a pressure, a smoothed
// velocity, a dent depth and a skin drag, all on the cat simulator's time constants (NOTES.md, points 3 to 5).
import * as THREE from 'three';

export const follow = (a, b, dt, tau) => a + (b - a) * -Math.expm1(-dt / tau);
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Damped spring, semi-implicit, sub-stepped at 160 Hz like the cat's. s[name], s[vname]. */
export function spring(s, name, vname, target, dt, hz, damp) {
  const n = Math.max(1, Math.ceil(160 * dt)), h = dt / n, w = 2 * Math.PI * hz;
  for (let i = 0; i < n; i++) { s[vname] += (w * w * (target - s[name]) - 2 * w * damp * s[vname]) * h; s[name] += h * s[vname]; }
}

const HELD = 0.90;            // pressure of a resting hand
const REF = 0.15;             // metres: one "body width" of the cat's units, at duck scale
const PAD = { mouse: 0.0105, touch: 0.0115, pen: 0.007 };

class Contact {
  constructor(id, type) {
    this.id = id; this.type = type; this.pos = new THREE.Vector3(); this.normal = new THREE.Vector3(0, 1, 0);
    this.travel = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.dir = new THREE.Vector3(1, 0, 0);
    this.drag = new THREE.Vector3(); this.dragV = new THREE.Vector3();
    this.pressure = 0; this.load = 0; this.loadV = 0; this.depth = 0; this.glide = 0; this.held = 0; this.radius = PAD[type] || PAD.mouse;
    this.touching = false; this.node = null; this.zone = null; this.mesh = null; this.local = new THREE.Vector3(); this.speed = 0; this.dentRadius = 1.7;
  }
}

export class Petting {
  constructor({ duck, fur, picker, camera, canvas, stage, brain = null }) {
    Object.assign(this, { duck, fur, picker, camera, canvas, stage, brain });
    this.inv = new THREE.Matrix4(); this.tmp = new THREE.Vector3(); this.tmp2 = new THREE.Vector3(); this.hover = null; this.headCentre = new THREE.Vector3();
    this.contacts = new Map(); this.list = [];
    this.hitOf = new Map();            // pointer id -> what is under it this frame (or null)
    this.ray = new THREE.Ray(); this.ndc = new THREE.Vector2(); this.rc = new THREE.Raycaster();
    this.mode = 'pet';                 // 'pet' | 'paint'
    this.onPointer = null;             // hook: (pointer, hit) for every pointer, every frame (painting)
    this.spin = { id: null, x: 0 };
    this.stats = { strokeMetres: 0 };
  }

  rayAt(x, y) {
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set((x / r.width) * 2 - 1, -(y / r.height) * 2 + 1);
    this.rc.setFromCamera(this.ndc, this.camera);
    return this.rc.ray;
  }

  /**
   * How far the coat as drawn can stand beyond the shell's outline, in CSS pixels (0 without a coat). The picker only
   * knows the shell; a long, puffed coat stands out by a third of the head at computer size.
   */
  coatPx() {
    if (!(this.fur && this.fur.on !== false && this.fur.kind !== 'none' && this.fur.shared)) return 0;
    const r = this.canvas.getBoundingClientRect();
    return this.fur.shared.uLength.value * 1.3 * r.height * this.camera.projectionMatrix.elements[5] / (2 * Math.max(0.05, this.camera.position.distanceTo(this.stage.target)));
  }

  tipHit(p, tr, dt) {
    const m = this.coatPx() * 0.8; if (m < 3) return null;          // about where the tips are seen (a press is given more: near())
    const reach = m * 1.05, t = tr.tip || (tr.tip = { ux: 0, uy: 0, d: 0, on: false, fx: -1e9, fy: -1e9, age: 1 });
    const furry = (ux, uy, d) => { const h = this.picker.cast(this.rayAt(p.x + ux * d, p.y + uy * d)); return h && h.zone === 'shell' ? h : null; };
    let best = null, hi = 0, lo = 0;
    if (t.on) {                                                    // along the kept direction: just past the last distance, or at full reach
      hi = Math.min(reach, t.d + 3); best = furry(t.ux, t.uy, hi);
      if (best) { if (t.d > 5 && !furry(t.ux, t.uy, t.d - 4)) lo = t.d - 4; } else { lo = hi; hi = reach; best = lo < hi ? furry(t.ux, t.uy, hi) : null; }
    } else { t.age += dt; if (t.age < 0.05 || (Math.hypot(p.x - t.fx, p.y - t.fy) < Math.max(4, m * 0.25) && t.age < 0.25)) return null; }
    if (!best) {
      lo = 0;
      search: for (const k of [0.35, 0.7, 1.05]) for (let i = 0; i < 8; i++) {
        const a = (i + (k > 0.5 && k < 1 ? 0.5 : 0)) * Math.PI / 4, ux = Math.cos(a), uy = Math.sin(a), h = furry(ux, uy, m * k);
        if (h) { t.ux = ux; t.uy = uy; hi = m * k; best = h; break search; }
      }
      if (!best) { t.on = false; t.fx = p.x; t.fy = p.y; t.age = 0; return null; }
      t.on = true;
    }
    for (let i = 0; i < 6 && hi - lo > 0.75; i++) { const mid = (lo + hi) / 2, h = furry(t.ux, t.uy, mid); if (h) { hi = mid; best = h; } else lo = mid; }
    t.d = hi;
    // a nearer outline point to one side: turn the kept direction towards it (the next frame refines it)
    if (hi > 4) for (const w of [0.6, -0.6]) {
      const c = Math.cos(w), n = Math.sin(w), ux = t.ux * c - t.uy * n, uy = t.ux * n + t.uy * c, h = furry(ux, uy, hi - 1.5);
      if (h) { t.ux = ux; t.uy = uy; t.d = hi - 1.5; best = h; break; }
    }
    best.tip = Math.min(1, t.d / m); return best;
  }

  /**
   * True when a press at (x, y) lands close beside the duck: a thumb that starts a stroke just off the fur must not
   * turn the cushion. A finger gets a wide margin (about a sixth of the screen's short side), a mouse a small one,
   * and so does the glove a thumb drives ('glove': it is seen, as a mouse's is).
   */
  near(x, y, type) {
    const r = this.canvas.getBoundingClientRect();
    // the margin is never less than the coat's reach on screen
    const coat = this.coatPx();
    const m = Math.max(coat > 0 ? coat + 6 : 0, type === 'mouse' ? 22 : type === 'glove' ? 30 : Math.max(46, Math.min(84, 0.16 * Math.min(r.width, r.height))));
    for (const [k, n, a0] of [[1, 12, 0], [0.62, 8, 0.39], [0.3, 6, 0.2]]) for (let i = 0; i < n; i++) { const a = a0 + i * 2 * Math.PI / n; if (this.picker.cast(this.rayAt(x + Math.cos(a) * m * k, y + Math.sin(a) * m * k))) return true; }
    return false;
  }

  /**
   * 'duck' or 'room': what a press is for. Where the press itself landed decides. A thumb that drives the glove above
   * it (track.lift0 pixels) strokes when the duck is under the thumb or under the glove, or the glove close beside it.
   */
  startOf(p, tr, hit) {
    const has = tr.x0 !== undefined, x = has ? tr.x0 : p.x, y = has ? tr.y0 : p.y, up = has ? tr.lift0 || 0 : 0;
    if ((has ? this.picker.cast(this.rayAt(x, y)) : hit) || this.near(x, y, up ? 'glove' : p.type)) return 'duck';
    return up && (this.picker.cast(this.rayAt(x, y - up)) || this.near(x, y - up, 'glove')) ? 'duck' : 'room';
  }

  update(dt, pointers) {
    const seen = new Set(), stage = this.stage; let hover = null;
    this.hitOf.clear();
    this.duck.root.updateWorldMatrix(true, true);
    let spinning = false;
    for (const p of pointers) {
      const hit = this.picker.cast(this.rayAt(p.x, p.y));
      this.hitOf.set(p.id, hit);
      const tr = p.track;
      // where the press itself landed decides (not the smoothed position, which still trails a fast mouse)
      if (p.down && tr.startedOn === null) tr.startedOn = this.startOf(p, tr, hit);
      // a drag that starts beside the duck turns the cushion
      if (p.down && tr.startedOn === 'room') {
        if (this.spin.id === p.id) { const dx = p.x - this.spin.x; stage.yaw += dx * 0.0085; stage.yawV = follow(stage.yawV, dx * 0.0085 / dt, dt, 0.05); }
        this.spin.id = p.id; this.spin.x = p.x; spinning = true; continue;
      }
      if (this.onPointer) this.onPointer(p, hit);
      if (this.mode === 'paint' && p.type === 'mouse' && !p.down) { const c0 = this.contacts.get(p.id); if (c0) c0.touching = false; continue; }   // a hovering brush does not touch
      let c = this.contacts.get(p.id);
      const on = hit || (this.mode === 'pet' ? this.tipHit(p, tr, dt) : null);     // the shell, or the coat's tips beyond it
      if (!on) {
        if (c) c.touching = false;
        if ((p.type === 'mouse' || p.lift) && this.brain) hover = this.hoverOf(this.rayAt(p.x, p.y));      // a glove in the air: the duck looks at it
        continue;
      }
      if (!c) { c = new Contact(p.id, p.type); this.contacts.set(p.id, c); }
      seen.add(p.id);
      // travel is measured on the surface (in the part's own frame): a head that moves under a still finger is stroked too
      const loc = this.tmp.copy(on.point).applyMatrix4(this.inv.copy(on.mesh.matrixWorld).invert());
      const jump = !c.touching || c.mesh !== on.mesh || c.local.distanceTo(loc) > 0.05;
      // on the tips the contact is an outline point, found to a pixel: eased, so that it glides
      if (on.tip && !jump) on.point.copy(loc.copy(c.local).lerp(this.tmp2.copy(on.point).applyMatrix4(this.inv), -Math.expm1(-dt / 0.04))).applyMatrix4(on.mesh.matrixWorld);
      if (jump) { c.travel.set(0, 0, 0); c.vel.set(0, 0, 0); c.held = 0; }
      else { c.travel.copy(loc).sub(c.local); const l = c.travel.length(); c.travel.transformDirection(on.mesh.matrixWorld).multiplyScalar(l); }
      c.local.copy(loc);
      c.pos.copy(on.point); c.normal.copy(on.normal); c.mesh = on.mesh; c.node = on.node; c.zone = on.zone; c.touching = true;
      c.want = (p.force === null || p.force === undefined ? (p.down || p.type !== 'mouse' ? HELD : 0.72) : 0.86 + 0.13 * p.force) * (on.tip ? 1 - 0.7 * on.tip : 1);     // the tips are only brushed
    }
    if (!spinning) {
      this.spin.id = null;
      stage.yaw += stage.yawV * dt; stage.yawV *= Math.exp(-dt / 0.35);      // the cushion coasts to a stop
    }
    const list = this.list; list.length = 0;
    for (const [id, c] of this.contacts) {
      const on = c.touching && seen.has(id);
      if (!on) { c.touching = false; c.travel.set(0, 0, 0); c.held = 0; } else c.held += dt;
      const want = on ? c.want : 0;
      c.pressure = follow(c.pressure, want, dt, want > c.pressure ? 0.037 : 0.060);
      const v = c.travel.length() / dt; c.speed = follow(c.speed, v, dt, 0.057);
      c.vel.lerp(c.travel.clone().divideScalar(dt), -Math.expm1(-dt / 0.057));
      const sp = c.vel.length() / REF, moving = Math.tanh(6.6 * sp);
      if (sp > 0.006) c.dir.lerp(c.vel.clone().normalize(), c.glide < 0.01 ? 1 : -Math.expm1(-dt / 0.043)).normalize();
      c.glide = follow(c.glide, on ? moving : 0, dt, on ? 0.071 : 0.13);
      // the skin is dragged with the stroke and springs back (4.9 Hz, 0.81)
      const soft = c.zone === 'shell' && this.fur.on ? 1 : 0;
      const pull = 0.0032 * moving * c.pressure * soft;
      for (const k of ['x', 'y', 'z']) {
        const s = { x: c.drag[k], v: c.dragV[k] }; spring(s, 'x', 'v', c.dir[k] * pull, dt, 4.9, 0.81); c.drag[k] = s.x; c.dragV[k] = s.v;
      }
      // the dent under the pad (4.35 Hz, 0.83)
      const p = c.pressure;
      spring(c, 'load', 'loadV', 0.77 * Math.pow(p, 0.75) + 0.23 * smooth(0.56, 1, p), dt, 4.35, 0.83);
      c.depth = Math.max(0, c.load) * 0.0034 * soft;
      this.stats.strokeMetres += c.travel.length();
      if (!on && c.pressure < 0.01 && Math.abs(c.load) < 0.01 && c.drag.length() < 1e-5) { this.contacts.delete(id); continue; }
      list.push(c);
    }
    if (this.brain) this.brain.update(dt, list, hover);
    this.fur.update(dt, list);
  }

  /** A hand near the duck but not on it: where it is, seen from the head (the duck looks at it). */
  hoverOf(ray) {
    const b = this.brain.body, head = b.headNode.getWorldPosition(this.headCentre);
    const p = ray.closestPointToPoint(head, new THREE.Vector3());
    const dist = p.distanceTo(head); if (dist > 0.30) return null;
    p.addScaledVector(ray.direction, -0.10);                        // a hand floats in front of the duck, not through it
    b.rootNode.worldToLocal(p); const h = b.rootNode.worldToLocal(head.clone()); p.sub(h);
    const k = 1 - smooth(0.14, 0.30, dist);
    return { yaw: Math.atan2(p.x, Math.max(0.02, p.z)) * k, pitch: -Math.atan2(p.y, Math.hypot(p.x, p.z)) * k * 0.7 };
  }
}
