/**
 * Generates the PWA icon set into frontend/public/icons/ with zero
 * dependencies: pixels are drawn in a raw RGBA buffer and encoded as PNG by
 * hand (zlib deflate + PNG chunk framing from node:zlib / node:crypto-free CRC).
 *
 * Design: rounded-square brand-purple background with a white microphone.
 * Run with: npm run icons
 */
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), "../frontend/public/icons");

// Brand colors (keep in sync with tailwind.config.js `accent`).
const BG = [0x6d, 0x5e, 0xf2, 255];
const BG_DARK = [0x56, 0x46, 0xe8, 255];
const FG = [255, 255, 255, 255];

// ---------------------------------------------------------------------------
// Minimal PNG encoder
// ---------------------------------------------------------------------------
const CRC_TABLE = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  // raw scanlines, each prefixed with filter byte 0
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------
function drawIcon(size, { maskable = false } = {}) {
  const px = Buffer.alloc(size * size * 4);
  const c = size / 2;
  // Maskable icons need the artwork inside the ~80% safe zone.
  const scale = maskable ? 0.72 : 1;
  const cornerRadius = maskable ? 0 : size * 0.22;

  const setPixel = (x, y, [r, g, b, a]) => {
    const i = (y * size + x) * 4;
    px[i] = r;
    px[i + 1] = g;
    px[i + 2] = b;
    px[i + 3] = a;
  };

  const insideRoundedSquare = (x, y) => {
    if (maskable) return true; // full-bleed background for maskable
    const r = cornerRadius;
    const dx = Math.max(r - x, x - (size - 1 - r), 0);
    const dy = Math.max(r - y, y - (size - 1 - r), 0);
    return dx * dx + dy * dy <= r * r;
  };

  // Microphone geometry (unit space relative to center, then scaled).
  const capW = 0.16 * size * scale; // capsule half-width
  const capTop = c - 0.28 * size * scale;
  const capBottom = c + 0.02 * size * scale;
  const arcR = 0.26 * size * scale;
  const arcThickness = 0.055 * size * scale;
  const stemBottom = c + 0.3 * size * scale;
  const baseHalf = 0.14 * size * scale;

  const insideCapsule = (x, y) => {
    // Rectangle with semicircular caps
    if (Math.abs(x - c) > capW) return false;
    if (y >= capTop && y <= capBottom) return true;
    const dyTop = y - capTop;
    const dyBottom = y - capBottom;
    if (dyTop < 0) return (x - c) ** 2 + dyTop ** 2 <= capW ** 2;
    if (dyBottom > 0) return (x - c) ** 2 + dyBottom ** 2 <= capW ** 2;
    return false;
  };

  const insideArc = (x, y) => {
    // Lower half-ring around the capsule (the mic "cradle")
    if (y < c + 0.02 * size * scale - arcR * 0.15) return false;
    const d = Math.hypot(x - c, y - (c + 0.02 * size * scale));
    return d >= arcR - arcThickness && d <= arcR;
  };

  const insideStem = (x, y) => {
    const stemHalf = 0.035 * size * scale;
    const stemTop = c + 0.02 * size * scale + arcR - arcThickness / 2;
    return Math.abs(x - c) <= stemHalf && y >= stemTop && y <= stemBottom;
  };

  const insideBase = (x, y) => {
    const h = 0.035 * size * scale;
    return Math.abs(x - c) <= baseHalf && Math.abs(y - stemBottom) <= h;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!insideRoundedSquare(x, y)) continue; // transparent corner
      // Subtle vertical gradient on the background
      const t = y / size;
      const bg = [
        Math.round(BG[0] * (1 - t) + BG_DARK[0] * t),
        Math.round(BG[1] * (1 - t) + BG_DARK[1] * t),
        Math.round(BG[2] * (1 - t) + BG_DARK[2] * t),
        255,
      ];
      const fg = insideCapsule(x, y) || insideArc(x, y) || insideStem(x, y) || insideBase(x, y);
      setPixel(x, y, fg ? FG : bg);
    }
  }

  return encodePng(size, px);
}

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(join(OUT_DIR, "icon-192.png"), drawIcon(192));
writeFileSync(join(OUT_DIR, "icon-512.png"), drawIcon(512));
writeFileSync(join(OUT_DIR, "icon-512-maskable.png"), drawIcon(512, { maskable: true }));
writeFileSync(join(OUT_DIR, "apple-touch-icon.png"), drawIcon(180, { maskable: true }));
console.log(`Icons written to ${OUT_DIR}`);
