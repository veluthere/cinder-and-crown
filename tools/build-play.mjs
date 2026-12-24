// Builds Play.html: a copy of index.html with every game module packed inside it, so the game
// runs when the file is opened by double-clicking (file://), where browsers refuse to load
// separate module files. three.js (vendor/three) and the fonts (vendor/fonts) are packed in too,
// so Play.html works with no internet connection.
//
// Run from anywhere:  node tools/build-play.mjs
// Re-run it after changing anything in js/, style.css, index.html, art/, or audio/.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const fail = (msg) => { console.error(`build-play: ${msg}`); process.exit(1); };

// Replace exactly one occurrence, so a change in the source makes the build fail loudly
// instead of producing a Play.html that silently misbehaves.
function replaceOnce(text, find, repl, where) {
  const n = text.split(find).length - 1;
  if (n !== 1) fail(`expected exactly one "${find}" in ${where}, found ${n}. Update tools/build-play.mjs.`);
  return text.replace(find, () => repl);
}

const dataUrl = (mime, buf) => `data:${mime};base64,${Buffer.from(buf).toString('base64')}`;
// Safe to put inside an inline <script>
const jsString = (s) => JSON.stringify(s).replace(/<\//g, '<\\/').replace(/<!--/g, '<\\!--');

// ---- game modules -> data: URLs, wired together through the import map
const modules = fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.js') && f !== 'ai-worker.js');
const imports = {};
for (const file of modules) {
  let src = read(`js/${file}`);
  src = src.replace(/(\bfrom\s*|\bimport\s*)(['"])\.\/([\w.-]+\.js)\2/g, (m, kw, q, name) => {
    if (!modules.includes(name)) fail(`${file} imports ./${name}, which is not in js/`);
    return `${kw}${q}cc/${name}${q}`;
  });
  if (/import\(\s*['"]\.\//.test(src)) fail(`${file} uses a relative dynamic import(), which Play.html can't resolve`);
  if (file === 'ai-client.js') {
    src = replaceOnce(src, "new URL('./ai-worker.js', import.meta.url)", 'globalThis.__ccWorkerURL', file);
  }
  if (file === 'audio.js' || file === 'guardians.js') { // files come from __ccAssets below
    src = replaceOnce(src, 'new URL(`../${file}`, import.meta.url).href', 'new URL(file, document.baseURI).href', file);
  }
  if (src.includes('import.meta')) fail(`${file} uses import.meta, which Play.html can't support`);
  imports[`cc/${file}`] = dataUrl('text/javascript;charset=utf-8', src);
}

// ---- AI worker: chess.js and the worker body as one self-contained module
const workerBody = read('js/ai-worker.js');
const workerImport = /^import\s*\{[^}]*\}\s*from\s*'\.\/chess\.js';\s*$/m;
if (!workerImport.test(workerBody)) fail('ai-worker.js no longer has a single import from ./chess.js');
const chessSrc = read('js/chess.js');
if (/^\s*import\s/m.test(chessSrc)) fail('chess.js now imports other modules; the worker bundle needs updating');
const workerSrc = `${chessSrc}\n${workerBody.replace(workerImport, '')}`;

// ---- music, sound effects and models, embedded so they load from file://
const assets = {};
const MIME = { '.mp3': 'audio/mpeg', '.json': 'application/json' };
for (const dir of ['audio', 'audio/fx', 'audio/score', 'models']) {
  for (const f of fs.readdirSync(path.join(root, dir))) {
    const mime = MIME[path.extname(f)];
    if (mime) assets[`${dir}/${f}`] = dataUrl(mime, fs.readFileSync(path.join(root, dir, f)));
  }
}

// ---- three.js and the addons the game uses, from vendor/three. Each addon's relative imports are
// rewritten to "three/addons/<path>" keys of the import map, since data: URLs can't resolve them.
const threeRoot = 'vendor/three';
const threeImports = { three: dataUrl('text/javascript;charset=utf-8', read(`${threeRoot}/build/three.module.js`)) };
const addonDir = path.join(root, threeRoot, 'examples/jsm');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
  d.isDirectory() ? walk(path.join(dir, d.name)) : d.name.endsWith('.js') ? [path.join(dir, d.name)] : []);
for (const full of walk(addonDir)) {
  const rel = path.relative(addonDir, full).split(path.sep).join('/');
  const src = fs.readFileSync(full, 'utf8').replace(/(\bfrom\s*|\bimport\s*)(['"])(\.{1,2}\/[^'"]+)\2/g, (m, kw, q, spec) => {
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec));
    if (!fs.existsSync(path.join(addonDir, target))) fail(`${rel} imports ${spec}, which is not in ${threeRoot}/examples/jsm`);
    return `${kw}${q}three/addons/${target}${q}`;
  });
  threeImports[`three/addons/${rel}`] = dataUrl('text/javascript;charset=utf-8', src);
}

// ---- fonts: the stylesheet inlined, each font file as a data: URL
const fontCss = read('vendor/fonts/fonts.css').replace(/url\(([\w.-]+\.woff2)\)/g,
  (m, file) => `url(${dataUrl('font/woff2', fs.readFileSync(path.join(root, 'vendor/fonts', file)))})`);

// ---- the stylesheet, with the stained-glass pictures it shows
const styleCss = read('style.css').replace(/url\((['"]?)(art\/[\w.-]+\.webp)\1\)/g,
  (m, q, file) => `url(${dataUrl('image/webp', fs.readFileSync(path.join(root, file)))})`);
if (/url\((?!['"]?data:|['"]?#)/.test(styleCss)) fail('style.css uses a file this build does not pack in');

// ---- assemble the page from index.html
let html = read('index.html');
const mapMatch = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
if (!mapMatch) fail('index.html has no import map');
const map = JSON.parse(mapMatch[1]);
delete map.imports.three;
delete map.imports['three/addons/'];
map.imports = { ...map.imports, ...threeImports, ...imports };

const boot = `<script>
    // Play.html: built by tools/build-play.mjs. Do not edit; edit the source files and rebuild.
    globalThis.__ccAssets = {${Object.entries(assets).map(([k, v]) => `${jsString(k)}: ${jsString(v)}`).join(',')}};
    // a data: URL, because Chrome refuses blob: workers on pages opened from a file
    globalThis.__ccWorkerURL = ${jsString(dataUrl('text/javascript;charset=utf-8', workerSrc))};
  </script>
  <script type="importmap">${JSON.stringify(map)}</script>`;
html = html.replace(mapMatch[0], () => boot);
html = replaceOnce(html, '<link rel="stylesheet" href="vendor/fonts/fonts.css" />', `<style>${fontCss}</style>`, 'index.html');
html = replaceOnce(html, '<link rel="stylesheet" href="style.css" />', `<style>${styleCss}</style>`, 'index.html');
html = html.replace(/\s*<script id="fileNotice">[\s\S]*?<\/script>/, '');
html = replaceOnce(html, '<script type="module" src="js/main.js"></script>',
  '<script type="module">import \'cc/main.js\';</script>', 'index.html');

fs.writeFileSync(path.join(root, 'Play.html'), html);
console.log(`Wrote Play.html (${(html.length / 1024).toFixed(0)} KB, ${modules.length} modules, ${Object.keys(assets).length} audio file(s))`);
