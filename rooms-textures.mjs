// Tileable textures for the dungeon rooms (stone, wood, iron, one trim sheet,
// and a floor detail overlay). Each one is seamless: the noise lattice wraps at
// the texture period, so tiling never shows a seam. For every base map this
// also writes a tangent-space normal map from the height field and a roughness
// map (channel G, as glTF expects).
//
//   node rooms-textures.mjs   ->  rooms/tex/*.png
import fs from 'node:fs';
import sharp from 'sharp';

const TEX_DIR = 'rooms/tex';

const clampByte = (v) => Math.max(0, Math.min(255, Math.round(v)));
const clamp01 = (v) => Math.max(0, Math.min(1, v));

function hash(ix, iy, seed) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return ((h >>> 0) % 1048576) / 1048576;
}
const smooth = (t) => t * t * (3 - 2 * t);
const wrap = (i, p) => ((i % p) + p) % p;

function vnoise(x, y, seed, px, py) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = smooth(x - ix), fy = smooth(y - iy);
  const a = hash(wrap(ix, px), wrap(iy, py), seed);
  const b = hash(wrap(ix + 1, px), wrap(iy, py), seed);
  const c = hash(wrap(ix, px), wrap(iy + 1, py), seed);
  const d = hash(wrap(ix + 1, px), wrap(iy + 1, py), seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

// fbm over a uv square that wraps at 1; aniso stretches the grain along u
function fbm(u, v, freq, seed, oct = 4, anisoX = 1, anisoY = 1) {
  let amp = 1, sum = 0, norm = 0, f = freq;
  for (let o = 0; o < oct; o++) {
    const fx = f * anisoX, fy = f * anisoY;
    sum += amp * vnoise(u * fx, v * fy, seed + o * 31, fx, fy);
    norm += amp; amp *= 0.5; f *= 2;
  }
  return sum / norm;
}

const seamDist = (t, step) => {
  const h = step / 2;
  return Math.abs(((t + h) % step) - h);
};

// Write one square texture from fn(u, v, x, y) -> { rgb:[0..1,0..1,0..1], h: 0..1, rough: 0..1 }.
// The normals come from the height field, sampled with wrap, so they tile too.
async function writeTex(name, N, fn, heightFn, opts = {}) {
  const base = Buffer.alloc(N * N * 3);
  const hgt = new Float32Array(N * N);
  const rgh = Buffer.alloc(N * N * 3);
  const roughFn = opts.roughFn || ((u, v, x, y, c) => c);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N, v = (y + 0.5) / N;
      const c = fn(u, v, x, y);
      const i = (y * N + x) * 3;
      base[i] = clampByte(c.rgb[0] * 255);
      base[i + 1] = clampByte(c.rgb[1] * 255);
      base[i + 2] = clampByte(c.rgb[2] * 255);
      hgt[y * N + x] = c.h ?? (0.299 * c.rgb[0] + 0.587 * c.rgb[1] + 0.114 * c.rgb[2]);
      const r = clamp01(roughFn(u, v, x, y, c.rough ?? 0.8));
      rgh[i] = 255; rgh[i + 1] = clampByte(r * 255); rgh[i + 2] = 255;
    }
  }
  const S = opts.normal ?? 3.2;
  const nrm = Buffer.alloc(N * N * 3);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 3;
      const l = hgt[y * N + wrap(x - 1, N)], r = hgt[y * N + wrap(x + 1, N)];
      const u = hgt[wrap(y - 1, N) * N + x], d = hgt[wrap(y + 1, N) * N + x];
      const gx = (r - l) * 0.5, gy = (d - u) * 0.5;
      let nx = -gx * S, ny = gy * S, nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      nrm[i] = clampByte((nx * 0.5 + 0.5) * 255);
      nrm[i + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      nrm[i + 2] = clampByte((nz * 0.5 + 0.5) * 255);
    }
  }
  await sharp(base, { raw: { width: N, height: N, channels: 3 } }).png({ compressionLevel: 9 }).toFile(`${TEX_DIR}/${name}.png`);
  await sharp(nrm, { raw: { width: N, height: N, channels: 3 } }).png({ compressionLevel: 9 }).toFile(`${TEX_DIR}/${name}_n.png`);
  if (!opts.noRough) {
    await sharp(rgh, { raw: { width: N, height: N, channels: 3 } }).png({ compressionLevel: 9 }).toFile(`${TEX_DIR}/${name}_r.png`);
  }
  console.log('wrote', name, N);
}

fs.mkdirSync(TEX_DIR, { recursive: true });

// ---- stone: rough rock face with pits, veins and weathering ----------------
await writeTex('stone', 512, (u, v, x, y) => {
  const mott = fbm(u, v, 3, 11, 5);
  const fine = fbm(u, v, 22, 37, 3);
  const pit = fbm(u, v, 40, 71, 2);
  const vein = Math.abs(fbm(u, v, 4, 103, 3) - 0.5);
  let l = 0.80 + (mott - 0.5) * 0.42 + (fine - 0.5) * 0.26;
  let h = 0.55 + (mott - 0.5) * 0.5 + (fine - 0.5) * 0.35;
  if (pit > 0.66) { const k = (pit - 0.66) * 4; l -= k * 0.22; h -= k * 0.3; }        // pits
  if (vein < 0.035) { const k = 1 - vein / 0.035; l -= k * 0.16; h -= k * 0.22; }      // thin cracks
  const warm = fbm(u, v, 2, 191, 3) - 0.5;
  return { rgb: [l * 0.43 + warm * 0.03, l * 0.40 + warm * 0.015, l * 0.34], h: clamp01(h), rough: 0.86 - (fine - 0.5) * 0.16 };
}, null, { normal: 3.6 });

// ---- wood: four boards a tile, long grain, knots and nail heads -----------
await writeTex('wood', 512, (u, v, x, y) => {
  const planks = 4;
  const pv = v * planks, pi = Math.floor(pv), local = pv - pi;
  const gap = Math.min(local, 1 - local) * (512 / planks);
  const tone = 0.82 + hash(pi, 7, 13) * 0.24;
  const grain = fbm(u + pi * 0.23, v, 3, 61 + pi * 5, 4, 6, 1);
  let l = tone * (0.66 + grain * 0.5);
  l += (hash(x, Math.floor(y / 3), 5) - 0.5) * 0.06;
  let h = 0.5 + (grain - 0.5) * 0.25;
  // knots
  for (let k = 0; k < 2; k++) {
    const ku = hash(pi, k, 71), kv = 0.3 + 0.4 * hash(pi, k, 73);
    const d = Math.hypot((u - ku) * 1.0, (local - kv) * 0.3);
    if (d < 0.035) { const s = 1 - d / 0.035; l *= 1 - 0.35 * s; h -= 0.12 * s; }
  }
  // board gaps and nails
  if (gap < 2.6) { const s = gap / 2.6; l *= 0.3 + 0.34 * s; h = 0.1 + 0.2 * s; }
  else if (gap < 4.6) { l *= 0.86 + 0.14 * ((gap - 2.6) / 2.0); h -= 0.08; }
  for (const nu of [0.05, 0.95]) for (const nv of [0.28, 0.72]) {
    const nd = Math.hypot(Math.min(Math.abs(u - nu), 1 - Math.abs(u - nu)) * 512, Math.abs(local - nv) * 128);
    if (nd < 3.6) { l *= 0.36; h = 0.62; } else if (nd < 5.2) { l *= 1.1; h = 0.56; }
  }
  return { rgb: [0.45 * l, 0.31 * l, 0.17 * l], h: clamp01(h), rough: 0.78 + (0.5 - grain) * 0.2 };
}, null, { normal: 3.2 });

// ---- iron: hammered dark metal, scratches and a little rust ----------------
await writeTex('iron', 512, (u, v, x, y) => {
  const ham = fbm(u, v, 6, 211, 3);
  const fine = fbm(u, v, 30, 223, 2);
  const rust = Math.max(0, fbm(u, v, 4, 241, 3) - 0.64) * 2.6;
  let l = 0.62 + (ham - 0.5) * 0.30 + (fine - 0.5) * 0.12;
  let h = 0.5 + (ham - 0.5) * 0.4;
  // hammer dimples: small round dents on a wrapped lattice
  const gx = ((u * 8) % 1) - 0.5, gy = ((v * 8) % 1) - 0.5;
  const dd = Math.hypot(gx, gy);
  if (dd < 0.32) { const s = 1 - dd / 0.32; l -= 0.10 * s; h -= 0.16 * s; }
  // scratches
  const scr = Math.sin((x * 1.0 + y * 2.7) * (Math.PI * 2 / 190) + fbm(u, v, 3, 251, 2) * 6);
  if (scr > 0.996) { l *= 1.2; h += 0.08; } else if (scr < -0.996) { l *= 0.82; h -= 0.06; }
  let r = 0.42 + (fine - 0.5) * 0.18;
  let cr = [l * 0.40, l * 0.41, l * 0.44];
  if (rust > 0.01) {
    const k = Math.min(1, rust);
    cr = [cr[0] * (1 - k) + 0.34 * k, cr[1] * (1 - k) + 0.18 * k, cr[2] * (1 - k) + 0.09 * k];
    r = r + 0.42 * k;
  }
  return { rgb: cr, h: clamp01(h), rough: r };
}, null, { normal: 3.0 });

// ---- trim sheet: 1024x1024, four 256 px bands, each tiles across ----------
// UV v 0..1 maps bottom to top. Band 0 (v 0..0.25) dressed ashlar for door
// frames, band 1 (0.25..0.5) plinth blocks, band 2 (0.5..0.75) coping moulding,
// band 3 (0.75..1) chiselled dark blocks.
await writeTex('trim', 1024, (u, v, x, y) => {
  // PNG row 0 is the top, so the top band of the image is UV band 3
  const band = 3 - Math.min(3, Math.floor(v * 4));
  const lv = (v * 4) % 1;                       // 0 bottom of the band, 1 top
  const ly = lv * 256;                          // pixels up from the band foot
  const fine = fbm(u, v, 26, 311, 3);
  const mott = fbm(u, v, 5, 313, 3);
  const speck = hash(x, y, 317) - 0.5;
  if (band === 0) {
    // ashlar blocks: two across, soft chamfer on every edge
    const bu = (u * 2) % 1, bi = Math.floor(u * 2);
    const du = Math.min(bu, 1 - bu) * 512, dv = Math.min(lv, 1 - lv) * 256;
    const seam = Math.min(du, dv);
    let l = 0.84 + (mott - 0.5) * 0.20 + (fine - 0.5) * 0.12 + speck * 0.04;
    let h = 0.6 + (mott - 0.5) * 0.16;
    if (seam < 7) { const s = seam / 7; l *= 0.46 + 0.34 * s; h = 0.12 + 0.3 * s; }
    else if (seam < 16) { l *= 0.88 + 0.12 * ((seam - 7) / 9); h -= 0.05; }
    const bt = hash(bi, 1, 319) - 0.5;
    return { rgb: [l * (0.50 + bt * 0.04), l * 0.48, l * 0.43], h: clamp01(h), rough: 0.8 + (fine - 0.5) * 0.14 };
  }
  if (band === 1) {
    // plinth: four blocks across, darker, with a round nosing at the top
    const bu = (u * 4) % 1, bi = Math.floor(u * 4);
    const du = Math.min(bu, 1 - bu) * 256, dv = Math.min(lv, 1 - lv) * 256;
    const seam = Math.min(du, dv);
    let l = 0.70 + (mott - 0.5) * 0.22 + (fine - 0.5) * 0.14 + speck * 0.04;
    let h = 0.5 + (mott - 0.5) * 0.14;
    if (seam < 6) { const s = seam / 6; l *= 0.42 + 0.34 * s; h = 0.1 + 0.25 * s; }
    const nose = Math.max(0, 1 - Math.abs(lv - 0.86) / 0.14);
    l += nose * nose * 0.32; h += nose * nose * 0.55;
    l -= Math.max(0, 0.14 - lv) * 1.4; h -= Math.max(0, 0.1 - lv);
    return { rgb: [l * 0.42, l * 0.40, l * 0.36], h: clamp01(h), rough: 0.84 + (fine - 0.5) * 0.14 };
  }
  if (band === 2) {
    // coping: lighter stone with a rounded top and a drip groove
    let l = 0.88 + (mott - 0.5) * 0.14 + (fine - 0.5) * 0.10 + speck * 0.04;
    let h = 0.55 + (mott - 0.5) * 0.12;
    const round = Math.max(0, 1 - Math.abs(lv - 0.55) / 0.42);
    l += round * round * 0.18; h += round * round * 0.5;
    const groove = Math.max(0, 1 - Math.abs(lv - 0.16) / 0.07);
    l -= groove * 0.34; h -= groove * 0.4;
    const j = Math.min((u * 2) % 1, 1 - ((u * 2) % 1)) * 512;
    if (j < 4) { l *= 0.62; h -= 0.2; } else if (j < 9) { l *= 0.92; }
    return { rgb: [l * 0.56, l * 0.54, l * 0.49], h: clamp01(h), rough: 0.86 - (fine - 0.5) * 0.12 };
  }
  // band 3: dark chiselled blocks with tool marks
  const bu = (u * 3) % 1, bi = Math.floor(u * 3);
  const du = Math.min(bu, 1 - bu) * (1024 / 3), dv = Math.min(lv, 1 - lv) * 256;
  const seam = Math.min(du, dv);
  const tool = Math.abs(Math.sin((x * 0.9 + y * 0.5) * (Math.PI * 2 / 22))) * 0.08;
  let l = 0.62 + (mott - 0.5) * 0.20 + (fine - 0.5) * 0.12 - tool;
  let h = 0.5 + (mott - 0.5) * 0.16 - tool * 0.8;
  if (seam < 6) { const s = seam / 6; l *= 0.4 + 0.3 * s; h = 0.08 + 0.22 * s; }
  const bt = hash(bi, 3, 331) - 0.5;
  return { rgb: [l * (0.36 + bt * 0.03), l * 0.34, l * 0.30], h: clamp01(h), rough: 0.88 };
}, null, { normal: 3.6 });

// ---- floor detail: neutral grain + cracks that multiplies the plate --------
await writeTex('floor_detail', 512, (u, v, x, y) => {
  const coarse = fbm(u, v, 5, 401, 4);
  const grain = fbm(u, v, 34, 409, 3);
  const crack = Math.abs(fbm(u, v, 3, 419, 3) - 0.5);
  let d = 0.84 + (coarse - 0.5) * 0.22 + (grain - 0.5) * 0.20;
  let h = 0.5 + (coarse - 0.5) * 0.35 + (grain - 0.5) * 0.4;
  if (crack < 0.028) { const k = 1 - crack / 0.028; d -= k * 0.34; h -= k * 0.4; }
  const pit = fbm(u, v, 46, 421, 2);
  if (pit > 0.68) { const k = (pit - 0.68) * 3.5; d -= k * 0.16; h -= k * 0.25; }
  d = clamp01(d);
  return { rgb: [d, d, d], h: clamp01(h), rough: 0.9 };
}, null, { normal: 3.8, noRough: true });

// ---- paving: worn stone grain for the carved floor slabs ----------------
// The floor is real stone, not the plate: every slab samples this map in
// metres, so the worn grain reads up close and old floor paint is gone.
await writeTex('paving', 512, (u, v, x, y) => {
  const mott = fbm(u, v, 3, 431, 5);
  const fine = fbm(u, v, 24, 439, 3);
  const worn = fbm(u, v, 2, 443, 3);
  const pit = fbm(u, v, 46, 449, 2);
  const vein = Math.abs(fbm(u, v, 5, 457, 3) - 0.5);
  let l = 0.84 + (mott - 0.5) * 0.34 + (fine - 0.5) * 0.24 + (worn - 0.5) * 0.16;
  let h = 0.55 + (mott - 0.5) * 0.42 + (fine - 0.5) * 0.34;
  if (pit > 0.67) { const k = (pit - 0.67) * 3.8; l -= k * 0.20; h -= k * 0.28; }       // pits
  if (vein < 0.03) { const k = 1 - vein / 0.03; l -= k * 0.14; h -= k * 0.20; }       // hairline cracks
  const warm = fbm(u, v, 2, 461, 3) - 0.5;
  return { rgb: [l * 0.40 + warm * 0.03, l * 0.385 + warm * 0.015, l * 0.345], h: clamp01(h), rough: 0.88 - (fine - 0.5) * 0.14 };
}, null, { normal: 3.6 });

console.log('all room textures written to', TEX_DIR);
