// Browsers that make no sound: import { chromium, firefox, webkit } from here, never from 'playwright' itself.
// Every context gets silent-init.js before any page script runs; Chromium starts with --mute-audio, Firefox with
// media.volume_scale "0.0". A page that ends its navigation without the silent script stops the run.
import * as pw from 'playwright';
import { fileURLToPath } from 'node:url';
export const SILENT_INIT = fileURLToPath(new URL('./silent-init.js', import.meta.url));

function guard(p) {
  if (p.__guarded) return p; p.__guarded = true;
  const goto = p.goto.bind(p);
  p.goto = async (...a) => {
    const r = await goto(...a);
    if (!(await p.evaluate(() => window.__silent === true).catch(() => false))) { await p.close().catch(() => {}); throw new Error('silent: the silent script is not in this page; run stopped'); }
    return r;
  };
  return p;
}
const silenceContext = (c) => { c.on('page', guard); for (const p of c.pages()) guard(p); return c; };
function silenceBrowser(b) {
  const newContext = b.newContext.bind(b);
  b.newContext = async (o) => { const c = await newContext(o); await c.addInitScript({ path: SILENT_INIT }); return silenceContext(c); };
  b.newPage = async (o) => (await b.newContext(o)).newPage();
  return b;
}
function silenceType(t, name) {
  const fix = (o = {}) => {
    o = { ...o };
    if (name === 'chromium') o.args = [...new Set([...(o.args || []), '--mute-audio'])];
    if (name === 'firefox') o.firefoxUserPrefs = { ...(o.firefoxUserPrefs || {}), 'media.volume_scale': '0.0' };
    return o;
  };
  const s = Object.create(t);
  s.launch = async (o) => silenceBrowser(await t.launch(fix(o)));
  return s;
}
export const chromium = silenceType(pw.chromium, 'chromium');
export const firefox = silenceType(pw.firefox, 'firefox');
export const webkit = silenceType(pw.webkit, 'webkit');
export const devices = pw.devices;
export default { chromium, firefox, webkit, devices };
