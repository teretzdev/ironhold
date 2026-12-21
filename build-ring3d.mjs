import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { Bag } from './yard3d-geom.mjs';
import { writeSceneGlb } from './ring-glb.mjs';
import { makeTextures } from './ring-textures.mjs';
import { EMIS, atlasUV, buildTexAtlas, buildEmissiveAtlas, emissiveSwatch } from './ring-atlas.mjs';

/* Build the IRONHOLD MECHA DEPOT ring level from the layout of record
   (worldsmith/mecha-depot/layout/ironhold-floorplan-topdown.png), in metres,
   Y-up. THE PIT sits at the centre; eight bays and the belt ring around it;
   mech construction / maintenance on the left, the gallery on the far left;
   staging and cranes, the practice lane, the armory and the warehouse on the
   right; two opposing arena blast doors at the top and bottom. */

const OUT_DIR = 'worldsmith/mecha-depot/3d-ring';
const ASSET_DIR = 'assets/ring';
const GLB_FILE = path.join(OUT_DIR, 'ironhold-mecha-depot-ring.glb');
const COLLISION_FILE = path.join(OUT_DIR, 'ring-collision.json');
const ATLAS_DIR = 'assets/ring/tex';
const ATLAS_FILES = {
  base: path.join(ATLAS_DIR, 'atlas_base.png'),
  normal: path.join(ATLAS_DIR, 'atlas_normal.png'),
  rough: path.join(ATLAS_DIR, 'atlas_rough.png'),
  emissive: path.join(ATLAS_DIR, 'atlas_emissive.png'),
};
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(ASSET_DIR, { recursive: true });

const H = 6.0;      // room wall height
const T = 0.45;     // wall thickness
const RING_R = 19.5;
const PIT_R = 7.0;
const FOOT = { x0: -53, x1: 55, z0: -31, z1: 31, ch: 8 };

const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const hexRgb = (h) => { const s = h.replace('#', ''); return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)]; };
const col = (h) => [...hexRgb(h).map((v) => lin(v / 255)), 1];
const emis = (h, s = 1) => hexRgb(h).map((v) => Math.min(1, lin(v / 255) * s));
const mixHex = (a, b, t) => '#' + hexRgb(a).map((v, i) => Math.round(v * (1 - t) + hexRgb(b)[i] * t).toString(16).padStart(2, '0')).join('');

// key numbers and area names follow the floorplan key in the root README
const ZONES = {
  1: { name: 'THE PIT', lines: ['THE PIT'], sub: 'Central duel arena', color: '#ff9f1c' },
  2: { name: 'BAY RING & BELT', lines: ['BAY RING & BELT'], sub: 'Eight bays round THE PIT; belt transport', color: '#2dd4bf' },
  3: { name: 'ARENA DOORS', lines: ['ARENA DOORS'], sub: 'Two red blast doors, top and bottom', color: '#f43f5e' },
  4: { name: 'GALLERY & MECH DISPLAY', lines: ['GALLERY &', 'MECH DISPLAY'], sub: 'Left hall; mechs in glass display cases', color: '#38bdf8' },
  5: { name: 'CONSTRUCTION WORK AREA', lines: ['CONSTRUCTION', 'WORK AREA'], sub: 'Upper-left room; mechs on stands, parts', color: '#34d399' },
  6: { name: 'MAINTENANCE WORK AREA', lines: ['MAINTENANCE', 'WORK AREA'], sub: 'Lower-left room; repairs, gear, crates', color: '#fde047' },
  7: { name: 'STAGING HALL & CRANES', lines: ['STAGING HALL', '& CRANES'], sub: 'Upper right; crane bay and open hall', color: '#c084fc' },
  8: { name: 'PRACTICE LANE', lines: ['PRACTICE LANE'], sub: 'Striped lane from the ring to the armory', color: '#a3e635' },
  9: { name: 'ARMORY WORKSHOP & VAULT', lines: ['ARMORY WORKSHOP', '& VAULT'], sub: 'Lower right; benches, loader arm, racks', color: '#fb7185' },
  10: { name: 'WAREHOUSE', lines: ['WAREHOUSE'], sub: 'Bottom-right store room; stacked crates', color: '#cbd5e1' },
};
const SIGN_WORLD = { 1: 5.2, 2: 6.0, 3: 4.8, 4: 5.6, 5: 4.6, 6: 4.6, 7: 5.6, 8: 5.4, 9: 5.0, 10: 4.8 };

// --------------------------------------------------------------- materials ---
const MATS = {};
function mat(name, opts) { MATS[name] = { name, ...opts }; return name; }
mat('ground', { base: col('#1a1612'), roughness: 1.0 });
mat('concrete', { base: col('#252b31'), roughness: 0.95 });
mat('wall', { base: col('#3a434d'), metallic: 0.25, roughness: 0.78, doubleSided: true });
mat('wall_dark', { base: col('#262e36'), metallic: 0.2, roughness: 0.82, doubleSided: true });
mat('corridor_floor', { base: col('#252e36'), metallic: 0.25, roughness: 0.8 });
mat('metal', { base: col('#58636f'), metallic: 0.55, roughness: 0.55 });
mat('metal_dark', { base: col('#2c343c'), metallic: 0.45, roughness: 0.65 });
mat('hazard', { base: col('#e7b428'), metallic: 0.1, roughness: 0.7 });
mat('hazard_dark', { base: col('#1c2025'), roughness: 0.9 });
mat('crate', { base: col('#7d5d36'), roughness: 0.9 });
mat('crate_dark', { base: col('#4d3a24'), roughness: 0.92 });
mat('crate_metal', { base: col('#4b5b66'), metallic: 0.35, roughness: 0.7 });
mat('mech_light', { base: col('#b7c2cc'), metallic: 0.45, roughness: 0.42 });
mat('mech_steel', { base: col('#717d89'), metallic: 0.5, roughness: 0.5 });
mat('mech_frame', { base: col('#49535e'), metallic: 0.45, roughness: 0.6 });
mat('mech_dark', { base: col('#252c33'), metallic: 0.35, roughness: 0.65 });
mat('mech_hazard', { base: col('#cfa12a'), metallic: 0.2, roughness: 0.6 });
mat('screen', { base: col('#0b2632'), emissive: emis('#2ac7ff', 0.9), roughness: 0.3 });
mat('lamp', { base: col('#fff1cc'), emissive: emis('#fff1cc', 1.0), roughness: 0.4 });
mat('spark', { base: col('#eaf7ff'), emissive: emis('#bfeaff', 1.0), roughness: 0.2 });
mat('rock', { base: col('#3a3027'), roughness: 1.0 });
mat('panel', { base: col('#2e3740'), metallic: 0.3, roughness: 0.72 });
mat('pipe', { base: col('#4d5964'), metallic: 0.55, roughness: 0.5 });
mat('glass', { base: col('#9fd9e8'), alpha: 0.16, metallic: 0.0, roughness: 0.08, doubleSided: true });
mat('mech_red', { base: col('#8e3b3b'), metallic: 0.4, roughness: 0.55 });
mat('mech_blue', { base: col('#3f6f8f'), metallic: 0.45, roughness: 0.5 });
mat('belt', { base: col('#1d2228'), metallic: 0.2, roughness: 0.85 });
mat('door_red', { base: col('#a3271f'), metallic: 0.35, roughness: 0.5, emissive: emis('#6a120c', 0.5) });
mat('trim_2_glow', { base: col('#2dd4bf'), emissive: emis('#2dd4bf', 0.9), roughness: 0.35, doubleSided: true });

for (const n of Object.keys(ZONES)) {
  const c = ZONES[n].color;
  mat(`floor_${n}`, { base: col(mixHex('#1c232b', c, 0.22)), roughness: 0.88 });
  mat(`trim_${n}`, { base: col(c), emissive: emis(c, 0.85), roughness: 0.35, doubleSided: true });
}

// procedural textures, UVs tiled in world metres (see ring-glb.mjs)
const TEX = await makeTextures();
const brighten = (b, k) => [Math.min(1, b[0] * k), Math.min(1, b[1] * k), Math.min(1, b[2] * k), b[3]];
function texMat(name, tex, uvWorld, patch = {}) {
  const m = MATS[name];
  Object.assign(m, { texture: TEX.base[tex], texKey: tex, uvWorld, base: brighten(m.base, 1.12) }, patch);
}
for (const n of Object.keys(ZONES)) texMat(`floor_${n}`, 'floor_deck', 4.0);
texMat('corridor_floor', 'floor_deck', 4.0);
texMat('wall', 'wall_panel', 4.0);
texMat('wall_dark', 'wall_panel', 4.0);
texMat('crate', 'crate_wood', 1.5, { base: [1, 1, 1, 1] });
texMat('crate_dark', 'crate_wood', 1.5, { base: [0.6, 0.56, 0.52, 1] });
texMat('crate_metal', 'crate_metal', 1.5, { base: [1, 1, 1, 1] });
texMat('hazard', 'hazard_stripes', 1.15, { base: [1, 1, 1, 1], metallic: 0.05 });
for (const m of ['mech_light', 'mech_steel', 'mech_frame', 'mech_dark', 'mech_red', 'mech_blue', 'mech_hazard']) texMat(m, 'mech_armor', 1.7);

// ------------------------------------------------- gameplay colliders (pass 4) ---
const COL = { boxes: [], obbs: [], cyls: [], arcs: [], mechs: [] };
const COL_BAGS = new Set(['wall', 'wall_dark', 'metal_dark', 'metal', 'hazard', 'hazard_dark', 'crate', 'crate_dark', 'crate_metal',
  'mech_light', 'mech_steel', 'mech_frame', 'mech_dark', 'mech_red', 'mech_blue', 'mech_hazard', 'rock', 'belt', 'door_red', 'glass']);
const BAND_Y0 = 0.05, BAND_Y1 = 2.6; // vertical band a walking body occupies
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const inBand = (a, b) => a < BAND_Y1 && b > BAND_Y0;
let mechCap = null;
const rawBagBox = Bag.prototype.box;
Bag.prototype.box = function (x0, y0, z0, x1, y1, z1) {
  if (x1 > x0 && y1 > y0 && z1 > z0 && COL_BAGS.has(this._name) && inBand(y0, y1)) {
    COL.boxes.push({ min: [r2(x0), r2(y0), r2(z0)], max: [r2(x1), r2(y1), r2(z1)] });
  }
  return rawBagBox.call(this, x0, y0, z0, x1, y1, z1);
};

const bags = new Map();
const B = (name) => {
  if (!bags.has(name)) { const b = new Bag(); b._name = name; bags.set(name, b); }
  return bags.get(name);
};

// ------------------------------------------------------------- geometry helpers ---
const UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
const rad = (deg) => (deg * Math.PI) / 180;

function upQuad(bag, x0, z0, x1, z1, y) {
  bag.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [[0, 1], [1, 1], [1, 0], [0, 0]]);
}
function discUp(bag, cx, cz, r, y, segs = 56) { bag.disc(cx, cz, r, y, segs, true); }
function discDown(bag, cx, cz, r, y, segs = 56) { bag.disc(cx, cz, r, y, segs, false); }
function solidCyl(bag, cx, cz, r, y0, y1, segs = 28) {
  if (COL_BAGS.has(bag._name) && inBand(y0, y1)) COL.cyls.push({ x: r2(cx), z: r2(cz), r: r2(r), y0: r2(y0), y1: r2(y1) });
  bag.tube(cx, cz, r, y0, y1, segs);
  bag.disc(cx, cz, r, y1, segs, true);
  bag.disc(cx, cz, r, y0, segs, false);
}
function ringUp(bag, cx, cz, r0, r1, y, segs = 72) {
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
    const o0 = [cx + r1 * Math.cos(a0), cz + r1 * Math.sin(a0)];
    const i0 = [cx + r0 * Math.cos(a0), cz + r0 * Math.sin(a0)];
    const i1 = [cx + r0 * Math.cos(a1), cz + r0 * Math.sin(a1)];
    const o1 = [cx + r1 * Math.cos(a1), cz + r1 * Math.sin(a1)];
    bag.quad([o0[0], y, o0[1]], [i0[0], y, i0[1]], [i1[0], y, i1[1]], [o1[0], y, o1[1]], UV);
  }
}
function arcWall(bag, cx, cz, r, a0, a1, thick, y0, y1, uvs = UV) {
  if (COL_BAGS.has(bag._name) && inBand(y0, y1)) COL.arcs.push({ cx: r2(cx), cz: r2(cz), r: r2(r), thick: r2(thick), a0: r3(a0), a1: r3(a1), y0: r2(y0), y1: r2(y1) });
  const steps = Math.max(2, Math.ceil((a1 - a0) / 0.04));
  const ro = r + thick / 2, ri = r - thick / 2;
  for (let i = 0; i < steps; i++) {
    const t0 = a0 + (a1 - a0) * (i / steps), t1 = a0 + (a1 - a0) * ((i + 1) / steps);
    const o0 = [cx + ro * Math.cos(t0), cz + ro * Math.sin(t0)];
    const o1 = [cx + ro * Math.cos(t1), cz + ro * Math.sin(t1)];
    const i0 = [cx + ri * Math.cos(t0), cz + ri * Math.sin(t0)];
    const i1 = [cx + ri * Math.cos(t1), cz + ri * Math.sin(t1)];
    bag.quad([o1[0], y0, o1[1]], [o0[0], y0, o0[1]], [o0[0], y1, o0[1]], [o1[0], y1, o1[1]], uvs);
    bag.quad([i0[0], y0, i0[1]], [i1[0], y0, i1[1]], [i1[0], y1, i1[1]], [i0[0], y1, i0[1]], uvs);
    bag.quad([o0[0], y1, o0[1]], [i0[0], y1, i0[1]], [i1[0], y1, i1[1]], [o1[0], y1, o1[1]], uvs);
    bag.quad([o1[0], y0, o1[1]], [i1[0], y0, i1[1]], [i0[0], y0, i0[1]], [o0[0], y0, o0[1]], uvs);
  }
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// oriented box, y0 = bottom, rot turns local +x toward (cos rot, sin rot) in (x, z)
function obox(bag, cx, y0, cz, w, h, d, rot = 0) {
  if (COL_BAGS.has(bag._name) && inBand(y0, y0 + h)) COL.obbs.push({ x: r2(cx), z: r2(cz), w: r2(w), d: r2(d), rot: r3(rot), y0: r2(y0), y1: r2(y0 + h) });
  if (mechCap && bag._name && bag._name.startsWith('mech_')) mechCap.push({ cx, cz, w, h, d, rot, y0 });
  const c = Math.cos(rot), s = Math.sin(rot);
  const hx = w / 2, hz = d / 2;
  const local = [
    [-hx, 0, -hz], [hx, 0, -hz], [hx, 0, hz], [-hx, 0, hz],
    [-hx, h, -hz], [hx, h, -hz], [hx, h, hz], [-hx, h, hz],
  ];
  const pts = local.map(([lx, ly, lz]) => [cx + lx * c - lz * s, y0 + ly, cz + lx * s + lz * c]);
  const faces = [[0, 1, 2, 3], [4, 7, 6, 5], [3, 2, 6, 7], [1, 0, 4, 5], [2, 1, 5, 6], [0, 3, 7, 4]];
  const center = [cx, y0 + h / 2, cz];
  for (const f of faces) {
    let p = f.map((i) => pts[i]);
    const n = cross(sub(p[1], p[0]), sub(p[2], p[0]));
    const fc = [0, 1, 2].map((k) => (p[0][k] + p[1][k] + p[2][k] + p[3][k]) / 4);
    if (dot(n, sub(fc, center)) < 0) p = [p[0], p[3], p[2], p[1]];
    bag.quad(p[0], p[1], p[2], p[3], UV);
  }
}
function lineUp(bag, x0, z0, x1, z1, w, y) {
  const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz) || 1;
  const px = (-dz / L) * w / 2, pz = (dx / L) * w / 2;
  bag.quad([x0 + px, y, z0 + pz], [x1 + px, y, z1 + pz], [x1 - px, y, z1 - pz], [x0 - px, y, z0 - pz], UV);
}
function arcFloorStrip(bag, cx, cz, r0, r1, a0, a1, y, segs = 24) {
  for (let i = 0; i < segs; i++) {
    const t0 = a0 + (a1 - a0) * (i / segs), t1 = a0 + (a1 - a0) * ((i + 1) / segs);
    const o0 = [cx + r1 * Math.cos(t0), cz + r1 * Math.sin(t0)];
    const i0 = [cx + r0 * Math.cos(t0), cz + r0 * Math.sin(t0)];
    const i1 = [cx + r0 * Math.cos(t1), cz + r0 * Math.sin(t1)];
    const o1 = [cx + r1 * Math.cos(t1), cz + r1 * Math.sin(t1)];
    bag.quad([o0[0], y, o0[1]], [i0[0], y, i0[1]], [i1[0], y, i1[1]], [o1[0], y, o1[1]], UV);
  }
}
function addDecal(key, texPath, cx, cz, w, h, y = 0.045) {
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - h / 2, z1 = cz + h / 2;
  const bag = new Bag();
  bag.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [[0, 1], [1, 1], [1, 0], [0, 0]]);
  MATS[key] = { name: key, base: [0, 0, 0, 1], roughness: 1, emissive: [1, 1, 1], emissiveTexture: texPath, doubleSided: true };
  bags.set(key, bag);
}

function closedIntervals(a, b, holes) {
  let segs = [[a, b]];
  for (const [h0, h1] of holes.slice().sort((p, q) => p[0] - q[0])) {
    const next = [];
    for (const [s0, s1] of segs) {
      if (h1 <= s0 || h0 >= s1) { next.push([s0, s1]); continue; }
      if (h0 > s0) next.push([s0, Math.min(s1, h0)]);
      if (h1 < s1) next.push([Math.max(s0, h1), s1]);
    }
    segs = next;
  }
  return segs.filter(([s0, s1]) => s1 - s0 > 0.02);
}

// straight wall along x at z = coord (axis 'x') or along z at x = coord (axis 'z')
function axisWall(axis, coord, lo, hi, holes, num, opts = {}) {
  const h = opts.h ?? H, y0 = opts.y0 ?? 0;
  const pTop = opts.plainTop ? 0 : 0.14;
  const runs = closedIntervals(lo, hi, holes);
  for (const [a, b] of runs) {
    if (axis === 'x') {
      B('wall').box(a, y0, coord - T / 2, b, y0 + h, coord + T / 2);
      if (pTop) B(`trim_${num}`).box(a, y0 + h, coord - (T + 0.12) / 2, b, y0 + h + pTop, coord + (T + 0.12) / 2);
      B(`trim_${num}`).box(a, 0.18, coord - (T + 0.14) / 2, b, 0.42, coord + (T + 0.14) / 2);
      const n = Math.max(1, Math.floor((b - a) / 3.7));
      for (let k = 1; k < n; k++) {
        const c = a + ((b - a) * k) / n;
        B('panel').box(c - 0.12, 0.15, coord - (T + 0.16) / 2, c + 0.12, y0 + h - 0.5, coord + (T + 0.16) / 2);
        if (k % 2 === 0) B('lamp').box(c - 0.16, 3.9, coord - (T + 0.2) / 2, c + 0.16, 4.06, coord + (T + 0.2) / 2);
      }
      if (b - a > 1.4) {
        B('pipe').box(a + 0.25, 4.52, coord - (T + 0.16) / 2, b - 0.25, 4.68, coord + (T + 0.16) / 2);
        B('metal_dark').box(a + 0.25, 4.84, coord - (T + 0.15) / 2, b - 0.25, 4.96, coord + (T + 0.15) / 2);
      }
    } else {
      B('wall').box(coord - T / 2, y0, a, coord + T / 2, y0 + h, b);
      if (pTop) B(`trim_${num}`).box(coord - (T + 0.12) / 2, y0 + h, a, coord + (T + 0.12) / 2, y0 + h + pTop, b);
      B(`trim_${num}`).box(coord - (T + 0.14) / 2, 0.18, a, coord + (T + 0.14) / 2, 0.42, b);
      const n = Math.max(1, Math.floor((b - a) / 3.7));
      for (let k = 1; k < n; k++) {
        const c = a + ((b - a) * k) / n;
        B('panel').box(coord - (T + 0.16) / 2, 0.15, c - 0.12, coord + (T + 0.16) / 2, y0 + h - 0.5, c + 0.12);
        if (k % 2 === 0) B('lamp').box(coord - (T + 0.2) / 2, 3.9, c - 0.16, coord + (T + 0.2) / 2, 4.06, c + 0.16);
      }
      if (b - a > 1.4) {
        B('pipe').box(coord - (T + 0.16) / 2, 4.52, a + 0.25, coord + (T + 0.16) / 2, 4.68, b - 0.25);
        B('metal_dark').box(coord - (T + 0.15) / 2, 4.84, a + 0.25, coord + (T + 0.15) / 2, 4.96, b - 0.25);
      }
    }
  }
  for (const [a, b] of holes) addPortal(axis, coord, a, b, num, h);
}

function addPortal(axis, coord, a, b, num, h = H) {
  const postD = T + 0.26, headY = 5.3, headH = 0.5;
  if (axis === 'x') {
    for (const x of [a - 0.16, b + 0.16]) {
      B('metal_dark').box(x - 0.18, 0, coord - postD / 2, x + 0.18, h, coord + postD / 2);
      B('hazard').box(x - 0.21, 0.35, coord - postD / 2 - 0.03, x + 0.21, 1.05, coord + postD / 2 + 0.03);
    }
    B('metal_dark').box(a - 0.34, headY, coord - postD / 2, b + 0.34, headY + headH, coord + postD / 2);
    B('hazard').box(a - 0.34, headY + 0.06, coord - postD / 2 - 0.03, b + 0.34, headY + 0.2, coord + postD / 2 + 0.03);
    B(`trim_${num}`).box((a + b) / 2 - 0.7, headY + 0.22, coord - postD / 2 - 0.04, (a + b) / 2 + 0.7, headY + 0.36, coord + postD / 2 + 0.04);
    upQuad(B('hazard'), a, coord - 0.32, b, coord + 0.32, 0.036);
  } else {
    for (const z of [a - 0.16, b + 0.16]) {
      B('metal_dark').box(coord - postD / 2, 0, z - 0.18, coord + postD / 2, h, z + 0.18);
      B('hazard').box(coord - postD / 2 - 0.03, 0.35, z - 0.21, coord + postD / 2 + 0.03, 1.05, z + 0.21);
    }
    B('metal_dark').box(coord - postD / 2, headY, a - 0.34, coord + postD / 2, headY + headH, b + 0.34);
    B('hazard').box(coord - postD / 2 - 0.03, headY + 0.06, a - 0.34, coord + postD / 2 + 0.03, headY + 0.2, b + 0.34);
    B(`trim_${num}`).box(coord - postD / 2 - 0.04, headY + 0.22, (a + b) / 2 - 0.7, coord + postD / 2 + 0.04, headY + 0.36, (a + b) / 2 + 0.7);
    upQuad(B('hazard'), coord - 0.32, a, coord + 0.32, b, 0.036);
  }
}

// ---------------------------------------------------------------- sign textures ---
async function makeSigns() {
  const signs = {};
  for (const [numStr, z] of Object.entries(ZONES)) {
    const num = Number(numStr);
    const nLines = z.lines.length;
    const W = 1024, Hh = 512;
    const titleLH = 68, titleSize = 56, subSize = 26;
    const titleBlock = nLines * titleLH;
    const subGap = 12, subH = 34;
    const blockH = titleBlock + subGap + subH;
    const top = (Hh - blockH) / 2;
    const firstBase = top + 54;
    const linesSvg = z.lines.map((ln, i) =>
      `<text x="190" y="${firstBase + i * titleLH}" font-family="Segoe UI, Arial, sans-serif" font-size="${titleSize}" font-weight="700" fill="#eef6fa">${ln.replace(/&/g, '&amp;')}</text>`).join('\n');
    const subY = top + titleBlock + subGap + 24;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}">
<rect x="6" y="6" width="${W - 12}" height="${Hh - 12}" rx="26" fill="#0a1218" fill-opacity="0.94" stroke="${z.color}" stroke-width="12"/>
<rect x="22" y="22" width="${W - 44}" height="${Hh - 44}" rx="16" fill="none" stroke="${mixHex(z.color, '#0a1218', 0.55)}" stroke-width="2.5"/>
<circle cx="98" cy="${Hh / 2}" r="58" fill="${z.color}"/>
<text x="98" y="${Hh / 2 + 23}" font-family="Segoe UI, Arial, sans-serif" font-size="66" font-weight="700" text-anchor="middle" fill="#081016">${num}</text>
${linesSvg}
<text x="190" y="${subY}" font-family="Segoe UI, Arial, sans-serif" font-size="${subSize}" font-weight="400" fill="${mixHex(z.color, '#ffffff', 0.35)}">${z.sub.replace(/&/g, '&amp;')}</text>
</svg>`;
    const p = path.join(ASSET_DIR, `sign_${num}.png`);
    await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(p);
    signs[num] = { path: p, aspect: W / Hh, hWorld: SIGN_WORLD[num] / (W / Hh) };
  }
  return signs;
}

// ------------------------------------------------------------- nameplate textures ---
let PLATE_TEX = {};
async function makeNameplates() {
  const defs = {
    vanguard: ['VANGUARD-7', '#38bdf8'],
    specter: ['SPECTER RECON SCOUT', '#38bdf8'],
    bulwark: ['BULWARK DEFENSE FRAME', '#38bdf8'],
    ironclad: ['IRONCLAD HEAVY ASSAULT', '#38bdf8'],
    chimera: ['PROJECT CHIMERA', '#2dd4bf'],
    colossus: ['COLOSSUS FRAME', '#2dd4bf'],
    phantom: ['PHANTOM STEALTH UNIT', '#2dd4bf'],
    hammermill: ['HAMMERMILL', '#fde047'],
    champion: ['IRONHOLD CHAMPION', '#ff9f1c'],
    challenger: ['CHALLENGER FRAME', '#f43f5e'],
    training: ['TRAINING FRAME', '#34d399'],
    stripped: ['STRIPPED HULL', '#cbd5e1'],
    tx9: ['TX-9 TWIN RAIL LANCE', '#ff9f1c'],
  };
  const out = {};
  for (const [key, [text, color]] of Object.entries(defs)) {
    const W = 512, Hh = 256;
    const size = Math.min(46, Math.floor(430 / (text.length * 0.58)));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}">
<rect x="4" y="4" width="${W - 8}" height="${Hh - 8}" rx="18" fill="#0a1218" fill-opacity="0.94" stroke="${color}" stroke-width="7"/>
<rect x="15" y="15" width="${W - 30}" height="${Hh - 30}" rx="10" fill="none" stroke="${mixHex(color, '#0a1218', 0.5)}" stroke-width="2"/>
<circle cx="42" cy="${Hh / 2}" r="11" fill="${color}"/>
<text x="66" y="${Hh / 2 + size * 0.34}" font-family="Segoe UI, Arial, sans-serif" font-size="${size}" font-weight="700" fill="#eef6fa">${text}</text>
</svg>`;
    const p = path.join(ASSET_DIR, `name_${key}.png`);
    await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(p);
    out[key] = { path: p, aspect: W / Hh };
  }
  PLATE_TEX = out;
  return out;
}
function placeNameplate(key, cx, cz, w = 2.8, y = 0.048) {
  const t = PLATE_TEX[key];
  if (!t) throw new Error(`no nameplate texture for ${key}`);
  addDecal(`name_${key}`, t.path, cx, cz, w, w / t.aspect, y);
}
function floorSign(num, cx, cz, signs, y = 0.045) {
  const s = signs[num];
  const w = SIGN_WORLD[num], h = s.hWorld;
  addDecal(`sign_${num}`, s.path, cx, cz, w, h, y);
}

// ------------------------------------------------------------------ props ---
function faceRot(px, pz, tx, tz) { return Math.atan2(px - tx, -(pz - tz)); }
const MECH_SCALE = 0.86; // tallest frame 5.02 m fits under the 5.3 m door headers (see ring-collision.json)
function mech(x, z, rot, scale, opts = {}) {
  scale *= MECH_SCALE;
  const cap = []; mechCap = cap;
  const main = opts.main || 'mech_steel';
  const dark = opts.dark || 'mech_dark';
  const accent = opts.accent || 'mech_frame';
  const bulk = opts.bulk ?? 1;
  const spread = (opts.legSpread ?? 1) * bulk;
  const c = Math.cos(rot), s = Math.sin(rot);
  const P = (bag, lx, y, lz, w, h, d, yaw = 0) => {
    const wx = x + (lx * c - lz * s) * scale;
    const wz = z + (lx * s + lz * c) * scale;
    obox(B(bag), wx, y * scale + (opts.baseY || 0), wz, w * scale, h * scale, d * scale, rot + yaw);
  };
  const hasLegs = opts.legs !== false;
  if (hasLegs) {
    for (const side of [-1, 1]) {
      const lx = side * 0.95 * spread;
      P(dark, lx, 0, 0.18, 1.28 * bulk, 0.4, 1.95);
      P(main, lx, 0, 0.95, 1.1 * bulk, 0.18, 0.5);
      P(dark, lx, 0.4, 0.02, 0.8 * bulk, 1.2, 0.95);
      P(main, lx, 1.0, 0.04, 0.86 * bulk, 0.55, 0.98);
      P(accent, lx, 1.57, 0.05, 0.78 * bulk, 0.26, 0.9);
      P(main, lx, 1.85, -0.04, 0.95 * bulk, 1.08, 1.02);
      P(dark, lx, 2.55, -0.04, 0.75 * bulk, 0.42, 0.9);
      P(dark, lx, 2.9, -0.02, 0.65 * bulk, 0.22, 0.86);
    }
    P(main, 0, 3.06, 0.25, 2.15 * bulk, 0.45, 0.62);
    for (const side of [-1, 1]) P(dark, side * 1.18 * bulk, 2.75, 0.05, 0.28, 0.75, 0.95);
  }
  const hipY = hasLegs ? 3.28 : 0.6;
  P(dark, 0, hipY, 0, 2.25 * bulk, 0.55, 1.2);
  P(main, 0, hipY + 0.5, 0, 2.65 * bulk, 1.55, 1.65);
  P(dark, 0, hipY + 0.95, 0.86 * bulk, 1.7 * bulk, 0.5, 0.16);
  P('glass', 0, hipY + 0.86, 0.9 * bulk, 0.95 * bulk, 0.34, 0.1);
  P(accent, 0, hipY + 0.68, 0.92 * bulk, 0.72, 0.2, 0.12);
  for (const side of [-1, 1]) P(dark, side * 0.78 * bulk, hipY + 0.56, 0.88 * bulk, 0.34, 0.55, 0.14);
  P(dark, 0, hipY + 0.65, -0.9 * bulk, 2.0 * bulk, 1.35, 0.6);
  for (const side of [-1, 1]) {
    P(dark, side * 0.65 * bulk, hipY + 1.95, -0.95 * bulk, 0.38, 0.85, 0.42);
    P(accent, side * 0.65 * bulk, hipY + 2.55, -0.95 * bulk, 0.28, 0.22, 0.34);
  }
  if (opts.head !== false) {
    P(dark, 0, hipY + 2.02, 0.02, 0.55, 0.22, 0.55);
    P(main, 0, hipY + 2.1, 0.05, 0.88, 0.68, 0.86);
    P('screen', 0, hipY + 2.38, 0.48, 0.55, 0.18, 0.08);
    P(dark, 0.3, hipY + 2.7, -0.12, 0.08, 0.44, 0.08);
    if (opts.sensorPod) {
      P(dark, 0.45, hipY + 2.55, 0.1, 0.45, 0.35, 0.55);
      P(accent, 0.45, hipY + 2.72, 0.3, 0.22, 0.18, 0.22);
    }
    if (opts.crown) P(accent, 0, hipY + 2.78, 0.0, 0.5, 0.14, 0.5);
  }
  if (opts.arms !== false) {
    for (const side of [-1, 1]) {
      const hasArm = side < 0 ? opts.leftArm !== false : opts.rightArm !== false;
      if (!hasArm) continue;
      P(main, side * 1.78 * bulk, hipY + 1.32, 0, 1.05 * bulk, 0.78, 1.42);
      P(accent, side * 1.82 * bulk, hipY + 1.78, 0.02, 0.72 * bulk, 0.16, 1.1);
      P(dark, side * 1.68 * bulk, hipY + 0.78, 0.02, 0.28, 0.6, 0.45);
      P(main, side * 1.68 * bulk, hipY + 0.18, 0.02, 0.58 * bulk, 1.25, 0.7);
      P(dark, side * 1.68 * bulk, hipY - 0.2, 0.02, 0.68 * bulk, 0.34, 0.78);
      P(main, side * 1.68 * bulk, hipY - 1.18, 0.12, 0.64 * bulk, 1.0, 0.82);
      P(dark, side * 1.68 * bulk, hipY - 1.55, 0.28, 0.52 * bulk, 0.36, 0.62);
    }
  }
  if (opts.cannon) { P('metal_dark', 1.95 * bulk, hipY + 0.72, 0.55, 0.44, 0.44, 1.7); P('metal', 1.95 * bulk, hipY + 0.82, 1.5, 0.22, 0.22, 0.75); }
  if (opts.lance) { P('metal_dark', 1.95 * bulk, hipY + 1.55, 0.4, 0.25, 0.25, 3.0); P(accent, 1.95 * bulk, hipY + 1.62, 2.0, 0.16, 0.16, 0.75); }
  if (opts.shield) { P(accent, -2.16 * bulk, hipY + 0.1, 0.42, 0.3, 1.65, 1.4); P(dark, -2.32 * bulk, hipY + 0.45, 0.42, 0.08, 0.55, 0.75); }
  if (opts.hammer) { P('metal_dark', 1.9 * bulk, hipY - 1.1, 0.6, 0.55, 0.55, 1.35); P('mech_hazard', 1.9 * bulk, hipY - 1.32, 2.1, 1.05, 1.2, 0.8); }
  if (opts.damaged) { P('spark', -1.95 * bulk, hipY + 0.35, 0.3, 0.18, 0.18, 0.18); P(dark, 1.1, hipY + 0.2, 0.9, 0.5, 0.3, 0.35); }
  mechCap = null;
  let maxR = 0, maxY = 0;
  for (const p of cap) {
    const c = Math.cos(p.rot), s = Math.sin(p.rot);
    for (const lx of [-p.w / 2, p.w / 2]) for (const lz of [-p.d / 2, p.d / 2]) {
      const wx = p.cx + lx * c - lz * s, wz = p.cz + lx * s + lz * c;
      const rr = Math.hypot(wx - x, wz - z);
      if (rr > maxR) maxR = rr;
    }
    if (p.y0 + p.h > maxY) maxY = p.y0 + p.h;
  }
  COL.mechs.push({ key: opts.key || 'mech', x: r2(x), z: r2(z), height: r2(maxY), radius: r2(maxR), parts: cap.length });
}

function targetDummy(x, z, rot = 0, accent = 'hazard') {
  solidCyl(B('metal_dark'), x, z, 0.55, 0, 0.16, 14);
  obox(B('metal_dark'), x, 0.16, z, 0.24, 1.7, 0.24, rot);
  obox(B(accent), x, 1.1, z, 1.25, 1.05, 0.38, rot);
  obox(B('crate_dark'), x, 2.1, z, 0.55, 0.52, 0.45, rot);
  for (const s of [-1, 1]) {
    const c = Math.cos(rot), sn = Math.sin(rot);
    const lx = s * 0.82, lz = 0.16;
    obox(B('metal_dark'), x + lx * c - lz * sn, 1.45, z + lx * sn + lz * c, 0.9, 0.22, 0.22, rot);
  }
  ringUp(B(accent), x, z, 0.8, 0.95, 0.03, 18);
}

function crateStack(x, z, rot = 0, rows = 2, cols = 2, layers = 2, baseSize = 1.25) {
  B('metal_dark').box(x - cols * baseSize * 0.55, 0, z - rows * baseSize * 0.55, x + cols * baseSize * 0.55, 0.14, z + rows * baseSize * 0.55);
  for (let l = 0; l < layers; l++) {
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      if (l > 0 && ((i + j + l) % 3 === 2)) continue;
      const s = baseSize * (0.9 - l * 0.05);
      const lx = (i - (cols - 1) / 2) * baseSize * 1.02;
      const lz = (j - (rows - 1) / 2) * baseSize * 1.02;
      const c = Math.cos(rot), sn = Math.sin(rot);
      const wx = x + lx * c - lz * sn, wz = z + lx * sn + lz * c;
      const b = ((i + j + l) % 3 === 0) ? 'crate' : 'crate_dark';
      obox(B(b), wx, 0.15 + l * baseSize * 0.86, wz, s, baseSize * 0.82, s, rot + ((i + j) % 2 ? 0.05 : -0.04));
      obox(B('metal_dark'), wx, 0.15 + l * baseSize * 0.86 + baseSize * 0.38, wz, s * 1.02, 0.12, s * 1.02, rot);
    }
  }
}

function shelfUnit(x, z, rot, w = 5.5, d = 1.4, h = 4.5, levels = 3, crateBag = 'crate') {
  const c = Math.cos(rot), s = Math.sin(rot);
  for (const ix of [-1, 1]) for (const iz of [-1, 1]) {
    const lx = ix * (w / 2 - 0.15), lz = iz * (d / 2 - 0.12);
    obox(B('metal_dark'), x + lx * c - lz * s, 0, z + lx * s + lz * c, 0.16, h, 0.16, rot);
  }
  for (let l = 0; l < levels; l++) {
    const y = 0.22 + l * (h - 0.4) / levels;
    obox(B('metal_dark'), x, y, z, w, 0.13, d, rot);
    const n = Math.max(2, Math.floor(w / 1.6));
    for (let i = 0; i < n; i++) {
      if ((i + l) % 4 === 3) continue;
      const lx = (i - (n - 1) / 2) * (w / n) * 0.9;
      const lz = ((i + l) % 2 ? 0.14 : -0.1);
      const bw = (w / n) * 0.72, bh = 0.85 + ((i + l) % 3) * 0.12;
      obox(B((i + l) % 3 === 0 ? crateBag : 'crate_dark'), x + lx * c - lz * s, y + 0.15, z + lx * s + lz * c, bw, bh, d * 0.62, rot + ((i % 2) ? 0.04 : -0.03));
    }
  }
  obox(B('hazard'), x, h, z, w, 0.12, 0.14, rot);
}

function gantry(cx, cz, spanX = 8.5, spanZ = 8.5, h = 5.6, accent = 'hazard') {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const px = cx + sx * spanX / 2, pz = cz + sz * spanZ / 2;
    obox(B('metal_dark'), px, 0, pz, 0.55, h, 0.55);
    obox(B(accent), px, 0.35, pz, 0.63, 0.45, 0.63);
    obox(B('metal_dark'), px, 0, pz, 0.9, 0.28, 0.9);
  }
  for (const sz of [-1, 1]) {
    const z = cz + sz * spanZ / 2;
    B('metal').box(cx - spanX / 2 - 0.35, h, z - 0.3, cx + spanX / 2 + 0.35, h + 0.42, z + 0.3);
    B(accent).box(cx - spanX / 2 - 0.35, h + 0.2, z - 0.32, cx + spanX / 2 + 0.35, h + 0.3, z + 0.32);
  }
  for (const sx of [-1, 1]) {
    const px = cx + sx * spanX / 2;
    B('metal').box(px - 0.3, h + 0.42, cz - spanZ / 2 - 0.35, px + 0.3, h + 0.72, cz + spanZ / 2 + 0.35);
  }
  const hx = cx + spanX * 0.3;
  obox(B('metal_dark'), hx, h + 0.12, cz, 1.45, 0.55, 1.15);
  B('metal').box(hx - 0.09, 3.2, cz - 0.09, hx + 0.09, h + 0.2, cz + 0.09);
  obox(B('mech_hazard'), hx, 2.75, cz, 0.55, 0.5, 0.55);
  obox(B('lamp'), cx - spanX * 0.18, h - 0.55, cz, 0.55, 0.3, 0.55);
  obox(B('lamp'), cx + spanX * 0.18, h - 0.55, cz, 0.55, 0.3, 0.55);
}

function crane(x, z, rot, reach = 9.5, accent = 'hazard') {
  const c = Math.cos(rot), s = Math.sin(rot);
  const P = (lx, lz) => [x + lx * c - lz * s, z + lx * s + lz * c];
  solidCyl(B('metal_dark'), x, z, 1.15, 0, 0.5, 20);
  solidCyl(B(accent), x, z, 0.98, 0.5, 0.68, 20);
  obox(B('metal_dark'), x, 0.68, z, 0.78, 3.9, 0.78, rot);
  obox(B('metal'), x, 3.0, z, 0.86, 0.18, 0.86, rot);
  obox(B('hazard'), x, 1.2, z, 0.82, 0.34, 0.82, rot);
  const [jx, jz] = P(0.9, 0);
  obox(B('metal_dark'), jx, 4.45, jz, 1.85, 1.15, 1.7, rot);
  obox(B('screen'), jx, 4.95, jz, 0.06, 0.5, 0.9, rot);
  obox(B('lamp'), jx, 5.62, jz, 0.5, 0.14, 0.5, rot);
  // jib arm, counterweight and cable
  const [bx, bz] = P(1.6 + reach / 2 - 1.3, 0);
  obox(B('metal_dark'), bx, 4.95, bz, reach + 2.6, 0.42, 0.46, rot);
  const [tx, tz] = P(1.4, 0);
  obox(B('hazard'), tx, 5.0, tz, reach + 1.8, 0.18, 0.5, rot);
  const [kx, kz] = P(-1.1, 0);
  obox(B('metal_dark'), kx, 4.55, kz, 2.0, 0.85, 1.1, rot);
  const [cwx, cwz] = P(-1.75, 0);
  obox(B('hazard'), cwx, 4.62, cwz, 0.5, 0.7, 1.18, rot);
  const [hx, hz] = P(1.6 + reach * 0.72, 0);
  obox(B('metal_dark'), hx, 4.72, hz, 0.72, 0.42, 0.6, rot);
  B('metal').box(hx - 0.05, 2.5, hz - 0.05, hx + 0.05, 4.9, hz + 0.05);
  obox(B('mech_hazard'), hx, 1.85, hz, 0.6, 0.68, 0.6, rot);
  obox(B('lamp'), hx, 1.7, hz, 0.26, 0.2, 0.26, rot);
}

function hoverDrone(x, z, y = 3.2, rot = 0, accent = 'trim_3') {
  obox(B('metal_dark'), x, y, z, 0.95, 0.34, 0.72, rot);
  obox(B(accent), x, y + 0.17, z, 0.5, 0.13, 0.4, rot);
  const c = Math.cos(rot), s = Math.sin(rot);
  for (const [lx, lz] of [[-0.78, -0.5], [0.78, -0.5], [-0.78, 0.5], [0.78, 0.5]]) {
    obox(B('metal'), x + lx * c - lz * s, y + 0.16, z + lx * s + lz * c, 0.72, 0.06, 0.13, rot);
  }
  obox(B('spark'), x, y - 0.24, z, 0.2, 0.14, 0.2, rot);
}

function weaponRack(x, z, rot, accent = 'trim_9') {
  const c = Math.cos(rot), s = Math.sin(rot);
  const P = (lx, lz) => [x + lx * c - lz * s, z + lx * s + lz * c];
  for (const sx of [-1, 1]) {
    const [px, pz] = P(sx * 1.4, 0);
    obox(B('metal_dark'), px, 0, pz, 0.14, 2.6, 0.45, rot);
    obox(B('hazard'), px, 2.6, pz, 0.18, 0.12, 0.5, rot);
  }
  obox(B('metal_dark'), x, 0.35, z, 2.95, 0.12, 0.42, rot);
  obox(B('metal_dark'), x, 1.45, z, 2.95, 0.1, 0.38, rot);
  for (let i = 0; i < 5; i++) {
    const [px, pz] = P((i - 2) * 0.5, 0.06);
    obox(B('metal_dark'), px, 0.47, pz, 0.14, 1.85, 0.16, rot);
    obox(B('mech_dark'), px, 1.35, pz, 0.42, 0.24, 0.2, rot);
    obox(B(accent), px, 2.25, pz, 0.2, 0.35, 0.18, rot);
  }
}

function warehouseLoader(x, z, rot) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const P = (lx, lz) => [x + lx * c - lz * s, z + lx * s + lz * c];
  obox(B('metal_dark'), x, 0.18, z, 1.15, 0.55, 2.2, rot);
  obox(B('hazard'), x, 0.73, z, 1.2, 0.18, 2.25, rot);
  const [mx, mz] = P(0, 1.12);
  obox(B('metal_dark'), mx, 0.2, mz, 0.14, 3.35, 0.14, rot);
  obox(B('metal'), mx, 0.28, mz, 0.9, 0.12, 0.12, rot);
  for (const lx of [-0.48, 0.48]) {
    const [px, pz] = P(lx, 0.95);
    obox(B('crate_dark'), px, 0.15, pz, 0.32, 0.4, 0.62, rot);
    obox(B('metal_dark'), px, 0.35, pz, 0.34, 0.08, 0.64, rot);
  }
  const [cbx, cbz] = P(0, -0.35);
  obox(B('metal_dark'), cbx, 0.76, cbz, 0.82, 0.65, 0.95, rot);
  obox(B('glass'), cbx, 1.41, cbz, 0.72, 0.55, 0.82, rot);
  obox(B('metal_dark'), cbx, 1.98, cbz, 0.85, 0.1, 0.95, rot);
  obox(B('lamp'), cbx, 2.1, cbz, 0.4, 0.1, 0.2, rot);
  const [fx, fz] = P(0, 1.72);
  obox(B('metal'), fx, 0.22, fz, 1.05, 0.08, 0.95, rot);
  obox(B('crate_metal'), fx, 0.3, fz, 0.9, 0.7, 0.75, rot);
}

function officeChair(x, z, rot, accent = 'trim_7') {
  const c = Math.cos(rot), s = Math.sin(rot);
  const P = (lx, lz) => [x + lx * c - lz * s, z + lx * s + lz * c];
  obox(B('metal_dark'), x, 0, z, 0.95, 0.14, 0.95, rot);
  const [bx, bz] = P(0, -0.02); obox(B('metal_dark'), bx, 0.14, bz, 0.22, 0.55, 0.22, rot);
  obox(B('mech_dark'), x, 0.66, z, 0.95, 0.18, 0.9, rot);
  const [px, pz] = P(0, 0.05); obox(B('mech_dark'), px, 0.84, pz, 0.88, 0.16, 0.82, rot);
  const [kx, kz] = P(0, 0.42); obox(B(accent), kx, 0.86, kz, 0.76, 0.13, 0.16, rot);
  const [rx, rz] = P(0, -0.45);
  obox(B('mech_dark'), rx, 0.84, rz, 0.95, 0.9, 0.18, rot);
  obox(B(accent), rx, 1.72, rz, 0.82, 0.16, 0.22, rot);
}

// ----------------------------------------------------------------- trusses ---
function trussX(x0, x1, z, num, lamps = [0.28, 0.72]) {
  B('metal_dark').box(x0, 5.65, z - 0.13, x1, 5.97, z + 0.13);
  B(`trim_${num}`).box(x0, 5.71, z - 0.15, x1, 5.77, z + 0.15);
  for (const t of lamps) {
    const lx = x0 + (x1 - x0) * t;
    obox(B('metal_dark'), lx, 5.42, z, 0.6, 0.16, 0.6);
    obox(B('lamp'), lx, 5.28, z, 0.36, 0.14, 0.36);
  }
}
function trussZ(z0, z1, x, num, lamps = [0.3, 0.7]) {
  B('metal_dark').box(x - 0.13, 5.65, z0, x + 0.13, 5.97, z1);
  B(`trim_${num}`).box(x - 0.15, 5.71, z0, x + 0.15, 5.77, z1);
  for (const t of lamps) {
    const lz = z0 + (z1 - z0) * t;
    obox(B('metal_dark'), x, 5.42, lz, 0.6, 0.16, 0.6);
    obox(B('lamp'), x, 5.28, lz, 0.36, 0.14, 0.36);
  }
}

// --------------------------------------------------------------- ground & slabs ---
function buildBase() {
  upQuad(B('ground'), -105, -88, 105, 88, -0.55);
  // concrete raft under the whole footprint
  B('concrete').box(FOOT.x0 - 0.5, -0.55, FOOT.z0 - 0.5, FOOT.x1 + 0.5, -0.02, FOOT.z1 + 0.5);
  const F = (num, x0, z0, x1, z1, y = 0.006) => upQuad(B(`floor_${num}`), x0, z0, x1, z1, y);
  // left wing
  F(4, -52.8, -30.8, -35.2, 30.8);         // gallery
  F(5, -34.8, -25.8, -21.7, -6.2);         // construction
  F(6, -34.8, 6.2, -21.7, 25.8);           // maintenance
  upQuad(B('corridor_floor'), -35.2, -5.8, -19.5, 5.8, 0.010);   // left passage
  // right wing
  F(7, 21.7, -28.8, 47.8, -5.2);           // staging hall
  F(8, 21.7, -5.2, 54.8, 4.3);             // practice lane
  F(9, 21.7, 4.7, 54.8, 19.8);             // armory
  F(9, 21.7, 19.8, 35.8, 30.8);            // armory apron
  F(10, 36.2, 20.2, 54.8, 23.2);           // warehouse north strip
  F(10, 36.2, 23.2, 54.8, 30.8);           // warehouse
  F(10, 48.2, -30.8, 54.8, -5.2);          // NE storage bay
  // ring bay floor (annulus) and pit floor
  ringUp(B('floor_2'), 0, 0, 7.25, 19.3, 0.008, 112);
  discUp(B('floor_1'), 0, 0, 7.0, -0.9, 80);
  // floor seams in the big rooms
  const seams = (x0, z0, x1, z1, step = 4.6) => {
    for (let x = x0 + step; x < x1 - 0.8; x += step) lineUp(B('hazard_dark'), x, z0 + 0.7, x, z1 - 0.7, 0.07, 0.019);
    for (let z = z0 + step; z < z1 - 0.8; z += step) lineUp(B('hazard_dark'), x0 + 0.7, z, x1 - 0.7, z, 0.07, 0.019);
  };
  seams(-52.2, -30.2, -35.8, 30.2, 6.2);
  seams(22.2, -28.3, 47.4, -5.6, 5.2);
  seams(22.2, -4.8, 54.4, 4.0, 5.2);
  seams(22.2, 5.2, 54.4, 19.4, 5.2);
}

// --------------------------------------------------------------- perimeter hull ---
function buildHull() {
  const { x0, x1, z0, z1, ch } = FOOT;
  const V = [[x0 + ch, z0], [x1 - ch, z0], [x1, z0 + ch], [x1, z1 - ch], [x1 - ch, z1], [x0 + ch, z1], [x0, z1 - ch], [x0, z0 + ch]];
  const WT = 0.6, WH = 6.2;
  for (let i = 0; i < V.length; i++) {
    const a = V[i], b = V[(i + 1) % V.length];
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), rot = Math.atan2(dz, dx);
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    obox(B('wall'), mx, 0, mz, L + 0.3, WH, WT, rot);
    obox(B('metal_dark'), mx, WH, mz, L + 0.42, 0.18, WT + 0.14, rot);
    obox(B('trim_2'), mx, 0.18, mz, L, 0.26, WT + 0.1, rot);
    obox(B('trim_2'), mx, WH - 0.42, mz, L, 0.14, WT + 0.1, rot);
    const n = Math.max(1, Math.round(L / 8.5));
    for (let k = 1; k < n; k++) {
      const t = k / n;
      const px = a[0] + dx * t, pz = a[1] + dz * t;
      obox(B('panel'), px, 0, pz, 0.55, WH - 0.6, WT + 0.22, rot);
      obox(B('hazard'), px, 0.34, pz, 0.62, 0.8, WT + 0.26, rot);
    }
  }
}

// ------------------------------------------------------------------- ring ---
function buildRing() {
  const haE = Math.asin(2.5 / RING_R);       // east / west openings, 5 m
  const haD = Math.asin(3.0 / RING_R);       // north / south blast doors, 6 m
  const E0 = -haE, E1 = haE;
  const S0 = Math.PI / 2 - haD, S1 = Math.PI / 2 + haD;
  const W0 = Math.PI - haE, W1 = Math.PI + haE;
  const N0 = 1.5 * Math.PI - haD, N1 = 1.5 * Math.PI + haD;
  const arcs = [[E1, S0], [S1, W0], [W1, N0], [N1, 2 * Math.PI + E0]];
  const gaps = [
    { a0: E0, a1: E1, kind: 'door' }, { a0: S0, a1: S1, kind: 'blast' },
    { a0: W0, a1: W1, kind: 'door' }, { a0: N0, a1: N1, kind: 'blast' },
  ];

  // outer ring wall
  for (const [a0, a1] of arcs) {
    arcWall(B('wall'), 0, 0, RING_R, a0, a1, T, 0, H);
    arcWall(B('metal_dark'), 0, 0, RING_R, a0, a1, T + 0.12, H, H + 0.16);
    arcWall(B('trim_2'), 0, 0, RING_R, a0, a1, T + 0.16, 0.18, 0.42);
    arcWall(B('pipe'), 0, 0, RING_R - T / 2 - 0.06, a0 + 0.015, a1 - 0.015, 0.12, 4.52, 4.68);
    arcWall(B('pipe'), 0, 0, RING_R + T / 2 + 0.06, a0 + 0.015, a1 - 0.015, 0.12, 4.52, 4.68);
    arcWall(B('trim_2'), 0, 0, RING_R - T / 2 - 0.05, a0 + 0.01, a1 - 0.01, 0.1, 5.95, 6.08);
    arcFloorStrip(B('trim_2'), 0, 0, RING_R - 1.95, RING_R - 1.72, a0, a1, 0.024, 48);
    const n = Math.max(1, Math.floor(((a1 - a0) * RING_R) / 3.7));
    for (let k = 1; k < n; k++) {
      const a = a0 + ((a1 - a0) * k) / n;
      const ca = Math.cos(a), sa = Math.sin(a);
      obox(B('panel'), RING_R * ca, 0.15, RING_R * sa, T + 0.18, H - 0.5, 0.24, a);
      if (k % 2 === 0) {
        obox(B('lamp'), (RING_R - T / 2 - 0.16) * ca, 3.9, (RING_R - T / 2 - 0.16) * sa, 0.12, 0.16, 0.34, a);
        obox(B('lamp'), (RING_R + T / 2 + 0.16) * ca, 3.9, (RING_R + T / 2 + 0.16) * sa, 0.12, 0.16, 0.34, a);
      }
    }
  }
  // openings: posts, headers, hazard edges, red blast doors
  for (const g of gaps) {
    const { a0, a1, kind } = g;
    for (const a of [a0, a1]) {
      const ca = Math.cos(a), sa = Math.sin(a);
      obox(B('metal_dark'), RING_R * ca, 0, RING_R * sa, T + 0.34, H, 0.42, a);
      obox(B('hazard'), RING_R * ca, 0.35, RING_R * sa, T + 0.4, 0.7, 0.5, a);
      obox(B(kind === 'blast' ? 'trim_3' : 'trim_2'), RING_R * ca, 1.08, RING_R * sa, T + 0.4, 0.12, 0.48, a);
      obox(B(kind === 'blast' ? 'trim_3' : 'trim_2'), RING_R * ca, 5.62, RING_R * sa, T + 0.4, 0.12, 0.48, a);
    }
    arcWall(B('metal_dark'), 0, 0, RING_R, a0, a1, T + 0.26, 5.4, 5.9);
    arcWall(B('hazard'), 0, 0, RING_R, a0 + 0.006, a1 - 0.006, T + 0.3, 5.46, 5.58);
    arcWall(B(kind === 'blast' ? 'trim_3' : 'trim_2'), 0, 0, RING_R - T / 2 - 0.1, a0 + 0.02, a1 - 0.02, 0.1, 5.63, 5.77);
    arcWall(B(kind === 'blast' ? 'trim_3' : 'trim_2'), 0, 0, RING_R + T / 2 + 0.1, a0 + 0.02, a1 - 0.02, 0.1, 5.63, 5.77);
    arcFloorStrip(B('hazard'), 0, 0, RING_R - 0.34, RING_R + 0.34, a0, a1, 0.036, 14);
    if (kind === 'blast') {
      // raised red blast door, half open above the passage
      arcWall(B('door_red'), 0, 0, RING_R, a0 + 0.012, a1 - 0.012, T + 0.3, 3.5, 5.42);
      arcWall(B('hazard'), 0, 0, RING_R, a0 + 0.012, a1 - 0.012, T + 0.34, 3.5, 3.82);
      arcWall(B('trim_3'), 0, 0, RING_R, a0 + 0.014, a1 - 0.014, T + 0.34, 5.36, 5.46);
      for (const a of [a0 + 0.05, a1 - 0.05]) {
        const ca = Math.cos(a), sa = Math.sin(a);
        arcWall(B('mech_dark'), 0, 0, RING_R, a - 0.008, a + 0.008, T + 0.32, 3.5, 5.42);
      }
    }
  }

  // radial cover beams over the bays, at the bay divider angles
  for (let k = 0; k < 8; k++) {
    const a = rad(22.5 + 45 * k), ca = Math.cos(a), sa = Math.sin(a);
    const mid = (7.6 + 19.2) / 2, len = 19.2 - 7.6;
    obox(B('metal_dark'), mid * ca, 5.5, mid * sa, len, 0.28, 0.3, a);
    obox(B('trim_2'), mid * ca, 5.58, mid * sa, len - 0.4, 0.06, 0.34, a);
    for (const rr of [11.2, 15.6]) {
      obox(B('metal_dark'), rr * ca, 5.3, rr * sa, 0.5, 0.22, 0.5, a);
      obox(B('lamp'), rr * ca, 5.18, rr * sa, 0.32, 0.12, 0.32, a);
    }
  }

  // inner parapet ring round THE PIT
  const haP = Math.asin(2.2 / PIT_R);
  const pS = Math.PI / 2 + haP, pN = 1.5 * Math.PI - haP;
  const innerArcs = [[pS, pN], [pN + 2 * haP, 2 * Math.PI + Math.PI / 2 - haP]];
  for (const [a0, a1] of innerArcs) {
    arcWall(B('wall'), 0, 0, PIT_R, a0, a1, 0.5, -0.9, 1.05);
    arcWall(B('trim_1'), 0, 0, PIT_R, a0, a1, 0.66, 1.05, 1.17);
    arcWall(B('metal'), 0, 0, PIT_R, a0, a1, 0.1, 1.56, 1.64);
    arcWall(B('hazard'), 0, 0, PIT_R - 0.28, a0 + 0.004, a1 - 0.004, 0.06, -0.62, -0.42);
    const n = Math.floor(((a1 - a0) * PIT_R) / 1.9);
    for (let k = 0; k <= n; k++) {
      const a = a0 + ((a1 - a0) * k) / n;
      obox(B('metal_dark'), PIT_R * Math.cos(a), 1.17, PIT_R * Math.sin(a), 0.1, 0.39, 0.1, a);
    }
  }
  // stair flank walls and steps at the north and south pit openings
  for (const s of [-1, 1]) {
    for (const sx of [-1, 1]) {
      const x = sx * 2.16;
      B('wall').box(x - 0.2, -0.9, s < 0 ? -7.45 : 5.65, x + 0.2, 1.17, s < 0 ? -5.65 : 7.45);
      B('trim_1').box(x - 0.26, 1.17, s < 0 ? -7.5 : 5.6, x + 0.26, 1.27, s < 0 ? -5.6 : 7.5);
    }
    for (let k = 0; k < 3; k++) {
      const top = -(k + 1) * 0.225;
      const z0 = s < 0 ? -7.15 + k * 0.48 : 6.19 - k * 0.48;
      const z1 = z0 + 0.48;
      B('metal_dark').box(-2.0, -0.9, z0, 2.0, top, z1);
      B('hazard').box(-2.0, top, s < 0 ? z0 : z1 - 0.12, 2.0, top + 0.025, s < 0 ? z0 + 0.12 : z1);
    }
  }

  // pit floor markings
  ringUp(B('trim_1'), 0, 0, 5.65, 5.9, -0.892, 96);
  ringUp(B('trim_1'), 0, 0, 3.62, 3.78, -0.892, 80);
  ringUp(B('hazard_dark'), 0, 0, 6.42, 6.62, -0.892, 96);
  // centre dais and hatch
  solidCyl(B('metal_dark'), 0, 0, 2.05, -0.9, -0.64, 40);
  solidCyl(B('trim_1'), 0, 0, 1.82, -0.64, -0.58, 40);
  solidCyl(B('metal'), 0, 0, 1.55, -0.58, -0.52, 40);
  solidCyl(B('metal_dark'), 0, 0, 1.0, -0.52, -0.4, 32);
  solidCyl(B('trim_1'), 0, 0, 0.72, -0.4, -0.34, 28);
  solidCyl(B('screen'), 0, 0, 0.3, -0.34, -0.28, 20);
  // scoring pylons
  for (const [dx, dz] of [[-4.9, -4.9], [4.9, -4.9], [4.9, 4.9], [-4.9, 4.9]]) {
    solidCyl(B('metal_dark'), dx, dz, 0.5, -0.9, -0.6, 14);
    solidCyl(B('metal'), dx, dz, 0.3, -0.6, 1.1, 10);
    solidCyl(B('trim_1'), dx, dz, 0.35, 0.72, 0.94, 10);
    solidCyl(B('metal_dark'), dx, dz, 0.42, 1.1, 1.28, 10);
    obox(B('screen'), dx, 0.1, dz - 0.32, 0.38, 0.36, 0.07);
  }

  // belt transport ring round the pit
  ringUp(B('metal_dark'), 0, 0, 9.3, 11.1, 0.032, 112);
  ringUp(B('trim_2'), 0, 0, 9.3, 9.44, 0.038, 112);
  ringUp(B('trim_2'), 0, 0, 10.96, 11.1, 0.038, 112);
  for (let k = 0; k < 72; k++) {
    const a = (k / 72) * Math.PI * 2;
    obox(B('belt'), 10.2 * Math.cos(a), 0.033, 10.2 * Math.sin(a), 1.52, 0.012, 0.07, a);
  }
  for (let k = 0; k < 8; k++) {
    const a = rad(22.5 + 45 * k);
    obox(B('trim_2'), 10.2 * Math.cos(a), 0.048, 10.2 * Math.sin(a), 0.95, 0.012, 0.24, a);
  }
  // belt carts with parts
  for (const [aDeg, part] of [[14, 'crate'], [104, 'leg'], [194, 'crate'], [284, 'leg']]) {
    const a = rad(aDeg), cx = 10.55 * Math.cos(a), cz = 10.55 * Math.sin(a);
    obox(B('metal_dark'), cx, 0.046, cz, 2.25, 0.2, 1.5, a);
    obox(B('hazard'), cx, 0.246, cz, 2.27, 0.06, 1.52, a);
    if (part === 'crate') {
      obox(B('crate_metal'), cx, 0.31, cz, 1.45, 0.82, 1.05, a);
      obox(B('metal_dark'), cx, 0.72, cz, 1.47, 0.1, 1.07, a);
    } else {
      obox(B('mech_steel'), cx, 0.31, cz, 1.75, 0.5, 0.95, a);
      obox(B('mech_dark'), cx, 0.81, cz, 1.15, 0.42, 0.7, a);
      obox(B('trim_2'), cx, 1.23, cz, 0.6, 0.12, 0.45, a);
    }
  }

  // eight bay divider walls (half height) at 22.5 + 45k degrees
  for (let k = 0; k < 8; k++) {
    const a = rad(22.5 + 45 * k), ca = Math.cos(a), sa = Math.sin(a);
    obox(B('wall_dark'), 15.3 * ca, 0, 15.3 * sa, 7.5, 2.8, 0.4, a);
    obox(B('metal'), 15.3 * ca, 2.8, 15.3 * sa, 7.6, 0.14, 0.5, a);
    obox(B('trim_2'), 15.3 * ca, 2.86, 15.3 * sa, 7.2, 0.07, 0.56, a);
    obox(B('hazard'), 11.72 * ca, 0, 11.72 * sa, 0.42, 2.45, 0.56, a);
    obox(B('lamp'), 14.0 * ca - 0.26 * sa, 1.7, 14.0 * sa + 0.26 * ca, 0.5, 0.1, 0.08, a + Math.PI / 2);
    obox(B('lamp'), 16.4 * ca + 0.26 * sa, 1.7, 16.4 * sa - 0.26 * ca, 0.5, 0.1, 0.08, a + Math.PI / 2);
  }
  // hazard lane edges down the north and south door bays
  for (const s of [-1, 1]) {
    for (const sx of [-1, 1]) {
      upQuad(B('hazard'), sx * 3.0 - 0.13, Math.min(s * 7.4, s * 18.9), sx * 3.0 + 0.13, Math.max(s * 7.4, s * 18.9), 0.022);
    }
  }
}

function buildPit() {
  // champion and challenger face off across THE PIT
  const c = [-3.3, 0.2], x = [3.3, -0.2];
  mech(c[0], c[1], faceRot(c[0], c[1], 0, 0), 0.8, {
    main: 'mech_steel', dark: 'mech_dark', accent: 'trim_1', bulk: 1.06, cannon: true, lance: true, crown: true, baseY: -0.9,
  });
  mech(x[0], x[1], faceRot(x[0], x[1], 0, 0), 0.78, {
    main: 'mech_red', dark: 'mech_dark', accent: 'mech_hazard', bulk: 1.0, shield: true, hammer: true, baseY: -0.9,
  });
  placeNameplate('champion', -3.3, 2.3, 2.0, -0.875);
  placeNameplate('challenger', 3.3, 2.3, 2.0, -0.875);
}

function buildBays() {
  const P = (aDeg, r) => [r * Math.cos(rad(aDeg)), r * Math.sin(rad(aDeg))];
  const bayMech = (aDeg, scale, opts, key, nameW = 2.25) => {
    const [mx, mz] = P(aDeg, 13.0);
    mech(mx, mz, faceRot(mx, mz, 0, 0), scale, opts);
    const [nx, nz] = P(aDeg, 15.6);
    placeNameplate(key, nx, nz, nameW);
  };
  bayMech(0, 0.86, { main: 'mech_light', dark: 'mech_dark', accent: 'mech_blue', bulk: 1.0, cannon: true, crown: true }, 'vanguard');
  bayMech(45, 0.84, { main: 'mech_light', dark: 'mech_dark', accent: 'trim_1', bulk: 1.12, shield: true }, 'bulwark');
  bayMech(135, 0.87, { main: 'mech_steel', dark: 'mech_dark', accent: 'mech_hazard', bulk: 1.14, cannon: true, shield: true, crown: true }, 'ironclad');
  bayMech(225, 0.82, { main: 'mech_steel', dark: 'mech_dark', accent: 'mech_blue', bulk: 0.88, sensorPod: true, leftArm: true, rightArm: true }, 'specter');

  // bay 315 (NE): TX-9 twin rail lance display
  {
    const [cx, cz] = P(315, 13.2), a = rad(315);
    solidCyl(B('metal_dark'), cx, cz, 2.1, 0, 0.3, 28);
    solidCyl(B('trim_2'), cx, cz, 1.9, 0.3, 0.37, 28);
    ringUp(B('trim_2'), cx, cz, 2.5, 2.72, 0.022, 36);
    const px = -Math.sin(a), pz = Math.cos(a);
    for (const off of [-0.72, 0.72]) {
      const lx = cx + off * px, lz = cz + off * pz;
      obox(B('metal_dark'), lx, 1.18, lz, 5.6, 0.3, 0.5, a);
      obox(B('mech_steel'), lx, 1.3, lz, 4.3, 0.16, 0.28, a);
      obox(B('screen'), lx, 1.48, lz, 3.8, 0.07, 0.1, a);
      obox(B('mech_hazard'), lx, 1.14, lz, 1.1, 0.42, 0.62, a);
      for (const t of [-2.1, 2.1]) {
        const sx = lx + t * Math.cos(a), sz = lz + t * Math.sin(a);
        obox(B('metal_dark'), sx, 0.37, sz, 0.32, 0.86, 0.5, a);
        obox(B('hazard'), sx, 1.0, sz, 0.36, 0.14, 0.56, a);
      }
    }
    placeNameplate('tx9', ...P(315, 15.7), 2.4);
  }
  // door bays: crates parked to the sides
  crateStack(5.2, 13.6, 0.2, 1, 2, 2, 1.1);
  crateStack(-5.3, 15.9, -0.1, 1, 2, 2, 1.05);
  crateStack(5.1, -13.9, 0.1, 1, 2, 2, 1.1);
  crateStack(-5.2, -16.1, -0.2, 1, 2, 2, 1.05);
  // west bay: belt control console beside the west entrance
  {
    const x = -17.9, z = 2.95;
    obox(B('metal_dark'), x, 0, z, 1.5, 1.05, 0.75, 0.25);
    obox(B('trim_2'), x, 1.05, z, 1.56, 0.1, 0.8, 0.25);
    obox(B('screen'), x, 1.16, z, 0.7, 0.06, 0.45, 0.25);
  }
}

function buildArenaDoors() {
  for (const s of [-1, 1]) {
    const zA = 18.6, zB = 29.5;
    const z0 = s > 0 ? zA : -zB, z1 = s > 0 ? zB : -zA;
    upQuad(B('floor_3'), -4.5, s > 0 ? 19.5 : -29.5, 4.5, s > 0 ? 29.5 : -19.5, 0.006);
    // side walls
    for (const sx of [-1, 1]) {
      const x = sx * 4.5;
      B('wall_dark').box(x - T / 2, 0, z0, x + T / 2, 5.3, z1);
      B('metal_dark').box(x - (T + 0.12) / 2, 5.3, z0, x + (T + 0.12) / 2, 5.46, z1);
      B('trim_3').box(x - (T + 0.14) / 2, 0.18, z0, x + (T + 0.14) / 2, 0.42, z1);
      B('trim_3').box(x - (T + 0.16) / 2, 1.25, z0 + 0.3, x + (T + 0.16) / 2, 1.4, z1 - 0.3);
      for (let k = 1; k <= 3; k++) {
        const zc = z0 + ((z1 - z0) * k) / 4;
        B('panel').box(x - (T + 0.18) / 2, 1.6, zc - 0.14, x + (T + 0.18) / 2, 4.6, zc + 0.14);
      }
    }
    // end blast wall
    const ze = s > 0 ? 29.5 : -29.5;
    B('wall_dark').box(-4.85, 0, ze - 0.3, 4.85, 5.5, ze + 0.3);
    B('metal_dark').box(-4.95, 5.5, ze - 0.36, 4.95, 5.68, ze + 0.36);
    const zi = ze - s * 0.34;
    const dFace = s > 0 ? zi - 0.07 : zi;
    B('door_red').box(-3.45, 0.12, dFace, 3.45, 4.5, dFace + 0.14);
    B('hazard').box(-3.45, 0.12, dFace - 0.02, 3.45, 0.72, dFace + 0.16);
    B('hazard').box(-3.45, 3.9, dFace - 0.02, 3.45, 4.5, dFace + 0.16);
    for (const sx of [-1, 1]) {
      B('metal_dark').box(sx * 3.62 - 0.22, 0, ze - 0.42, sx * 3.62 + 0.22, 4.8, ze + 0.42);
      B('trim_3').box(sx * 3.62 - 0.1, 0.5, dFace - 0.03, sx * 3.62 + 0.1, 4.0, dFace + 0.17);
    }
    B('trim_3').box(-3.3, 4.56, dFace - 0.03, 3.3, 4.72, dFace + 0.17);
    // overhead beams with red work lights
    for (const zb of [21.6, 24.4, 27.2]) {
      const zz = s * zb;
      B('metal_dark').box(-4.3, 5.42, zz - 0.14, 4.3, 5.72, zz + 0.14);
      B('trim_3').box(-4.3, 5.47, zz - 0.16, 4.3, 5.53, zz + 0.16);
      for (const lx of [-2.2, 2.2]) {
        obox(B('metal_dark'), lx, 5.2, zz, 0.55, 0.2, 0.55);
        obox(B('lamp'), lx, 5.08, zz, 0.32, 0.12, 0.32);
      }
    }
    // floor chevrons pointing at THE PIT
    for (let k = 0; k < 3; k++) {
      const zc = s * (20.9 + k * 1.7);
      for (const sx of [-1, 1]) {
        obox(B('hazard'), sx * 0.62, 0.03, zc, 1.5, 0.012, 0.26, sx * 0.62);
      }
    }
  }
}

// ------------------------------------------------------------- left wing ---
function glassCase(z, opts, scale, key) {
  const x = -47.6;
  solidCyl(B('metal_dark'), x, z, 2.5, 0, 0.32, 28);
  solidCyl(B('trim_4'), x, z, 2.3, 0.32, 0.4, 28);
  ringUp(B('trim_4'), x, z, 2.72, 2.95, 0.022, 36);
  mech(x, z, -Math.PI / 2, scale, { ...opts, baseY: 0.4 });
  // glass on three sides, open toward the aisle (east)
  B('glass').box(x - 2.25, 0.4, z - 2.25, x - 2.12, 5.0, z + 2.25);
  B('glass').box(x - 2.12, 0.4, z - 2.25, x + 1.9, 5.0, z - 2.12);
  B('glass').box(x - 2.12, 0.4, z + 2.12, x + 1.9, 5.0, z + 2.25);
  for (const [px, pz] of [[-2.25, -2.25], [2.25, -2.25], [2.25, 2.25], [-2.25, 2.25]]) {
    B('metal_dark').box(x + px - 0.09, 0.4, z + pz - 0.09, x + px + 0.09, 5.2, z + pz + 0.09);
    B('trim_4').box(x + px - 0.11, 5.0, z + pz - 0.11, x + px + 0.11, 5.1, z + pz + 0.11);
  }
  B('metal_dark').box(x - 2.25, 5.0, z - 2.25, x + 2.25, 5.15, z - 2.12);
  B('metal_dark').box(x - 2.25, 5.0, z + 2.12, x + 2.25, 5.15, z + 2.25);
  B('metal_dark').box(x - 2.25, 5.0, z - 2.12, x - 2.12, 5.15, z + 2.12);
  B('lamp').box(x - 1.9, 4.92, z - 0.12, x + 1.9, 5.0, z + 0.12);
  if (key) placeNameplate(key, -44.6, z, 2.4);
}

function buildGallery() {
  // six display cases along the west side of the hall
  glassCase(-23.2, { main: 'mech_light', dark: 'mech_dark', accent: 'mech_blue', bulk: 1.0, cannon: true, crown: true }, 0.68, 'vanguard');
  glassCase(-13.9, { main: 'mech_steel', dark: 'mech_dark', accent: 'mech_blue', bulk: 0.88, sensorPod: true, leftArm: true, rightArm: true }, 0.68, 'specter');
  glassCase(-4.6, { main: 'mech_light', dark: 'mech_dark', accent: 'trim_1', bulk: 1.12, shield: true }, 0.64, 'bulwark');
  glassCase(4.6, { main: 'mech_steel', dark: 'mech_dark', accent: 'mech_hazard', bulk: 1.14, cannon: true, shield: true, crown: true }, 0.66, 'ironclad');
  glassCase(13.9, { main: 'mech_frame', dark: 'mech_dark', accent: 'trim_5', bulk: 0.95, sensorPod: true, leftArm: true, rightArm: true }, 0.68, null);
  glassCase(23.2, { main: 'mech_frame', dark: 'mech_dark', accent: 'trim_10', arms: false, head: false }, 0.7, null);
  // storage shelves and crates along the far-left wall
  shelfUnit(-51.9, -12.0, Math.PI / 2, 7.0, 1.35, 4.4, 3, 'crate');
  shelfUnit(-51.9, 13.0, Math.PI / 2, 7.0, 1.35, 4.4, 3, 'crate_metal');
  crateStack(-51.4, -28.6, 0.1, 2, 1, 2, 1.1);
  crateStack(-51.4, 28.4, -0.1, 2, 1, 2, 1.1);
  // two info kiosks on the aisle side of the hall
  for (const z of [-16.5, 16.5]) {
    solidCyl(B('metal_dark'), -36.6, z, 0.45, 0, 0.35, 14);
    solidCyl(B('metal'), -36.6, z, 0.24, 0.35, 1.35, 10);
    obox(B('screen'), -36.6, 1.2, z, 0.08, 0.42, 0.72, Math.PI / 2);
    obox(B('trim_4'), -36.6, 1.62, z, 0.3, 0.1, 0.8, Math.PI / 2);
  }
  // trusses over the hall
  for (let z = -27; z <= 27.5; z += 7.75) trussX(-52.7, -35.3, z, 4, [0.3, 0.7]);
}

function buildConstruction() {
  const base = (x, z, r, key, col) => {
    solidCyl(B('metal_dark'), x, z, r, 0, 0.28, 24);
    solidCyl(B('metal'), x, z, r - 0.1, 0.28, 0.34, 24);
    ringUp(B(`trim_${col}`), x, z, r - 0.52, r - 0.34, 0.348, 36);
    if (key) placeNameplate(key, x, z + r + 0.65, 2.25);
  };
  // CHIMERA under a gantry
  const gx = -30.0, gz = -20.6;
  gantry(gx, gz, 7.2, 7.2, 4.9, 'hazard');
  base(gx, gz, 2.0, 'chimera', 5);
  mech(gx, gz, faceRot(gx, gz, -28, -9), 0.88, {
    main: 'mech_dark', dark: 'mech_frame', accent: 'trim_5', bulk: 1.05, cannon: true, head: false, sensorPod: true, baseY: 0.36,
  });
  // COLOSSUS FRAME
  base(-24.9, -18.9, 2.3, 'colossus', 5);
  mech(-24.9, -18.9, faceRot(-24.9, -18.9, -28, -9), 0.84, {
    main: 'mech_frame', dark: 'mech_dark', accent: 'trim_6', bulk: 1.14, shield: true, crown: true, baseY: 0.36,
  });
  // PHANTOM STEALTH UNIT
  base(-30.2, -12.4, 1.9, 'phantom', 5);
  mech(-30.2, -12.4, faceRot(-30.2, -12.4, -28, -9), 0.82, {
    main: 'mech_dark', dark: 'mech_dark', accent: 'trim_5', bulk: 0.86, lance: true, arms: false, sensorPod: true, baseY: 0.36,
  });
  // parts, benches and crates
  shelfUnit(-34.0, -10.2, Math.PI / 2, 5.8, 1.2, 3.8, 3, 'crate_metal');
  crateStack(-23.4, -24.8, 0.0, 2, 1, 2, 1.05);
  crateStack(-23.3, -11.0, 0.25, 1, 2, 2, 1.0);
  obox(B('metal_dark'), -24.4, 0, -14.6, 1.7, 1.05, 0.95, 0.35);
  obox(B('trim_5'), -24.4, 1.05, -14.6, 1.75, 0.1, 1.0, 0.35);
  obox(B('screen'), -24.28, 1.15, -14.42, 0.55, 0.06, 0.42, 0.35);
  obox(B('crate_dark'), -33.7, 0, -14.6, 1.2, 1.1, 1.2, 0.2);
  obox(B('spark'), gx + 1.5, 1.5, gz + 1.4, 0.28, 0.28, 0.28);
  obox(B('spark'), gx + 1.8, 1.1, gz + 1.2, 0.2, 0.2, 0.2);
  for (const z of [-22.5, -18.5, -14.5, -10.5]) trussX(-34.8, -21.7, z, 5, [0.25, 0.75]);
}

function buildMaintenance() {
  const gx = -29.8, gz = 16.2;
  gantry(gx, gz, 7.2, 7.2, 4.9, 'hazard');
  mech(gx, gz, faceRot(gx, gz, -27, 9), 0.88, {
    main: 'mech_steel', dark: 'mech_dark', accent: 'trim_6', bulk: 1.06, cannon: true, damaged: true,
  });
  placeNameplate('hammermill', gx, gz + 3.9, 2.2);
  // stripped hull on a cradle
  solidCyl(B('metal_dark'), -30.4, 22.6, 1.9, 0, 0.28, 22);
  solidCyl(B('trim_6'), -30.4, 22.6, 1.74, 0.28, 0.35, 22);
  mech(-30.4, 22.6, 0.5, 0.78, { main: 'mech_frame', dark: 'mech_dark', accent: 'trim_10', arms: false, head: false, baseY: 0.28 });
  placeNameplate('stripped', -30.4, 24.35, 2.0);
  // solvent drums, crates, shelf, tool cart, sparks
  for (const [ox, oz] of [[0, 0], [1.15, 0.25], [0.4, 1.2]]) {
    solidCyl(B('metal_dark'), -23.8 + ox, 18.0 + oz, 0.46, 0, 1.3, 16);
    solidCyl(B('trim_6'), -23.8 + ox, 18.0 + oz, 0.48, 0.55, 0.67, 16);
    solidCyl(B('metal'), -23.8 + ox, 18.0 + oz, 0.4, 1.3, 1.37, 16);
  }
  crateStack(-23.3, 13.2, 0.15, 1, 2, 2, 1.05);
  crateStack(-23.4, 22.8, -0.2, 2, 2, 2, 1.05);
  shelfUnit(-34.0, 23.3, Math.PI / 2, 3.4, 1.2, 3.6, 2, 'crate_metal');
  obox(B('metal_dark'), -24.6, 0, 11.2, 1.6, 1.05, 0.9, 0.4);
  obox(B('trim_6'), -24.6, 1.05, 11.2, 1.65, 0.1, 0.95, 0.4);
  obox(B('spark'), gx + 1.5, 1.55, gz + 1.3, 0.28, 0.28, 0.28);
  obox(B('spark'), gx + 1.8, 1.15, gz + 1.1, 0.2, 0.2, 0.2);
  for (const z of [10.5, 14.5, 18.5, 22.5]) trussX(-34.8, -21.7, z, 6, [0.25, 0.75]);
}

function buildLeftPassage() {
  for (const sx of [-1, 1]) {
    upQuad(B('trim_2'), -34.9, sx * 2.85 - 0.08, -19.7, sx * 2.85 + 0.08, 0.016);
  }
  crateStack(-33.6, -4.7, 0.1, 1, 1, 2, 0.95);
  crateStack(-33.3, 4.6, -0.15, 1, 1, 1, 1.0);
  for (const x of [-31, -27, -23]) trussZ(-5.8, 5.8, x, 2, [0.25, 0.75]);
}

// ------------------------------------------------------------ right wing ---
function buildStaging() {
  crane(27.5, -22.6, 1.25, 9.5, 'hazard');
  crane(35.0, -23.2, 1.48, 9.5, 'hazard');
  crane(42.5, -22.2, 1.92, 9.5, 'hazard');
  // staged frames waiting for the practice lane
  mech(31.2, -10.6, 0.05, 0.86, { main: 'mech_steel', dark: 'mech_dark', accent: 'mech_hazard', bulk: 1.02, cannon: true });
  mech(41.4, -10.6, -0.05, 0.84, { main: 'mech_light', dark: 'mech_dark', accent: 'mech_blue', bulk: 1.0, shield: true });
  // containers and crates along the north wall
  obox(B('crate_metal'), 32.4, 0, -27.6, 5.2, 2.4, 2.2, 0);
  obox(B('hazard'), 32.4, 2.4, -27.6, 5.24, 0.14, 2.26, 0);
  obox(B('crate_metal'), 39.6, 0, -27.6, 5.2, 2.4, 2.2, 0);
  obox(B('hazard'), 39.6, 2.4, -27.6, 5.24, 0.14, 2.26, 0);
  crateStack(23.6, -8.2, 0.2, 1, 2, 2, 1.15);
  crateStack(46.2, -8.6, -0.25, 2, 2, 2, 1.15);
  crateStack(23.5, -17.0, 0.1, 1, 2, 2, 1.05);
  obox(B('metal_dark'), 45.8, 0, -16.2, 2.2, 0.55, 1.3, 0.1);
  obox(B('hazard'), 45.8, 0.55, -16.2, 2.24, 0.14, 1.34, 0.1);
  obox(B('crate_metal'), 45.8, 0.69, -16.2, 1.5, 0.85, 0.95, 0.1);
  for (const z of [-26.2, -20.2, -14.2, -8.2]) trussX(21.7, 47.8, z, 7, [0.25, 0.75]);
}

function buildPracticeLane() {
  const lanes = [-2.8, 0, 2.8];
  for (const dz of lanes) {
    for (const e of [-1.08, 1.08]) lineUp(B('hazard'), 23.4, dz + e, 52.6, dz + e, 0.12, 0.022);
    for (const x of [27.5, 35.5, 43.5]) {
      obox(B('trim_8'), x, 0.02, dz, 0.16, 0.012, 2.0, 0);
    }
  }
  lineUp(B('trim_8'), 22.8, -4.2, 22.8, 4.2, 0.1, 0.02);
  targetDummy(51.7, -2.8, Math.PI / 2, 'trim_8');
  targetDummy(51.7, 0, Math.PI / 2, 'trim_8');
  targetDummy(51.7, 2.8, Math.PI / 2, 'trim_8');
  const tx = 42.4, tz = 0;
  mech(tx, tz, -Math.PI / 2, 0.8, { main: 'mech_frame', dark: 'mech_dark', accent: 'trim_8', bulk: 0.95, sensorPod: true, leftArm: true, rightArm: true });
  placeNameplate('training', tx, tz + 2.25, 2.0);
  crateStack(22.6, -3.8, 0.15, 1, 1, 1, 0.95);
  crateStack(53.6, -3.7, 0.1, 1, 2, 2, 1.1);
  crateStack(53.6, 3.4, -0.15, 1, 1, 2, 1.05);
  for (const x of [24.5, 32, 39.5, 47]) trussZ(-4.8, 4.2, x, 8, [0.28, 0.72]);
}

function buildArmory() {
  // weapon racks along the south side of the main hall
  weaponRack(25.6, 18.5, 0, 'trim_9');
  weaponRack(29.8, 18.5, 0, 'trim_9');
  weaponRack(34.0, 18.5, 0, 'trim_9');
  // workbenches north-west of the hall
  for (const [bx, bz] of [[28.8, 12.8], [33.6, 12.8]]) {
    B('metal_dark').box(bx - 2.1, 0, bz - 0.65, bx + 2.1, 1.0, bz + 0.65);
    B('metal').box(bx - 2.2, 1.0, bz - 0.72, bx + 2.2, 1.1, bz + 0.72);
    obox(B('screen'), bx - 1.2, 1.12, bz, 0.8, 0.07, 0.5);
    obox(B('crate_dark'), bx + 0.7, 1.12, bz, 0.9, 0.2, 0.45);
    obox(B('trim_9'), bx + 1.8, 1.12, bz - 0.1, 0.35, 0.28, 0.6);
  }
  // shelves and lockers along the side walls
  shelfUnit(22.75, 10.2, Math.PI / 2, 5.0, 1.25, 4.2, 3, 'crate_metal');
  shelfUnit(22.75, 16.0, Math.PI / 2, 5.0, 1.25, 4.2, 3, 'crate_metal');
  shelfUnit(53.75, 9.2, -Math.PI / 2, 5.0, 1.3, 4.3, 3, 'crate_metal');
  shelfUnit(53.75, 15.4, -Math.PI / 2, 5.0, 1.3, 4.3, 3, 'crate_metal');
  // caged vault lot on the east side
  const vgx = 47.4, vgz = 13.6, hw = 2.1, ch = 3.5;
  crateStack(vgx, vgz, 0.05, 2, 2, 2, 1.25);
  for (const [px, pz] of [[vgx - hw, vgz - hw], [vgx + hw, vgz - hw], [vgx + hw, vgz + hw], [vgx - hw, vgz + hw]]) {
    B('metal_dark').box(px - 0.1, 0, pz - 0.1, px + 0.1, ch, pz + 0.1);
    B('hazard').box(px - 0.12, ch, pz - 0.12, px + 0.12, ch + 0.14, pz + 0.12);
  }
  for (const y of [0.55, 1.3, 2.05, 2.8, ch - 0.05]) {
    B('metal').box(vgx - hw, y, vgz - hw - 0.05, vgx + hw, y + 0.08, vgz - hw + 0.05);
    B('metal').box(vgx - hw, y, vgz + hw - 0.05, vgx + hw, y + 0.08, vgz + hw + 0.05);
    B('metal').box(vgx - hw - 0.05, y, vgz - hw, vgx - hw + 0.05, y + 0.08, vgz + hw);
    B('metal').box(vgx + hw - 0.05, y, vgz - hw, vgx + hw + 0.05, y + 0.08, vgz + hw);
  }
  for (let k = 1; k < 5; k++) {
    const z = vgz - hw + (2 * hw * k) / 5;
    B('metal_dark').box(vgx - hw - 0.04, 0, z - 0.035, vgx - hw + 0.04, ch, z + 0.035);
    B('metal_dark').box(vgx + hw - 0.04, 0, z - 0.035, vgx + hw + 0.04, ch, z + 0.035);
  }
  for (let k = 1; k < 4; k++) {
    const x = vgx - hw + (2 * hw * k) / 4;
    B('metal_dark').box(x - 0.04, ch - 0.04, vgz - hw, x + 0.04, ch + 0.04, vgz + hw);
  }
  const hx0 = vgx - hw - 0.35, hx1 = vgx + hw + 0.35, hz0 = vgz - hw - 0.35, hz1 = vgz + hw + 0.35;
  upQuad(B('hazard'), hx0, hz0, hx1, hz0 + 0.14, 0.029);
  upQuad(B('hazard'), hx0, hz1 - 0.14, hx1, hz1, 0.029);
  upQuad(B('hazard'), hx0, hz0 + 0.14, hx0 + 0.14, hz1 - 0.14, 0.029);
  upQuad(B('hazard'), hx1 - 0.14, hz0 + 0.14, hx1, hz1 - 0.14, 0.029);
  obox(B('metal_dark'), vgx + 0.2, 1.35, vgz - hw - 0.12, 0.32, 0.42, 0.12);
  obox(B('screen'), vgx + 0.2, 1.42, vgz - hw - 0.19, 0.22, 0.24, 0.04);
  // security bollards at the vault aisle
  for (const [px, pz] of [[43.3, 10.6], [43.3, 16.6]]) {
    solidCyl(B('metal_dark'), px, pz, 0.38, 0, 0.3, 14);
    solidCyl(B('trim_9'), px, pz, 0.22, 0.3, 1.55, 12);
    solidCyl(B('metal_dark'), px, pz, 0.28, 1.55, 1.72, 12);
  }
  // loader arm and crates
  warehouseLoader(38.6, 16.2, -0.55);
  crateStack(25.0, 25.6, 0.2, 2, 2, 2, 1.3);
  crateStack(30.6, 24.0, -0.15, 2, 2, 2, 1.25);
  crateStack(28.2, 28.6, 0.1, 1, 2, 2, 1.2);
  obox(B('metal_dark'), 33.8, 0, 26.4, 2.2, 0.55, 1.3, 0.08);
  obox(B('hazard'), 33.8, 0.55, 26.4, 2.24, 0.14, 1.34, 0.08);
  obox(B('crate_metal'), 33.8, 0.69, 26.4, 1.5, 0.85, 0.95, 0.08);
  // wall monitors over the vault aisle
  for (const px of [44.6, 46.8]) obox(B('screen'), px, 4.2, 10.28, 1.4, 0.75, 0.08);
  for (const z of [8.0, 12.0, 16.0]) trussX(21.7, 54.8, z, 9, [0.25, 0.5, 0.75]);
}

function buildWarehouse() {
  shelfUnit(45.2, 21.55, 0, 9.0, 1.5, 4.8, 4, 'crate');
  shelfUnit(37.2, 25.6, Math.PI / 2, 10.0, 1.5, 4.8, 4, 'crate');
  crateStack(40.3, 27.6, 0.1, 2, 2, 2, 1.35);
  crateStack(44.2, 24.8, -0.15, 2, 1, 2, 1.25);
  crateStack(47.6, 23.4, 0.2, 1, 2, 2, 1.2);
  // caged crate lot
  const cgx = 43.4, cgz = 29.0, chw = 1.8, cch = 4.0;
  crateStack(cgx, cgz - 0.2, 0.05, 2, 2, 2, 1.3);
  for (const [px, pz] of [[cgx - chw, cgz - chw], [cgx + chw, cgz - chw], [cgx + chw, cgz + chw], [cgx - chw, cgz + chw]]) {
    B('metal_dark').box(px - 0.1, 0, pz - 0.1, px + 0.1, cch, pz + 0.1);
    B('hazard').box(px - 0.12, cch, pz - 0.12, px + 0.12, cch + 0.14, pz + 0.12);
  }
  for (const y of [0.55, 1.4, 2.25, 3.1, cch - 0.05]) {
    B('metal').box(cgx - chw, y, cgz - chw - 0.05, cgx + chw, y + 0.08, cgz - chw + 0.05);
    B('metal').box(cgx - chw, y, cgz + chw - 0.05, cgx + chw, y + 0.08, cgz + chw + 0.05);
    B('metal').box(cgx - chw - 0.05, y, cgz - chw, cgx - chw + 0.05, y + 0.08, cgz + chw);
    B('metal').box(cgx + chw - 0.05, y, cgz - chw, cgx + chw + 0.05, y + 0.08, cgz + chw);
  }
  for (let k = 1; k < 4; k++) {
    const z = cgz - chw + (2 * chw * k) / 4;
    B('metal_dark').box(cgx - chw - 0.04, 0, z - 0.035, cgx - chw + 0.04, cch, z + 0.035);
    B('metal_dark').box(cgx + chw - 0.04, 0, z - 0.035, cgx + chw + 0.04, cch, z + 0.035);
  }
  warehouseLoader(48.6, 26.3, 0.6);
  trussX(36.2, 53.4, 24.2, 10, [0.25, 0.75]);
  trussX(36.2, 49.4, 28.2, 10, [0.25, 0.75]);
  // NE storage bay (top-right corner)
  shelfUnit(53.6, -14.0, -Math.PI / 2, 8.0, 1.5, 4.6, 3, 'crate');
  shelfUnit(53.6, -24.5, -Math.PI / 2, 6.0, 1.5, 4.6, 3, 'crate');
  shelfUnit(48.2, -9.0, Math.PI / 2, 5.0, 1.35, 4.4, 3, 'crate_metal');
  crateStack(50.4, -19.4, 0.1, 2, 2, 2, 1.3);
  crateStack(50.6, -27.4, -0.1, 1, 2, 2, 1.2);
  crateStack(51.6, -5.9, 0.2, 1, 1, 2, 1.1);
  for (const z of [-22.5, -15.5, -8.5]) trussX(48.2, 54.4, z, 10, [0.35, 0.7]);
}

// --------------------------------------------------------------- exterior ---
function buildExterior() {
  const rocks = [
    [-64, -40, 7.0, 3.8, 4.8, 0.3], [-70, -34, 4.2, 2.3, 3.4, -0.2], [-62, -46, 3.4, 2.0, 2.8, 0.7],
    [66, -40, 7.2, 4.0, 4.6, -0.25], [72, -33, 3.6, 2.1, 3.0, 0.5], [61, -45, 3.2, 1.8, 2.6, 0.1],
    [-64, 42, 6.8, 3.6, 4.4, 0.2], [-71, 36, 3.8, 2.2, 3.0, -0.5], [-60, 47, 3.4, 1.9, 2.8, 0.8],
    [65, 42, 7.0, 3.9, 4.7, -0.15], [72, 36, 3.8, 2.2, 3.1, 0.4], [61, 48, 3.2, 1.8, 2.6, -0.4],
    [-22, -42, 6.2, 3.3, 4.0, 0.2], [-16, -43, 3.4, 2.0, 2.8, -0.5], [18, -42, 6.4, 3.4, 4.2, 0.35],
    [25, -43, 3.2, 1.8, 2.7, -0.2], [-24, 43, 6.0, 3.2, 3.9, -0.25], [-17, 44, 3.4, 2.0, 2.8, 0.5],
    [22, 43, 6.1, 3.3, 4.0, 0.2], [28, 44, 3.3, 1.9, 2.7, -0.5], [0, 45, 5.4, 2.8, 3.6, 0.1],
    [-6, 46, 2.9, 1.7, 2.4, -0.4], [6, 46, 3.0, 1.8, 2.5, 0.6],
  ];
  for (const [x, z, w, h, d, rot] of rocks) obox(B('rock'), x, -0.55, z, w, h, d, rot);
  for (const [x, z] of [[-62, -39], [64, -39], [-62, 39], [64, 39]]) {
    B('metal_dark').box(x - 0.45, -0.55, z - 0.45, x + 0.45, 0.2, z + 0.45);
    B('metal_dark').box(x - 0.18, 0.2, z - 0.18, x + 0.18, 9.4, z + 0.23);
    const yaw = x < 0 ? 0.55 : -0.55;
    obox(B('metal_dark'), x, 9.35, z, 1.5, 0.3, 0.85, yaw);
    obox(B('lamp'), x + (x < 0 ? -0.4 : 0.4), 9.18, z, 0.85, 0.12, 0.5, yaw);
  }
}

// ------------------------------------------------------------------------ build ---
const signs = await makeSigns();
await makeNameplates();

// pass 4: texture atlases (surface maps + emissive decals and glow swatches)
await buildTexAtlas(TEX, 'base', ATLAS_FILES.base);
await buildTexAtlas(TEX, 'normal', ATLAS_FILES.normal);
await buildTexAtlas(TEX, 'rough', ATLAS_FILES.rough);
const emisItems = [];
for (const [num, s] of Object.entries(signs)) emisItems.push({ key: `sign_${num}`, kind: 'image', file: s.path, w: 1024, h: 512 });
for (const [key, t] of Object.entries(PLATE_TEX)) emisItems.push({ key: `name_${key}`, kind: 'image', file: t.path, w: 512, h: 256 });
const GLOW = { screen: MATS.screen.emissive, lamp: MATS.lamp.emissive, spark: MATS.spark.emissive, trim_2_glow: MATS.trim_2_glow.emissive, door_red: MATS.door_red.emissive };
for (const n of Object.keys(ZONES)) GLOW[`trim_${n}`] = MATS[`trim_${n}`].emissive;
for (const [key, e] of Object.entries(GLOW)) emisItems.push({ key: `glow_${key}`, kind: 'color', rgb: emissiveSwatch(e) });
const EMIS_ATLAS = await buildEmissiveAtlas(emisItems, ATLAS_FILES.emissive);

buildBase();
buildHull();
buildRing();
buildPit();
buildBays();
buildArenaDoors();
buildGallery();
buildConstruction();
buildMaintenance();
buildLeftPassage();
buildStaging();
buildPracticeLane();
buildArmory();
buildWarehouse();
buildExterior();

floorSign(1, 0, 4.5, signs, -0.875);
floorSign(2, -15.4, 0, signs);
floorSign(3, 0, 22.2, signs);
floorSign(3, 0, -22.2, signs);
floorSign(4, -40.4, 0, signs);
floorSign(5, -25.2, -8.4, signs);
floorSign(6, -25.2, 8.4, signs);
floorSign(7, 41.2, -8.4, signs);
floorSign(8, 30.2, 0, signs);
floorSign(9, 29.6, 7.6, signs);
floorSign(10, 45.0, 24.4, signs);
// every emissive material (zone trim, glow lamps, arena doors, signs, nameplates) gets its atlas cell
for (const [key, c] of Object.entries(EMIS_ATLAS.cells)) {
  const name = key.startsWith('glow_') ? key.slice(5) : key;
  if (!MATS[name]) throw new Error(`emissive atlas cell ${key} has no material`);
  MATS[name].atlasRect = c;
}

// --------------------------------------------- pass 4: merge to 4 draw calls ---
// 71 source materials collapse into four groups:
//   world    - floors, walls, crates, hazard, mech armour (surface atlas)
//   emissive - room signs, mech nameplates, zone trim and glow lamps, arena doors (emissive atlas)
//   solids   - plain painted parts (no texture)
//   glass    - display-case glass, kept separate because it is translucent (alpha blend)
const WORLD_MEMBERS = [
  ...Object.keys(ZONES).map((n) => `floor_${n}`), 'corridor_floor', 'wall', 'wall_dark',
  'crate', 'crate_dark', 'crate_metal', 'hazard',
  'mech_light', 'mech_steel', 'mech_frame', 'mech_dark', 'mech_red', 'mech_blue', 'mech_hazard',
];
const SOLID_MEMBERS = ['ground', 'concrete', 'metal', 'metal_dark', 'hazard_dark', 'rock', 'panel', 'pipe', 'belt'];
const EMISSIVE_MEMBERS = [
  ...Object.keys(ZONES).map((n) => `trim_${n}`), 'trim_2_glow', 'screen', 'lamp', 'spark', 'door_red',
  ...Object.keys(signs).map((n) => `sign_${n}`), ...Object.keys(PLATE_TEX).map((k) => `name_${k}`),
];
{
  const assigned = new Set([...WORLD_MEMBERS, ...SOLID_MEMBERS, ...EMISSIVE_MEMBERS, 'glass']);
  const missing = [...bags.keys()].filter((k) => bags.get(k).vertices && !assigned.has(k));
  if (missing.length) throw new Error(`materials not in a merge group: ${missing.join(', ')}`);
  const noBag = [...assigned].filter((k) => !MATS[k]);
  if (noBag.length) throw new Error(`merge group members with no material: ${noBag.join(', ')}`);
}
const MATS_COUNT = [...bags.keys()].filter((k) => bags.get(k).vertices && MATS[k]).length;

function mergeGroup(kind, members, mat) {
  const m = { pos: [], nrm: [], uv: [], col: [], idx: [], vertices: 0 };
  let verts = 0;
  for (const name of members) {
    const src = bags.get(name);
    if (!src || !src.vertices) continue;
    const def = MATS[name];
    const base = verts;
    const color = def.base;
    for (let i = 0; i < src.vertices; i++) {
      const p = i * 3;
      const x = src.pos[p], y = src.pos[p + 1], z = src.pos[p + 2];
      m.pos.push(x, y, z);
      m.nrm.push(src.nrm[p], src.nrm[p + 1], src.nrm[p + 2]);
      m.col.push(color[0], color[1], color[2], color[3] ?? 1);
      if (kind === 'world') {
        const nx = Math.abs(src.nrm[p]), ny = Math.abs(src.nrm[p + 1]), nz = Math.abs(src.nrm[p + 2]);
        const s = 1 / def.uvWorld;
        let u, v;
        if (ny >= nx && ny >= nz) { u = x * s; v = z * s; }
        else if (nx >= nz) { u = z * s; v = y * s; }
        else { u = x * s; v = y * s; }
        const [au, av] = atlasUV(def.texKey, u, v);
        m.uv.push(au, av);
      } else if (kind === 'emissive') {
        const c = def.atlasRect;
        if (!c) throw new Error(`no emissive atlas cell for ${name}`);
        const u = src.uv[i * 2], v = src.uv[i * 2 + 1];
        m.uv.push((c.x + u * c.w) / EMIS.W, (c.y + v * c.h) / EMIS.H);
      }
    }
    for (const j of src.idx) m.idx.push(j + base);
    verts += src.vertices;
  }
  m.vertices = verts;
  if (kind === 'world') m.tan = computeTangents(m, verts, m.idx);
  return { bag: m, mat };
}

// per-vertex tangents (xyz + handedness w) so the normal map needs no runtime tangent space
function computeTangents(m, verts, idx) {
  const Tn = new Float32Array(verts * 3), Bn = new Float32Array(verts * 3);
  for (let i = 0; i < idx.length; i += 3) {
    const i0 = idx[i], i1 = idx[i + 1], i2 = idx[i + 2];
    const p0 = i0 * 3, p1 = i1 * 3, p2 = i2 * 3;
    const e1x = m.pos[p1] - m.pos[p0], e1y = m.pos[p1 + 1] - m.pos[p0 + 1], e1z = m.pos[p1 + 2] - m.pos[p0 + 2];
    const e2x = m.pos[p2] - m.pos[p0], e2y = m.pos[p2 + 1] - m.pos[p0 + 1], e2z = m.pos[p2 + 2] - m.pos[p0 + 2];
    const du1 = m.uv[i1 * 2] - m.uv[i0 * 2], dv1 = m.uv[i1 * 2 + 1] - m.uv[i0 * 2 + 1];
    const du2 = m.uv[i2 * 2] - m.uv[i0 * 2], dv2 = m.uv[i2 * 2 + 1] - m.uv[i0 * 2 + 1];
    const det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) < 1e-14) continue;
    const r = 1 / det;
    const tx = (e1x * dv2 - e2x * dv1) * r, ty = (e1y * dv2 - e2y * dv1) * r, tz = (e1z * dv2 - e2z * dv1) * r;
    const bx = (e2x * du1 - e1x * du2) * r, by = (e2y * du1 - e1y * du2) * r, bz = (e2z * du1 - e1z * du2) * r;
    for (const k of [i0, i1, i2]) {
      Tn[k * 3] += tx; Tn[k * 3 + 1] += ty; Tn[k * 3 + 2] += tz;
      Bn[k * 3] += bx; Bn[k * 3 + 1] += by; Bn[k * 3 + 2] += bz;
    }
  }
  const out = new Float32Array(verts * 4);
  for (let i = 0; i < verts; i++) {
    const nx = m.nrm[i * 3], ny = m.nrm[i * 3 + 1], nz = m.nrm[i * 3 + 2];
    let tx = Tn[i * 3], ty = Tn[i * 3 + 1], tz = Tn[i * 3 + 2];
    const d = nx * tx + ny * ty + nz * tz;
    tx -= nx * d; ty -= ny * d; tz -= nz * d;
    let l = Math.hypot(tx, ty, tz);
    if (l < 1e-8) {
      const ax = Math.abs(nx) < 0.9 ? 1 : 0;
      tx = ax ? 1 - nx * nx : -ny * nx; ty = ax ? -nx * ny : 1 - ny * ny; tz = ax ? -nx * nz : -ny * nz;
      l = Math.hypot(tx, ty, tz) || 1;
    }
    tx /= l; ty /= l; tz /= l;
    const cx = ny * tz - nz * ty, cy = nz * tx - nx * tz, cz = nx * ty - ny * tx;
    const w = (cx * Bn[i * 3] + cy * Bn[i * 3 + 1] + cz * Bn[i * 3 + 2]) < 0 ? -1 : 1;
    out[i * 4] = tx; out[i * 4 + 1] = ty; out[i * 4 + 2] = tz; out[i * 4 + 3] = w;
  }
  return out;
}

// ---------------------------------------------------- collision export (pass 4) ---
function writeCollision() {
  const DOOR_HEADER_Y = 5.3; // addPortal headY
  const mechs = COL.mechs;
  const mechMaxHeight = Math.max(...mechs.map((m) => m.height));
  const mechMaxWidth = Math.max(...mechs.map((m) => 2 * m.radius));
  const data = {
    level: 'ironhold-mecha-depot-ring',
    generatedBy: 'build-ring3d.mjs',
    units: 'metres',
    axes: 'right-handed, +Y up, floor at y = 0',
    doorHeaderY: DOOR_HEADER_Y,
    clearance: {
      mechMaxHeight: r2(mechMaxHeight), mechMaxWidth: r2(mechMaxWidth),
      heightMargin: r2(DOOR_HEADER_Y - mechMaxHeight),
      mechsPassDoorHeaders: mechMaxHeight <= DOOR_HEADER_Y,
      note: 'Mech width is the full turning circle (2 x max radius). Door clear widths are not exported; check the portal posts in the collision boxes.',
    },
    mechs: mechs.map((m) => ({ ...m, width: r2(2 * m.radius) })),
    collision: {
      note: 'Axis-aligned boxes, oriented boxes (OBBs), cylinders and round-wall arcs that cross the walking band y = 0.05..2.6 m. Overhead parts (headers, trusses, lights) are not included.',
      bandY: [BAND_Y0, BAND_Y1],
      counts: { boxes: COL.boxes.length, obbs: COL.obbs.length, cylinders: COL.cyls.length, arcs: COL.arcs.length },
      boxes: COL.boxes,
      obbs: COL.obbs,
      cylinders: COL.cyls,
      arcs: COL.arcs,
    },
  };
  fs.writeFileSync(COLLISION_FILE, JSON.stringify(data, null, 1) + '\n');
  return { file: COLLISION_FILE, counts: data.collision.counts, clearance: data.clearance };
}

const merged = [
  mergeGroup('world', WORLD_MEMBERS, {
    name: 'ring_world', base: [1, 1, 1, 1], metallic: 0.3, roughness: 1.0, doubleSided: true, vertexColor: true, tangent: true,
    texture: ATLAS_FILES.base, normalTexture: ATLAS_FILES.normal, normalScale: 0.8, roughnessTexture: ATLAS_FILES.rough,
  }),
  mergeGroup('emissive', EMISSIVE_MEMBERS, {
    name: 'ring_emissive', base: [1, 1, 1, 1], metallic: 0, roughness: 1.0, emissive: [1, 1, 1],
    emissiveTexture: ATLAS_FILES.emissive, doubleSided: true, vertexColor: true,
  }),
  mergeGroup('solids', SOLID_MEMBERS, {
    name: 'ring_solids', base: [1, 1, 1, 1], metallic: 0.3, roughness: 0.75, vertexColor: true,
  }),
  { bag: bags.get('glass'), mat: MATS.glass },
];
const info = await writeSceneGlb(GLB_FILE, merged, { generator: 'build-ring3d.mjs', name: 'ironhold-mecha-depot-ring' });
const colOut = writeCollision();
console.log(JSON.stringify({
  glb: GLB_FILE, ...info, boundsMetres: { x: [FOOT.x0, FOOT.x1], z: [FOOT.z0, FOOT.z1] },
  merged: { sourceMaterials: MATS_COUNT, materials: merged.length },
  collision: colOut,
}, null, 1));
