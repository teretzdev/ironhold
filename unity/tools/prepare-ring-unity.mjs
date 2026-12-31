// Convert the IRONHOLD ring level (GLB + collision + viewer config) into
// Unity-ready assets inside unity/IronholdRing/Assets.
//
// - Mesh:    ring GLB -> Assets/Ring/Data/ring-mesh.bytes (float32, Unity left-handed, X mirrored)
// - Textures: GLB images -> Assets/Ring/Textures/
// - Data:    level config + ring-collision.json -> Assets/Resources/ring-data.json
//
// Gameplay coordinates (collision, walkable, cams, lights, spawn) stay in the
// original map space (same numbers as ring-collision.json and the web viewer).
// Unity world X is the negation of map X; the C# camera code converts.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cfg from '../../ring-viewer.config.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../..');
const ASSETS = path.join(ROOT, 'unity/IronholdRing/Assets');
const TEXD = path.join(ASSETS, 'Ring/Textures');
const DATAD = path.join(ASSETS, 'Ring/Data');
const RESD = path.join(ASSETS, 'Resources');
for (const d of [TEXD, DATAD, RESD]) fs.mkdirSync(d, { recursive: true });

const GLB = path.join(ROOT, 'worldsmith/mecha-depot/3d-ring/ironhold-mecha-depot-ring.glb');
const COLL = path.join(ROOT, 'worldsmith/mecha-depot/3d-ring/ring-collision.json');
const raw = fs.readFileSync(GLB);
const jsonLen = raw.readUInt32LE(12);
const gltf = JSON.parse(raw.slice(20, 20 + jsonLen).toString('utf8'));
const binStart = 12 + 8 + jsonLen + 8;

const CT_SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const NORM_DIV = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const COMPS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function readAccessor(index) {
  const a = gltf.accessors[index];
  const bv = gltf.bufferViews[a.bufferView];
  const comps = COMPS[a.type];
  const size = CT_SIZE[a.componentType];
  const stride = bv.byteStride || comps * size;
  const base = binStart + (bv.byteOffset || 0) + (a.byteOffset || 0);
  const out = new Array(a.count);
  for (let n = 0; n < a.count; n++) {
    const row = new Array(comps);
    for (let c = 0; c < comps; c++) {
      const off = base + n * stride + c * size;
      let v = 0;
      switch (a.componentType) {
        case 5120: v = raw.readInt8(off); if (a.normalized) v = Math.max(v / 127, -1); break;
        case 5121: v = raw.readUInt8(off); if (a.normalized) v /= 255; break;
        case 5122: v = raw.readInt16LE(off); if (a.normalized) v = Math.max(v / 32767, -1); break;
        case 5123: v = raw.readUInt16LE(off); if (a.normalized) v /= 65535; break;
        case 5125: v = raw.readUInt32LE(off); break;
        case 5126: v = raw.readFloatLE(off); break;
        default: throw new Error('component type ' + a.componentType);
      }
      row[c] = v;
    }
    out[n] = row;
  }
  return out;
}

const node = gltf.nodes[gltf.scenes[gltf.scene || 0].nodes[0]];
const T = node.translation || [0, 0, 0];
const S = node.scale || [1, 1, 1];
if (node.rotation || node.matrix) throw new Error('node rotation/matrix not supported by this converter');
for (const v of S) if (Math.abs(v - S[0]) > 1e-6) throw new Error('non-uniform node scale not supported');

// ---------------------------------------------------------------- textures ---
const texNames = [];
for (let i = 0; i < (gltf.images || []).length; i++) {
  const img = gltf.images[i];
  const bv = gltf.bufferViews[img.bufferView];
  const start = binStart + (bv.byteOffset || 0);
  const ext = img.mimeType === 'image/png' ? '.png' : '.jpg';
  const baseName = img.name || `image_${i}`;
  const name = /\.[a-z0-9]+$/i.test(baseName) ? baseName : baseName + ext;
  fs.writeFileSync(path.join(TEXD, name), raw.subarray(start, start + bv.byteLength));
  texNames.push({ name, mime: img.mimeType, texture: (gltf.textures || []).findIndex((t) => t.source === i) });
}
if (!texNames.length) throw new Error('no images in GLB');

// -------------------------------------------------------------------- mesh ---
const MAT_NAMES = gltf.materials.map((m) => m.name);
const submeshes = [];
let totalTris = 0, totalVerts = 0;
const bmin = [Infinity, Infinity, Infinity], bmax = [-Infinity, -Infinity, -Infinity];
const colorStat = { min: [1, 1, 1, 1], max: [0, 0, 0, 0], sum: [0, 0, 0, 0], n: 0 };

for (const prim of gltf.meshes[0].primitives) {
  const pos = readAccessor(prim.attributes.POSITION);
  const nrm = readAccessor(prim.attributes.NORMAL);
  const idx = readAccessor(prim.indices);
  const uv = prim.attributes.TEXCOORD_0 != null ? readAccessor(prim.attributes.TEXCOORD_0) : null;
  const col = prim.attributes.COLOR_0 != null ? readAccessor(prim.attributes.COLOR_0) : null;
  const tan = prim.attributes.TANGENT != null ? readAccessor(prim.attributes.TANGENT) : null;
  const n = pos.length;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3);
  const U = uv ? new Float32Array(n * 2) : null;
  const C = col ? new Float32Array(n * 4) : null;
  const TG = tan ? new Float32Array(n * 4) : null;
  for (let i = 0; i < n; i++) {
    // glTF -> node transform -> Unity world: (-x, y, z), UV v flipped.
    const x = pos[i][0] * S[0] + T[0], y = pos[i][1] * S[1] + T[1], z = pos[i][2] * S[2] + T[2];
    P[i * 3] = -x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
    let nx = -nrm[i][0], ny = nrm[i][1], nz = nrm[i][2];
    const nl = Math.hypot(nx, ny, nz) || 1;
    N[i * 3] = nx / nl; N[i * 3 + 1] = ny / nl; N[i * 3 + 2] = nz / nl;
    if (U) { U[i * 2] = uv[i][0]; U[i * 2 + 1] = 1 - uv[i][1]; }
    if (C) {
      for (let c = 0; c < 4; c++) {
        const v = col[i][c] ?? 1;
        C[i * 4 + c] = v;
        colorStat.min[c] = Math.min(colorStat.min[c], v);
        colorStat.max[c] = Math.max(colorStat.max[c], v);
        colorStat.sum[c] += v;
      }
      colorStat.n++;
    }
    if (TG) {
      const tx = -tan[i][0], ty = tan[i][1], tz = tan[i][2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      TG[i * 4] = tx / tl; TG[i * 4 + 1] = ty / tl; TG[i * 4 + 2] = tz / tl; TG[i * 4 + 3] = -tan[i][3];
    }
    bmin[0] = Math.min(bmin[0], P[i * 3]); bmin[1] = Math.min(bmin[1], P[i * 3 + 1]); bmin[2] = Math.min(bmin[2], P[i * 3 + 2]);
    bmax[0] = Math.max(bmax[0], P[i * 3]); bmax[1] = Math.max(bmax[1], P[i * 3 + 1]); bmax[2] = Math.max(bmax[2], P[i * 3 + 2]);
  }
  // Triangle order is kept: the X mirror reverses winding, which matches
  // Unity's clockwise front-face rule for the original front faces.
  const I = new Uint32Array(idx.length);
  for (let k = 0; k < idx.length; k++) I[k] = idx[k][0];
  const flags = (U ? 1 : 0) | (C ? 2 : 0) | (TG ? 4 : 0);
  submeshes.push({ material: prim.material, matName: MAT_NAMES[prim.material], vertCount: n, idxCount: I.length, flags, P, N, TG, C, U, I });
  totalVerts += n; totalTris += I.length / 3;
}

// Binary: magic 'RGU1', int32 submeshCount, then per submesh:
// int32 material, int32 vertCount, int32 idxCount, byte flags,
// float32 pos[3v], normal[3v], tangent[4v]?, color[4v]?, uv[2v]?, uint32 idx[idxCount]
const chunks = [];
const head = Buffer.alloc(4 + 4);
head.write('RGU1', 0, 'ascii'); head.writeInt32LE(submeshes.length, 4);
chunks.push(head);
for (const s of submeshes) {
  const h = Buffer.alloc(4 + 4 + 4 + 1);
  h.writeInt32LE(s.material, 0); h.writeInt32LE(s.vertCount, 4); h.writeInt32LE(s.idxCount, 8); h.writeUInt8(s.flags, 12);
  chunks.push(h);
  const f32 = (arr) => Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
  chunks.push(f32(s.P), f32(s.N));
  if (s.TG) chunks.push(f32(s.TG));
  if (s.C) chunks.push(f32(s.C));
  if (s.U) chunks.push(f32(s.U));
  chunks.push(Buffer.from(s.I.buffer, s.I.byteOffset, s.I.byteLength));
}
const meshPath = path.join(DATAD, 'ring-mesh.bytes');
fs.writeFileSync(meshPath, Buffer.concat(chunks));

// -------------------------------------------------------------------- data ---
const level = JSON.parse(fs.readFileSync(COLL, 'utf8'));
const col = level.collision;
const cams = Object.entries(cfg.cams).map(([key, c]) => ({
  key, label: c.label || key, ortho: c.type === 'ortho', fov: c.fov ?? 60, near: c.near ?? 0.1,
  far: c.far ?? 1500, halfH: c.halfH ?? 0, pos: c.pos, up: c.up ?? [0, 1, 0], look: c.look,
}));
const data = {
  title: cfg.title, subtitle: cfg.subtitle,
  fogStart: cfg.fog[0], fogEnd: cfg.fog[1],
  zoneLights: (cfg.zoneLights || []).map((l) => ({ p: l.p, c: l.c, i: l.i })),
  // one main lamp per zone + two softer fill lamps per zone (same as level-viewer.mjs)
  fillLights: (() => {
    const zw = cfg.zoneLight || {};
    const out = [];
    const offsets = zw.fillOffsets || [[-6.5, -6.0, 40], [6.5, 6.0, 40]];
    for (const l of cfg.zoneLights || []) {
      for (const [ox, oz, inten] of offsets) {
        const cr = (l.c >> 16) & 255, cg = (l.c >> 8) & 255, cb = l.c & 255;
        const mix = (v) => Math.round(v * 0.65 + 255 * 0.35);
        out.push({
          x: l.p[0] + ox, y: Math.min(l.p[1] - (zw.fillDrop ?? 0.4), zw.fillYMax ?? 4.4), z: l.p[2] + oz,
          c: (mix(cr) << 16) | (mix(cg) << 8) | mix(cb), i: inten,
          // Unity zone lamps use 55 m for the web mainRange 95 m; scale the fill range the same way
          range: Math.round(((zw.fillRange ?? 28) * 55) / (zw.mainRange ?? 95)),
        });
      }
    }
    return out;
  })(),
  mechNames: cfg.mechNames || [],
  cams, defaultCam: cfg.defaultCam || (cams[0] && cams[0].key),
  rooms: cfg.rooms || [], doors: (cfg.doors || []).map((d) => ({ ...d, shortName: d.short || d.name })),
  mechs: level.mechs || [],
  walkable: cfg.walkable || [], spawn: cfg.spawn || { x: 0, z: 0, yaw: 0 },
  walk: cfg.walk || { eye: 1.7, radius: 0.38, speed: 4, runSpeed: 8 },
  doorHeaderY: level.doorHeaderY ?? 5.3,
  clearance: level.clearance || {},
  doorClearance: level.doorClearance || { doors: [], walkerWidth: 0.76, narrowestDoorWidth: 0, mechsFitNarrowest: [] },
  collision: {
    boxes: col.boxes || [], obbs: col.obbs || [], cylinders: col.cylinders || [], arcs: col.arcs || [],
  },
  counts: {
    boxes: (col.boxes || []).length, obbs: (col.obbs || []).length,
    cylinders: (col.cylinders || []).length, arcs: (col.arcs || []).length,
    walkable: (cfg.walkable || []).length, rooms: (cfg.rooms || []).length, doors: (cfg.doors || []).length,
  },
  materials: MAT_NAMES,
  textures: texNames.map((t) => t.name),
};
const dataPath = path.join(RESD, 'ring-data.json');
fs.writeFileSync(dataPath, JSON.stringify(data));

console.log('submeshes', submeshes.map((s) => `${s.matName}:${s.vertCount}v/${s.idxCount / 3}t flags=${s.flags}`).join(' | '));
console.log('verts', totalVerts, 'tris', totalTris, 'bytes', fs.statSync(meshPath).size);
console.log('bounds min', bmin.map((v) => +v.toFixed(2)), 'max', bmax.map((v) => +v.toFixed(2)));
console.log('color min', colorStat.min.map((v) => +v.toFixed(3)), 'max', colorStat.max.map((v) => +v.toFixed(3)), 'mean', colorStat.sum.map((v) => +(v / Math.max(1, colorStat.n)).toFixed(3)));
console.log('textures', texNames.map((t) => t.name).join(', '));
console.log('counts', JSON.stringify(data.counts), 'cams', cams.length, 'zoneLights', data.zoneLights.length, 'fillLights', data.fillLights.length, 'doors', data.doorClearance.doors.length);
