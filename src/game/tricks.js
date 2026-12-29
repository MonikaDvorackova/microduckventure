import { FLOAT } from './player.js';

// the drawing inside each round badge: lines on a 24 x 24 square (a trick added without one gets a star)
const TURN = 'M19 12a7 7 0 1 1-2.2-5.1M19.5 3.5v4h-4', WAVE = 'M3 20c2-1.6 4-1.6 6 0s4 1.6 6 0 4-1.6 6 0';
const STAR = 'M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.7l5.6-.7z';
const LIST = [
  { id: 'spin360', name: '360', how: 'Boat: hop, then hold left or right for one full turn before the splash', icon: TURN + 'M10.7 10.3 12.3 9v6' },
  { id: 'spin720', name: '720', how: 'Boat: two full turns in one jump. Hop again in the air for more time', icon: TURN + 'M10.2 10.4a1.8 1.8 0 1 1 3.1 1.3L10.2 15h3.7' },
  { id: 'spin1080', name: '1080', how: 'Boat: three full turns in one jump. Take a ramp, then hop in the air', icon: TURN + 'M10.2 9.1h3.5l-1.9 2.2a1.9 1.9 0 1 1-1.8 3' },
  { id: 'ramp', name: 'Ramp jump', how: 'Boat: go up a red and cream ramp at full boost', icon: 'M3 19.5h13V9c-2.5 5-7 8.5-13 10.5zM16.5 7.5l4-4M20.5 7V3.5H17' },
  { id: 'bigair', name: 'Big air', how: 'Boat: rise 10 m above the water, off a ramp at full boost or the top of a big wave', icon: 'M12 15.5V4M8 8l4-4 4 4' + WAVE },
  { id: 'airtime', name: 'Hang time', how: 'Boat: stay 3 seconds in the air. Take a ramp, then hop twice before the splash', icon: 'M12 4a8 8 0 1 0 .01 0M12 7.5V12l3 2' },
  { id: 'hop2', name: 'Double hop', how: 'Boat: hop, then hop once more in the air', icon: 'M3 17c1.5-7 6-7 7.5 0M10.5 11.5c1.5-7 6-7 7.5 0M3 20.5h18' },
  { id: 'hop3', name: 'Triple hop', how: 'Boat: three hops without touching the water. It takes the Freedom gem', icon: 'M2.5 18c1.2-6 4.8-6 6 0M8.5 13.5c1.2-6 4.8-6 6 0M14.5 9c1.2-6 4.8-6 6 0M3 21h18' },
  { id: 'swell', name: 'Wave rider', how: 'Boat: surf a big wave for 2 seconds: steer along its face', icon: 'M2.5 19c6 0 6-11 12.5-11 4 0 6 3 5.5 5.5-1.5-2-5-1.7-5 1 0 2.5 3 4.5 6 4.5z' },
  { id: 'leap', name: 'Dolphin leap', how: 'Webbed feet: swim up fast, jump out of the sea and dive back in', icon: 'M4 16.5c1-12 15-12 16 0M16.8 14l3.2 3 1.7-4M2.5 20.5h19' },
  { id: 'skim', name: 'Wave skimmer', how: 'Wings: boost for 2 seconds less than 3 m above the sea', icon: 'M4 4.5l16 5-9 1.5-2.5 4z' + WAVE },
  { id: 'dive', name: 'Sky dive', how: 'Wings: point down and hit the sea at more than 200 km/h', icon: 'M12 3v11.5M8 10.5l4 4 4-4' + WAVE },
  { id: 'trail', name: 'Ring trail', how: 'Go through every ring of a trail, in the sea or in the sky', icon: 'M5 8a2 4 0 1 0 .01 0zM11.5 7a2.5 5 0 1 0 .01 0zM18.5 6a2.9 6 0 1 0 .01 0z' },
  { id: 'mach1', name: 'Mach 1', how: 'Jetpack: boost past the speed of sound, 1,235 km/h, in the air', icon: 'M20.5 12 7 5M20.5 12 7 19M10 12H3M15 9.5c.9 1.6.9 3.4 0 5M11 7.5c1.6 2.9 1.6 6.1 0 9' },
  { id: 'orbital', name: 'Orbital speed', how: 'Jetpack: reach 7.9 km/s on the way to space', icon: 'M12 8.5a3.5 3.5 0 1 0 .01 0zM4.2 16.8C1.5 14 6 8.5 11.5 5.8S21 4.4 19.8 8 14 16 9 18c-2 .8-4 .3-4.8-1.2z' },
];

export function createTricks({ P, save, store, on = {} }) {
  save.tricks2 ||= {};                                   // (save.tricks is older: a number, the turns spun in all)
  const got = save.tricks2, list = LIST.slice();
  const done = (id) => !!got[id], count = () => list.reduce((n, t) => n + (done(t.id) ? 1 : 0), 0);
  // what a game from before the badges can prove: at least one turn was spun, a trail was finished
  if (save.tricks > 0) got.spin360 = 1;
  if (save.trails > 0) got.trail = 1;

  // a trick is done: the first time it is kept, and the game is told; after that nothing happens
  function hit(id, quiet) {
    const t = list.find((q) => q.id === id); if (!t || done(id)) return false;
    got[id] = 1; store(save); on.change?.(); if (!quiet) on.first?.(t, count(), list.length); return true;
  }
  function add(t) { if (!list.some((q) => q.id === t.id)) { list.push(t); on.change?.(); } }
  // the boat has landed a spin of so many full turns (a 720 holds a 360 too)
  function spin(turns) { if (turns >= 1) hit('spin360'); if (turns >= 2) hit('spin720'); if (turns >= 3) hit('spin1080'); }

  // air: the boat's jump. ok: it began on the water (a boat put down from the sky is not a jump); t: how long so far;
  // ramp: the last thing under the hull was a ramp
  const air = { ok: false, t: 0, ramp: false }, was = { mode: '', y: 0, vy: 0, speed: 0 };
  let swellT = 0, skimT = 0, leap = false;
  function update(dt, { dry, terrain }) {
    const y = P.pos.y, m = P.mode, flying = m === 'fly' || m === 'jet';
    if (m === 'boat') {
      // P.water: the height of what is under the boat (a ramp or a wave); P.swell: the wave's part of it
      const water = P.water || 0, wave = P.swell || 0;
      if (y - FLOAT - water < 0.15) { air.ok = true; air.t = 0; air.ramp = water - wave > 0.8; }
      else if (air.ok) {
        if (air.t === 0 && air.ramp && P.vel.y > 6) hit('ramp'); // (slower than that it only falls off the end)
        air.t += dt;
        if (y - FLOAT - wave >= 10 && P.hops < 9) hit('bigair'); // (not while the waterspout carries the boat: hops = 9, below)
        if (air.t >= 3) hit('airtime');
        if (P.hops >= 2 && P.hops < 9) hit('hop2');
        if (P.hops >= 3 && P.hops < 9) hit('hop3');
      }
      // (a real ride: P.surf counts the seconds the wave has held the boat as it steers along the face. Any time on a
      // wave used to count, and a boat at rest earned it)
      if ((P.surf || 0) >= 2) hit('swell');
    } else { air.ok = false; swellT = 0; }
    // a leap: a swimmer in the air, then back under water still swimming
    if (m !== 'swim' || dry) leap = false; else if (y > 0.8) leap = true; else if (y < 0 && leap) { leap = false; hit('leap'); }
    skimT = flying && !dry && P.boostHeld && y > 0 && y < 3 * P.size && terrain(P.pos.x, P.pos.z) < 0 ? skimT + dt : 0; if (skimT >= 2) hit('skim');
    // from the sky into the sea, steeply, at 200 km/h (the speed just before the splash, which slows the duck; the last
    // test leaves out a duck that a test shortcut has just moved)
    if (m === 'swim' && y < 0 && !dry && (was.mode === 'fly' || was.mode === 'jet') && was.y >= 0 && was.speed > 200 / 3.6 && was.vy < -0.35 * was.speed && was.y - y < was.speed * 0.2 + 3) hit('dive');
    if (flying && P.speed >= 343 && !dry && y > 0 && y <= 30000) hit('mach1'); // (the same limits as the game's own Mach 1 boom)
    if (flying && P.speed >= 7900) hit('orbital');
    if (save.trails > 0) hit('trail');                   // (the rings count their finished trails there)
    was.mode = m; was.y = y; was.vy = P.vel.y; was.speed = P.speed;
  }

  // the list as badges, for the menu's panel
  const TICK = '<b><svg viewBox="0 0 24 24"><path d="M5.5 12.5l4.5 4.5 8.5-10"/></svg></b>';
  const html = () => list.map((t) => `<div class="trick${done(t.id) ? ' on' : ''}"><i><svg viewBox="0 0 24 24"><path d="${t.icon || STAR}"/></svg>${done(t.id) ? TICK : ''}</i><span><strong>${t.name}</strong><small>${t.how}</small></span></div>`).join('');
  return { list, done, hit, add, spin, update, html, get count() { return count(); }, get total() { return list.length; } };
}
