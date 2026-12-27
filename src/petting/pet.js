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
  constructor({ duck, fur, picker, camera, canvas, stage, body = null }) {
    Object.assign(this, { duck, fur, picker, camera, canvas, stage, body });
    this.contacts = new Map(); this.list = [];
    this.ray = new THREE.Ray(); this.ndc = new THREE.Vector2(); this.rc = new THREE.Raycaster();
    this.mode = 'pet';                 // 'pet' | 'paint'
    this.onStroke = null;              // paint hook: (contact, hit, pointer)
    this.spin = { id: null, x: 0 };
    this.stats = { strokeMetres: 0 };
  }

  rayAt(x, y) {
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set((x / r.width) * 2 - 1, -(y / r.height) * 2 + 1);
    this.rc.setFromCamera(this.ndc, this.camera);
    return this.rc.ray;
  }

  update(dt, pointers) {
    const seen = new Set(), stage = this.stage;
    this.duck.root.updateWorldMatrix(true, true);
    let spinning = false;
    for (const p of pointers) {
      const hit = this.picker.cast(this.rayAt(p.x, p.y));
      const tr = p.track;
      if (p.down && tr.startedOn === null) tr.startedOn = hit ? 'duck' : 'room';
      // a drag that starts beside the duck turns the cushion
      if (p.down && tr.startedOn === 'room') {
        if (this.spin.id === p.id) { const dx = p.x - this.spin.x; stage.yaw += dx * 0.0085; stage.yawV = follow(stage.yawV, dx * 0.0085 / dt, dt, 0.05); }
        this.spin.id = p.id; this.spin.x = p.x; spinning = true; continue;
      }
      if (this.mode !== 'pet') { if (this.onStroke) this.onStroke(p, hit); continue; }
      let c = this.contacts.get(p.id);
      if (!hit) { if (c) c.touching = false; continue; }
      if (!c) { c = new Contact(p.id, p.type); this.contacts.set(p.id, c); }
      seen.add(p.id);
      const jump = !c.touching || c.mesh !== hit.mesh || c.pos.distanceTo(hit.point) > 0.05;
      if (jump) { c.travel.set(0, 0, 0); c.vel.set(0, 0, 0); c.held = 0; }
      else c.travel.copy(hit.point).sub(c.pos);
      c.pos.copy(hit.point); c.normal.copy(hit.normal); c.mesh = hit.mesh; c.node = hit.node; c.zone = hit.zone; c.touching = true;
      c.want = p.force === null || p.force === undefined ? (p.down || p.type !== 'mouse' ? HELD : 0.72) : 0.86 + 0.13 * p.force;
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
    if (this.body) this.body.update(dt, list);
    this.fur.update(dt, list);
  }
}
