import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

/**
 * Gera os ícones PNG oficiais da marca "Nexo Negativo" (PWA any, maskable 80% safe zone,
 * Apple Touch Icon e avatar 1024px da organização GitHub) sem dependências externas,
 * usando supersampling 4×4 e codificação PNG (RFC 2083) via node:zlib.
 */

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersects = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function insideRoundedRect(x, y, left, top, width, height, radius) {
  const right = left + width;
  const bottom = top + height;
  if (x < left || x > right || y < top || y > bottom) return false;
  if (x >= left + radius && x <= right - radius) return true;
  if (y >= top + radius && y <= bottom - radius) return true;
  const cx = x < left + radius ? left + radius : right - radius;
  const cy = y < top + radius ? top + radius : bottom - radius;
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

// Polígono exato da peça esquerda de "Nexo Negativo" (com cantos arredondados r=4 tratados abaixo)
const LEFT_POLY = [
  [8, 8],
  [20, 8],
  [30, 18],
  [30, 25],
  [22, 32],
  [30, 39],
  [30, 44],
  [20, 34],
  [20, 56],
  [8, 56],
];

function isInLeftPiece(x, y) {
  if (!pointInPolygon(x, y, LEFT_POLY)) return false;
  // Cantos externos arredondados r=4 em (8,8), (8,56) e (20,56)
  if (x < 12 && y < 12) {
    const dx = x - 12;
    const dy = y - 12;
    return dx * dx + dy * dy <= 16;
  }
  if (x < 12 && y > 52) {
    const dx = x - 12;
    const dy = y - 52;
    return dx * dx + dy * dy <= 16;
  }
  if (x > 16 && x <= 20 && y > 52) {
    const dx = x - 16;
    const dy = y - 52;
    return dx * dx + dy * dy <= 16;
  }
  return true;
}

function isInRightPiece(x, y) {
  // Rotação exata de 180° em torno de (32, 32)
  return isInLeftPiece(64 - x, 64 - y);
}

const BG_DARK = [15, 23, 42, 255]; // #0F172A
const ENTITY_LIGHT = [96, 165, 250, 255]; // #60A5FA
const REL_LIGHT = [45, 212, 191, 255]; // #2DD4BF

function renderIconPng(size, { maskable, glyphScale }) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = size >= 512 ? 2 : 4;
  const invSamples2 = 1 / (samples * samples);

  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let aAcc = 0;

      for (let sy = 0; sy < samples; sy += 1) {
        const uy = ((py + (sy + 0.5) / samples) / size) * 64;
        for (let sx = 0; sx < samples; sx += 1) {
          const ux = ((px + (sx + 0.5) / samples) / size) * 64;

          const inTile = maskable ? true : insideRoundedRect(ux, uy, 2, 2, 60, 60, 14);
          if (!inTile) continue;

          // Mapeia coordenadas da tela para o espaço 64x64 do glifo escalado em torno de (32,32)
          const gx = (ux - 32) / glyphScale + 32;
          const gy = (uy - 32) / glyphScale + 32;

          let color = BG_DARK;
          if (isInLeftPiece(gx, gy)) {
            color = ENTITY_LIGHT;
          } else if (isInRightPiece(gx, gy)) {
            color = REL_LIGHT;
          }

          rAcc += color[0];
          gAcc += color[1];
          bAcc += color[2];
          aAcc += color[3];
        }
      }

      const idx = (py * size + px) * 4;
      const alpha = Math.round(aAcc * invSamples2);
      if (alpha > 0) {
        const covered = aAcc / 255;
        rgba[idx] = Math.round(rAcc / covered);
        rgba[idx + 1] = Math.round(gAcc / covered);
        rgba[idx + 2] = Math.round(bAcc / covered);
        rgba[idx + 3] = alpha;
      }
    }
  }

  return encodeRgbaPng(size, size, rgba);
}

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const includeAvatar =
  existsSync(resolve(repoRoot, '_local')) || process.argv.includes('--with-avatar');

const TARGETS = [
  { path: 'public/icons/icon-192.png', size: 192, maskable: false, glyphScale: 0.78 },
  { path: 'public/icons/icon-512.png', size: 512, maskable: false, glyphScale: 0.78 },
  { path: 'public/icons/icon-maskable-192.png', size: 192, maskable: true, glyphScale: 0.7 },
  { path: 'public/icons/icon-maskable-512.png', size: 512, maskable: true, glyphScale: 0.7 },
  { path: 'public/apple-touch-icon.png', size: 180, maskable: true, glyphScale: 0.7 },
  ...(includeAvatar
    ? [{ path: '_local/marca/nexoer-github-avatar-1024.png', size: 1024, maskable: true, glyphScale: 0.7 }]
    : []),
];

for (const target of TARGETS) {
  const fullPath = resolve(repoRoot, target.path);
  mkdirSync(dirname(fullPath), { recursive: true });
  const png = renderIconPng(target.size, target);
  writeFileSync(fullPath, png);
  console.log(`Gerado ${target.path} (${target.size}x${target.size}, ${png.length} bytes)`);
}
