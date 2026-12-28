// Compose rooms-shots/<n>.png into one 4x4 contact sheet with prop counts.
import sharp from 'sharp';
import fs from 'node:fs';

const man = JSON.parse(fs.readFileSync('tiles/manifest.json', 'utf8'));
const idx = JSON.parse(fs.readFileSync('rooms/index.json', 'utf8'));
const COLS = 4, TILE = 480, LABEL = 44;
const rooms = man.rooms;
const rows = Math.ceil(rooms.length / COLS);
const W = COLS * TILE, H = rows * (TILE + LABEL);

const tiles = [];
let svg = '';
for (let i = 0; i < rooms.length; i++) {
  const r = rooms[i];
  const col = i % COLS, row = Math.floor(i / COLS);
  const ox = col * TILE, oy = row * (TILE + LABEL) + LABEL;
  const p = `rooms-shots/${r.n}.png`;
  if (!fs.existsSync(p)) { console.log('missing', p); continue; }
  tiles.push({ input: await sharp(p).resize(TILE, TILE).png().toBuffer(), left: ox, top: oy });
  const b = idx.rooms[String(r.n)];
  const all = Object.entries(b.propKinds || {}).sort((a, b2) => b2[1] - a[1] || a[0].localeCompare(b2[0]));
  const kinds = all.slice(0, 6).map(([k, v]) => `${v} ${k}${v > 1 ? 's' : ''}`).join(', ')
    + (all.length > 6 ? ` +${all.slice(6).reduce((s, e2) => s + e2[1], 0)} more in ${all.length - 6} kinds` : '');
  svg += `<text x="${ox + 10}" y="${oy - 16}" font-family="Segoe UI, Arial" font-size="20" font-weight="600" fill="#e8eef6">${r.n} ${r.name} — ${(b.props || []).length} props</text>`;
  svg += `<text x="${ox + 10}" y="${oy - 4}" font-family="Segoe UI, Arial" font-size="13" fill="#9fb0c2">${kinds}</text>`;
}

const overlay = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${svg}</svg>`);
await sharp({ create: { width: W, height: H, channels: 3, background: '#0e1116' } })
  .composite([...tiles, { input: overlay, left: 0, top: 0 }])
  .png()
  .toFile('rooms-3d-all.png');
console.log('wrote rooms-3d-all.png', W, H);
