// ============================================================================
// The giants' world, a Lab experiment (new, not tested yet): Bramble, a small world where everything is too big for
// the duck, and the Amount gem (the mole) that waits there and makes the duck a giant, in place of the star.
// Off by default: the game is then exactly as before (the star, 8 gems). The Lab's switch keeps the choice on this
// device and reloads the page, since the worlds are laid out once, at load. ?giants=1 or ?giants=0 in the address
// sets it too (tests).
// ============================================================================
const KEY = 'dvLabGiants';
export const GIANTS = (() => {
  try {
    const q = new URLSearchParams(location.search).get('giants');
    if (q === '1' || q === '0') { localStorage.setItem(KEY, q); return q === '1'; }
    return localStorage.getItem(KEY) === '1';
  } catch { return false; }
})();
export function setGiants(on, then = '') {
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch {}
  const q = new URLSearchParams(location.search); q.delete('giants'); q.delete('goto'); q.delete('play');
  if (then) { q.set('goto', then); q.set('play', ''); }
  const s = q.toString().replace(/=(&|$)/g, '$1');
  location.href = location.pathname + (s ? '?' + s : '') + location.hash;
}
