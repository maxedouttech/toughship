// Pure offline ISO/IEC 18004 QR Code Model 2 (Byte Mode, ECC Level L, Versions 1-6) SVG Generator
// Zero external dependencies, 100% CSP safe.

const VERSION_INFO = [
  null,
  {size: 21, totalCodewords: 26, ecCodewords: 7, dataCodewords: 19, align: []},
  {size: 25, totalCodewords: 44, ecCodewords: 10, dataCodewords: 34, align: [6, 18]},
  {size: 29, totalCodewords: 70, ecCodewords: 15, dataCodewords: 55, align: [6, 22]},
  {size: 33, totalCodewords: 100, ecCodewords: 20, dataCodewords: 80, align: [6, 26]},
  {size: 37, totalCodewords: 134, ecCodewords: 26, dataCodewords: 108, align: [6, 30]},
  {size: 41, totalCodewords: 172, ecCodewords: 36, dataCodewords: 136, align: [6, 34], blocks: 2},
];

// GF(256) exp/log tables with primitive polynomial 0x11d
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (const byte of data) {
    const factor = byte ^ rem[0];
    for (let i = 0; i < ecCount - 1; i++) rem[i] = rem[i + 1];
    rem[ecCount - 1] = 0;
    for (let i = 0; i < ecCount; i++) {
      rem[i] ^= gfMul(gen[i + 1], factor);
    }
  }
  return rem;
}

function formatBits(mask) {
  // ECC level L = 01 (bits 4..3), mask = 0..7 (bits 2..0)
  const data = (0b01 << 3) | (mask & 7);
  let rem = data << 10;
  const poly = 0b10100110111;
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) rem ^= poly << (i - 10);
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

function encodeCodewords(bytes, version) {
  const info = VERSION_INFO[version];
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = info.dataCodewords * 8;
  const term = Math.min(4, maxBits - bits.length);
  pushBits(0, term);
  while (bits.length % 8 !== 0) bits.push(0);

  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
    data.push(v);
  }
  const pads = [0xec, 0x11];
  let p = 0;
  while (data.length < info.dataCodewords) {
    data.push(pads[p++ % 2]);
  }

  const blockCount = info.blocks || 1;
  const dataPerBlock = info.dataCodewords / blockCount;
  const ecPerBlock = info.ecCodewords / blockCount;
  const dataBlocks = [];
  const ecBlocks = [];
  for (let b = 0; b < blockCount; b++) {
    const slice = data.slice(b * dataPerBlock, (b + 1) * dataPerBlock);
    dataBlocks.push(slice);
    ecBlocks.push(rsEncode(slice, ecPerBlock));
  }

  const out = [];
  for (let i = 0; i < dataPerBlock; i++) {
    for (let b = 0; b < blockCount; b++) out.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (let b = 0; b < blockCount; b++) out.push(ecBlocks[b][i]);
  }
  return out;
}

export function generateQrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text ?? ''));
  let version = 0;
  for (let v = 1; v < VERSION_INFO.length; v++) {
    if (bytes.length + 2 <= VERSION_INFO[v].dataCodewords) {
      version = v;
      break;
    }
  }
  if (!version) throw new RangeError('QR code payload exceeds 134 bytes.');

  const info = VERSION_INFO[version];
  const size = info.size;
  const grid = Array.from({length: size}, () => new Int8Array(size));
  const reserved = Array.from({length: size}, () => new Uint8Array(size));

  const setFn = (r, c, dark) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    grid[r][c] = dark ? 1 : 0;
    reserved[r][c] = 1;
  };

  // Finder patterns + separators
  for (const [fr, fc] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = fr + dr, c = fc + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark = inOuter && (
          dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
          (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)
        );
        setFn(r, c, dark);
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  for (const ar of info.align) {
    for (const ac of info.align) {
      if (reserved[ar][ac]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFn(ar + dr, ac + dc, dark);
        }
      }
    }
  }

  // Dark module & reserve format areas
  setFn(size - 8, 8, true);
  for (let i = 0; i < 9; i++) {
    if (!reserved[8][i]) reserved[8][i] = 1;
    if (!reserved[i][8]) reserved[i][8] = 1;
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][size - 1 - i] = 1;
    reserved[size - 1 - i][8] = 1;
  }

  // Place data bits in zigzag columns
  const codewords = encodeCodewords(bytes, version);
  const allBits = [];
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i--) allBits.push((cw >> i) & 1);
  }

  let bitIdx = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (const c of [right, right - 1]) {
        if (!reserved[r][c]) {
          grid[r][c] = bitIdx < allBits.length ? allBits[bitIdx++] : 0;
        }
      }
    }
    upward = !upward;
  }

  // Apply Mask 0 ((r + c) % 2 === 0) & write format bits cleanly
  const mask = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!reserved[r][c] && (r + c) % 2 === 0) {
        grid[r][c] ^= 1;
      }
    }
  }

  const fmt = formatBits(mask);
  const fmtCoordsA = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  const fmtCoordsB = [
    [size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8], [size - 5, 8], [size - 6, 8], [size - 7, 8],
    [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5], [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1],
  ];
  for (let i = 0; i < 15; i++) {
    const bit = (fmt >> (14 - i)) & 1;
    grid[fmtCoordsA[i][0]][fmtCoordsA[i][1]] = bit;
    grid[fmtCoordsB[i][0]][fmtCoordsB[i][1]] = bit;
  }

  return {size, version, grid};
}

export function renderQrSvg(text, {pixelSize = 220, margin = 4, darkColor = '#0f172a', lightColor = '#ffffff'} = {}) {
  const {size, grid} = generateQrMatrix(text);
  const viewSize = size + margin * 2;
  const rects = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c] === 1) {
        rects.push(`M${c + margin},${r + margin}h1v1h-1z`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" width="${pixelSize}" height="${pixelSize}" role="img" aria-label="QR Code"><rect width="${viewSize}" height="${viewSize}" fill="${lightColor}"/><path d="${rects.join('')}" fill="${darkColor}"/></svg>`;
}
