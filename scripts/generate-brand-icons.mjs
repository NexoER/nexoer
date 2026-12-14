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

const SOCIAL_FONT_5X7 = {
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  ' ': ['000', '000', '000', '000', '000', '000', '000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
};

function renderSocialCardPng(width, height) {
  const rgba = Buffer.alloc(width * height * 4);
  const setPx = (x, y, r, g, b) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= width || iy < 0 || iy >= height) return;
    const idx = (iy * width + ix) * 4;
    rgba[idx] = r;
    rgba[idx + 1] = g;
    rgba[idx + 2] = b;
    rgba[idx + 3] = 255;
  };
  const fillRect = (x, y, w, h, r, g, b) => {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(width, Math.ceil(x + w));
    const y1 = Math.min(height, Math.ceil(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const idx = (py * width + px) * 4;
        rgba[idx] = r;
        rgba[idx + 1] = g;
        rgba[idx + 2] = b;
        rgba[idx + 3] = 255;
      }
    }
  };
  const strokeRect = (x, y, w, h, t, r, g, b) => {
    fillRect(x, y, w, t, r, g, b);
    fillRect(x, y + h - t, w, t, r, g, b);
    fillRect(x, y, t, h, r, g, b);
    fillRect(x + w - t, y, t, h, r, g, b);
  };
  const fillCircle = (cx, cy, rad, r, g, b) => {
    const x0 = Math.max(0, Math.floor(cx - rad));
    const y0 = Math.max(0, Math.floor(cy - rad));
    const x1 = Math.min(width - 1, Math.ceil(cx + rad));
    const y1 = Math.min(height - 1, Math.ceil(cy + rad));
    const r2 = rad * rad;
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const dx = px - cx;
        const dy = py - cy;
        if (dx * dx + dy * dy <= r2) setPx(px, py, r, g, b);
      }
    }
  };
  const drawText = (text, startX, startY, scale, r, g, b) => {
    let cursorX = startX;
    for (const ch of text.toUpperCase()) {
      const glyph = SOCIAL_FONT_5X7[ch] ?? SOCIAL_FONT_5X7[' '];
      const cols = glyph[0].length;
      for (let row = 0; row < glyph.length; row++) {
        for (let col = 0; col < cols; col++) {
          if (glyph[row][col] === '1') {
            fillRect(cursorX + col * scale, startY + row * scale, scale, scale, r, g, b);
          }
        }
      }
      cursorX += (cols + 1) * scale;
    }
  };

  // Fundo técnico escuro (#0F172A) + grade de pontos (#1E293B)
  fillRect(0, 0, width, height, 15, 23, 42);
  for (let gy = 24; gy < height; gy += 32) {
    for (let gx = 24; gx < width; gx += 32) {
      fillCircle(gx, gy, 1.8, 30, 41, 59);
    }
  }

  // Moldura externa sutil (#334155) e barra superior Cobalt/Teal
  strokeRect(24, 24, width - 48, height - 48, 2, 51, 65, 85);
  fillRect(24, 24, (width - 48) / 2, 5, 59, 130, 246);
  fillRect(24 + (width - 48) / 2, 24, (width - 48) / 2, 5, 20, 184, 166);

  // Marca Nexo Negativo à esquerda (supersampled 2x2)
  const logoSize = 230;
  const logoX = 96;
  const logoY = Math.round((height - logoSize) / 2) - 18;
  for (let py = 0; py < logoSize; py++) {
    for (let px = 0; px < logoSize; px++) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let hits = 0;
      for (let sy = 0; sy < 2; sy++) {
        for (let sx = 0; sx < 2; sx++) {
          const ux = ((px + (sx + 0.5) / 2) / logoSize) * 64;
          const uy = ((py + (sy + 0.5) / 2) / logoSize) * 64;
          if (isInLeftPiece(ux, uy)) {
            rAcc += 96;
            gAcc += 165;
            bAcc += 250;
            hits++;
          } else if (isInRightPiece(ux, uy)) {
            rAcc += 45;
            gAcc += 212;
            bAcc += 191;
            hits++;
          }
        }
      }
      if (hits > 0) {
        const idx = ((logoY + py) * width + (logoX + px)) * 4;
        const alpha = hits / 4;
        rgba[idx] = Math.round(rgba[idx] * (1 - alpha) + (rAcc / hits) * alpha);
        rgba[idx + 1] = Math.round(rgba[idx + 1] * (1 - alpha) + (gAcc / hits) * alpha);
        rgba[idx + 2] = Math.round(rgba[idx + 2] * (1 - alpha) + (bAcc / hits) * alpha);
      }
    }
  }

  // Título NEXOER + selo V1.0 + subtítulo
  const textX = 380;
  const titleY = Math.round(height / 2) - 120;
  drawText('NEXOER', textX, titleY, 13, 248, 250, 252);
  fillRect(textX + 478, titleY + 12, 146, 56, 23, 37, 84);
  strokeRect(textX + 478, titleY + 12, 146, 56, 2, 96, 165, 250);
  drawText('V1.0', textX + 498, titleY + 26, 4, 147, 197, 253);

  drawText('MODELAGEM CONCEITUAL EER', textX, titleY + 114, 4, 203, 213, 225);
  drawText('HEUSER - OPEN SOURCE - PWA', textX, titleY + 158, 3, 45, 212, 191);

  // Esquemático EER limpo na parte inferior direita: [Entidade] -- <Losango> -- [Entidade]
  const diagY = titleY + 245;
  const entW = 148;
  const entH = 54;
  const ent1X = textX;
  const relCx = textX + 312;
  const relCy = diagY + entH / 2;
  const ent2X = textX + 476;

  // Linhas de conexão
  fillRect(ent1X + entW, relCy - 2, relCx - 66 - (ent1X + entW), 4, 148, 163, 184);
  fillRect(relCx + 66, relCy - 2, ent2X - (relCx + 66), 4, 148, 163, 184);

  // Entidade 1 + pirulito identificador (●)
  fillRect(ent1X, diagY, entW, entH, 30, 41, 59);
  strokeRect(ent1X, diagY, entW, entH, 3, 96, 165, 250);
  fillRect(ent1X + 26, diagY - 26, 3, 26, 148, 163, 184);
  fillRect(ent1X + 26, diagY - 26, 18, 3, 148, 163, 184);
  fillCircle(ent1X + 50, diagY - 25, 7, 96, 165, 250);

  // Losango de relacionamento
  const hw = 66;
  const hh = 40;
  for (let py = -hh; py <= hh; py++) {
    for (let px = -hw; px <= hw; px++) {
      const d = Math.abs(px) / hw + Math.abs(py) / hh;
      if (d <= 1) {
        if (d >= 0.91) setPx(relCx + px, relCy + py, 45, 212, 191);
        else setPx(relCx + px, relCy + py, 19, 56, 58);
      }
    }
  }

  // Entidade 2 + pirulito comum (○)
  fillRect(ent2X, diagY, entW, entH, 30, 41, 59);
  strokeRect(ent2X, diagY, entW, entH, 3, 96, 165, 250);
  fillRect(ent2X + 26, diagY - 26, 3, 26, 148, 163, 184);
  fillRect(ent2X + 26, diagY - 26, 18, 3, 148, 163, 184);
  fillCircle(ent2X + 50, diagY - 25, 7, 148, 163, 184);
  fillCircle(ent2X + 50, diagY - 25, 4.5, 15, 23, 42);

  return encodeRgbaPng(width, height, rgba);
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

const SOCIAL_TARGETS = [
  { path: 'public/og-image.png', width: 1200, height: 630 },
  ...(includeAvatar
    ? [{ path: '_local/marca/nexoer-github-social-1280x640.png', width: 1280, height: 640 }]
    : []),
];

for (const social of SOCIAL_TARGETS) {
  const fullPath = resolve(repoRoot, social.path);
  mkdirSync(dirname(fullPath), { recursive: true });
  const png = renderSocialCardPng(social.width, social.height);
  writeFileSync(fullPath, png);
  console.log(`Gerado ${social.path} (${social.width}x${social.height}, ${png.length} bytes)`);
}
