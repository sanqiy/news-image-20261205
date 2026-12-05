// news-image-20261205 entry — a one-page newspaper front page for
// Saturday 5 December 2026, pre-rendered as entry.png beside this file.
//
// This program (Node 22, standard library only) hands the picture to the
// grader: it checks the image against the gate in RULES.txt (a whole PNG,
// at most 1 MiB, at most 1024 by 1024 pixels), copies it to the output
// location, and verifies the copy byte for byte.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The picture itself is drawn in advance by render.py in the build
// workspace (not shipped in this repo). This program draws nothing, reads
// nothing but entry.png, and makes no network calls, so repeated runs
// write byte-identical output.

import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const MAX_BYTES = 1048576; // 1 MiB, the gate's cap from RULES.txt
const MAX_SIDE = 1024; // the gate's pixel cap, both sides

// PNG signature, then the IHDR chunk: length (4) + "IHDR" (4) + width (4)
// + height (4). A real PNG starts with exactly these 24 bytes.
const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

// CRC-32 (IEEE 802.3 polynomial), the checksum PNG puts after every chunk.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Walk every chunk of the file. Returns the IHDR size when the file is a
// whole PNG: correct signature, IHDR first, every chunk's CRC intact, an
// IEND chunk at the end, and nothing trailing after it. Anything else is
// not a whole PNG and returns null.
function readPngSize(bytes) {
  if (bytes.length < 24) return null;
  if (!bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  if (bytes.toString("ascii", 12, 16) !== "IHDR") return null;
  const size = { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  let pos = 8;
  let sawIend = false;
  while (pos + 12 <= bytes.length) {
    const len = bytes.readUInt32BE(pos);
    const type = bytes.toString("ascii", pos + 4, pos + 8);
    if (pos + 12 + len > bytes.length) return null; // chunk runs past EOF
    const stored = bytes.readUInt32BE(pos + 8 + len);
    if (crc32(bytes.subarray(pos + 4, pos + 8 + len)) !== stored) return null;
    pos += 12 + len;
    if (type === "IEND") {
      sawIend = true;
      break;
    }
  }
  if (!sawIend || pos !== bytes.length) return null;
  return size;
}

// The grader names the output directory (MAKEFUN_OUTPUT_DIR) or the file
// itself (MAKEFUN_OUTPUT); default is /output/entry.png. The destination
// directory is created here so the caller does not have to mkdir first.
function outputPath() {
  const { MAKEFUN_OUTPUT, MAKEFUN_OUTPUT_DIR } = process.env;
  if (MAKEFUN_OUTPUT) {
    return MAKEFUN_OUTPUT.endsWith(".png")
      ? MAKEFUN_OUTPUT
      : join(MAKEFUN_OUTPUT, "entry.png");
  }
  return join(MAKEFUN_OUTPUT_DIR ?? "/output", "entry.png");
}

const source = new URL("./entry.png", import.meta.url);
const image = readFileSync(source);

const size = readPngSize(image);
if (size === null) {
  console.error("gate: entry.png is not a whole PNG (bad signature, chunk, or CRC)");
  process.exit(1);
}
if (image.length > MAX_BYTES) {
  console.error(
    `gate: entry.png is ${image.length} bytes, over the 1 MiB cap`,
  );
  process.exit(1);
}
if (size.width > MAX_SIDE || size.height > MAX_SIDE) {
  console.error(
    `gate: entry.png is ${size.width}x${size.height}, over 1024x1024`,
  );
  process.exit(1);
}

const dest = outputPath();
mkdirSync(dirname(dest), { recursive: true });
copyFileSync(source, dest);

// Confirm the copy landed whole before reporting success.
const copied = readFileSync(dest);
if (!copied.equals(image)) {
  console.error(`copy: ${dest} differs from entry.png after copying`);
  process.exit(1);
}
console.log(`entry.png: ${size.width}x${size.height}, ${image.length} bytes -> ${dest}`);
