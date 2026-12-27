// The room's controls. As bare as the cat's page: three round tabs (pet, paint, dress), one row of things for
// the tab you are in, a way back. Thumb-sized, bottom of the screen, nothing to read before you can play.
import { ACCESSORIES, SLOTS } from './accessories.js';

const CSS = `
.pr{position:absolute;inset:0;pointer-events:none;font:500 13px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#fff;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
.pr *{box-sizing:border-box}
.pr button{font:inherit;color:inherit;border:0;background:none;padding:0;margin:0;cursor:pointer;touch-action:manipulation}
.pr .glass{background:rgba(18,28,40,.42);-webkit-backdrop-filter:blur(14px) saturate(1.3);backdrop-filter:blur(14px) saturate(1.3);border:1px solid rgba(255,255,255,.16);box-shadow:0 6px 24px rgba(0,0,0,.22)}
.pr .rb{pointer-events:auto;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;transition:transform .12s,background .15s}
.pr .rb:active{transform:scale(.92)}
.pr .rb svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.pr .top{position:absolute;top:max(10px,env(safe-area-inset-top));left:max(10px,env(safe-area-inset-left));right:max(10px,env(safe-area-inset-right));display:flex;justify-content:space-between}
.pr .top>div{display:flex;gap:8px}
.pr .dock{position:absolute;left:50%;transform:translateX(-50%);bottom:max(10px,env(safe-area-inset-bottom));width:min(560px,calc(100% - 20px));display:flex;flex-direction:column;gap:8px;align-items:center}
.pr .row{pointer-events:auto;width:100%;border-radius:22px;padding:8px 10px;display:none;align-items:center;gap:10px;min-height:56px;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;overscroll-behavior:contain}
.pr .row::-webkit-scrollbar{display:none}
.pr .row.on{display:flex}
.pr .tabs{pointer-events:auto;border-radius:28px;padding:5px;display:flex;gap:4px}
.pr .tab{width:64px;height:44px;border-radius:22px;display:grid;place-items:center;opacity:.72;transition:background .18s,opacity .18s}
.pr .tab svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.pr .tab.on{background:rgba(255,255,255,.92);color:#16202b;opacity:1}
.pr .sw{flex:0 0 auto;width:36px;height:36px;border-radius:50%;border:2px solid rgba(255,255,255,.55);box-shadow:inset 0 0 0 1px rgba(0,0,0,.12);transition:transform .12s}
.pr .sw.on{transform:scale(1.14);border-color:#fff;box-shadow:0 0 0 2px rgba(255,255,255,.35),inset 0 0 0 1px rgba(0,0,0,.12)}
.pr .tool{flex:0 0 auto;width:40px;height:40px;border-radius:14px;display:grid;place-items:center;opacity:.8}
.pr .tool svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.pr .tool.on{background:rgba(255,255,255,.92);color:#16202b;opacity:1}
.pr .sep{flex:0 0 1px;align-self:stretch;margin:6px 2px;background:rgba(255,255,255,.2)}
.pr .chip{flex:0 0 auto;height:38px;padding:0 14px;border-radius:19px;background:rgba(255,255,255,.12);white-space:nowrap}
.pr .chip.on{background:rgba(255,255,255,.92);color:#16202b}
.pr .lab{flex:0 0 auto;opacity:.7;font-size:11px;letter-spacing:.06em;text-transform:uppercase;padding:0 2px 0 6px}
.pr .sl{flex:1 1 90px;min-width:90px;display:flex;align-items:center;gap:8px}
.pr .sl svg{flex:0 0 auto;width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;opacity:.85}
.pr input[type=range]{flex:1;min-width:60px;height:36px;margin:0;background:none;-webkit-appearance:none;appearance:none;pointer-events:auto}
.pr input[type=range]::-webkit-slider-runnable-track{height:6px;border-radius:3px;background:rgba(255,255,255,.28)}
.pr input[type=range]::-moz-range-track{height:6px;border-radius:3px;background:rgba(255,255,255,.28)}
.pr input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:24px;height:24px;margin-top:-9px;border-radius:50%;background:#fff;box-shadow:0 1px 5px rgba(0,0,0,.35)}
.pr input[type=range]::-moz-range-thumb{width:24px;height:24px;border:0;border-radius:50%;background:#fff;box-shadow:0 1px 5px rgba(0,0,0,.35)}
.pr .hint{position:absolute;left:0;right:0;top:19%;text-align:center;font-size:17px;font-weight:600;letter-spacing:.01em;text-shadow:0 1px 10px rgba(0,0,0,.35);opacity:0;transition:opacity .6s}
.pr .hint.on{opacity:.92}
.pr .heart{position:absolute;width:26px;height:26px;margin:-13px;pointer-events:none;will-change:transform,opacity}
.pr .heart svg{width:100%;height:100%;fill:#ff6b9a;stroke:#fff;stroke-width:1.2;stroke-linejoin:round}
.pr .cardv{position:absolute;inset:0;pointer-events:auto;display:none;place-items:center;background:rgba(8,14,22,.62);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
.pr .cardv.on{display:grid}
.pr .cardv .box{display:flex;flex-direction:column;align-items:center;gap:14px;max-height:92%;padding:10px}
.pr .cardv img{max-width:min(78vw,420px);max-height:70vh;border-radius:18px;box-shadow:0 18px 60px rgba(0,0,0,.5);-webkit-touch-callout:default;-webkit-user-select:auto;user-select:auto}
.pr .cardv .acts{display:flex;gap:10px}
.pr .btn{pointer-events:auto;height:44px;padding:0 20px;border-radius:22px;background:rgba(255,255,255,.94);color:#16202b;font-weight:600}
.pr .btn.ghost{background:rgba(255,255,255,.14);color:#fff}
@media (max-height:480px){.pr .dock{flex-direction:row;align-items:flex-end;width:min(760px,calc(100% - 20px))}.pr .row{min-height:54px}.pr .tabs{flex:0 0 auto}}
`;
const I = {
  back: 'M15 5l-7 7 7 7',
  pet: 'M7.5 13.5V7a1.5 1.5 0 013 0v4m0-5.2V5a1.5 1.5 0 013 0v6m0-4.6a1.5 1.5 0 013 0V12m0-2.2a1.5 1.5 0 013 0V15a6 6 0 01-6 6h-1.2a6 6 0 01-5-2.7L4.6 15.2a1.55 1.55 0 012.5-1.8l.4.6',
  paint: 'M4 20.5c2.2 0 4.2-1 4.2-3.6 0-1.5-1.1-2.4-2.3-2.4C4 14.5 4.4 17 4 20.5zM9.6 14.6l8.6-9.8a1.7 1.7 0 012.5 2.3l-9 9.4z',
  dress: 'M3.5 17.5h17M6.5 17.5V10a5.5 5.5 0 0111 0v7.5M6.5 13.5h11',
  view: 'M10.5 4a6.5 6.5 0 104.6 11.1L20 20M7.8 10.5h5.4M10.5 7.8v5.4',
  card: 'M4 8h3.2l1.4-2h6.8l1.4 2H20v11H4zM12 16.8a3.4 3.4 0 100-6.8 3.4 3.4 0 000 6.8z',
  brush: 'M4 20.5c2.2 0 4.2-1 4.2-3.6 0-1.5-1.1-2.4-2.3-2.4C4 14.5 4.4 17 4 20.5zM9.6 14.6l8.6-9.8a1.7 1.7 0 012.5 2.3l-9 9.4z',
  fill: 'M12 3.2s6.2 6.6 6.2 11.2a6.2 6.2 0 01-12.4 0C5.8 9.8 12 3.2 12 3.2z',
  erase: 'M4.5 15.5l8.3-9.2 6.4 5.3-6.9 7.9H8.2zM3 20.5h18',
  undo: 'M8.5 6.5L4 11l4.5 4.5M4 11h10.5a4.75 4.75 0 010 9.5H12',
  trash: 'M5 7h14M9.5 7V4.2h5V7M7 7l.9 13h8.2L17 7',
  length: 'M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4',
  fluff: 'M5 19c0-5 1-9 2-12M10 19c0-6 .5-10 2-14M15 19c0-5 1-8 3-11M19.5 19c0-3 .2-4 .5-5',
  size: 'M12 12m-2.5 0a2.5 2.5 0 105 0 2.5 2.5 0 10-5 0M12 12m-8.5 0a8.5 8.5 0 1017 0 8.5 8.5 0 10-17 0',
  sound: 'M4 9.5v5h3.5L12 18V6L7.5 9.5zM15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11',
  mute: 'M4 9.5v5h3.5L12 18V6L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  heart: 'M12 20s-7-4.6-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.4-7 10-7 10z',
};
const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${I[name]}"/></svg>`;
export const PALETTE = ['#f2c230', '#ffffff', '#1d1f26', '#e8283c', '#ff7a1a', '#ff8fb1', '#b36bff', '#2b6cff', '#22c1dc', '#2fbf6b', '#8a5a3c', '#9aa3ad'];

/**
 * @param root an overlay element over the canvas (pointer-events: none on it is fine)
 * @param api { look(), setLook(look), setMode(mode), brush: { color, size, tool }, undo(), clear(), exit(), toggleView(), card(), sound(on) }
 */
export function buildUI(root, api) {
  const el = document.createElement('div'); el.className = 'pr';
  const style = document.createElement('style'); style.textContent = CSS; el.appendChild(style);
  const h = (tag, cls, html, attrs = {}) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  const press = (e, fn) => { e.addEventListener('click', (ev) => { ev.stopPropagation(); fn(ev); }); return e; };

  const top = h('div', 'top'), tl = h('div'), tr = h('div'); top.append(tl, tr);
  tl.append(press(h('button', 'rb glass', svg('back'), { 'aria-label': 'Back to the adventure' }), () => api.exit()));
  const soundB = press(h('button', 'rb glass', svg('mute'), { 'aria-label': 'Sound', 'aria-pressed': 'false' }), () => { const on = soundB.getAttribute('aria-pressed') !== 'true'; soundB.setAttribute('aria-pressed', String(on)); soundB.innerHTML = svg(on ? 'sound' : 'mute'); api.sound(on); });
  tr.append(soundB, press(h('button', 'rb glass', svg('view'), { 'aria-label': 'Closer or whole duck' }), () => api.toggleView()), press(h('button', 'rb glass', svg('card'), { 'aria-label': 'Make a card of my duck' }), () => api.card()));

  const dock = h('div', 'dock');
  const rows = { pet: h('div', 'row glass'), paint: h('div', 'row glass'), dress: h('div', 'row glass') };
  const tabs = h('div', 'tabs glass'), tabB = {};
  for (const [id, label] of [['pet', 'Pet'], ['paint', 'Paint'], ['dress', 'Dress']]) { tabB[id] = press(h('button', 'tab', svg(id), { 'aria-label': label }), () => setMode(id)); tabs.append(tabB[id]); }
  dock.append(rows.pet, rows.paint, rows.dress, tabs);

  // ---- pet: the coat
  const slider = (icon, label, get, set) => { const w = h('label', 'sl', svg(icon), { 'aria-label': label }); const r = h('input', '', '', { type: 'range', min: 0, max: 100, value: Math.round(get() * 100), 'aria-label': label }); r.addEventListener('input', () => set(r.value / 100)); w.append(r); w.sync = () => { r.value = Math.round(get() * 100); }; return w; };
  const coatChips = {};
  for (const [kind, label] of [['none', 'Bare'], ['plush', 'Plush'], ['feather', 'Feather']]) { coatChips[kind] = press(h('button', 'chip', label), () => { const l = api.look(); l.coat.kind = kind; api.setLook(l); sync(); }); rows.pet.append(coatChips[kind]); }
  const lenS = slider('length', 'Coat length', () => api.look().coat.length, (v) => { const l = api.look(); l.coat.length = v; api.setLook(l, true); });
  const fluffS = slider('fluff', 'Fluff', () => api.look().coat.fluff, (v) => { const l = api.look(); l.coat.fluff = v; api.setLook(l, true); });
  rows.pet.append(h('div', 'sep'), lenS, fluffS);

  // ---- paint: tools, size, colours
  const tools = {};
  for (const [id, label] of [['brush', 'Brush'], ['fill', 'Fill a part'], ['erase', 'Eraser']]) { tools[id] = press(h('button', 'tool', svg(id), { 'aria-label': label }), () => { api.brush.tool = id; sync(); }); rows.paint.append(tools[id]); }
  const sizeS = slider('size', 'Brush size', () => api.brush.size, (v) => { api.brush.size = v; });
  sizeS.style.flex = '0 0 118px';
  rows.paint.append(sizeS, h('div', 'sep'));
  const sw = {};
  for (const c of PALETTE) { sw[c] = press(h('button', 'sw', '', { 'aria-label': 'Colour ' + c, style: `background:${c}` }), () => { api.brush.color = c; if (api.brush.tool === 'erase') api.brush.tool = 'brush'; sync(); }); rows.paint.append(sw[c]); }
  let armed = 0;
  const trash = press(h('button', 'tool', svg('trash'), { 'aria-label': 'Wash all the paint off' }), () => { const now = Date.now(); if (now - armed < 2500) { api.clear(); armed = 0; trash.classList.remove('on'); } else { armed = now; trash.classList.add('on'); setTimeout(() => { if (Date.now() - armed >= 2400) trash.classList.remove('on'); }, 2500); } });
  rows.paint.append(h('div', 'sep'), press(h('button', 'tool', svg('undo'), { 'aria-label': 'Undo' }), () => api.undo()), trash);

  // ---- dress: accessories
  const acc = {};
  const names = { hat: 'Head', face: 'Eye', neck: 'Neck' };
  for (const slot of SLOTS) {
    rows.dress.append(h('span', 'lab', names[slot]));
    for (const id of Object.keys(ACCESSORIES).filter((k) => ACCESSORIES[k].slot === slot)) {
      acc[id] = press(h('button', 'chip', ACCESSORIES[id].label), () => { const l = api.look(), has = l.accessories.includes(id); l.accessories = l.accessories.filter((x) => ACCESSORIES[x].slot !== slot); if (!has) l.accessories.push(id); api.setLook(l); sync(); });
      rows.dress.append(acc[id]);
    }
  }
  const hint = h('div', 'hint', 'Stroke the duck');
  const cardv = h('div', 'cardv'); const cbox = h('div', 'box'); const cimg = h('img', '', '', { alt: 'Your duck' }); const acts = h('div', 'acts');
  const save = h('a', 'btn', 'Save image', { download: 'my-duck.png' }); save.style.cssText = 'display:grid;place-items:center;text-decoration:none';
  const share = press(h('button', 'btn ghost', 'Share'), async () => { try { const blob = await (await fetch(cimg.src)).blob(); await navigator.share({ files: [new File([blob], 'my-duck.png', { type: 'image/png' })] }); } catch {} });
  acts.append(save, share, press(h('button', 'btn ghost', 'Close'), () => cardv.classList.remove('on')));
  cbox.append(cimg, acts); cardv.append(cbox); press(cardv, (e) => { if (e.target === cardv) cardv.classList.remove('on'); });
  el.append(top, hint, dock, cardv); root.appendChild(el);
  for (const r of Object.values(rows)) r.addEventListener('pointerdown', (e) => e.stopPropagation());

  let mode = 'pet';
  function setMode(m) { mode = m; api.setMode(m); sync(); }
  function sync() {
    const l = api.look();
    for (const id in tabB) tabB[id].classList.toggle('on', id === mode);
    for (const id in rows) rows[id].classList.toggle('on', id === mode);
    for (const k in coatChips) coatChips[k].classList.toggle('on', l.coat.kind === k);
    lenS.sync(); fluffS.sync(); sizeS.sync();
    const noCoat = l.coat.kind === 'none'; lenS.style.opacity = fluffS.style.opacity = noCoat ? 0.35 : 1;
    for (const id in tools) tools[id].classList.toggle('on', api.brush.tool === id);
    for (const c in sw) sw[c].classList.toggle('on', api.brush.tool !== 'erase' && api.brush.color === c);
    for (const id in acc) acc[id].classList.toggle('on', l.accessories.includes(id));
  }
  sync();
  const hearts = [];
  return {
    el, sync, setMode, get mode() { return mode; },
    hint(text, on) { if (text) hint.textContent = text; hint.classList.toggle('on', !!on); },
    /** A heart that floats up from a screen point. */
    heart(x, y) { const e = h('div', 'heart', svg('heart')); el.appendChild(e); hearts.push({ e, x, y, t: 0, dx: (Math.random() - 0.5) * 60, s: 0.7 + Math.random() * 0.6 }); },
    update(dt) {
      for (let i = hearts.length - 1; i >= 0; i--) { const p = hearts[i]; p.t += dt; const f = p.t / 1.4; if (f >= 1) { p.e.remove(); hearts.splice(i, 1); continue; } const k = Math.min(1, f * 5); p.e.style.transform = `translate(${p.x + p.dx * f + 10 * Math.sin(f * 9)}px,${p.y - 110 * f}px) scale(${p.s * (0.4 + 0.6 * k)})`; p.e.style.opacity = String(1 - f * f); }
    },
    showCard(url) { cimg.src = url; save.href = url; share.style.display = navigator.canShare ? '' : 'none'; cardv.classList.add('on'); },
    dispose() { el.remove(); },
  };
}
