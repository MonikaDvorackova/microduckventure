// What strokes the duck: a small cartoon glove. A mouse drives it under the pointer; on a touch screen the thumb drives
// it from below (the glove is drawn above the thumb, which would hide the stroke otherwise).
//   Hand: the glove, whose finger pads sit in the coat (the cat page's hand, as a toy).
//   BrushRing: in paint mode, a ring of the brush's size and colour lying on the coat.
import * as THREE from 'three';
import { follow, clamp } from './pet.js';

const UP = new THREE.Vector3(0, 1, 0);
const SIZE = 0.84;            // the glove's scale: three fingers span about 2.7 cm on a head 9 cm wide

export class Hand {
  /** mirror: a right hand, leaning the other way (a second thumb's glove). */
  constructor({ scene, camera, mirror = false }) {
    this.camera = camera; this.side = mirror ? -1 : 1;
    const g = this.group = new THREE.Group(); g.visible = false; g.matrixAutoUpdate = false; scene.add(g);
    const glove = new THREE.MeshStandardMaterial({ color: '#fff4e6', roughness: 0.8, metalness: 0 });
    const cuffMat = new THREE.MeshStandardMaterial({ color: '#ff7a59', roughness: 0.72, metalness: 0 });
    // Frame of the glove: the origin is where the finger pads touch; +y out of the back of the hand, +z towards the
    // fingertips, +x to the hand's right. Metres: a hand sized for a 30 cm duck.
    const body = this.body = new THREE.Group(); g.add(body);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), glove); palm.scale.set(0.0168, 0.0088, 0.0178); palm.position.set(0, 0.0100, -0.0305); body.add(palm);
    // the glove's rolled edge, closed by a soft cap: a toy hand, no arm
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.0112, 0.0044, 12, 28), cuffMat); cuff.scale.set(1, 0.66, 1); cuff.position.set(0, 0.0100, -0.0462); body.add(cuff);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), cuffMat); cap.scale.set(0.0112, 0.0074, 0.0050); cap.position.set(0, 0.0100, -0.0478); body.add(cap);
    const seg = (r, len) => new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 14).rotateX(Math.PI / 2).translate(0, 0, len / 2), glove);
    this.fingers = [];
    for (const [x, len, z] of [[-0.0108, 0.0215, -0.0180], [0, 0.0240, -0.0165], [0.0108, 0.0220, -0.0180]]) {
      const knuckle = new THREE.Group(); knuckle.position.set(x, 0.0090, z); body.add(knuckle);
      const l1 = len * 0.56, l2 = len * 0.44;
      knuckle.add(seg(0.0054, l1));
      const mid = new THREE.Group(); mid.position.set(0, 0, l1); knuckle.add(mid); mid.add(seg(0.0051, l2));
      this.fingers.push({ knuckle, mid, splay: x * 9 });
    }
    const thumb = new THREE.Group(); thumb.position.set(-0.0135, 0.0082, -0.0345); thumb.rotation.y = -0.95; body.add(thumb);
    body.scale.x = -this.side;  // a left hand: it comes in from the right of the screen, thumb towards the viewer
    thumb.add(seg(0.0057, 0.0125));
    const tmid = new THREE.Group(); tmid.position.set(0, 0, 0.0125); tmid.rotation.y = 0.45; thumb.add(tmid); tmid.add(seg(0.0054, 0.0080));
    this.thumb = thumb;
    // state
    this.alpha = 0; this.on = 0; this.s = 0.5; this.n = new THREE.Vector3(0, 1, 0); this.wrist = 0.3; this.curl = 0.35; this.pitch = 0.2;
    this.pos = new THREE.Vector3(); this.prev = new THREE.Vector3(); this.t = 0; this.lat = 0; this.ready = false;
    this.shadow = new THREE.Vector4(0, 0, 0, 0.03); this.shade = 0;
    this._x = new THREE.Vector3(); this._y = new THREE.Vector3(); this._z = new THREE.Vector3(); this._a = new THREE.Vector3(); this._m = new THREE.Matrix4();
  }

  /**
   * show: a mouse is over the room and the glove is wanted. ray: the pointer's ray. contact: the pointer's Contact or
   * null. reach: distance from the camera at which the hand waits when it touches nothing. lift: how far above the
   * skin the pads rest (part of the coat's length). pressed: the button is down. upright: the glove stands up the
   * screen, its cuff towards the thumb that drives it from below. scale: its size (1: a mouse's).
   */
  update(dt, { show, ray, contact, reach, lift = 0.002, pressed = false, upright = false, scale = 1 }) {
    this.t += dt;
    this.alpha = follow(this.alpha, show ? 1 : 0, dt, show ? 0.07 : 0.11);
    const g = this.group; g.visible = this.alpha > 0.06;
    if (!show || !ray) { this.shade = 0; this.ready = false; return; }
    const touching = !!(contact && contact.touching), cam = this.camera;
    this.on = follow(this.on, touching ? 1 : 0, dt, touching ? 0.045 : 0.085);
    // where: on the pointer's ray, at the coat when touching, in front of the duck otherwise
    const a = this._a;
    let wantS = reach, wantN = a.copy(ray.direction).multiplyScalar(-0.55).addScaledVector(UP, 0.62).normalize();
    if (touching) {
      const p = this._x.copy(contact.pos).addScaledVector(contact.normal, lift - (contact.depth || 0));
      wantS = p.distanceTo(ray.origin); wantN = a.copy(contact.normal);
    }
    if (!this.ready) { this.s = wantS; this.n.copy(wantN); this.ready = true; this.prev.copy(ray.origin).addScaledVector(ray.direction, this.s); }
    this.s = follow(this.s, wantS, dt, touching ? 0.035 : 0.075);
    this.n.lerp(wantN, -Math.expm1(-dt / 0.07)).normalize();
    this.pos.copy(ray.origin).addScaledVector(ray.direction, this.s);
    // sideways speed as the camera sees it: the wrist trails the fingers
    const vel = this._z.copy(this.pos).sub(this.prev).divideScalar(Math.max(dt, 1e-4)); this.prev.copy(this.pos);
    const right = this._x.set(1, 0, 0).applyQuaternion(cam.quaternion);
    this.lat = follow(this.lat, clamp(vel.dot(right) / 0.25, -1, 1), dt, 0.06);
    this.wrist = follow(this.wrist, -0.38 * this.lat, dt, 0.083);
    // fingers: relaxed and a little curled in the air, flat on the coat, pressed when the button is down
    const press = contact ? contact.pressure : 0;
    this.curl = follow(this.curl, touching ? (pressed ? -0.04 : 0.05 + 0.06 * (1 - press)) : 0.40, dt, 0.06);
    this.pitch = follow(this.pitch, touching ? 0.0 : 0.26, dt, 0.076);
    const glide = contact ? contact.glide || 0 : 0;
    this.fingers.forEach((f, i) => {
      const w = 0.035 * glide * Math.sin(this.t * 9.0 + i * 2.1);                 // the fingers work a little as they stroke
      f.knuckle.rotation.set(0.20 + this.curl + w, f.splay * (0.6 + 0.4 * this.on) * 0.012, 0);
      f.mid.rotation.x = 0.16 + 1.25 * this.curl + w;
    });
    this.thumb.rotation.x = 0.10 + 0.5 * this.curl;
    // frame: y = the surface normal, z = towards the upper left of the screen laid on the surface (the hand comes
    // in from the lower right; a thumb's glove stands nearly upright), turned by the wrist
    const y = this._y.copy(this.n), up = (upright ? this._z.set(-0.20 * this.side, 0.98, 0) : this._z.set(-0.80, 0.60, 0)).applyQuaternion(cam.quaternion);
    const z = up.addScaledVector(y, -up.dot(y)); if (z.lengthSq() < 1e-6) z.set(0, 0, -1).applyQuaternion(cam.quaternion); z.normalize();
    z.applyAxisAngle(y, this.wrist);
    const x = this._x.crossVectors(y, z).normalize();
    const k = SIZE * scale * (0.2 + 0.8 * this.alpha * this.alpha * (3 - 2 * this.alpha));      // it pops in and out
    this._m.makeBasis(x, y, z).scale(a.set(k, k, k)).setPosition(this.pos);
    g.matrix.copy(this._m); g.matrixWorldNeedsUpdate = true;
    this.body.rotation.x = -this.pitch;                                           // in the air the fingers point up a little
    this.body.position.y = 0.010 * (1 - this.on);
    // the soft shadow the hand lays on the coat
    this.shadow.set(this.pos.x, this.pos.y, this.pos.z, 0.030 * scale); this.shade = 0.30 * this.alpha * this.on;
  }
  dispose() { this.group.parent?.remove(this.group); this.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); }
}

/** A ring of the brush's size, lying on the coat where the mouse would paint. */
export class BrushRing {
  constructor({ scene }) {
    const g = this.group = new THREE.Group(); g.visible = false; scene.add(g);
    const mk = (r0, r1, color, opacity) => { const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 56), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); m.renderOrder = 20; g.add(m); return m; };
    this.outer = mk(0.94, 1.08, '#101418', 0.38); this.ring = mk(0.86, 1.0, '#ffffff', 0.95);
    this._q = new THREE.Quaternion(); this._z = new THREE.Vector3(0, 0, 1);
  }
  /** hit: { point, normal } in world space, or null. radius in metres. color: any CSS colour. */
  update(hit, radius, color, lift = 0.004) {
    const g = this.group; g.visible = !!hit; if (!hit) return;
    g.position.copy(hit.point).addScaledVector(hit.normal, lift);
    g.quaternion.copy(this._q.setFromUnitVectors(this._z, hit.normal));
    g.scale.setScalar(radius);
    this.ring.material.color.set(color);
  }
  dispose() { this.group.parent?.remove(this.group); }
}
