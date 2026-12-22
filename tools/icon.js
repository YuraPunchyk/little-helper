// Draws the Home Screen icons without any extra packages. Run: node tools/icon.js
const zlib = require('zlib'), fs = require('fs'), path = require('path');
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const E = (x, y, rx, ry, c) => ({ hit: (a, b) => ((a - x) / rx) ** 2 + ((b - y) / ry) ** 2 <= 1, c: hex(c) });
const smile = { hit: (a, b) => { const d = Math.hypot(a - 0.5, b - 0.61); return d < 0.098 && d > 0.07 && b > 0.635; }, c: hex('#a8483f') };
const shapes = [E(0.5, 1.12, 0.36, 0.36, '#ff7aa8'), E(0.17, 0.6, 0.1, 0.17, '#8a4b2a'), E(0.83, 0.6, 0.1, 0.17, '#8a4b2a'),
  E(0.23, 0.47, 0.055, 0.055, '#ffd84d'), E(0.77, 0.47, 0.055, 0.055, '#ffd84d'), E(0.5, 0.5, 0.31, 0.31, '#8a4b2a'), E(0.5, 0.58, 0.265, 0.225, '#fbd3b0'),
  E(0.4, 0.56, 0.035, 0.047, '#33251f'), E(0.6, 0.56, 0.035, 0.047, '#33251f'), E(0.41, 0.545, 0.012, 0.012, '#ffffff'), E(0.61, 0.545, 0.012, 0.012, '#ffffff'),
  E(0.32, 0.65, 0.042, 0.03, '#f7a99a'), E(0.68, 0.65, 0.042, 0.03, '#f7a99a'), smile];
function png(n) {
  const raw = Buffer.alloc(n * (n * 3 + 1)), S = 4;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const sum = [0, 0, 0];
    for (let i = 0; i < S * S; i++) {
      const a = (x + (i % S + 0.5) / S) / n, b = (y + (Math.floor(i / S) + 0.5) / S) / n;
      let c = b > 0.78 ? [168, 220, 124] : [143, 214, 250];
      for (const s of shapes) if (s.hit(a, b)) c = s.c;
      for (let k = 0; k < 3; k++) sum[k] += c[k];
    }
    for (let k = 0; k < 3; k++) raw[y * (n * 3 + 1) + 1 + x * 3 + k] = sum[k] / (S * S);
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4);
    len.writeUInt32BE(data.length); crc.writeUInt32BE(zlib.crc32(body)); return Buffer.concat([len, body, crc]);
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(n, 0); head.writeUInt32BE(n, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
for (const n of [180, 512]) fs.writeFileSync(path.join(__dirname, '../little-helper', `icon-${n}.png`), png(n));
