const KEY = 'dvLabGiants2'; // (a new key when the default became on: an 'off' saved before is not read)
export const GIANTS = (() => {
  try {
    const q = new URLSearchParams(location.search).get('giants');
    if (q === '1' || q === '0') { localStorage.setItem(KEY, q); return q === '1'; }
    return localStorage.getItem(KEY) !== '0';
  } catch { return true; }
})();
export function setGiants(on, then = '') {
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch {}
  const q = new URLSearchParams(location.search); q.delete('giants'); q.delete('goto'); q.delete('play');
  if (then) { q.set('goto', then); q.set('play', ''); }
  const s = q.toString().replace(/=(&|$)/g, '$1');
  location.href = location.pathname + (s ? '?' + s : '') + location.hash;
}
