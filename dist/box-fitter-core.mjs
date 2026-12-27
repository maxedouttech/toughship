/**
 * Smart Box Fitter & Carrier Dimensional Weight Optimizer.
 * Matches item dimensions + fragility padding against store box presets and standard
 * pack-and-ship boxes, calculating UPS/FedEx DIM (/139), USPS DIM (ceil each side, /139 over 1 cu ft),
 * and Additional Handling / Oversize surcharge alerts.
 */

export const PADDING_LEVELS = Object.freeze({
  none: { id: 'none', label: 'Already boxed (0" pad)', perSideInches: 0 },
  standard: { id: 'standard', label: 'Standard (1" each side)', perSideInches: 1 },
  fragile: { id: 'fragile', label: 'Fragile (2" each side — carrier standard)', perSideInches: 2 },
  double: { id: 'double', label: 'Heavy / Double-box (3" each side)', perSideInches: 3 }
});

export const STANDARD_RETAIL_BOXES = Object.freeze([
  { id: 'std-6x6x6', name: '6 × 6 × 6 Cube', length: 6, width: 6, height: 6, source: 'standard' },
  { id: 'std-8x6x4', name: '8 × 6 × 4 Small', length: 8, width: 6, height: 4, source: 'standard' },
  { id: 'std-10x8x6', name: '10 × 8 × 6 Mailer', length: 10, width: 8, height: 6, source: 'standard' },
  { id: 'std-12x9x6', name: '12 × 9 × 6 Standard', length: 12, width: 9, height: 6, source: 'standard' },
  { id: 'std-12x12x12', name: '12 × 12 × 12 Cube', length: 12, width: 12, height: 12, source: 'standard' },
  { id: 'std-14x10x8', name: '14 × 10 × 8 Medium', length: 14, width: 10, height: 8, source: 'standard' },
  { id: 'std-16x12x8', name: '16 × 12 × 8 Laptop/Med', length: 16, width: 12, height: 8, source: 'standard' },
  { id: 'std-16x12x12', name: '16 × 12 × 12 Medium+', length: 16, width: 12, height: 12, source: 'standard' },
  { id: 'std-16x16x16', name: '16 × 16 × 16 Cube', length: 16, width: 16, height: 16, source: 'standard' },
  { id: 'std-18x12x12', name: '18 × 12 × 12 Large', length: 18, width: 12, height: 12, source: 'standard' },
  { id: 'std-18x18x18', name: '18 × 18 × 18 Cube', length: 18, width: 18, height: 18, source: 'standard' },
  { id: 'std-20x14x10', name: '20 × 14 × 10 Wide', length: 20, width: 14, height: 10, source: 'standard' },
  { id: 'std-20x20x20', name: '20 × 20 × 20 Large Cube', length: 20, width: 20, height: 20, source: 'standard' },
  { id: 'std-24x16x12', name: '24 × 16 × 12 Long', length: 24, width: 16, height: 12, source: 'standard' },
  { id: 'std-24x18x18', name: '24 × 18 × 18 XL', length: 24, width: 18, height: 18, source: 'standard' },
  { id: 'std-24x24x24', name: '24 × 24 × 24 XL Cube', length: 24, width: 24, height: 24, source: 'standard' },
  { id: 'std-30x18x12', name: '30 × 18 × 12 Long', length: 30, width: 18, height: 12, source: 'standard' },
  { id: 'std-36x12x12', name: '36 × 12 × 12 Golf/Tube', length: 36, width: 12, height: 12, source: 'standard' }
]);

const num = v => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export function analyzeBoxMetrics(length, width, height, actualWeightLb = 0) {
  const dims = [num(length), num(width), num(height)].sort((a, b) => b - a);
  const [longest, middle, shortest] = dims;
  const volumeCuIn = longest * middle * shortest;
  const lengthPlusGirth = longest + 2 * (middle + shortest);
  const upsFedexDimLb = volumeCuIn > 0 ? Math.ceil(volumeCuIn / 139) : 0;
  const uspsVolumeCuIn = volumeCuIn > 0 ? Math.ceil(longest) * Math.ceil(middle) * Math.ceil(shortest) : 0;
  const uspsDimLb = uspsVolumeCuIn > 1728 ? Math.ceil(uspsVolumeCuIn / 139) : 0;
  const actual = num(actualWeightLb);
  const upsFedexBillableLb = Math.max(Math.ceil(actual), upsFedexDimLb);
  const uspsBillableLb = Math.max(Math.ceil(actual), uspsDimLb);
  const dimTriggerUpsFedex = actual > 0 && upsFedexDimLb > Math.ceil(actual);
  const dimTriggerUsps = actual > 0 && uspsDimLb > Math.ceil(actual);

  const warnings = [];
  if (lengthPlusGirth > 165 || longest > 108) {
    warnings.push({ level: 'danger', text: 'Exceeds standard UPS/FedEx Ground limit (>165" L+Girth) — Freight required' });
  } else if (lengthPlusGirth > 130 || longest > 96) {
    warnings.push({ level: 'danger', text: 'Large Package / Oversize Surcharge (>130" L+Girth or >96" long)' });
  } else if (longest > 48 || middle > 30 || lengthPlusGirth > 105) {
    warnings.push({ level: 'warn', text: 'Additional Handling Surcharge (>48" long, >30" 2nd side, or >105" L+Girth)' });
  }
  if (dimTriggerUsps) {
    warnings.push({ level: 'info', text: `USPS DIM applies (>1 cu ft): bills at ${uspsDimLb} lb` });
  }

  return {
    longest,
    middle,
    shortest,
    volumeCuIn: Math.round(volumeCuIn),
    lengthPlusGirth: Math.round(lengthPlusGirth * 10) / 10,
    upsFedexDimLb,
    uspsDimLb,
    upsFedexBillableLb,
    uspsBillableLb,
    dimTriggerUpsFedex,
    dimTriggerUsps,
    warnings
  };
}

export function recommendBoxes({
  itemLength,
  itemWidth,
  itemHeight,
  actualWeightLb = 0,
  padding = 'standard',
  storePresets = [],
  includeStandardFallback = true,
  limit = 6
} = {}) {
  const il = num(itemLength);
  const iw = num(itemWidth);
  const ih = num(itemHeight);
  if (!il || !iw || !ih) {
    return { required: null, matches: [], customExact: null };
  }

  const padInfo = PADDING_LEVELS[padding] || PADDING_LEVELS.standard;
  const pad = padInfo.perSideInches * 2;
  const reqSorted = [il + pad, iw + pad, ih + pad].sort((a, b) => b - a);
  const reqVolume = reqSorted[0] * reqSorted[1] * reqSorted[2];

  const pool = [];
  const seenKeys = new Set();

  for (const preset of storePresets || []) {
    const l = num(preset?.length ?? preset?.dimensions?.length);
    const w = num(preset?.width ?? preset?.dimensions?.width);
    const h = num(preset?.height ?? preset?.dimensions?.height);
    if (!l || !w || !h) continue;
    const sorted = [l, w, h].sort((a, b) => b - a);
    const key = sorted.join('x');
    seenKeys.add(key);
    pool.push({
      id: preset.id || `store-${key}`,
      name: preset.name || `${sorted[0]} × ${sorted[1]} × ${sorted[2]} Store Box`,
      length: sorted[0],
      width: sorted[1],
      height: sorted[2],
      source: 'store'
    });
  }

  if (includeStandardFallback) {
    for (const box of STANDARD_RETAIL_BOXES) {
      const sorted = [box.length, box.width, box.height].sort((a, b) => b - a);
      const key = sorted.join('x');
      if (seenKeys.has(key)) continue;
      pool.push({ ...box, length: sorted[0], width: sorted[1], height: sorted[2] });
    }
  }

  const matches = [];
  for (const box of pool) {
    const bSorted = [box.length, box.width, box.height].sort((a, b) => b - a);
    if (bSorted[0] < reqSorted[0] || bSorted[1] < reqSorted[1] || bSorted[2] < reqSorted[2]) {
      continue;
    }
    const metrics = analyzeBoxMetrics(bSorted[0], bSorted[1], bSorted[2], actualWeightLb);
    const wastedCuIn = Math.max(0, metrics.volumeCuIn - Math.round(reqVolume));
    const severityScore = metrics.warnings.some(w => w.level === 'danger') ? 2 : metrics.warnings.some(w => w.level === 'warn') ? 1 : 0;
    matches.push({
      ...box,
      metrics,
      wastedCuIn,
      severityScore
    });
  }

  matches.sort((a, b) =>
    a.severityScore - b.severityScore ||
    a.metrics.upsFedexDimLb - b.metrics.upsFedexDimLb ||
    a.wastedCuIn - b.wastedCuIn ||
    (a.source === 'store' ? 0 : 1) - (b.source === 'store' ? 0 : 1)
  );

  const customL = Math.ceil(reqSorted[0]);
  const customW = Math.ceil(reqSorted[1]);
  const customH = Math.ceil(reqSorted[2]);
  const customExact = {
    id: 'custom-cut',
    name: `Custom / Cut-down (${customL} × ${customW} × ${customH}")`,
    length: customL,
    width: customW,
    height: customH,
    source: 'custom',
    metrics: analyzeBoxMetrics(customL, customW, customH, actualWeightLb),
    wastedCuIn: 0
  };

  return {
    required: {
      length: Math.round(reqSorted[0] * 10) / 10,
      width: Math.round(reqSorted[1] * 10) / 10,
      height: Math.round(reqSorted[2] * 10) / 10,
      paddingLabel: padInfo.label
    },
    matches: matches.slice(0, limit),
    customExact
  };
}
