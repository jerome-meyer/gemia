/**
 * Génère proprement desktop/assets/icon.png (256x256) et desktop/assets/icon.ico
 * en Node pur (zéro dépendance native) : badge sombre cinéma #0b0b0e + lettre G rouge Netflix #E50914.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assetsDir = path.resolve(__dirname, '..', 'assets');
fs.mkdirSync(assetsDir, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePngRgba(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderGemioIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const half = size / 2;
  const corner = size * 0.22;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      // Rounded square SDF
      const qx = Math.abs(x + 0.5 - half) - (half - corner - size * 0.02);
      const qy = Math.abs(y + 0.5 - half) - (half - corner - size * 0.02);
      const dist =
        Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - corner;

      if (dist > 0.75) {
        buf[idx + 3] = 0;
        continue;
      }

      const edgeAlpha = dist > -0.75 ? Math.max(0, Math.min(1, (0.75 - dist) / 1.5)) : 1;

      // Subtle cinema radial dark gradient
      const nx = (x + 0.5 - half) / half;
      const ny = (y + 0.5 - half) / half;
      const rad = Math.hypot(nx, ny);

      let r = Math.round(11 + Math.max(0, 1 - rad) * 18);
      let g = Math.round(11 + Math.max(0, 1 - rad) * 6);
      let b = Math.round(14 + Math.max(0, 1 - rad) * 8);

      // Bold cinema "G" ring + crossbar in Netflix Red (#E50914)
      const angle = Math.atan2(ny, nx); // -PI..PI, 0 = right
      const inRing = rad >= 0.34 && rad <= 0.62;
      const inOpening = angle > -0.45 && angle < 0.08;
      const inBar = nx >= 0.0 && nx <= 0.62 && ny >= -0.06 && ny <= 0.16;
      const inG = (inRing && !inOpening) || inBar;

      if (inG) {
        // Vertical sheen on red glyph
        const sheen = Math.max(0, -ny) * 26;
        r = Math.min(255, Math.round(229 + sheen));
        g = Math.min(255, Math.round(9 + sheen * 0.35));
        b = Math.min(255, Math.round(20 + sheen * 0.35));
      } else if (dist > -size * 0.025) {
        // Subtle 1px-ish rim highlight
        r = 46;
        g = 46;
        b = 58;
      }

      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = Math.round(edgeAlpha * 255);
    }
  }
  return encodePngRgba(size, buf);
}

function buildIcoFromPngs(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = ICO
  header.writeUInt16LE(entries.length, 4);

  const dirEntries = [];
  let offset = 6 + entries.length * 16;

  for (const { size, png } of entries) {
    const dir = Buffer.alloc(16);
    dir[0] = size >= 256 ? 0 : size;
    dir[1] = size >= 256 ? 0 : size;
    dir[2] = 0;
    dir[3] = 0;
    dir.writeUInt16LE(1, 4); // planes
    dir.writeUInt16LE(32, 6); // bpp
    dir.writeUInt32LE(png.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirEntries.push(dir);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.png)]);
}

const png256 = renderGemioIcon(256);
const png64 = renderGemioIcon(64);
const png32 = renderGemioIcon(32);

fs.writeFileSync(path.join(assetsDir, 'icon.png'), png256);
fs.writeFileSync(
  path.join(assetsDir, 'icon.ico'),
  buildIcoFromPngs([
    { size: 256, png: png256 },
    { size: 64, png: png64 },
    { size: 32, png: png32 },
  ]),
);
console.log('Icônes Gemio générées dans desktop/assets/icon.png et icon.ico');
