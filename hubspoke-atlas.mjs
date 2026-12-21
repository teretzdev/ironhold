import fs from 'node:fs';
import sharp from 'sharp';

/* Texture atlases for the Hub & Spoke level (pass 4).
   One atlas per map kind lets the builder merge 61 materials into 3 draw calls.

   1. Surface atlas (base, normal, rough): the six tiling textures in a 3x2 grid
      inside a power-of-two 2048x1024 image. Cell 504 px, 4 px wrapped gutter
      round each cell so mip levels do not bleed into the neighbour; pitch 512.
   2. Emissive atlas: 8 room signs (1024x512), 11 mech nameplates (512x256) and
      11 solid colour swatches (128x128) for the zone trim and glow materials.
      Size 4096x2048 (power of two). */

export const TEX = { cols: 4, rows: 2, cell: 504, pad: 4, pitch: 512, W: 2048, H: 1024 };
export const TEX_CELLS = {
  floor_deck: [0, 0], wall_panel: [1, 0], crate_wood: [2, 0],
  crate_metal: [0, 1], hazard_stripes: [1, 1], mech_armor: [2, 1],
};
export const EMIS = { W: 4096, H: 2048 };

// world tiling UV (u, v in tile units) -> surface atlas UV in [0, 1]
export function atlasUV(texKey, u, v) {
  const cell = TEX_CELLS[texKey];
  if (!cell) throw new Error(`no atlas cell for texture ${texKey}`);
  const fu = u - Math.floor(u), fv = v - Math.floor(v);
  return [
    (cell[0] * TEX.pitch + TEX.pad + fu * TEX.cell) / TEX.W,
    (cell[1] * TEX.pitch + TEX.pad + fv * TEX.cell) / TEX.H,
  ];
}

const srgbEnc = (v) => {
  const c = Math.max(0, Math.min(1, v));
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
};

async function rawRgb(file, size) {
  const img = sharp(file).removeAlpha();
  if (size) img.resize(size, size, { fit: 'fill', kernel: 'lanczos3' });
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}

// Build one surface atlas (RGB). kind = 'base' | 'normal' | 'rough'.
export async function buildTexAtlas(maps, kind, outFile) {
  const buf = Buffer.alloc(TEX.W * TEX.H * 3, 24);
  const src = {};
  for (const key of Object.keys(TEX_CELLS)) {
    const file = maps[kind][key];
    if (!file) throw new Error(`missing ${kind} map for ${key}`);
    src[key] = await rawRgb(file, TEX.cell);
    if (src[key].w !== TEX.cell || src[key].h !== TEX.cell) throw new Error(`bad ${kind} map size for ${key}`);
  }
  for (const [key, [col, row]] of Object.entries(TEX_CELLS)) {
    const s = src[key], C = TEX.cell;
    const x0 = col * TEX.pitch, y0 = row * TEX.pitch;
    for (let y = 0; y < TEX.pitch; y++) {
      const sy = ((y - TEX.pad) % C + C) % C;
      for (let x = 0; x < TEX.pitch; x++) {
        const sx = ((x - TEX.pad) % C + C) % C;
        const si = (sy * C + sx) * 3, di = ((y0 + y) * TEX.W + (x0 + x)) * 3;
        buf[di] = s.data[si]; buf[di + 1] = s.data[si + 1]; buf[di + 2] = s.data[si + 2];
      }
    }
  }
  await sharp(buf, { raw: { width: TEX.W, height: TEX.H, channels: 3 } }).png({ compressionLevel: 9 }).toFile(outFile);
  return outFile;
}

/* items:
     { key, kind: 'image', file, w, h }   placed in the sign or nameplate grid
     { key, kind: 'color', rgb: [r, g, b] } solid 128x128 swatch (sRGB bytes)
   Returns { file, W, H, cells: { key: { x, y, w, h } } } */
export async function buildEmissiveAtlas(items, outFile) {
  const buf = Buffer.alloc(EMIS.W * EMIS.H * 4, 0);
  const cells = {};
  let signI = 0, nameI = 0, swI = 0;
  for (const it of items) {
    if (it.kind === 'image') {
      const isSign = it.w === 1024 && it.h === 512;
      const col = isSign ? signI % 4 : nameI % 8;
      const row = isSign ? Math.floor(signI / 4) : Math.floor(nameI / 8);
      const x = col * it.w, y = isSign ? row * it.h : 1024 + row * it.h;
      if (isSign) signI++; else nameI++;
      if (x + it.w > EMIS.W || y + it.h > EMIS.H) throw new Error(`emissive atlas overflow at ${it.key}`);
      const { data, info } = await sharp(it.file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      if (info.width !== it.w || info.height !== it.h) throw new Error(`bad decal size for ${it.key}: ${info.width}x${info.height}`);
      for (let yy = 0; yy < it.h; yy++) {
        const si = yy * it.w * 4, di = ((y + yy) * EMIS.W + x) * 4;
        data.copy(buf, di, si, si + it.w * 4);
      }
      cells[it.key] = { x, y, w: it.w, h: it.h };
    } else if (it.kind === 'color') {
      const S = 128;
      const x = swI * S, y = 1536;
      if (swI >= 12) throw new Error('too many emissive swatches');
      swI++;
      const [r, g, b] = it.rgb;
      for (let yy = 0; yy < S; yy++) {
        let di = ((y + yy) * EMIS.W + x) * 4;
        for (let xx = 0; xx < S; xx++, di += 4) { buf[di] = r; buf[di + 1] = g; buf[di + 2] = b; buf[di + 3] = 255; }
      }
      cells[it.key] = { x, y, w: S, h: S };
    } else {
      throw new Error(`bad emissive atlas item ${it.key}`);
    }
  }
  await sharp(buf, { raw: { width: EMIS.W, height: EMIS.H, channels: 4 } }).png({ compressionLevel: 9 }).toFile(outFile);
  return { file: outFile, W: EMIS.W, H: EMIS.H, cells };
}

// linear emissive value -> sRGB byte for a swatch
export const emissiveSwatch = (linear) => [0, 1, 2].map((i) => Math.max(0, Math.min(255, Math.round(srgbEnc(linear[i]) * 255))));
