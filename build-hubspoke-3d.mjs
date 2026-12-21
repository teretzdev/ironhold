import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { Bag } from './yard3d-geom.mjs';
import { writeSceneGlb } from './hubspoke-glb.mjs';
import { makeTextures } from './hubspoke-textures.mjs';
import { EMIS, atlasUV, buildTexAtlas, buildEmissiveAtlas, emissiveSwatch } from './hubspoke-atlas.mjs';

/* Build the IRONHOLD MECHA DEPOT Hub & Spoke 8-room level from the WorldSmith
   map definition (item 52) in metres, Y-up. Room numbers and area names follow
   the saved mapping in md/52_*.md. */

const ROOT = process.cwd();
const MAP_FILE = 'worldsmith/mecha-depot/maps/52_procgenMap_ironhold-mecha-depot-floorplan-eight-areas-hub-spoke.map.json';
const OUT_DIR = 'worldsmith/mecha-depot/3d';
const ASSET_DIR = 'assets/hubspoke';
const GLB_FILE = path.join(OUT_DIR, 'ironhold-mecha-depot-hubspoke-v2.glb');
const GAMEPLAY_FILE = path.join(OUT_DIR, 'hubspoke-gameplay.json');
const ATLAS_DIR = 'assets/hubspoke/tex';
const ATLAS_FILES = {
  base: path.join(ATLAS_DIR, 'atlas_base.png'),
  normal: path.join(ATLAS_DIR, 'atlas_normal.png'),
  rough: path.join(ATLAS_DIR, 'atlas_rough.png'),
  emissive: path.join(ATLAS_DIR, 'atlas_emissive.png'),
};
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(ASSET_DIR, { recursive: true });

const CELL = 3.0;           // metres per map cell
const CX = 19.5, CZ = 16.0; // map centre in cell coords
const H = 6.0;              // room wall height
const T = 0.5;              // wall thickness
const X = (x) => (x - CX) * CELL;
const Z = (y) => (y - CZ) * CELL;
const lerp = (a, b, t) => a + (b - a) * t;

const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const hexRgb = (h) => { const s = h.replace('#', ''); return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)]; };
const col = (h) => [...hexRgb(h).map((v) => lin(v / 255)), 1];
const emis = (h, s = 1) => hexRgb(h).map((v) => Math.min(1, lin(v / 255) * s));
const mixHex = (a, b, t) => '#' + hexRgb(a).map((v, i) => Math.round(v * (1 - t) + hexRgb(b)[i] * t).toString(16).padStart(2, '0')).join('');

const ZONES = {
  1: { name: 'THE PIT', lines: ['THE PIT'], sub: 'Central arena & hub', color: '#ff9f1c' },
  2: { name: 'GALLERY & SHOWROOM', lines: ['GALLERY &', 'SHOWROOM'], sub: 'Visitor showroom', color: '#38bdf8' },
  3: { name: 'STAGING & PRACTICE YARD', lines: ['STAGING &', 'PRACTICE YARD'], sub: 'Entry & drills', color: '#34d399' },
  4: { name: 'ARMORY & LOADOUT VAULTS', lines: ['ARMORY &', 'LOADOUT', 'VAULTS'], sub: 'Guarded vault', color: '#fb7185' },
  5: { name: 'COMMAND OFFICE', lines: ['COMMAND', 'OFFICE'], sub: 'Depot control', color: '#c084fc' },
  6: { name: 'REPAIR BAYS', lines: ['REPAIR', 'BAYS'], sub: 'Cranes & rebuilds', color: '#fde047' },
  7: { name: 'MAINTENANCE BAYS', lines: ['MAINTENANCE', 'BAYS'], sub: 'Prototype frames', color: '#2dd4bf' },
  8: { name: 'WAREHOUSES & STORAGE YARDS', lines: ['WAREHOUSES', '& STORAGE', 'YARDS'], sub: 'Deep storage', color: '#cbd5e1' },
};
const ROOM_CENTERS = {
  // displayed number -> world centre
  1: [-6, -4.5], 2: [-39, -4.5], 3: [-6, 28.5], 4: [21, -6],
  5: [-7.5, -33], 6: [24, 28.5], 7: [-39, 28.5], 8: [45, -7.5],
};
const ROOM_RADIUS = 13.5;
const SIGN_WORLD = {
  1: { w: 10.8 }, 2: { w: 8.8 }, 3: { w: 9.4 }, 4: { w: 6.2 },
  5: { w: 7.2 }, 6: { w: 7.4 }, 7: { w: 8.4 }, 8: { w: 6.4 },
};
const SIGN_CENTERS = {
  ...ROOM_CENTERS,
  6: [22.0, 31.3], // shift clear of the repair gantry
};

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
mat('glass', { base: col('#1a4658'), metallic: 0.5, roughness: 0.18 });
mat('mech_red', { base: col('#8e3b3b'), metallic: 0.4, roughness: 0.55 });
mat('mech_blue', { base: col('#3f6f8f'), metallic: 0.45, roughness: 0.5 });

for (const n of Object.keys(ZONES)) {
  const c = ZONES[n].color;
  mat(`floor_${n}`, { base: col(mixHex('#1c232b', c, 0.22)), roughness: 0.88 });
  mat(`trim_${n}`, { base: col(c), emissive: emis(c, 0.85), roughness: 0.35, doubleSided: true });
}

// pass 3: procedural textures, UVs tiled in world metres (see hubspoke-glb.mjs)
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
  'mech_light', 'mech_steel', 'mech_frame', 'mech_dark', 'mech_red', 'mech_blue', 'mech_hazard', 'rock']);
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
  const steps = Math.max(2, Math.ceil((a1 - a0) / 0.045));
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

// oriented box, y0 = bottom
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

function wallBoxX(x0, x1, z, y0 = 0, h = H, thick = T) {
  B('wall').box(x0, y0, z - thick / 2, x1, y0 + h, z + thick / 2);
}
function wallBoxZ(x, z0, z1, y0 = 0, h = H, thick = T) {
  B('wall').box(x - thick / 2, y0, z0, x + thick / 2, y0 + h, z1);
}

const MAP = JSON.parse(fs.readFileSync(MAP_FILE, 'utf8'));
const OBJS = MAP.objects || [];
const ROOMS = new Map();
for (const o of OBJS) {
  if (o.kind === 'shape' && /^room-[0-9]+$/.test(o.id)) {
    const [x, y, w, h] = [o.x, o.y, o.w, o.h];
    const cxm = x + w / 2, cym = y + h / 2;
    ROOMS.set(o.id, {
      id: o.id, shape: o.shapeType, x0: x, y0: y, x1: x + w, y1: y + h,
      w, h, cxCell: cxm, cyCell: cym, cx: X(cxm), cz: Z(cym),
      wx0: X(x), wx1: X(x + w), wz0: Z(y), wz1: Z(y + h),
    });
  }
}
// room label number from generated text objects (room-5 is labelled 8, etc.)
const ROOM_NUM = new Map();
for (const o of OBJS) {
  if (o.kind === 'text' && String(o.id).startsWith('room-label-')) {
    const rid = o.meta?.roomId;
    if (rid != null && /^[0-9]+$/.test(String(o.text))) ROOM_NUM.set(`room-${rid}`, Number(o.text));
  }
}
if (ROOM_NUM.size !== 8) throw new Error(`expected 8 room labels, got ${ROOM_NUM.size}`);

// ---------------------------------------------------------------- sign textures ---
async function makeSigns() {
  const signs = {};
  for (const [numStr, z] of Object.entries(ZONES)) {
    const num = Number(numStr);
    const nLines = z.lines.length;
    const W = 1024, Hh = 512;
    const titleLH = 68, titleSize = 56, subSize = 28;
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
    signs[num] = { path: p, aspect: W / Hh, hWorld: SIGN_WORLD[num].w / (W / Hh) };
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
    hammermill: ['HAMMERMILL', '#fde047'],
    chimera: ['PROJECT CHIMERA', '#2dd4bf'],
    colossus: ['COLOSSUS FRAME', '#2dd4bf'],
    phantom: ['PHANTOM STEALTH UNIT', '#2dd4bf'],
    champion: ['IRONHOLD CHAMPION', '#ff9f1c'],
    challenger: ['CHALLENGER FRAME', '#fb7185'],
    training: ['TRAINING FRAME', '#34d399'],
    stripped: ['STRIPPED HULL', '#cbd5e1'],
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
function placeNameplate(key, cx, cz, w = 2.8) {
  const t = PLATE_TEX[key];
  if (!t) throw new Error(`no nameplate texture for ${key}`);
  addDecal(`name_${key}`, t.path, cx, cz, w, w / t.aspect, 0.048);
}

// --------------------------------------------------------------- ground & slabs ---
function buildBase() {
  // desert basin ground plane around the facility
  upQuad(B('ground'), -75, -65, 75, 65, -0.55);

  for (const [rid, r] of ROOMS) {
    const num = ROOM_NUM.get(rid);
    const f = B(`floor_${num}`);
    if (r.shape === 'polygon') {
      const rad = (r.w / 2) * CELL;
      solidCyl(B('concrete'), r.cx, r.cz, rad + T / 2 + 0.15, -0.42, -0.01, 56);
      discUp(f, r.cx, r.cz, rad + 0.02, 0, 64);
      ringUp(B(`trim_${num}`), r.cx, r.cz, rad - 1.55, rad - 1.22, 0.025, 84);
    } else {
      B('concrete').box(r.wx0 - T / 2 - 0.1, -0.42, r.wz0 - T / 2 - 0.1, r.wx1 + T / 2 + 0.1, -0.01, r.wz1 + T / 2 + 0.1);
      upQuad(f, r.wx0, r.wz0, r.wx1, r.wz1, 0);
      // glowing inset floor border (painted inlay)
      const in0 = 0.62, bw = 0.28;
      const tr = B(`trim_${num}`);
      upQuad(tr, r.wx0 + in0, r.wz0 + in0, r.wx1 - in0, r.wz0 + in0 + bw, 0.022);
      upQuad(tr, r.wx0 + in0, r.wz1 - in0 - bw, r.wx1 - in0, r.wz1 - in0, 0.022);
      upQuad(tr, r.wx0 + in0, r.wz0 + in0 + bw, r.wx0 + in0 + bw, r.wz1 - in0 - bw, 0.022);
      upQuad(tr, r.wx1 - in0 - bw, r.wz0 + in0 + bw, r.wx1 - in0, r.wz1 - in0 - bw, 0.022);
    }
  }

  // connector floors (slightly below the room floors so overlaps do not z-fight)
  for (const o of OBJS) {
    if (o.kind !== 'shape') continue;
    const id = o.id;
    if (!(id.startsWith('door-') || id.startsWith('hall-') || id === 'dungeon-entrance-stairs')) continue;
    const x0 = X(o.x), x1 = X(o.x + o.w), z0 = Z(o.y), z1 = Z(o.y + o.h);
    upQuad(B('corridor_floor'), x0, z0, x1, z1, -0.006);
    B('concrete').box(x0, -0.4, z0, x1, -0.02, z1);
  }
}

// -------------------------------------------------------------- walls per room ---
const RECT_OPENINGS = {
  'room-0': { left: [[13, 16]], right: [[13, 16]], top: [[16, 19]], bottom: [[16, 19]] },
  'room-3': { left: [[13, 16]], right: [[13, 16]] },
  'room-4': { bottom: [[16, 19]] },
  'room-5': { left: [[13, 16]] },
};
const CIRCLE_CONNS = {
  'room-1': { conns: [[10, 13, 13, 16]] },
  'room-2': { conns: [[16, 20, 19, 22], [10, 24, 14, 27], [21, 24, 24, 27]] },
  'room-6': { conns: [[21, 24, 24, 27]] },
  'room-7': { conns: [[10, 24, 14, 27]] },
};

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

function wallMount(bagName, zAxis, coord, inner, offset, thick, lo, hi, y0, y1) {
  if (zAxis) {
    const x0 = coord + inner * offset, x1 = x0 + inner * thick;
    B(bagName).box(Math.min(x0, x1), y0, lo, Math.max(x0, x1), y1, hi);
  } else {
    const z0 = coord + inner * offset, z1 = z0 + inner * thick;
    B(bagName).box(lo, y0, Math.min(z0, z1), hi, y1, Math.max(z0, z1));
  }
}

function addRectWallDetail(side, coord, w0, w1, num) {
  const zAxis = side === 'left' || side === 'right';
  const inner = (side === 'left' || side === 'top') ? 1 : -1;
  const len = w1 - w0;
  if (len < 0.5) return;
  const n = Math.max(1, Math.floor(len / 3.7));
  const step = len / n;
  // recessed panel plates
  for (let k = 0; k < n; k++) {
    const c = w0 + step * (k + 0.5);
    const pw = Math.min(2.4, step * 0.6);
    wallMount('panel', zAxis, coord, inner, T / 2 + 0.01, 0.07, c - pw / 2, c + pw / 2, 1.15, 3.9);
  }
  // vertical ribs and small work lights
  for (let k = 1; k < n; k++) {
    const c = w0 + step * k;
    wallMount('panel', zAxis, coord, inner, T / 2 + 0.02, 0.2, c - 0.13, c + 0.13, 0.15, H - 0.4);
    if (k % 2 === 0) wallMount('lamp', zAxis, coord, inner, T / 2 + 0.22, 0.08, c - 0.16, c + 0.16, 3.9, 4.08);
  }
  // two horizontal conduits
  if (len > 1.0) {
    wallMount('pipe', zAxis, coord, inner, T / 2 + 0.03, 0.15, w0 + 0.25, w1 - 0.25, 4.52, 4.68);
    wallMount('metal_dark', zAxis, coord, inner, T / 2 + 0.04, 0.12, w0 + 0.25, w1 - 0.25, 4.84, 4.96);
  }
}

function addRectPortal(side, coord, a, b, num) {
  const zAxis = side === 'left' || side === 'right';
  const inner = (side === 'left' || side === 'top') ? 1 : -1;
  const postW = 0.34, postD = T + 0.26, headY = 5.4, headH = 0.5;
  if (zAxis) {
    for (const z of [a - 0.17, b + 0.17]) {
      B('metal_dark').box(coord - postD / 2, 0, z - postW / 2, coord + postD / 2, H, z + postW / 2);
      B('hazard').box(coord - postD / 2 - 0.03, 0.35, z - postW / 2 - 0.03, coord + postD / 2 + 0.04, 1.05, z + postW / 2 + 0.03);
    }
    B('metal_dark').box(coord - postD / 2, headY, a - 0.34, coord + postD / 2, headY + headH, b + 0.34);
    B('hazard').box(coord - postD / 2 - 0.03, headY + 0.06, a - 0.34, coord + postD / 2 + 0.04, headY + 0.2, b + 0.34);
    wallMount(`trim_${num}`, true, coord, inner, postD / 2 + 0.01, 0.1, (a + b) / 2 - 0.55, (a + b) / 2 + 0.55, headY + 0.23, headY + 0.37);
    upQuad(B('hazard'), coord - 0.34, a, coord + 0.34, b, 0.036);
  } else {
    for (const x of [a - 0.17, b + 0.17]) {
      B('metal_dark').box(x - postW / 2, 0, coord - postD / 2, x + postW / 2, H, coord + postD / 2);
      B('hazard').box(x - postW / 2 - 0.03, 0.35, coord - postD / 2 - 0.03, x + postW / 2 + 0.03, 1.05, coord + postD / 2 + 0.04);
    }
    B('metal_dark').box(a - 0.34, headY, coord - postD / 2, b + 0.34, headY + headH, coord + postD / 2);
    B('hazard').box(a - 0.34, headY + 0.06, coord - postD / 2 - 0.03, b + 0.34, headY + 0.2, coord + postD / 2 + 0.04);
    wallMount(`trim_${num}`, false, coord, inner, postD / 2 + 0.01, 0.1, (a + b) / 2 - 0.55, (a + b) / 2 + 0.55, headY + 0.23, headY + 0.37);
    upQuad(B('hazard'), a, coord - 0.34, b, coord + 0.34, 0.036);
  }
}

function buildRectWalls(r, num) {
  const ops = RECT_OPENINGS[r.id] || {};
  const trim = B(`trim_${num}`);
  // left / right (x const, span z)
  for (const side of ['left', 'right']) {
    const x = side === 'left' ? r.wx0 : r.wx1;
    const inner = side === 'left' ? 1 : -1;
    const holes = (ops[side] || []).map(([a, b]) => [Z(a), Z(b)]);
    for (const [z0, z1] of closedIntervals(r.wz0, r.wz1, holes)) {
      wallBoxZ(x, z0, z1);
      B(`trim_${num}`).box(x - (T + 0.12) / 2, H, z0, x + (T + 0.12) / 2, H + 0.14, z1);
      wallMount(`trim_${num}`, true, x, inner, T / 2 + 0.01, 0.11, z0, z1, 0.18, 0.42);
      addRectWallDetail(side, x, z0, z1, num);
    }
    for (const [a, b] of (ops[side] || [])) addRectPortal(side, x, Z(a), Z(b), num);
  }
  // top / bottom (z const, span x)
  for (const side of ['top', 'bottom']) {
    const z = side === 'top' ? r.wz0 : r.wz1;
    const inner = side === 'top' ? 1 : -1;
    const holes = (ops[side] || []).map(([a, b]) => [X(a), X(b)]);
    for (const [x0, x1] of closedIntervals(r.wx0, r.wx1, holes)) {
      wallBoxX(x0, x1, z);
      B(`trim_${num}`).box(x0, H, z - (T + 0.12) / 2, x1, H + 0.14, z + (T + 0.12) / 2);
      wallMount(`trim_${num}`, false, z, inner, T / 2 + 0.01, 0.11, x0, x1, 0.18, 0.42);
      addRectWallDetail(side, z, x0, x1, num);
    }
    for (const [a, b] of (ops[side] || [])) addRectPortal(side, z, X(a), X(b), num);
  }
}

function addCircleWallDetail(arcs, r, rad, num) {
  for (const [a0, a1] of arcs) {
    if (a1 - a0 < 0.06) continue;
    arcWall(B('pipe'), r.cx, r.cz, rad - T / 2 - 0.07, a0 + 0.02, a1 - 0.02, 0.14, 4.52, 4.68);
    arcWall(B('metal_dark'), r.cx, r.cz, rad - T / 2 - 0.07, a0 + 0.02, a1 - 0.02, 0.12, 4.84, 4.96);
    const n = Math.max(1, Math.floor((a1 - a0) / 0.3));
    for (let k = 1; k < n; k++) {
      const a = a0 + (a1 - a0) * (k / n);
      const rr = rad - T / 2 - 0.02;
      const px = r.cx + rr * Math.cos(a), pz = r.cz + rr * Math.sin(a);
      const rot = a - Math.PI / 2;
      obox(B('panel'), px, 0.15, pz, 0.24, H - 0.4, 0.2, rot);
      if (k % 2 === 0) {
        const lr = rr - 0.16;
        obox(B('lamp'), r.cx + lr * Math.cos(a), 3.9, r.cz + lr * Math.sin(a), 0.34, 0.18, 0.12, rot);
      }
    }
  }
}

function buildCircleWalls(r, num) {
  const rad = (r.w / 2) * CELL;
  const conns = CIRCLE_CONNS[r.id]?.conns || [];
  const N = 1440;
  const open = new Array(N).fill(false);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const px = r.cxCell + (r.w / 2) * Math.cos(a);
    const py = r.cyCell + (r.h / 2) * Math.sin(a);
    for (const [x0, y0, x1, y1] of conns) {
      if (px >= x0 - 0.025 && px <= x1 + 0.025 && py >= y0 - 0.025 && py <= y1 + 0.025) { open[i] = true; break; }
    }
  }
  let startIdx = open.findIndex((v) => !v);
  if (startIdx < 0) return;
  const arcs = [];
  let runStart = null;
  for (let k = 0; k < N; k++) {
    const i = (startIdx + k) % N;
    if (!open[i]) { if (runStart == null) runStart = i; }
    else if (runStart != null) { arcs.push([runStart, i]); runStart = null; }
  }
  if (runStart != null) arcs.push([runStart, startIdx + N]);
  const closed = arcs.map(([i0, i1]) => [(i0 / N) * Math.PI * 2, (i1 / N) * Math.PI * 2]);
  for (const [a0, a1] of closed) {
    if ((a1 - a0) * rad < 0.12) continue;
    arcWall(B('wall'), r.cx, r.cz, rad, a0, a1, T, 0, H);
    arcWall(B(`trim_${num}`), r.cx, r.cz, rad, a0, a1, T + 0.12, H, H + 0.14);
    arcWall(B(`trim_${num}`), r.cx, r.cz, rad - T / 2 - 0.055, a0, a1, 0.11, 0.18, 0.42);
  }
  addCircleWallDetail(closed, r, rad, num);

  // door portals over the open arcs
  let oStart = open.findIndex((v) => v);
  if (oStart < 0) return;
  const openRuns = [];
  let oRun = null;
  for (let k = 0; k < N; k++) {
    const i = (oStart + k) % N;
    if (open[i]) { if (oRun == null) oRun = i; }
    else if (oRun != null) { openRuns.push([oRun, i]); oRun = null; }
  }
  if (oRun != null) openRuns.push([oRun, oStart + N]);
  for (const [i0, i1] of openRuns) {
    if (i1 - i0 < 3) continue;
    const a0 = (i0 / N) * Math.PI * 2, a1 = (i1 / N) * Math.PI * 2;
    arcWall(B('metal_dark'), r.cx, r.cz, rad, a0, a1, T + 0.26, 5.4, 5.9);
    arcWall(B('hazard'), r.cx, r.cz, rad, a0 + 0.008, a1 - 0.008, T + 0.3, 5.45, 5.58);
    for (const a of [a0, a1]) {
      const px = r.cx + rad * Math.cos(a), pz = r.cz + rad * Math.sin(a);
      const rot = a - Math.PI / 2;
      obox(B('metal_dark'), px, 0, pz, 0.34, H, T + 0.28, rot);
      obox(B('hazard'), px, 0.35, pz, 0.4, 0.7, T + 0.32, rot);
    }
    const am = (a0 + a1) / 2;
    const lr = rad - T / 2 - 0.14;
    const lspan = Math.min(1.8, (a1 - a0) * rad * 0.36);
    obox(B(`trim_${num}`), r.cx + lr * Math.cos(am), 5.5, r.cz + lr * Math.sin(am), Math.max(0.35, lspan), 0.16, 0.1, am - Math.PI / 2);
    arcFloorStrip(B('hazard'), r.cx, r.cz, rad - 0.32, rad + 0.32, a0, a1, 0.036, 12);
  }
}

function buildWalls() {
  for (const [rid, r] of ROOMS) {
    const num = ROOM_NUM.get(rid);
    if (r.shape === 'polygon') buildCircleWalls(r, num);
    else buildRectWalls(r, num);
  }

  // corridor side walls (only where there is a real gap between room walls)
  const corr = (bagName, axis, fixedA, fixedB, lo, hi, h = 4.8, thick = 0.35) => {
    // horizontal corridor: sides run along x at z=fixedA/fixedB; lo..hi along x
    if (axis === 'x') {
      B(bagName).box(lo, 0, fixedA - thick / 2, hi, h, fixedA + thick / 2);
      B(bagName).box(lo, 0, fixedB - thick / 2, hi, h, fixedB + thick / 2);
      // dark caps
      B('metal_dark').box(lo, h, fixedA - thick / 2 - 0.04, hi, h + 0.1, fixedA + thick / 2 + 0.04);
      B('metal_dark').box(lo, h, fixedB - thick / 2 - 0.04, hi, h + 0.1, fixedB + thick / 2 + 0.04);
    } else {
      B(bagName).box(fixedA - thick / 2, 0, lo, fixedA + thick / 2, h, hi);
      B(bagName).box(fixedB - thick / 2, 0, lo, fixedB + thick / 2, h, hi);
      B('metal_dark').box(fixedA - thick / 2 - 0.04, h, lo, fixedA + thick / 2 + 0.04, h + 0.1, hi);
      B('metal_dark').box(fixedB - thick / 2 - 0.04, h, lo, fixedB + thick / 2 + 0.04, h + 0.1, hi);
    }
  };
  // door-1 gallery <-> hub (9 m clear)
  corr('wall_dark', 'x', Z(13), Z(16), -26.27, X(12), 5.8, 0.35);
  // door-3 hub <-> armory (9 m clear)
  corr('wall_dark', 'x', Z(13), Z(16), X(23), X(24), 5.8, 0.35);
  // door-4 command <-> hub (9 m clear)
  corr('wall_dark', 'z', X(16), X(19), Z(8), Z(9), 5.8, 0.35);
  // south entry corridor hub <-> staging (9 m gate)
  corr('wall_dark', 'z', X(16), X(19), Z(20), 15.77, 5.8, 0.35);
  // door-5 staging <-> repair (9 m clear)
  corr('wall_dark', 'x', Z(24), Z(27), 6.73, 11.27, 5.8, 0.35);
  // hall-1 armory <-> warehouses (9 m clear)
  corr('wall_dark', 'x', Z(13), Z(16), X(29), X(32), 5.8, 0.35);
  // hall-2 maintenance <-> staging (9 m clear)
  corr('wall_dark', 'x', Z(24), Z(27), -26.27, -18.73, 5.8, 0.35);
}

// -------------------------------------------------------- floor seams & ceiling trusses ---
function addFloorSeams() {
  for (const [rid, r] of ROOMS) {
    const num = ROOM_NUM.get(rid);
    if (r.shape === 'polygon') {
      const rad = (r.w / 2) * CELL;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
        lineUp(B('hazard_dark'),
          r.cx + Math.cos(a) * 5.2, r.cz + Math.sin(a) * 5.2,
          r.cx + Math.cos(a) * (rad - 1.75), r.cz + Math.sin(a) * (rad - 1.75), 0.07, 0.016);
      }
    } else {
      const step = 4.6;
      for (let x = r.wx0 + step; x < r.wx1 - 1.0; x += step) lineUp(B('hazard_dark'), x, r.wz0 + 0.95, x, r.wz1 - 0.95, 0.07, 0.016);
      for (let z = r.wz0 + step; z < r.wz1 - 1.0; z += step) lineUp(B('hazard_dark'), r.wx0 + 0.95, z, r.wx1 - 0.95, z, 0.07, 0.016);
    }
  }
}

function addCeilings() {
  for (const [rid, r] of ROOMS) {
    const num = ROOM_NUM.get(rid);
    if (num === 1) continue; // hub has its own arena gantries
    if (r.shape === 'polygon') {
      const rad = (r.w / 2) * CELL, R = rad - 1.05, off = 4.6;
      const half = Math.sqrt(Math.max(9, R * R - off * off));
      for (const sz of [-1, 1]) {
        const z = r.cz + sz * off;
        B('metal_dark').box(r.cx - half, 5.48, z - 0.13, r.cx + half, 5.8, z + 0.13);
        B(`trim_${num}`).box(r.cx - half, 5.54, z - 0.15, r.cx + half, 5.62, z + 0.15);
        for (const t of [-0.45, 0.45]) {
          const lx = r.cx + half * t;
          obox(B('metal_dark'), lx, 5.32, z, 0.6, 0.16, 0.6);
          obox(B('lamp'), lx, 5.18, z, 0.36, 0.14, 0.36);
        }
      }
      for (const sx of [-1, 1]) {
        const x = r.cx + sx * off;
        B('metal_dark').box(x - 0.11, 5.86, r.cz - half, x + 0.11, 6.12, r.cz + half);
      }
    } else {
      const w = r.wx1 - r.wx0, d = r.wz1 - r.wz0;
      const nx = Math.max(2, Math.round(w / 7.5)), nz = Math.max(2, Math.round(d / 7.5));
      for (let i = 1; i < nz; i++) {
        const z = r.wz0 + (d * i) / nz;
        B('metal_dark').box(r.wx0 + 0.28, 5.5, z - 0.13, r.wx1 - 0.28, 5.82, z + 0.13);
        B(`trim_${num}`).box(r.wx0 + 0.28, 5.56, z - 0.15, r.wx1 - 0.28, 5.62, z + 0.15);
        for (const t of [0.25, 0.75]) {
          const x = r.wx0 + w * t;
          obox(B('metal_dark'), x, 5.32, z, 0.6, 0.16, 0.6);
          obox(B('lamp'), x, 5.18, z, 0.36, 0.14, 0.36);
        }
      }
      for (let j = 1; j < nx; j++) {
        const x = r.wx0 + (w * j) / nx;
        B('metal_dark').box(x - 0.11, 5.88, r.wz0 + 0.28, x + 0.11, 6.14, r.wz1 - 0.28);
      }
    }
  }
}

function buildExterior() {
  const rocks = [
    [-64, -49, 7.0, 3.8, 4.8, 0.3], [-67, -44, 4.2, 2.3, 3.4, -0.2], [-61, -54, 3.4, 2.0, 2.8, 0.7],
    [63, -50, 7.2, 4.0, 4.6, -0.25], [67, -45, 3.6, 2.1, 3.0, 0.5], [59, -55, 3.2, 1.8, 2.6, 0.1],
    [-65, 49, 6.8, 3.6, 4.4, 0.2], [-69, 44, 3.8, 2.2, 3.0, -0.5], [-60, 54, 3.4, 1.9, 2.8, 0.8],
    [64, 50, 7.0, 3.9, 4.7, -0.15], [68, 45, 3.8, 2.2, 3.1, 0.4], [60, 55, 3.2, 1.8, 2.6, -0.4],
    [-32, -56, 6.2, 3.3, 4.0, 0.2], [-27, -57, 3.4, 2.0, 2.8, -0.5], [34, -56, 6.4, 3.4, 4.2, 0.35],
    [39, -57, 3.2, 1.8, 2.7, -0.2], [-34, 54, 6.0, 3.2, 3.9, -0.25], [-28, 55, 3.4, 2.0, 2.8, 0.5],
    [35, 54, 6.1, 3.3, 4.0, 0.2], [40, 55, 3.3, 1.9, 2.7, -0.5], [0, 58, 5.4, 2.8, 3.6, 0.1],
    [-5, 59, 2.9, 1.7, 2.4, -0.4], [5, 59, 3.0, 1.8, 2.5, 0.6],
  ];
  for (const [x, z, w, h, d, rot] of rocks) obox(B('rock'), x, -0.55, z, w, h, d, rot);
  for (const [x, z] of [[-59, -48], [59, -48], [-59, 48], [59, 48]]) {
    B('metal_dark').box(x - 0.45, -0.55, z - 0.45, x + 0.45, 0.2, z + 0.45);
    B('metal_dark').box(x - 0.18, 0.2, z - 0.18, x + 0.18, 9.4, z + 0.23);
    const yaw = x < 0 ? 0.55 : -0.55;
    obox(B('metal_dark'), x, 9.35, z, 1.5, 0.3, 0.85, yaw);
    obox(B('lamp'), x + (x < 0 ? -0.4 : 0.4), 9.18, z, 0.85, 0.12, 0.5, yaw);
  }
}

// ------------------------------------------------------------------- mech model ---
function faceRot(px, pz, tx, tz) { return Math.atan2(px - tx, -(pz - tz)); }
const MECH_SCALE = 0.82; // tallest frame 5.33 m fits under the 5.4 m door header; widest 5.11 m fits the 9 m doors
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
      P(dark, lx, 0, 0.18, 1.28 * bulk, 0.4, 1.95);      // foot
      P(main, lx, 0, 0.95, 1.1 * bulk, 0.18, 0.5);       // toe cap
      P(dark, lx, 0.4, 0.02, 0.8 * bulk, 1.2, 0.95);     // ankle / lower shin
      P(main, lx, 1.0, 0.04, 0.86 * bulk, 0.55, 0.98);   // shin armor
      P(accent, lx, 1.57, 0.05, 0.78 * bulk, 0.26, 0.9); // knee cap
      P(main, lx, 1.85, -0.04, 0.95 * bulk, 1.08, 1.02); // thigh
      P(dark, lx, 2.55, -0.04, 0.75 * bulk, 0.42, 0.9);  // hip joint
      P(dark, lx, 2.9, -0.02, 0.65 * bulk, 0.22, 0.86);  // hip cap
    }
    P(main, 0, 3.06, 0.25, 2.15 * bulk, 0.45, 0.62);        // groin / hip skirt
    for (const side of [-1, 1]) P(dark, side * 1.18 * bulk, 2.75, 0.05, 0.28, 0.75, 0.95);
  }
  const hipY = hasLegs ? 3.28 : 0.6;
  P(dark, 0, hipY, 0, 2.25 * bulk, 0.55, 1.2);              // hips
  P(main, 0, hipY + 0.5, 0, 2.65 * bulk, 1.55, 1.65);       // torso
  P(dark, 0, hipY + 0.95, 0.86 * bulk, 1.7 * bulk, 0.5, 0.16);
  P('glass', 0, hipY + 0.86, 0.9 * bulk, 0.95 * bulk, 0.34, 0.1); // cockpit
  P(accent, 0, hipY + 0.68, 0.92 * bulk, 0.72, 0.2, 0.12);
  for (const side of [-1, 1]) P(dark, side * 0.78 * bulk, hipY + 0.56, 0.88 * bulk, 0.34, 0.55, 0.14);
  P(dark, 0, hipY + 0.65, -0.9 * bulk, 2.0 * bulk, 1.35, 0.6); // backpack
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

function pedestal(x, z, color, r = 1.7, h = 0.34) {
  solidCyl(B('metal_dark'), x, z, r, 0, h, 28);
  solidCyl(B('trim_2'), x, z, r * 0.92, h, h + 0.06, 28);
  ringUp(B('trim_2'), x, z, r + 0.45, r + 0.62, 0.025, 36);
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
  // posts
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
  // top rails both directions
  for (const sz of [-1, 1]) {
    const z = cz + sz * spanZ / 2;
    B('metal').box(cx - spanX / 2 - 0.35, h, z - 0.3, cx + spanX / 2 + 0.35, h + 0.42, z + 0.3);
    B(accent).box(cx - spanX / 2 - 0.35, h + 0.2, z - 0.32, cx + spanX / 2 + 0.35, h + 0.3, z + 0.32);
  }
  for (const sx of [-1, 1]) {
    const px = cx + sx * spanX / 2;
    B('metal').box(px - 0.3, h + 0.42, cz - spanZ / 2 - 0.35, px + 0.3, h + 0.72, cz + spanZ / 2 + 0.35);
  }
  // hoist trolley and cable, parked clear of the mech
  const hx = cx + spanX * 0.3;
  obox(B('metal_dark'), hx, h + 0.12, cz, 1.45, 0.55, 1.15);
  B('metal').box(hx - 0.09, 3.2, cz - 0.09, hx + 0.09, h + 0.2, cz + 0.09);
  obox(B('mech_hazard'), hx, 2.75, cz, 0.55, 0.5, 0.55);
  obox(B('lamp'), cx - spanX * 0.18, 5.05, cz, 0.55, 0.3, 0.55);
  obox(B('lamp'), cx + spanX * 0.18, 5.05, cz, 0.55, 0.3, 0.55);
}

function floorSign(num, cx, cz, signs) {
  const s = signs[num];
  const w = SIGN_WORLD[num].w, h = s.hWorld;
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - h / 2, z1 = cz + h / 2;
  const bag = new Bag();
  bag.quad([x0, 0.045, z1], [x1, 0.045, z1], [x1, 0.045, z0], [x0, 0.045, z0], [[0, 1], [1, 1], [1, 0], [0, 0]]);
  MATS[`sign_${num}`] = { name: `sign_${num}`, base: [0, 0, 0, 1], roughness: 1, emissive: [1, 1, 1], emissiveTexture: s.path, doubleSided: true };
  bags.set(`sign_${num}`, bag);
}

// ------------------------------------------------------------------ room dressing ---
function hoverDrone(x, z, y = 3.2, rot = 0) {
  obox(B('metal_dark'), x, y, z, 0.95, 0.34, 0.72, rot);
  obox(B('trim_3'), x, y + 0.17, z, 0.5, 0.13, 0.4, rot);
  const c = Math.cos(rot), s = Math.sin(rot);
  for (const [lx, lz] of [[-0.78, -0.5], [0.78, -0.5], [-0.78, 0.5], [0.78, 0.5]]) {
    obox(B('metal'), x + lx * c - lz * s, y + 0.16, z + lx * s + lz * c, 0.72, 0.06, 0.13, rot);
  }
  obox(B('spark'), x, y - 0.24, z, 0.2, 0.14, 0.2, rot);
}

function buildPit() {
  const [cx, cz] = ROOM_CENTERS[1];
  // central duel rings + east-west axis stripe
  ringUp(B('trim_1'), cx, cz, 6.2, 6.55, 0.032, 84);
  ringUp(B('trim_1'), cx, cz, 8.7, 8.95, 0.032, 96);
  discUp(B('floor_1'), cx, cz, 6.2, 0.026, 72);
  for (const sx of [-1, 1]) {
    upQuad(B('hazard'), cx + sx * 8.95, cz - 0.18, cx + sx * 14.8, cz + 0.18, 0.03);
  }
  // floor hazard band near walls (inside)
  const hw = 15.6;
  upQuad(B('hazard_dark'), cx - hw, cz - hw, cx + hw, cz - hw + 0.5, 0.028);
  upQuad(B('hazard_dark'), cx - hw, cz + hw - 0.5, cx + hw, cz + hw, 0.028);
  upQuad(B('hazard_dark'), cx - hw, cz - hw + 0.5, cx - hw + 0.5, cz + hw - 0.5, 0.028);
  upQuad(B('hazard_dark'), cx + hw - 0.5, cz - hw + 0.5, cx + hw, cz + hw - 0.5, 0.028);

  // shock strips on the inside wall faces
  const hub = ROOMS.get('room-0');
  for (const side of ['left', 'right']) {
    const x = side === 'left' ? hub.wx0 : hub.wx1;
    const inner = side === 'left' ? 1 : -1;
    const holes = (RECT_OPENINGS['room-0'][side] || []).map(([a, b]) => [Z(a), Z(b)]);
    for (const [z0, z1] of closedIntervals(hub.wz0, hub.wz1, holes)) {
      wallMount('trim_1', true, x, inner, T / 2 + 0.02, 0.1, z0, z1, 1.1, 1.28);
      wallMount('metal_dark', true, x, inner, T / 2 + 0.02, 0.08, z0, z1, 2.5, 2.62);
    }
  }
  for (const side of ['top', 'bottom']) {
    const z = side === 'top' ? hub.wz0 : hub.wz1;
    const inner = side === 'top' ? 1 : -1;
    const holes = (RECT_OPENINGS['room-0'][side] || []).map(([a, b]) => [X(a), X(b)]);
    for (const [x0, x1] of closedIntervals(hub.wx0, hub.wx1, holes)) {
      wallMount('trim_1', false, z, inner, T / 2 + 0.02, 0.1, x0, x1, 1.1, 1.28);
      wallMount('metal_dark', false, z, inner, T / 2 + 0.02, 0.08, x0, x1, 2.5, 2.62);
    }
  }
  // four floor service hatches
  for (const [ox, oz] of [[-7.2, -7.2], [7.2, -7.2], [7.2, 7.2], [-7.2, 7.2]]) {
    const hx = cx + ox, hz = cz + oz;
    upQuad(B('hazard'), hx - 1.25, hz - 1.25, hx + 1.25, hz - 1.07, 0.03);
    upQuad(B('hazard'), hx - 1.25, hz + 1.07, hx + 1.25, hz + 1.25, 0.03);
    upQuad(B('hazard'), hx - 1.25, hz - 1.07, hx - 1.07, hz + 1.07, 0.03);
    upQuad(B('hazard'), hx + 1.07, hz - 1.07, hx + 1.25, hz + 1.07, 0.03);
    upQuad(B('hazard_dark'), hx - 1.07, hz - 1.07, hx + 1.07, hz + 1.07, 0.031);
    lineUp(B('metal'), hx - 0.95, hz, hx + 0.95, hz, 0.08, 0.034);
    lineUp(B('metal'), hx, hz - 0.95, hx, hz + 0.95, 0.08, 0.034);
  }
  // four scoring pylons
  for (const [dx, dz] of [[-11.5, -11], [11.5, -11], [11.5, 11], [-11.5, 11]]) {
    const px = cx + dx, pz = cz + dz;
    solidCyl(B('metal_dark'), px, pz, 0.75, 0, 0.35, 16);
    solidCyl(B('metal'), px, pz, 0.48, 0.35, 2.5, 12);
    solidCyl(B('trim_1'), px, pz, 0.54, 2.15, 2.4, 12);
    solidCyl(B('metal_dark'), px, pz, 0.65, 2.5, 2.72, 12);
    obox(B('screen'), px, 1.5, pz - 0.52, 0.55, 0.5, 0.08);
  }
  // overhead gantries with floodlights
  for (const sz of [-11.5, 11.5]) {
    const z = cz + sz;
    B('metal').box(cx - 15.7, 5.45, z - 0.22, cx + 15.7, 5.82, z + 0.22);
    B('trim_1').box(cx - 15.7, 5.6, z - 0.24, cx + 15.7, 5.66, z + 0.24);
    for (const dx of [-10.5, -3.5, 3.5, 10.5]) {
      obox(B('metal_dark'), cx + dx, 5.22, z, 0.7, 0.23, 0.7);
      obox(B('lamp'), cx + dx, 5.1, z, 0.42, 0.12, 0.42);
    }
  }
  // overhead cross braces
  for (const sx of [-1, 1]) {
    const x = cx + sx * 11.5;
    B('metal_dark').box(x - 0.12, 5.88, cz - 16.4, x + 0.12, 6.14, cz + 16.4);
    B('trim_1').box(x - 0.14, 5.94, cz - 16.4, x + 0.14, 6.0, cz + 16.4);
  }
  // champion and challenger frames face each other across the arena
  const cpos = [cx + 10.2, cz + 4.2], xpos = [cx - 10.2, cz - 4.2];
  mech(cpos[0], cpos[1], faceRot(cpos[0], cpos[1], cx, cz), 0.93, {
    key: 'champion', main: 'mech_steel', dark: 'mech_dark', accent: 'trim_1', bulk: 1.05, cannon: true, lance: true, crown: true,
  });
  mech(xpos[0], xpos[1], faceRot(xpos[0], xpos[1], cx, cz), 0.9, {
    key: 'challenger', main: 'mech_red', dark: 'mech_dark', accent: 'mech_hazard', bulk: 0.98, shield: true, hammer: true,
  });
  placeNameplate('champion', cpos[0], cpos[1] + 3.7, 2.3);
  placeNameplate('challenger', xpos[0], xpos[1] + 4.2, 2.3);
}

function buildGallery() {
  const [cx, cz] = ROOM_CENTERS[2];
  const angles = [1.83, 3.0, 4.15];
  const frames = [
    { key: 'vanguard', scale: 0.81, opts: { main: 'mech_light', dark: 'mech_dark', accent: 'mech_blue', bulk: 1.0, cannon: true, crown: true } },
    { key: 'specter', scale: 0.8, opts: { main: 'mech_steel', dark: 'mech_dark', accent: 'trim_2', bulk: 0.86, sensorPod: true, leftArm: true, rightArm: true } },
    { key: 'bulwark', scale: 0.77, opts: { main: 'mech_light', dark: 'mech_dark', accent: 'trim_1', bulk: 1.12, shield: true } },
  ];
  angles.forEach((a, i) => {
    const r = 8.4;
    const px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r;
    pedestal(px, pz);
    mech(px, pz, faceRot(px, pz, cx, cz), frames[i].scale, { ...frames[i].opts, key: frames[i].key, baseY: 0.4 });
    // small display uplights around the plinth
    for (const off of [-0.7, 0.7]) obox(B('lamp'), px + off, 0, pz + 1.85, 0.25, 0.14, 0.25);
    // low barrier posts around each plinth
    for (const [bx, bz] of [[-2.0, -2.0], [2.0, -2.0], [2.0, 2.0], [-2.0, 2.0]]) {
      solidCyl(B('metal_dark'), px + bx, pz + bz, 0.1, 0, 0.85, 10);
      solidCyl(B('trim_2'), px + bx, pz + bz, 0.12, 0.85, 0.98, 10);
      solidCyl(B('lamp'), px + bx, pz + bz, 0.14, 0.98, 1.04, 10);
    }
    const nr = 11.75;
    placeNameplate(frames[i].key, cx + Math.cos(a) * nr, cz + Math.sin(a) * nr, 2.2);
  });
  // polished inner ring
  ringUp(B('trim_2'), cx, cz, 4.2, 4.42, 0.028, 84);
}

function buildStaging() {
  const [cx, cz] = ROOM_CENTERS[3];
  // target dummies around the ring (avoid the 3 door openings)
  for (const a of [0.72, 2.32, 3.72, 5.5]) {
    const r = 8.8;
    targetDummy(cx + Math.cos(a) * r, cz + Math.sin(a) * r, -a + Math.PI / 2);
    // firing lane stripe from the centre out to each target
    lineUp(B('trim_3'), cx + Math.cos(a) * 4.9, cz + Math.sin(a) * 4.9, cx + Math.cos(a) * 8.0, cz + Math.sin(a) * 8.0, 0.08, 0.018);
  }
  // low hazard barricades / practice obstacles
  for (const [a, len] of [[1.15, 3.0], [2.85, 2.4], [4.2, 3.2], [5.65, 2.6]]) {
    const r = 5.9;
    const px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r;
    const rot = -a + Math.PI / 2;
    obox(B('hazard_dark'), px, 0, pz, len, 1.15, 0.55, rot);
    obox(B('hazard'), px, 1.15, pz, len, 0.16, 0.62, rot);
    for (const s of [-1, 1]) {
      const c = Math.cos(rot), sn = Math.sin(rot);
      obox(B('hazard'), px + s * (len / 2 - 0.35) * c, 0.28, pz + s * (len / 2 - 0.35) * sn, 0.55, 0.55, 0.6, rot);
    }
  }
  // training mech near the north-west side
  const mpx = cx - 5.6, mpz = cz - 5.4;
  mech(mpx, mpz, faceRot(mpx, mpz, cx, cz), 0.87, {
    key: 'training', main: 'mech_frame', dark: 'mech_dark', accent: 'trim_3', bulk: 0.95, sensorPod: true, leftArm: true, rightArm: true,
  });
  placeNameplate('training', -12.7, 29.0, 2.1);
  // hovering training drones
  hoverDrone(cx + Math.cos(2.15) * 7.4, cz + Math.sin(2.15) * 7.4, 3.25, 0.7);
  hoverDrone(cx + Math.cos(5.1) * 7.2, cz + Math.sin(5.1) * 7.2, 3.1, -0.4);
  crateStack(cx + 8.2, cz + 7.4, 0.3, 2, 2, 2);
  crateStack(cx - 8.0, cz + 7.8, -0.2, 1, 2, 2);
  crateStack(cx + 9.7, cz - 4.2, 0.2, 1, 2, 2, 1.1);
  // entry steps at the south gate between hub and staging
  for (let i = 0; i < 4; i++) {
    upQuad(B('hazard'), -10.2, 12.5 + i * 0.75, -1.8, 12.82 + i * 0.75, 0.026);
  }
  for (const sx of [-1, 1]) {
    const x = -6 + sx * 4.2;
    for (let i = 0; i < 3; i++) obox(B('trim_3'), x, 0.25 + i * 0.35, 13.4 + i * 0.75, 0.16, 0.14, 0.16);
  }
}

function weaponRack(x, z, rot) {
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
    obox(B('trim_4'), px, 2.25, pz, 0.2, 0.35, 0.18, rot);
  }
}

function officeChair(x, z, rot) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const P = (lx, lz) => [x + lx * c - lz * s, z + lx * s + lz * c];
  obox(B('metal_dark'), x, 0, z, 0.95, 0.14, 0.95, rot);
  const [bx, bz] = P(0, -0.02); obox(B('metal_dark'), bx, 0.14, bz, 0.22, 0.55, 0.22, rot);
  obox(B('mech_dark'), x, 0.66, z, 0.95, 0.18, 0.9, rot);
  const [px, pz] = P(0, 0.05); obox(B('mech_dark'), px, 0.84, pz, 0.88, 0.16, 0.82, rot);
  const [kx, kz] = P(0, 0.42); obox(B('trim_5'), kx, 0.86, kz, 0.76, 0.13, 0.16, rot);
  const [rx, rz] = P(0, -0.45);
  obox(B('mech_dark'), rx, 0.84, rz, 0.95, 0.9, 0.18, rot);
  obox(B('trim_5'), rx, 1.72, rz, 0.82, 0.16, 0.22, rot);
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

function buildArmory() {
  const [cx, cz] = ROOM_CENTERS[4];
  // weapon racks: north and south ends
  shelfUnit(cx, -16.4, 0, 11.5, 1.35, 4.6, 3, 'crate_metal');
  shelfUnit(cx, 4.4, Math.PI, 11.5, 1.35, 4.6, 3, 'crate_metal');
  // lockers along the side walls, clear of the widened doors (z = -9..0)
  for (const sz of [-12.8, 3.1]) {
    shelfUnit(14.25, sz, Math.PI / 2, 5.2, 1.25, 3.8, 3, 'crate_metal');
    shelfUnit(27.75, sz, -Math.PI / 2, 5.2, 1.25, 3.8, 3, 'crate_metal');
  }
  // secured vault crates near the south-east corner
  crateStack(25.4, 1.0, 0, 2, 2, 2, 1.1);
  crateStack(17.5, 2.2, -0.1, 1, 2, 2, 1.1);
  // steel cage around the vault crates
  const vgx = 25.4, vgz = 1.0, hw = 2.15, ch = 3.0;
  for (const [px, pz] of [[vgx - hw, vgz - hw], [vgx + hw, vgz - hw], [vgx + hw, vgz + hw], [vgx - hw, vgz + hw]]) {
    B('metal_dark').box(px - 0.1, 0, pz - 0.1, px + 0.1, ch, pz + 0.1);
    B('hazard').box(px - 0.12, ch, pz - 0.12, px + 0.12, ch + 0.14, pz + 0.12);
  }
  for (const y of [0.5, 1.2, 1.9, ch - 0.05]) {
    B('metal').box(vgx - hw, y, vgz - hw - 0.05, vgx + hw, y + 0.08, vgz - hw + 0.05);
    B('metal').box(vgx - hw, y, vgz + hw - 0.05, vgx + hw, y + 0.08, vgz + hw + 0.05);
    B('metal').box(vgx - hw - 0.05, y, vgz - hw, vgx - hw + 0.05, y + 0.08, vgz + hw);
    B('metal').box(vgx + hw - 0.05, y, vgz - hw, vgx + hw + 0.05, y + 0.08, vgz + hw);
  }
  for (let k = 1; k < 5; k++) {
    const z = vgz - hw + (2 * hw) * k / 5;
    B('metal_dark').box(vgx - hw - 0.04, 0, z - 0.035, vgx - hw + 0.04, ch, z + 0.035);
    B('metal_dark').box(vgx + hw - 0.04, 0, z - 0.035, vgx + hw + 0.04, ch, z + 0.035);
  }
  for (let k = 1; k < 4; k++) {
    const x = vgx - hw + (2 * hw) * k / 4;
    B('metal_dark').box(x - 0.04, ch - 0.04, vgz - hw, x + 0.04, ch + 0.04, vgz + hw);
  }
  const hx0 = vgx - hw - 0.35, hx1 = vgx + hw + 0.35, hz0 = vgz - hw - 0.35, hz1 = vgz + hw + 0.35;
  upQuad(B('hazard'), hx0, hz0, hx1, hz0 + 0.14, 0.029);
  upQuad(B('hazard'), hx0, hz1 - 0.14, hx1, hz1, 0.029);
  upQuad(B('hazard'), hx0, hz0 + 0.14, hx0 + 0.14, hz1 - 0.14, 0.029);
  upQuad(B('hazard'), hx1 - 0.14, hz0 + 0.14, hx1, hz1 - 0.14, 0.029);
  obox(B('metal_dark'), vgx + 0.2, 1.35, vgz - hw - 0.12, 0.32, 0.42, 0.12);
  obox(B('screen'), vgx + 0.2, 1.42, vgz - hw - 0.19, 0.22, 0.24, 0.04);
  // red security bollards on both sides of the passage
  for (const [px, pz] of [[15.4, -9.7], [15.4, 0.9]]) {
    solidCyl(B('metal_dark'), px, pz, 0.38, 0, 0.3, 14);
    solidCyl(B('trim_4'), px, pz, 0.22, 0.3, 1.55, 12);
    solidCyl(B('metal_dark'), px, pz, 0.28, 1.55, 1.72, 12);
    obox(B('trim_4'), px, 1.25, pz, 0.48, 0.16, 0.48);
  }
  // wall camera / alarm units
  for (const [px, pz] of [[15.4, -10.4], [26.6, -10.4], [15.4, 1.2], [26.6, 1.2]]) {
    obox(B('metal_dark'), px, 4.2, pz, 0.42, 0.34, 0.55);
    obox(B('trim_4'), px, 4.2, pz + 0.3, 0.24, 0.2, 0.12);
  }
  // wall monitor / charge station glow on the north rack header
  obox(B('screen'), cx, 4.75, -16.4, 3.0, 0.5, 0.12);
}

function buildCommand() {
  const [cx, cz] = ROOM_CENTERS[5];
  // console desk across the north wall
  B('metal_dark').box(-15.2, 0, -41.4, -0.2, 1.05, -40.2);
  B('metal').box(-15.2, 1.05, -41.45, -0.2, 1.16, -40.15);
  obox(B('screen'), cx, 1.16, -40.6, 3.4, 0.08, 1.0);
  for (const px of [-12.8, -9.7, -1.8]) obox(B('screen'), px, 1.18, -40.55, 0.8, 0.06, 0.5);
  // wall monitor bank
  for (let i = 0; i < 5; i++) {
    const px = -13.2 + i * 2.7;
    obox(B('metal_dark'), px, 2.1, -41.72, 2.15, 1.55, 0.16);
    obox(B('screen'), px, 2.22, -41.6, 1.8, 1.28, 0.06);
  }
  // observation windows on the south wall flanks
  for (const [x0, x1] of [[-15.6, -9.3], [-2.7, 0.9]]) {
    wallMount('metal_dark', false, -24, -1, T / 2 + 0.01, 0.16, x0, x1, 1.95, 4.55);
    wallMount('glass', false, -24, -1, T / 2 + 0.17, 0.06, x0 + 0.16, x1 - 0.16, 2.12, 4.38);
    for (const t of [1 / 3, 2 / 3]) {
      const mx = x0 + (x1 - x0) * t;
      wallMount('metal_dark', false, -24, -1, T / 2 + 0.22, 0.08, mx - 0.08, mx + 0.08, 2.05, 4.45);
    }
    wallMount('metal_dark', false, -24, -1, T / 2 + 0.22, 0.08, x0 + 0.16, x1 - 0.16, 3.18, 3.32);
    wallMount('screen', false, -24, -1, T / 2 + 0.12, 0.06, x0 + 0.2, x1 - 0.2, 1.2, 1.42);
  }
  // operator chairs at the console and hologram table
  for (const px of [-11.0, -5.2]) officeChair(px, -39.15, faceRot(px, -39.15, px, -41));
  // server racks
  for (const px of [-15.7, 0.7]) {
    shelfUnit(px, -31, Math.PI / 2, 4.6, 1.2, 3.4, 2, 'crate_metal');
  }
  // hologram table west of the sign
  const hx = cx - 6.4, hz = cz + 2.6;
  solidCyl(B('metal_dark'), hx, hz, 1.55, 0, 0.85, 24);
  solidCyl(B('metal'), hx, hz, 1.8, 0.85, 1.02, 24);
  discUp(B('screen'), hx, hz, 1.35, 1.045, 32);
  solidCyl(B('trim_5'), hx, hz, 0.25, 1.04, 1.25, 12);
  ringUp(B('trim_5'), hx, hz, 1.9, 2.02, 0.04, 32);
  officeChair(hx + 2.55, hz + 0.4, faceRot(hx + 2.55, hz + 0.4, hx, hz));
  officeChair(hx + 1.1, hz + 2.65, faceRot(hx + 1.1, hz + 2.65, hx, hz));
  crateStack(0.2, 4.2, -0.2, 1, 2, 2, 1.0);
}

function buildRepair() {
  const [cx, cz] = ROOM_CENTERS[6];
  // gantry over a mech in the north-east quadrant
  const gx = cx + 4.8, gz = cz - 4.0;
  gantry(gx, gz, 8.6, 8.6, 5.6, 'hazard');
  mech(gx, gz, Math.PI * 0.85, 0.93, {
    key: 'hammermill', main: 'mech_steel', dark: 'mech_dark', accent: 'trim_6', bulk: 1.05, cannon: true, damaged: true,
  });
  placeNameplate('hammermill', gx + 0.2, gz + 3.9, 2.3);
  // parts crates along the south / east edge
  crateStack(cx + 7.6, cz + 6.8, 0.35, 2, 2, 2, 1.2);
  crateStack(cx - 2.2, cz + 10.2, -0.1, 1, 2, 2, 1.1);
  shelfUnit(cx - 8.2, cz + 6.6, 0.15, 4.6, 1.3, 3.6, 2, 'crate_metal');
  // repair trench plate with hazard edge south-west of the mech
  upQuad(B('hazard_dark'), cx + 1.2, cz + 3.4, cx + 8.4, cz + 5.2, 0.028);
  upQuad(B('hazard'), cx + 1.2, cz + 3.4, cx + 8.4, cz + 3.62, 0.03);
  upQuad(B('hazard'), cx + 1.2, cz + 4.98, cx + 8.4, cz + 5.2, 0.03);
  // welding sparks near the mech
  obox(B('spark'), gx + 1.6, 1.6, gz + 1.3, 0.3, 0.3, 0.3);
  obox(B('spark'), gx + 1.9, 1.2, gz + 1.1, 0.2, 0.2, 0.2);
  // tool cart, moved clear of the west door lane and the gantry posts
  const cartx = 26.8, cartz = 18.3;
  obox(B('metal_dark'), cartx, 0, cartz, 1.5, 1.05, 0.9);
  obox(B('trim_6'), cartx, 1.05, cartz, 1.55, 0.1, 0.95);
  obox(B('screen'), cartx - 0.25, 1.15, cartz, 0.55, 0.06, 0.45);
  // solvent drum cluster
  const d0x = cx - 5.4, d0z = cz - 5.4;
  for (const [ox, oz] of [[0, 0], [1.2, 0.2], [0.35, 1.3]]) {
    solidCyl(B('metal_dark'), d0x + ox, d0z + oz, 0.48, 0, 1.35, 16);
    solidCyl(B('trim_6'), d0x + ox, d0z + oz, 0.5, 0.55, 0.68, 16);
    solidCyl(B('metal'), d0x + ox, d0z + oz, 0.42, 1.35, 1.42, 16);
  }
  // welding gas cylinders near the west edge
  for (const [gx2, gz2] of [[cx - 8.8, cz - 6.9], [cx - 9.3, cz - 5.9]]) {
    solidCyl(B('metal_dark'), gx2, gz2, 0.28, 0, 1.5, 14);
    solidCyl(B('trim_6'), gx2, gz2, 0.3, 1.1, 1.22, 14);
  }
}

function buildMaintenance() {
  const [cx, cz] = ROOM_CENTERS[7];
  const proto = [
    { key: 'chimera', a: 1.95, s: 1.0, opts: { main: 'mech_dark', dark: 'mech_frame', accent: 'trim_7', bulk: 1.05, cannon: true, head: false, sensorPod: true } },
    { key: 'colossus', a: 3.15, s: 0.94, opts: { main: 'mech_frame', dark: 'mech_dark', accent: 'trim_6', bulk: 1.15, shield: true, crown: true } },
    { key: 'phantom', a: 4.35, s: 0.9, opts: { main: 'mech_dark', dark: 'mech_dark', accent: 'trim_7', bulk: 0.86, lance: true, arms: false, sensorPod: true } },
  ];
  for (const p of proto) {
    const r = 8.4;
    const px = cx + Math.cos(p.a) * r, pz = cz + Math.sin(p.a) * r;
    solidCyl(B('metal_dark'), px, pz, 1.7, 0, 0.28, 24);
    solidCyl(B('trim_7'), px, pz, 1.55, 0.28, 0.36, 24);
    mech(px, pz, faceRot(px, pz, cx, cz), p.s, { ...p.opts, key: p.key, baseY: 0.36 });
    const nr = p.key === 'colossus' ? 5.55 : 11.05;
    const pw = p.key === 'colossus' ? 1.9 : 2.1;
    placeNameplate(p.key, cx + Math.cos(p.a) * nr, cz + Math.sin(p.a) * nr, pw);
  }
  // work platform around the colossus frame
  const col = proto[1];
  const spx = cx + Math.cos(col.a) * 8.4, spz = cz + Math.sin(col.a) * 8.4;
  const c2 = Math.cos(col.a), s2 = Math.sin(col.a), tx = -s2, tz = c2;
  const rotS = col.a - Math.PI / 2;
  for (const dOut of [2.0, 3.2]) for (const dTan of [-1.4, 1.4]) {
    const wx = spx + c2 * dOut + tx * dTan, wz = spz + s2 * dOut + tz * dTan;
    obox(B('metal_dark'), wx, 0, wz, 0.14, 4.2, 0.14, rotS);
    obox(B('hazard'), wx, 0.25, wz, 0.2, 0.35, 0.2, rotS);
  }
  for (const y of [1.9, 3.9]) {
    obox(B('metal'), spx + c2 * 2.6, y, spz + s2 * 2.6, 2.95, 0.1, 0.12, rotS);
    for (const dTan of [-1.4, 1.4]) {
      obox(B('metal'), spx + c2 * 2.6 + tx * dTan, y, spz + s2 * 2.6 + tz * dTan, 0.12, 0.1, 1.3, rotS);
    }
  }
  obox(B('crate_metal'), spx + c2 * 2.6, 4.02, spz + s2 * 2.6, 2.8, 0.12, 1.0, rotS);
  // tool carts, parts, scattered crates
  obox(B('metal_dark'), cx + 5.4, 0, cz + 7.4, 1.7, 1.1, 0.95, 0.4);
  obox(B('trim_7'), cx + 5.4, 1.1, cz + 7.4, 1.75, 0.1, 1.0, 0.4);
  crateStack(cx - 2.4, cz + 10.2, 0.2, 1, 2, 2, 1.0);
  crateStack(cx + 9.0, cz + 6.5, -0.4, 1, 2, 2, 1.05);
  crateStack(cx + 5.4, cz - 4.4, 0.2, 1, 2, 1, 1.05);
  for (const [ox, oz] of [[6.9, -2.8], [7.7, -3.5]]) {
    solidCyl(B('metal_dark'), cx + ox, cz + oz, 0.42, 0, 1.25, 14);
    solidCyl(B('trim_7'), cx + ox, cz + oz, 0.44, 0.5, 0.62, 14);
  }
  // diagnostic mast
  const dx = cx - 8.2, dz = cz - 4.0;
  solidCyl(B('metal_dark'), dx, dz, 0.5, 0, 0.4, 14);
  solidCyl(B('metal'), dx, dz, 0.22, 0.4, 3.4, 10);
  obox(B('screen'), dx, 3.1, dz + 0.3, 1.25, 0.75, 0.12);
  obox(B('trim_7'), dx, 3.9, dz, 0.45, 0.16, 0.45);
}

function buildWarehouse() {
  const [cx, cz] = ROOM_CENTERS[8];
  // tall racks along east wall and both ends, clear of the west door (z=-4.5)
  shelfUnit(50.9, cz, Math.PI / 2, 22.0, 1.75, 4.8, 4, 'crate');
  shelfUnit(cx, -19.5, 0, 10.5, 1.6, 4.8, 4, 'crate');
  shelfUnit(cx, 4.5, Math.PI, 10.5, 1.6, 4.8, 4, 'crate');
  // caged crate lot near the north-west side
  const cgx = 39.95, cgz = -13.8, chw = 1.95, cch = 4.1;
  crateStack(cgx, cgz, 0.05, 2, 2, 3, 1.5);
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
  for (let k = 1; k < 5; k++) {
    const z = cgz - chw + (2 * chw) * k / 5;
    B('metal_dark').box(cgx - chw - 0.04, 0, z - 0.035, cgx - chw + 0.04, cch, z + 0.035);
    B('metal_dark').box(cgx + chw - 0.04, 0, z - 0.035, cgx + chw + 0.04, cch, z + 0.035);
  }
  for (let k = 1; k < 4; k++) {
    const x = cgx - chw + (2 * chw) * k / 4;
    B('metal_dark').box(x - 0.04, cch - 0.04, cgz - chw, x + 0.04, cch + 0.04, cgz + chw);
  }
  // crate lots along west wall, away from the doorway
  crateStack(40.5, 2.2, -0.08, 2, 2, 2, 1.4);
  crateStack(42.5, 2.2, 0.2, 1, 2, 2, 1.15);
  crateStack(43.9, -16.9, -0.2, 1, 2, 2, 1.25);
  // stripped hull on a cradle in the north-east quarter
  solidCyl(B('metal_dark'), 47.6, -14.0, 2.0, 0, 0.28, 20);
  mech(47.6, -14.0, Math.PI * 0.15, 0.8, {
    key: 'stripped', main: 'mech_frame', dark: 'mech_dark', accent: 'trim_8', arms: false, head: false, baseY: 0.28,
  });
  placeNameplate('stripped', 47.6, -10.6, 2.1);
  // cargo loader parked near the middle
  warehouseLoader(46.0, 0.8, 0.15);
  // pallet skid near the middle
  obox(B('metal_dark'), 42.2, 0, -9.8, 2.3, 0.55, 1.25, 0.12);
  obox(B('hazard'), 42.2, 0.55, -9.8, 2.34, 0.14, 1.29, 0.12);
  obox(B('crate_metal'), 42.2, 0.69, -9.8, 1.5, 0.85, 0.95, 0.12);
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
const GLOW = { screen: MATS.screen.emissive, lamp: MATS.lamp.emissive, spark: MATS.spark.emissive };
for (const n of Object.keys(ZONES)) GLOW[`trim_${n}`] = MATS[`trim_${n}`].emissive;
for (const [key, e] of Object.entries(GLOW)) emisItems.push({ key: `glow_${key}`, kind: 'color', rgb: emissiveSwatch(e) });
const EMIS_ATLAS = await buildEmissiveAtlas(emisItems, ATLAS_FILES.emissive);

buildBase();
buildWalls();
addFloorSeams();
addCeilings();
buildExterior();
buildPit();
buildGallery();
buildStaging();
buildArmory();
buildCommand();
buildRepair();
buildMaintenance();
buildWarehouse();
for (const [numStr] of Object.entries(ZONES)) {
  const num = Number(numStr);
  const [cx, cz] = SIGN_CENTERS[num];
  floorSign(num, cx, cz, signs);
}
// every emissive material (zone trim, glow lamps, signs, nameplates) gets its atlas cell
for (const [key, c] of Object.entries(EMIS_ATLAS.cells)) {
  const name = key.startsWith('glow_') ? key.slice(5) : key;
  if (!MATS[name]) throw new Error(`emissive atlas cell ${key} has no material`);
  MATS[name].atlasRect = c;
}

// --------------------------------------------- pass 4: merge to 3 draw calls ---
// 61 source materials collapse into three vertex-coloured groups:
//   world    - floors, walls, crates, hazard, mech armour (surface atlas)
//   emissive - room signs, mech nameplates, zone trim and glow lamps (emissive atlas)
//   solids   - plain painted parts (no texture)
const WORLD_MEMBERS = [
  ...Object.keys(ZONES).map((n) => `floor_${n}`), 'corridor_floor', 'wall', 'wall_dark',
  'crate', 'crate_dark', 'crate_metal', 'hazard',
  'mech_light', 'mech_steel', 'mech_frame', 'mech_dark', 'mech_red', 'mech_blue', 'mech_hazard',
];
const SOLID_MEMBERS = ['ground', 'concrete', 'metal', 'metal_dark', 'hazard_dark', 'rock', 'panel', 'pipe', 'glass'];
const EMISSIVE_MEMBERS = [
  ...Object.keys(ZONES).map((n) => `trim_${n}`), 'screen', 'lamp', 'spark',
  ...Object.keys(signs).map((n) => `sign_${n}`), ...Object.keys(PLATE_TEX).map((k) => `name_${k}`),
];
{
  const assigned = new Set([...WORLD_MEMBERS, ...SOLID_MEMBERS, ...EMISSIVE_MEMBERS]);
  const missing = [...bags.keys()].filter((k) => bags.get(k).vertices && !assigned.has(k));
  if (missing.length) throw new Error(`materials not in a merge group: ${missing.join(', ')}`);
  const empty = [...assigned].filter((k) => !bags.get(k) || !bags.get(k).vertices);
  if (empty.length) throw new Error(`merge group members with no geometry: ${empty.join(', ')}`);
}
const MATS_COUNT = Object.keys(MATS).length;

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
  const T = new Float32Array(verts * 3), B = new Float32Array(verts * 3);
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
      T[k * 3] += tx; T[k * 3 + 1] += ty; T[k * 3 + 2] += tz;
      B[k * 3] += bx; B[k * 3 + 1] += by; B[k * 3 + 2] += bz;
    }
  }
  const out = new Float32Array(verts * 4);
  for (let i = 0; i < verts; i++) {
    const nx = m.nrm[i * 3], ny = m.nrm[i * 3 + 1], nz = m.nrm[i * 3 + 2];
    let tx = T[i * 3], ty = T[i * 3 + 1], tz = T[i * 3 + 2];
    const d = nx * tx + ny * ty + nz * tz;
    tx -= nx * d; ty -= ny * d; tz -= nz * d;
    let l = Math.hypot(tx, ty, tz);
    if (l < 1e-8) { // no UV gradient (degenerate corner): pick any axis along the surface
      const ax = Math.abs(nx) < 0.9 ? 1 : 0;
      tx = ax ? 1 - nx * nx : -ny * nx; ty = ax ? -nx * ny : 1 - ny * ny; tz = ax ? -nx * nz : -ny * nz;
      l = Math.hypot(tx, ty, tz) || 1;
    }
    tx /= l; ty /= l; tz /= l;
    const cx = ny * tz - nz * ty, cy = nz * tx - nx * tz, cz = nx * ty - ny * tx;
    const w = (cx * B[i * 3] + cy * B[i * 3 + 1] + cz * B[i * 3 + 2]) < 0 ? -1 : 1;
    out[i * 4] = tx; out[i * 4 + 1] = ty; out[i * 4 + 2] = tz; out[i * 4 + 3] = w;
  }
  return out;
}

// ---------------------------------------------------- gameplay export (pass 4) ---
function writeGameplay() {
  const DOOR_HEADER_Y = 5.4; // underside of every door header
  const PORTAL_LINKS = [
    { id: 'door-1', from: 2, to: 1, kind: 'door', access: 'open' },
    { id: 'door-2', from: 1, to: 3, kind: 'gate', access: 'locked' },
    { id: 'door-3', from: 1, to: 4, kind: 'door', access: 'unlocked' },
    { id: 'door-4', from: 5, to: 1, kind: 'door', access: 'open' },
    { id: 'door-5', from: 3, to: 6, kind: 'door', access: 'open' },
    { id: 'hall-1', from: 4, to: 8, kind: 'hall', access: 'open' },
    { id: 'hall-2', from: 7, to: 3, kind: 'hall', access: 'open' },
  ];
  const shapeById = new Map(OBJS.filter((o) => o.kind === 'shape').map((o) => [o.id, o]));

  const roomsOut = [];
  const walkable = [];
  for (const [rid, r] of ROOMS) {
    const num = ROOM_NUM.get(rid);
    const entry = { num, mapId: rid, area: ZONES[num].name, shape: r.shape === 'polygon' ? 'circle' : 'rect', center: [r2(r.cx), r2(r.cz)], ceilingY: H };
    if (r.shape === 'polygon') {
      const rad = (r.w / 2) * CELL - T / 2;
      entry.radius = r2(rad);
      walkable.push({ id: `room-${num}`, kind: 'circle', center: [r2(r.cx), r2(r.cz)], radius: r2(rad), floorY: 0 });
    } else {
      entry.bounds = { min: [r2(r.wx0 + T / 2), r2(r.wz0 + T / 2)], max: [r2(r.wx1 - T / 2), r2(r.wz1 - T / 2)] };
      walkable.push({ id: `room-${num}`, kind: 'rect', min: entry.bounds.min, max: entry.bounds.max, floorY: 0 });
    }
    roomsOut.push(entry);
  }
  roomsOut.sort((a, b) => a.num - b.num);

  const mechs = COL.mechs;
  const mechMaxHeight = Math.max(...mechs.map((m) => m.height));
  const mechMaxWidth = Math.max(...mechs.map((m) => 2 * m.radius));

  const portals = [];
  const nodes = [];
  const edges = [];
  for (const [n] of Object.entries(ZONES)) {
    nodes.push({ id: `room-${n}`, kind: 'room', room: Number(n), pos: [r2(ROOM_CENTERS[n][0]), r2(ROOM_CENTERS[n][1])] });
  }
  for (const link of PORTAL_LINKS) {
    const o = shapeById.get(link.id);
    if (!o) throw new Error(`portal shape ${link.id} not in map`);
    const x0 = X(o.x), x1 = X(o.x + o.w), z0 = Z(o.y), z1 = Z(o.y + o.h);
    const center = [r2((x0 + x1) / 2), r2((z0 + z1) / 2)];
    const clearWidth = r2(Math.min(x1 - x0, z1 - z0));
    const mechPass = clearWidth >= mechMaxWidth && DOOR_HEADER_Y >= mechMaxHeight;
    const p = {
      id: link.id, kind: link.kind, access: link.access, fromRoom: link.from, toRoom: link.to,
      center, clearWidth, headerY: DOOR_HEADER_Y, mechPass,
      corridor: { min: [r2(x0), r2(z0)], max: [r2(x1), r2(z1)] },
    };
    portals.push(p);
    walkable.push({ id: `corridor-${link.id}`, kind: 'rect', min: p.corridor.min, max: p.corridor.max, floorY: -0.006 });
    const nodeId = `portal-${link.id}`;
    nodes.push({ id: nodeId, kind: 'portal', portal: link.id, pos: center });
    for (const room of [link.from, link.to]) {
      const rc = ROOM_CENTERS[room];
      edges.push({ a: nodeId, b: `room-${room}`, length: r2(Math.hypot(center[0] - rc[0], center[1] - rc[1])), clearWidth, headerY: DOOR_HEADER_Y, mechPass });
    }
  }

  // walkable graph must reach all 8 rooms from THE PIT
  const adj = new Map();
  for (const e of edges) {
    if (!adj.has(e.a)) adj.set(e.a, []); adj.get(e.a).push(e.b);
    if (!adj.has(e.b)) adj.set(e.b, []); adj.get(e.b).push(e.a);
  }
  const seen = new Set(['room-1']);
  const queue = ['room-1'];
  while (queue.length) for (const nb of adj.get(queue.shift()) || []) if (!seen.has(nb)) { seen.add(nb); queue.push(nb); }
  const roomsReached = [...seen].filter((id) => id.startsWith('room-')).length;
  if (roomsReached !== 8) throw new Error(`walkable graph reaches ${roomsReached} of 8 rooms`);

  const doorClearance = {
    clearWidth: Math.min(...portals.map((p) => p.clearWidth)),
    headerY: DOOR_HEADER_Y,
    mechMaxHeight: r2(mechMaxHeight), mechMaxWidth: r2(mechMaxWidth),
    heightMargin: r2(DOOR_HEADER_Y - mechMaxHeight), widthMargin: r2(Math.min(...portals.map((p) => p.clearWidth)) - mechMaxWidth),
    mechsPassAllDoors: portals.every((p) => p.mechPass),
    note: 'Mech width is the full turning circle (2 x max radius); the pass test is conservative.',
  };
  const data = {
    level: 'ironhold-mecha-depot-hubspoke',
    layout: 'map 52 hub-and-spoke (superseded; not canon - kept for reference)',
    generatedBy: 'build-hubspoke-3d.mjs',
    units: 'metres',
    axes: 'right-handed, +Y up, floor at y = 0',
    rooms: roomsOut,
    portals,
    doorClearance,
    graph: { nodes, edges, roomsReached, connected: roomsReached === 8 },
    walkable,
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
  fs.writeFileSync(GAMEPLAY_FILE, JSON.stringify(data, null, 1) + '\n');
  return { rooms: roomsOut.length, portals: portals.length, collision: data.collision.counts, doorClearance };
}

const merged = [
  mergeGroup('world', WORLD_MEMBERS, {
    name: 'hubspoke_world', base: [1, 1, 1, 1], metallic: 0.3, roughness: 1.0, doubleSided: true, vertexColor: true, tangent: true,
    texture: ATLAS_FILES.base, normalTexture: ATLAS_FILES.normal, normalScale: 0.8, roughnessTexture: ATLAS_FILES.rough,
  }),
  mergeGroup('emissive', EMISSIVE_MEMBERS, {
    name: 'hubspoke_emissive', base: [1, 1, 1, 1], metallic: 0, roughness: 1.0, emissive: [1, 1, 1],
    emissiveTexture: ATLAS_FILES.emissive, doubleSided: true, vertexColor: true,
  }),
  mergeGroup('solids', SOLID_MEMBERS, {
    name: 'hubspoke_solids', base: [1, 1, 1, 1], metallic: 0.3, roughness: 0.75, vertexColor: true,
  }),
];
const info = await writeSceneGlb(GLB_FILE, merged, { generator: 'build-hubspoke-3d.mjs', name: 'ironhold-mecha-depot-hubspoke' });
const play = writeGameplay();
console.log(JSON.stringify({
  glb: GLB_FILE, ...info, boundsMetres: { x: [-52.5, 52.5], z: [-42, 42] },
  merged: { sourceMaterials: MATS_COUNT, materials: merged.length },
  gameplay: { file: GAMEPLAY_FILE, rooms: play.rooms, portals: play.portals.length, colliders: play.collision.counts, doorClearance: play.doorClearance },
}, null, 1));
