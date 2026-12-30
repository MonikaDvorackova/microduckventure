
class Track {
  constructor(id, type) { this.id = id; this.type = type; this.samples = []; this.cadence = 16.67; this.down = false; this.x = 0; this.y = 0; this.force = null; this.born = 0; this.over = true; this.startedOn = null; }
  push(ms, x, y) {
    const s = this.samples, a = s[s.length - 1];
    if (a) {
      const d = ms - a.ms;
      if (d < 0 || d > 65) { s.length = 0; this.cadence = 16.67; }
      else if (d < 0.4) s.pop();
      else this.cadence += 0.23 * (Math.min(34, d) - this.cadence);
    }
    s.push({ ms, x, y }); if (s.length > 8) s.shift();
    this.x = x; this.y = y;
  }
  at(ms) {
    const s = this.samples;
    if (s.length < 2) return { x: this.x, y: this.y };
    const delivered = s[s.length - 1].ms;
    if (delivered - ms > 90) return { x: this.x, y: this.y };
    const time = Math.max(ms, delivered) - Math.min(1000 / 60, Math.max(5, this.cadence * 0.81));
    if (time >= delivered) return { x: this.x, y: this.y };
    let i = s.length - 1; while (i > 1 && s[i - 1].ms > time) i--;
    const a = s[i - 1], b = s[i], t = Math.max(0, Math.min(1, (time - a.ms) / (b.ms - a.ms)));
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }
}

export class PointerField {
  /** el: the element that takes the pointers; frame: the element positions are measured in (the canvas). */
  constructor(el, clock = null, frame = el) {
    this.frame = frame;
    this.el = el; this.clock = clock; this.tracks = new Map(); this.listeners = [];
    this.onTap = null;         // (x, y, track) a short press without movement
    this.attached = false;
    // CSS pixels: a finger on a touch screen is read this far above itself (0: under it). The room's glove is driven
    // from below, so that the thumb does not hide what it strokes.
    this.lift = 0;
  }
  /** The lift of a finger at height y. In the lowest band of the view it shrinks, so that the bottom stays in reach. */
  liftAt(y) {
    const L = this.lift; if (!(L > 0)) return 0;
    const h = this.frame.getBoundingClientRect().height || 0;
    return L * (0.25 + 0.75 * Math.max(0, Math.min(1, (h - y) / (1.6 * L))));
  }
  _on(target, type, fn, opts) { target.addEventListener(type, fn, opts); this.listeners.push([target, type, fn, opts]); }
  attach() {
    if (this.attached) return; this.attached = true;
    const el = this.el;
    const pos = (e) => { const r = this.frame.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top, r.width, r.height]; };
    const get = (e, make) => {
      let t = this.tracks.get(e.pointerId);
      if (!t && make) { t = new Track(e.pointerId, e.pointerType || 'mouse'); t.born = e.timeStamp; this.tracks.set(e.pointerId, t); }
      return t;
    };
    const feed = (e, t) => {
      const [x, y] = pos(e);
      const sensed = e.pressure > 0 && (e.pointerType === 'pen' || (e.pointerType === 'touch' && Math.abs(e.pressure - 0.5) > 0.018));
      t.force = sensed ? Math.max(0, Math.min(1, e.pressure)) : null;
      t.push(this.clock ? this.clock() : e.timeStamp, x, y);
    };
    this._on(el, 'pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const t = get(e, true); t.down = true; t.downAt = this.clock ? this.clock() : e.timeStamp; t.moved = 0; t.samples.length = 0; feed(e, t);
      t.x0 = t.x; t.y0 = t.y; t.startedOn = null; t.lift0 = t.type === 'touch' ? this.liftAt(t.y) : 0;
      if (e.pointerType !== 'mouse') { try { el.setPointerCapture(e.pointerId); } catch {} }
      e.preventDefault();
    });
    const move = (e) => {
      const mouse = (e.pointerType || 'mouse') === 'mouse';
      const t = get(e, mouse);           // a mouse pets by hovering; a finger has to be down
      if (!t) return;
      const px = t.x, py = t.y; feed(e, t); t.over = true;
      if (t.down) t.moved += Math.hypot(t.x - px, t.y - py);
    };
    this._on(el, 'pointermove', move); this._on(el, 'pointerenter', move);
    const up = (e) => {
      const t = this.tracks.get(e.pointerId); if (!t) return;
      if (t.down && this.onTap && e.type === 'pointerup' && (this.clock ? this.clock() : e.timeStamp) - t.downAt < 350 && t.moved < 10) this.onTap(t.x, t.y, t);
      t.down = false;
      if (t.type !== 'mouse') this.tracks.delete(e.pointerId);
    };
    this._on(el, 'pointerup', up); this._on(el, 'pointercancel', up);
    this._on(el, 'lostpointercapture', (e) => { const t = this.tracks.get(e.pointerId); if (t && t.type !== 'mouse') this.tracks.delete(e.pointerId); });
    this._on(el, 'pointerleave', (e) => { const t = this.tracks.get(e.pointerId); if (t && t.type === 'mouse') { t.down = false; this.tracks.delete(e.pointerId); } });
    this._on(window, 'blur', () => this.tracks.clear());
    this._on(el, 'contextmenu', (e) => e.preventDefault());
    el.style.touchAction = 'none';
  }
  detach() {
    for (const [t, type, fn, opts] of this.listeners) t.removeEventListener(type, fn, opts);
    this.listeners.length = 0; this.tracks.clear(); this.attached = false;
  }
  /** Pointers as the frame at time ms should see them. */
  sample(ms) {
    const out = [];
    for (const t of this.tracks.values()) { const p = t.at(ms), up = t.type === 'touch' ? this.liftAt(p.y) : 0; out.push({ id: t.id, type: t.type, x: p.x, y: p.y - up, lift: up, down: t.down, force: t.force, track: t }); }
    return out;
  }
}
