import { startShelf } from './shelf.js';
// The "Player versions" shelf, a prototype. A pill in the first screen's row (that screen is also the
// pause menu) opens it. The shelf lives on its own Space (shelf.js, versions.json, media/); shelf.js is fetched on
// the first tap only, and asks for versions.json when it opens. The card of the version being played (<html
// data-version>, set when a version is published; the main game by default) reads "You are playing".
const SHELF = 'https://remifabre-microduckventure-versions.static.hf.space/';
export function createVersionsPill($) {
  const row = $('row');
  if (!row) return null;
  const b = document.createElement('button');
  b.id = 'versionsBtn'; b.type = 'button'; b.textContent = 'Player versions';
  row.insertBefore(b, $('optBtn') || null);
  let loading = null;
  // (the shelf is part of the game, shelf.js: only its list, versions.json, comes from the versions Space)
  const load = () => loading || (loading = new Promise((ok, no) => {
    try { startShelf({ list: SHELF + 'versions.json', current: document.documentElement.dataset.version || 'main' }); } catch (e) { loading = null; no(e); return; }
    window.DVShelf ? ok(window.DVShelf) : (loading = null, no(new Error('no shelf')));
  }));
  const isOpen = () => { const r = document.getElementById('dvs'); return !!(r && r.classList.contains('on')); };
  // while the shelf is open, the game behind it hears no keys (N would open the duck's room, L the lab's panel...);
  // Escape is the shelf's own (it closes it and stops there), Tab moves between its buttons
  addEventListener('keydown', (e) => { if (isOpen() && e.code !== 'Escape' && e.code !== 'Tab') e.stopPropagation(); }, true);
  b.onclick = () => load().then((S) => S.open()).catch(() => {
    b.textContent = 'Player versions: not reachable now';
    setTimeout(() => { b.textContent = 'Player versions'; }, 3000);
  });
  return { button: b, isOpen, load };
}
