import { chromium } from './pw_silent.mjs';
import path from 'node:path'; import fs from 'node:fs';
const [out = '/tmp/edge', file = 'dist/rc13.html', radii = '1400,1000', height = '6', nb = '8', wait = '2600', looks = 'in,out', burst = '1', pitch = '0'] = process.argv.slice(2);
// looks: in,out; burst: frames taken 450 ms apart at each view (lightning comes and goes); pitch: the camera turned up (rad, negative = up)
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-audio-output'] });
const R = { errs: [], frames: [] };
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
  page.on('console', (m) => { if (m.type() === 'error') R.errs.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => R.errs.push('pageerror: ' + e.message.slice(0, 300)));
  await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&start=jet');
  await page.waitForFunction(() => window.DV && DV.P && DV.gems && document.body.classList.contains('g'), null, { timeout: 90000 });
  await page.evaluate(() => DV.go('storm')); await page.waitForTimeout(3000);
  let n = 0;
  for (const rad of radii.split(',').map(Number)) for (let b = 0; b < +nb; b++) for (const look of looks.split(',')) {
    const s = await page.evaluate(([rad, b, nb, look, h, pitch]) => {
      const P = DV.P, home = DV.storm.home, a = b / nb * Math.PI * 2, x = home.x + Math.cos(a) * rad, z = home.z + Math.sin(a) * rad;
      DV.player.place(x, z, h); DV.player.setMode('fly'); P.vel.set(0, 0, 0); P.pitch = 0;
      const dx = look === 'in' ? home.x - x : x - home.x, dz = look === 'in' ? home.z - z : z - home.z; P.yaw = Math.atan2(dx, -dz);
      if (P.cam && P.cam.fx) { P.cam.fx.yaw = 0; P.cam.fx.pitch = pitch; }
      return { x: Math.round(x), z: Math.round(z) };
    }, [rad, b, +nb, look, +height, +pitch]);
    await page.waitForTimeout(+wait);
    const k = await page.evaluate(() => ({ k: +DV.labRides.sfx.st.k.toFixed(2), d: Math.round(DV.labRides.sfx.st.d), y: +DV.P.pos.y.toFixed(1), mode: DV.P.mode, toast: document.querySelector('#toast.on') ? document.querySelector('#toast.on').innerText.replace(/\n+/g, ' | ').slice(0, 60) : '' }));
    for (let i = 0; i < +burst; i++) {
      const name = `e_${String(n++).padStart(3, '0')}_r${rad}_b${b}_${look}.png`;
      await page.screenshot({ path: path.join(out, name) });
      const lit = await page.evaluate(() => ({ lit: +DV.labRides.sfx.st.lit.toFixed(2), strikes: DV.storm.strikes, camPitch: +(DV.P.cam.fx ? DV.P.cam.fx.pitch : 0).toFixed(2) }));
      R.frames.push({ name, ...s, ...k, ...lit });
      if (i < +burst - 1) await page.waitForTimeout(450);
    }
  }
} catch (e) { R.errs.push('test: ' + e.message.slice(0, 300)); }
fs.writeFileSync(path.join(out, 'log.json'), JSON.stringify(R, null, 1));
console.log(JSON.stringify({ errs: R.errs, n: R.frames.length, sample: R.frames.slice(0, 3) }));
await browser.close();
