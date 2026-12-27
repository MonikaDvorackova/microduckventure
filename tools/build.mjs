// Bundles src/main.js (ES modules + three.js + the duck asset) into one self-contained dist/index.html.
//   node tools/build.mjs          minified
//   node tools/build.mjs --dev    readable, with the debug hooks (window.DV) kept verbose
// Approach after Abyssal Garden's build.mjs (MIT, Maksymilian Dendura): one HTML file, no runtime fetches.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dev = process.argv.includes('--dev');
const out = path.join(root, 'dist', dev ? 'dev.html' : 'index.html');
mkdirSync(path.join(root, 'dist'), { recursive: true });

const petting = existsSync(path.join(root, 'src/petting/index.js')) ? './src/petting/index.js' : './src/room_placeholder.js';

const res = await build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  write: false,
  format: 'iife',
  target: 'es2022',
  minify: !dev,
  legalComments: 'none',
  loader: { '.glb': 'binary', '.glsl': 'text' },
  alias: { '#petting': path.join(root, petting) },
  define: { DEV: JSON.stringify(dev), BUILD_TIME: JSON.stringify(new Date().toISOString()) },
  logLevel: 'warning',
});
let js = res.outputFiles[0].text;
js = js.replace(/<\/script/gi, '<\\/script');
const tpl = readFileSync(path.join(root, 'src/template.html'), 'utf8');
const html = tpl.replace('/*SCRIPT*/', () => js);
writeFileSync(out, html);
const gz = gzipSync(Buffer.from(html), { level: 9 }).length;
console.log(`${path.relative(root, out)}: ${(html.length / 1024).toFixed(0)} kB, ${(gz / 1024).toFixed(0)} kB gzipped${dev ? ' (dev)' : ''}`);
