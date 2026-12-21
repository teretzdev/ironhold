#!/usr/bin/env node
// Draw the labeled top-down picture of map 52 (Hub & Spoke) from the map JSON.
// Output: worldsmith/mecha-depot/images/52_..._labeled.png
// The map is superseded. The ring floorplan in layout/ is the layout of record.
import fs from 'node:fs';
import sharp from 'sharp';

const MAP_FILE = 'worldsmith/mecha-depot/maps/52_procgenMap_ironhold-mecha-depot-floorplan-eight-areas-hub-spoke.map.json';
const OUT_FILE = 'worldsmith/mecha-depot/images/52_procgenMap_ironhold-mecha-depot-floorplan-eight-areas-hub-spoke-labeled.png';

const ZONES = {
  1: { lines: ['THE PIT'], sub: 'Central arena & hub', color: '#ff9f1c' },
  2: { lines: ['GALLERY &', 'SHOWROOM'], sub: 'Visitor showroom', color: '#38bdf8' },
  3: { lines: ['STAGING &', 'PRACTICE YARD'], sub: 'Entry & drills', color: '#34d399' },
  4: { lines: ['ARMORY &', 'LOADOUT', 'VAULTS'], sub: 'Guarded vault', color: '#fb7185' },
  5: { lines: ['COMMAND', 'OFFICE'], sub: 'Depot control', color: '#c084fc' },
  6: { lines: ['REPAIR', 'BAYS'], sub: 'Cranes & rebuilds', color: '#fde047' },
  7: { lines: ['MAINTENANCE', 'BAYS'], sub: 'Prototype frames', color: '#2dd4bf' },
  8: { lines: ['WAREHOUSES', '& STORAGE', 'YARDS'], sub: 'Deep storage', color: '#cbd5e1' },
};
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const map = JSON.parse(fs.readFileSync(MAP_FILE, 'utf8'));
const OBJS = map.objects || [];
const CELLS = map.meta?.gridSize ?? 40;

const rooms = [];
const connectors = [];
const roomNum = new Map();
for (const o of OBJS) {
  if (o.kind === 'text' && String(o.id).startsWith('room-label-')) {
    if (o.meta?.roomId != null) roomNum.set(`room-${o.meta.roomId}`, Number(o.text));
  }
}
for (const o of OBJS) {
  if (o.kind !== 'shape') continue;
  if (/^room-[0-9]+$/.test(o.id)) rooms.push({ ...o, num: roomNum.get(o.id) });
  else connectors.push(o);
}

// ---------------------------------------------------------------- layout ---
const W = 1400, H = 750;
const MAPX = 24, MAPY = 92, MAPW = 932, MAPH = 598;
const minX = 1.5, minY = 1.5, maxX = 37.5, maxY = 30.5; // cell units, padded
const s = Math.min(MAPW / (maxX - minX), MAPH / (maxY - minY));
const ox = MAPX + (MAPW - (maxX - minX) * s) / 2;
const oy = MAPY + (MAPH - (maxY - minY) * s) / 2;
const PX = (x) => ox + (x - minX) * s;
const PY = (y) => oy + (y - minY) * s;

const parts = [];
const labelParts = [];
const add = (str) => parts.push(str);
const addLabel = (str) => labelParts.push(str);

add(`<rect width="${W}" height="${H}" fill="#0b1118"/>`);
// header
add(`<rect x="24" y="20" width="5" height="44" fill="#ff9f1c"/>`);
add(`<text x="40" y="30" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="#ff9f1c" letter-spacing="1.5">IRONHOLD MECHA DEPOT</text>`);
add(`<text x="40" y="60" font-family="Segoe UI, Arial, sans-serif" font-size="27" font-weight="700" fill="#eef6fa" letter-spacing="1">HUB &amp; SPOKE FLOORPLAN  -  PROPOSED AREA MAPPING</text>`);
add(`<text x="1376" y="30" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#7fb6ca" letter-spacing="1.5">ITEM 52  /  ${rooms.length} ROOMS  /  ${CELLS}-GRID</text>`);
add(`<text x="1376" y="48" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="10" fill="#5b8ea3" letter-spacing="1.2">WORLDSMITH ID 6b286fb74979fc0c8da9d1e1</text>`);

// map frame
add(`<rect x="${MAPX}" y="${MAPY}" width="${MAPW}" height="${MAPH}" rx="10" fill="#0a1218"/>`);
add(`<text x="${MAPX + 12}" y="${MAPY - 6}" font-family="Segoe UI, Arial, sans-serif" font-size="10" fill="#7fb6ca" letter-spacing="1.6">ROOM LAYOUT  /  ROOM NUMBERS AS SHOWN</text>`);
// cell grid
for (let gx = Math.ceil(minX); gx <= Math.floor(maxX); gx++) {
  const x = PX(gx);
  add(`<line x1="${x.toFixed(1)}" y1="${MAPY + 4}" x2="${x.toFixed(1)}" y2="${MAPY + MAPH - 4}" stroke="#12202b" stroke-width="${gx % 5 === 0 ? 1 : 0.5}"/>`);
}
for (let gy = Math.ceil(minY); gy <= Math.floor(maxY); gy++) {
  const y = PY(gy);
  add(`<line x1="${MAPX + 4}" y1="${y.toFixed(1)}" x2="${MAPX + MAPW - 4}" y2="${y.toFixed(1)}" stroke="#12202b" stroke-width="${gy % 5 === 0 ? 1 : 0.5}"/>`);
}
add(`<rect x="${MAPX}" y="${MAPY}" width="${MAPW}" height="${MAPH}" rx="10" fill="none" stroke="#233746" stroke-width="1.5"/>`);

// rooms first (connectors draw on top)
for (const r of rooms) {
  const z = ZONES[r.num];
  if (!z) continue;
  const cx = PX(r.x + r.w / 2), cy = PY(r.y + r.h / 2);
  if (r.shapeType === 'polygon') {
    const rad = (r.w / 2) * s;
    add(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${rad.toFixed(1)}" fill="${z.color}" fill-opacity="0.92" stroke="#eef6fa" stroke-opacity="0.55" stroke-width="2"/>`);
  } else {
    const x = PX(r.x), y = PY(r.y), w = r.w * s, h = r.h * s;
    add(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${z.color}" fill-opacity="0.92" stroke="#eef6fa" stroke-opacity="0.55" stroke-width="2"/>`);
  }
  // label block
  const isHub = r.num === 1;
  const big = r.shapeType === 'polygon' || isHub || r.w >= 9;
  const titleSize = isHub ? 30 : big ? 16 : 13;
  const subSize = isHub ? 13 : big ? 10.5 : 9;
  const lh = titleSize + 5;
  const nLines = z.lines.length;
  const blockH = 30 + 8 + nLines * lh + 2 + subSize;
  let y = cy - blockH / 2;
  addLabel(`<circle cx="${cx.toFixed(1)}" cy="${(y + 14).toFixed(1)}" r="${isHub ? 16 : 12}" fill="#0a1218" fill-opacity="0.55"/>`);
  addLabel(`<text x="${cx.toFixed(1)}" y="${(y + (isHub ? 20 : 18)).toFixed(1)}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="${isHub ? 18 : 13}" font-weight="700" fill="#eef6fa">${r.num}</text>`);
  y += 38;
  for (const ln of z.lines) {
    y += lh;
    addLabel(`<text x="${cx.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="${titleSize}" font-weight="700" fill="#ffffff">${esc(ln)}</text>`);
  }
  y += subSize + 4;
  addLabel(`<text x="${cx.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="${subSize}" fill="#ffffff" fill-opacity="0.8">${esc(z.sub)}</text>`);
}

// connectors: doors, halls, stairs
for (const c of connectors) {
  const x = PX(c.x), y = PY(c.y), w = c.w * s, h = c.h * s;
  const isStairs = c.id === 'dungeon-entrance-stairs';
  const isDoor = String(c.id).startsWith('door-');
  add(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${isDoor ? '#1b2b39' : '#20313f'}" stroke="#7fb6ca" stroke-opacity="0.75" stroke-width="1.5"/>`);
  if (isStairs) {
    for (let i = 1; i < 4; i++) {
      const sy = y + (h * i) / 4;
      add(`<line x1="${(x + 3).toFixed(1)}" y1="${sy.toFixed(1)}" x2="${(x + w - 3).toFixed(1)}" y2="${sy.toFixed(1)}" stroke="#7fb6ca" stroke-width="1"/>`);
    }
    add(`<line x1="${(x + w / 2).toFixed(1)}" y1="${(y + 4).toFixed(1)}" x2="${(x + w / 2).toFixed(1)}" y2="${(y + h - 4).toFixed(1)}" stroke="#eef6fa" stroke-width="1.5"/>`);
    add(`<path d="M ${(x + w / 2 - 5).toFixed(1)} ${(y + h - 10).toFixed(1)} L ${(x + w / 2).toFixed(1)} ${(y + h - 4).toFixed(1)} L ${(x + w / 2 + 5).toFixed(1)} ${(y + h - 10).toFixed(1)}" fill="none" stroke="#eef6fa" stroke-width="1.5"/>`);
  }
}

// room labels draw on top of the connector blocks
parts.push(...labelParts);

// footer
const nConn = connectors.filter((c) => String(c.id).startsWith('door-') || String(c.id).startsWith('hall-')).length;
add(`<text x="${MAPX + 8}" y="${MAPY + MAPH + 18}" font-family="Segoe UI, Arial, sans-serif" font-size="10" fill="#7fb6ca" letter-spacing="1.2">GRID ${CELLS} (SQUARE)  /  ${rooms.length} ROOMS  /  4 ROUND + 4 RECTANGULAR  /  ${nConn} CONNECTORS  /  9 m CLEAR DOORS + HALLS</text>`);
add(`<text x="${MAPX + MAPW - 8}" y="${MAPY + MAPH + 18}" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="10" fill="#7fb6ca" letter-spacing="1.2">STAIRS AT CENTER-SOUTH</text>`);

// right panel
const PX0 = 980, PY0 = 78, PW = 396, PH = 612;
add(`<rect x="${PX0}" y="${PY0}" width="${PW}" height="${PH}" rx="12" fill="#0a1218" stroke="#233746" stroke-width="1.5"/>`);
add(`<text x="${PX0 + 18}" y="${PY0 + 26}" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="700" fill="#eef6fa" letter-spacing="1">PROPOSED AREA MAPPING</text>`);
add(`<text x="${PX0 + 18}" y="${PY0 + 42}" font-family="Segoe UI, Arial, sans-serif" font-size="10" fill="#7fb6ca">Room numbers match the labels on the map.</text>`);
let ry = PY0 + 54;
const rowH = 59;
for (const [n, z] of Object.entries(ZONES)) {
  add(`<rect x="${PX0 + 18}" y="${ry}" width="${PW - 36}" height="${rowH - 6}" rx="8" fill="#0e1a23"/>`);
  add(`<rect x="${PX0 + 18}" y="${ry}" width="5" height="${rowH - 6}" fill="${z.color}"/>`);
  add(`<circle cx="${PX0 + 46}" cy="${ry + (rowH - 6) / 2}" r="13" fill="${z.color}"/>`);
  add(`<text x="${PX0 + 46}" y="${ry + (rowH - 6) / 2 + 5}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="14" font-weight="700" fill="#081016">${n}</text>`);
  add(`<text x="${PX0 + 70}" y="${ry + 22}" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="#eef6fa">${esc(z.lines.join(' '))}</text>`);
  add(`<text x="${PX0 + 70}" y="${ry + 38}" font-family="Segoe UI, Arial, sans-serif" font-size="10" fill="#93b3c2">${esc(z.sub)}</text>`);
  ry += rowH;
}
// superseded box
const by = PY0 + PH - 96;
add(`<rect x="${PX0 + 18}" y="${by}" width="${PW - 36}" height="78" rx="8" fill="#1a1014" stroke="#8e3b3b" stroke-width="1.5"/>`);
add(`<text x="${PX0 + 32}" y="${by + 20}" font-family="Segoe UI, Arial, sans-serif" font-size="11" font-weight="700" fill="#fb7185" letter-spacing="1.2">SUPERSEDED - NOT CANON</text>`);
const note = [
  'The layout of record is the ring floorplan in',
  'worldsmith/mecha-depot/layout/ironhold-floorplan-topdown.png.',
  'See README.md. Kept for reference only.',
];
note.forEach((ln, i) => add(`<text x="${PX0 + 32}" y="${by + 38 + i * 13}" font-family="Segoe UI, Arial, sans-serif" font-size="9.5" fill="#c8d6de">${esc(ln)}</text>`));

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${parts.join('\n')}</svg>`;
await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(OUT_FILE);
console.log(`wrote ${OUT_FILE} (${W}x${H}) from ${MAP_FILE}`);
