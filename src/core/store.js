// Small values that should outlive a reload (quality, progress). localStorage where the page may use it; where it
// may not (a sandboxed frame with no storage at all), the window's name, which survives a reload of the same frame:
// without it the quality buttons, which reload the page, changed nothing there and the game began again.
let ok = false, mem = {};
try { localStorage.setItem('duckventure.t', '1'); localStorage.removeItem('duckventure.t'); ok = true; } catch {}
if (ok && location.hash.startsWith('#carry=') && /^https:\/\/remifabre-duckventure\.static\.hf\.space/.test(document.referrer || '') || ok && location.hash.startsWith('#carry=') && location.protocol !== 'https:' && /[?&]carrytest\b/.test(location.search)) {
  try {
    const b = atob(location.hash.slice(7).replace(/-/g, '+').replace(/_/g, '/')), u8 = Uint8Array.from(b, (c) => c.charCodeAt(0));
    const all = JSON.parse(new TextDecoder().decode(u8));
    for (const k in all) if (/^duckventure\./.test(k) && typeof all[k] === 'string' && localStorage.getItem(k) === null) localStorage.setItem(k, all[k]);
  } catch {}
  try { history.replaceState(null, '', location.pathname + location.search); } catch {}
}
if (!ok) { try { const o = JSON.parse(window.name || '{}'); if (o && o.dv && typeof o.dv === 'object') mem = o.dv; } catch {} }
export const hasStorage = ok;
export function sget(k) {
  if (ok) { try { return localStorage.getItem(k); } catch {} }
  return k in mem ? mem[k] : null;
}
export function sset(k, v) {
  v = String(v);
  if (ok) { try { localStorage.setItem(k, v); return; } catch {} }
  mem[k] = v; try { window.name = JSON.stringify({ dv: mem }); } catch {}
}
