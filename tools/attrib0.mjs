import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [file = 'dist/dev.html', secs = 70, query = 'play&pilot&start=sea&q=0&duck=plain'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
await ctx.addInitScript(() => {
  const bad = new Map(); window.__attrib0 = bad;
  const P = WebGL2RenderingContext.prototype;
  for (const fn of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
    const orig = P[fn];
    P[fn] = function (...a) {
      if (!this.getVertexAttrib(0, this.VERTEX_ATTRIB_ARRAY_ENABLED)) {
        const prog = this.getParameter(this.CURRENT_PROGRAM); let key = fn + ' | ';
        if (prog) { const n = this.getProgramParameter(prog, this.ACTIVE_ATTRIBUTES), L = []; for (let i = 0; i < n; i++) { const at = this.getActiveAttrib(prog, i), loc = this.getAttribLocation(prog, at.name); L.push(`${at.name}@${loc}${loc >= 0 && this.getVertexAttrib(loc, this.VERTEX_ATTRIB_ARRAY_ENABLED) ? '' : '(off)'}`); } key += L.sort().join(' '); }
        bad.set(key, (bad.get(key) || 0) + 1);
      }
      return orig.apply(this, a);
    };
  }
});
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 200)));
await page.goto('file://' + path.resolve(file) + '?' + query);
await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 60000 });
await page.waitForTimeout(+secs * 1000);
const out = await page.evaluate(() => [...window.__attrib0.entries()].sort((a, b) => b[1] - a[1]));
for (const [k, n] of out) console.log(String(n).padStart(7), k);
console.log(JSON.stringify({ kinds: out.length, goal: await page.evaluate(() => (DV.quest.state.goal ? DV.quest.state.goal.id : 'done')), errs }));
await browser.close();
