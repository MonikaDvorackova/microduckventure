// ============================================================================
// Input: one small state for every device.
//   steer.x  -1..1  turn left / right          steer.y  -1..1  down / up (or back / forward when walking)
//   go       0..1   swim, fly or walk forward   boost    0/1
// Phone first: a thumb anywhere on the screen is a joystick that starts where it lands, and the duck goes while
// the thumb is down; a second finger (or the boost button) boosts. Keyboard: arrows or WASD steer and go, Shift
// boosts, Space is the second action: a jump on the ground, the brake in water and air (hold to stop; the duck then
// stays put until it is told to go). Mouse: drag like a thumb, right button boosts. Gamepad: left stick, A or the
// right trigger boosts, B, X or Y is the second action. jump is 1 for the one frame after the press, brake while held.
// ============================================================================
import { hypot, min, max, abs, clamp } from './math.js';

export function createInput(el, opts = {}) {
  const S = { x: 0, y: 0, go: 0, boost: 0, jump: 0, brake: 0, touch: false, any: false, stick: { on: false, x0: 0, y0: 0, x: 0, y: 0, r: 60 } };
  const keys = new Set();
  let ptr = -1, boostPtrs = new Set(), btnBoost = 0, padBoost = 0, jumpAt = 0, padJump = 0, btnBrake = 0;
  const R = () => clamp(min(innerWidth, innerHeight) * 0.16, 44, 84);
  const onAny = opts.onGesture || (() => {});

  let mouseBoost = 0;
  const stickAt = (e) => { ptr = e.pointerId; S.stick.on = true; S.stick.x0 = S.stick.x = e.clientX; S.stick.y0 = S.stick.y = e.clientY; S.stick.r = R(); };
  el.addEventListener('pointerdown', (e) => {
    onAny(); S.any = true;
    if (e.pointerType === 'touch') S.touch = true;
    // a click on the game takes the keyboard back (preventDefault below would otherwise leave it with whatever
    // had it: the page around the game, when the game runs in a frame)
    try { window.focus(); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); } catch {}
    try { el.setPointerCapture(e.pointerId); } catch {}
    e.preventDefault();
    // a mouse: the left button is the thumb, the right button boosts (no need for Shift + click). A mouse sends
    // pointerdown for its first button only: the others arrive as moves, handled below.
    if (e.pointerType === 'mouse') { mouseBoost = e.buttons & 2 ? 1 : 0; if (e.buttons & 1) stickAt(e); return; }
    if (ptr < 0) stickAt(e); else boostPtrs.add(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') {
      mouseBoost = e.buttons & 2 ? 1 : 0;
      if ((e.buttons & 1) && ptr < 0) stickAt(e); else if (!(e.buttons & 1) && ptr === e.pointerId) { ptr = -1; S.stick.on = false; }
    }
    if (e.pointerId !== ptr) return;
    S.stick.x = e.clientX; S.stick.y = e.clientY;
    // the stick's origin follows a thumb that drags past its rim, so it never runs out of travel
    const dx = S.stick.x - S.stick.x0, dy = S.stick.y - S.stick.y0, d = hypot(dx, dy), r = S.stick.r * 1.25;
    if (d > r) { S.stick.x0 += dx * (1 - r / d); S.stick.y0 += dy * (1 - r / d); }
    e.preventDefault();
  });
  const up = (e) => {
    if (e.pointerType === 'mouse') mouseBoost = 0;
    if (e.pointerId === ptr) { ptr = -1; S.stick.on = false; }
    boostPtrs.delete(e.pointerId);
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  // stop the page from scrolling or zooming under the game
  for (const n of ['touchstart', 'touchmove', 'gesturestart']) el.addEventListener(n, (e) => e.preventDefault(), { passive: false });

  addEventListener('keydown', (e) => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat) { keys.add(e.code); if (e.code === 'Space') jumpAt = performance.now(); onAny(); S.any = true; opts.onKey?.(e.code); }
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); ptr = -1; S.stick.on = false; boostPtrs.clear(); btnBoost = 0; btnBrake = 0; mouseBoost = 0; });
  const K = (...c) => (c.some((k) => keys.has(k)) ? 1 : 0);

  // smoothed keyboard axes so a key press eases in like a stick
  let kx = 0, ky = 0;
  function update(dt) {
    let x = 0, y = 0, go = 0, boost = 0;
    if (S.stick.on) {
      const dx = (S.stick.x - S.stick.x0) / S.stick.r, dy = (S.stick.y - S.stick.y0) / S.stick.r, d = hypot(dx, dy);
      const dead = 0.12, m = d > dead ? min((d - dead) / (1 - dead), 1) / d : 0;
      x = dx * m; y = -dy * m; go = 1;
    }
    const tx = K('ArrowRight', 'KeyD') - K('ArrowLeft', 'KeyA'), ty = K('ArrowUp', 'KeyW') - K('ArrowDown', 'KeyS');
    const k = 1 - Math.exp(-dt * 9); kx += (tx - kx) * k; ky += (ty - ky) * k;
    if (abs(kx) > 0.01 || abs(ky) > 0.01) { x += kx; y += ky; }
    if (tx || ty || K('ShiftLeft', 'ShiftRight')) go = 1;
    boost = K('ShiftLeft', 'ShiftRight') || boostPtrs.size > 0 || btnBoost || mouseBoost ? 1 : 0;
    padBoost = 0;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p || !p.connected) continue;
      const ax = p.axes[0] || 0, ay = p.axes[1] || 0, d = hypot(ax, ay);
      if (d > 0.18) { const m = min((d - 0.18) / 0.82, 1) / d; x += ax * m; y -= ay * m; go = 1; S.any = true; }
      const b = p.buttons;
      if ((b[0] && b[0].pressed) || (b[7] && b[7].value > 0.3) || (b[5] && b[5].pressed)) { padBoost = 1; go = 1; S.any = true; }
      if (b[6] && b[6].value > 0.3) go = 1;
      const pj = (b[1] && b[1].pressed) || (b[2] && b[2].pressed) || (b[3] && b[3].pressed) ? 1 : 0;
      if (pj && !padJump) jumpAt = performance.now();
      padJump = pj;
    }
    if (padBoost) boost = 1;
    if (boost) go = 1;
    S.x = clamp(x, -1, 1); S.y = clamp(y, -1, 1); S.go = go; S.boost = boost;
    S.brake = K('Space') || btnBrake || padJump ? 1 : 0;
    S.jump = jumpAt && performance.now() - jumpAt < 250 ? 1 : 0; jumpAt = 0; // a press made while the menu was up is forgotten
    return S;
  }
  return { state: S, update, setSecondButton(v) { btnBrake = v ? 1 : 0; if (v) { jumpAt = performance.now(); onAny(); S.any = true; } }, setBoostButton: (v) => { btnBoost = v ? 1 : 0; if (v) { onAny(); S.any = true; } }, keys };
}
