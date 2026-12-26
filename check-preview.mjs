// Evidence check for the local preview server and the ring 3D page.
// Exit 0 only when every URL the page needs answers 200 with real bytes.
import fs from 'node:fs';
import net from 'node:net';

const PORT = Number(process.env.PORT) || 4180;
const BASE = `http://127.0.0.1:${PORT}`;
const cfgSrc = fs.readFileSync('ring-viewer.config.mjs', 'utf8');
const glb = cfgSrc.match(/glb:\s*'([^']+)'/)?.[1];
const data = cfgSrc.match(/data:\s*'([^']+)'/)?.[1];

const urls = [
  '/',
  '/ring-3d.html',
  '/ring-viewer.config.mjs',
  '/level-viewer.mjs',
  '/node_modules/three/build/three.module.js',
  '/node_modules/three/build/three.core.js',
  '/node_modules/three/examples/jsm/loaders/GLTFLoader.js',
  '/node_modules/three/examples/jsm/utils/SkeletonUtils.js',
  '/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js',
  data,
  glb,
];

const fails = [];

function portOpen() {
  return new Promise((resolve) => {
    const s = net.connect({ host: '127.0.0.1', port: PORT });
    s.once('connect', () => { s.end(); resolve(true); });
    s.once('error', () => resolve(false));
    s.setTimeout(1500, () => { s.destroy(); resolve(false); });
  });
}

if (!(await portOpen())) {
  console.error(`FAIL  nothing listens on 127.0.0.1:${PORT}. Start it with: node serve.mjs`);
  process.exit(1);
}

for (const u of urls) {
  if (!u) { fails.push('missing glb/data path in ring-viewer.config.mjs'); continue; }
  try {
    const r = await fetch(BASE + u, { signal: AbortSignal.timeout(10000) });
    const buf = Buffer.from(await r.arrayBuffer());
    const head = buf.subarray(0, 4).toString('latin1');
    const isGlb = u.endsWith('.glb');
    const ok = r.status === 200 && buf.length > 0 && (!isGlb || head === 'glTF');
    console.log(`${ok ? 'ok  ' : 'FAIL'}  ${r.status}  ${String(buf.length).padStart(8)}  ${u}`);
    if (!ok) fails.push(`${u} -> ${r.status}, ${buf.length} bytes${isGlb ? `, magic "${head}"` : ''}`);
  } catch (e) {
    console.log(`FAIL  ERR   ${u}: ${e.message}`);
    fails.push(`${u} -> ${e.message}`);
  }
}

if (fails.length) {
  console.error(`\nNOT READY: ${fails.length} check(s) failed:`);
  for (const f of fails) console.error('  - ' + f);
  process.exit(1);
}
console.log(`\nREADY: ${urls.length} URLs answer 200 from ${BASE}`);
