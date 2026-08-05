/* Generates the app icons as real PNGs with no external deps.
 * Draws a stylised golden "@" avatar rune on a deep-night gradient — the
 * same motif as the in-game player glyph. Run: node tools/make-icons.js */
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
function encodePng(size, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit, RGBA
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function draw(size) {
  const buf = Buffer.alloc(size * size * 4);
  const cx = size / 2, cy = size / 2;
  const set = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    const ia = a / 255, na = 1 - ia;
    buf[i] = buf[i] * na + r * ia;
    buf[i+1] = buf[i+1] * na + g * ia;
    buf[i+2] = buf[i+2] * na + b * ia;
    buf[i+3] = 255;
  };
  // background: radial night gradient
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - cx, y - cy) / (size * 0.7);
      const t = Math.min(1, d);
      const r = Math.round(35 * (1 - t) + 5 * t);
      const g = Math.round(48 * (1 - t) + 6 * t);
      const b = Math.round(94 * (1 - t) + 12 * t);
      set(x, y, r, g, b);
    }
  }
  // golden ring
  const R = size * 0.34, ringW = size * 0.055;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - cx, y - cy);
      // leave a gap on the lower-right for an "@" tail opening
      const ang = Math.atan2(y - cy, x - cx);
      const inGap = ang > 0.15 && ang < 0.95;
      if (Math.abs(d - R) < ringW && !inGap) set(x, y, 232, 193, 90);
    }
  }
  // inner dot of the @
  const r2 = size * 0.13;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (Math.abs(d - r2) < ringW * 0.8) set(x, y, 232, 193, 90);
    }
  }
  // tail stroke for the @
  for (let t = 0; t < size * 0.22; t++) {
    const x = Math.round(cx + R * 0.86 + t * 0.5);
    const y = Math.round(cy + R * 0.5 + t * 0.55);
    for (let w = -ringW/2; w < ringW/2; w++) set(x, y + w, 232, 193, 90);
  }
  return buf;
}

const outDir = path.join(__dirname, '..', 'icons');
fs.mkdirSync(outDir, { recursive: true });
for (const [name, size] of [['icon-192', 192], ['icon-512', 512], ['apple-touch-icon', 180]]) {
  const png = encodePng(size, draw(size));
  fs.writeFileSync(path.join(outDir, name + '.png'), png);
  console.log('wrote', name + '.png', size + 'x' + size, png.length + ' bytes');
}
