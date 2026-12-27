// Live dimensional weight (DIM) and carrier size/surcharge guidance for counter boxes.
// Informational guidance only: actual carrier rating and eligibility always come from the carrier.

export function calculateBoxDimWeight({weightLb = 0, weightOz = 0, length = 0, width = 0, height = 0} = {}) {
  const lb = Number(weightLb) || 0;
  const oz = Number(weightOz) || 0;
  const l = Number(length) || 0;
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  if (![lb, oz, l, w, h].every(Number.isFinite) || lb < 0 || oz < 0 || l <= 0 || w <= 0 || h <= 0) {
    return null;
  }
  const actualLb = Math.round((lb + oz / 16) * 1000) / 1000;
  const sides = [l, w, h].sort((a, b) => b - a);
  const longestSide = sides[0];
  const secondLongest = sides[1];
  const lengthPlusGirth = Math.round((longestSide + 2 * (sides[1] + sides[2])) * 100) / 100;
  const cubicInches = Math.round(l * w * h * 100) / 100;
  const upsFedexDimLb = Math.ceil(cubicInches / 139);
  const uspsCubicInches = Math.ceil(l) * Math.ceil(w) * Math.ceil(h);
  const uspsDimLb = uspsCubicInches > 1728 ? Math.ceil(uspsCubicInches / 139) : 0;
  const billableUpsFedexLb = actualLb > 0 ? Math.max(Math.ceil(actualLb), upsFedexDimLb) : upsFedexDimLb;
  const billableUspsLb = actualLb > 0 ? Math.max(Math.ceil(actualLb), uspsDimLb) : uspsDimLb;
  const dimApplies = actualLb > 0 && upsFedexDimLb > Math.ceil(actualLb);

  const warnings = [];
  if (actualLb > 150 || lengthPlusGirth > 165 || longestSide > 108) {
    warnings.push({
      level: 'high',
      code: 'FREIGHT_REQUIRED',
      text: 'Exceeds standard UPS/FedEx parcel limits (150 lb, 108" length, or 165" L+girth) — Freight / LTL may be required.',
    });
  } else {
    if (lengthPlusGirth > 130 || longestSide > 96) {
      warnings.push({
        level: 'warn',
        code: 'LARGE_PACKAGE',
        text: `Large Package / Oversize surcharge likely (L+girth ${lengthPlusGirth}", longest side ${longestSide}").`,
      });
    } else if (longestSide > 48 || secondLongest > 30 || lengthPlusGirth > 105 || actualLb > 50) {
      warnings.push({
        level: 'warn',
        code: 'ADDITIONAL_HANDLING',
        text: 'UPS/FedEx Additional Handling surcharge likely (>48" longest, >30" second side, >105" L+girth, or >50 lb).',
      });
    }
    if (actualLb > 70 || lengthPlusGirth > 130 || longestSide > 108) {
      warnings.push({
        level: 'info',
        code: 'USPS_LIMIT_EXCEEDED',
        text: 'Exceeds USPS maximum parcel limit (70 lb or 130" L+girth).',
      });
    }
  }
  if (dimApplies) {
    warnings.unshift({
      level: 'info',
      code: 'DIM_APPLIES',
      text: `DIM weight (${upsFedexDimLb} lb) exceeds actual weight (${actualLb} lb) — UPS/FedEx bill at ${billableUpsFedexLb} lb.`,
    });
  }

  return {
    actualLb,
    cubicInches,
    longestSide,
    secondLongest,
    lengthPlusGirth,
    upsFedexDimLb,
    uspsDimLb,
    billableUpsFedexLb,
    billableUspsLb,
    dimApplies,
    warnings,
  };
}
