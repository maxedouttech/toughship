// Pure integer-cent calculators for common pack-and-ship ancillary counter services:
// document shredding by weight, notary public acts, and tiered box packing estimates.

export function calculateShreddingCents({pounds = 0, rateCentsPerLb = 150, minimumCents = 0} = {}) {
  const weight = Number(pounds);
  if (!Number.isFinite(weight) || weight <= 0 || weight > 100000) return null;
  if (!Number.isSafeInteger(rateCentsPerLb) || rateCentsPerLb < 0 || rateCentsPerLb > 100000) return null;
  if (!Number.isSafeInteger(minimumCents) || minimumCents < 0 || minimumCents > 1000000) return null;
  const billablePounds = Math.ceil(weight);
  const rawCents = billablePounds * rateCentsPerLb;
  const totalCents = Math.max(minimumCents, rawCents);
  return {
    actualPounds: Math.round(weight * 100) / 100,
    billablePounds,
    rateCentsPerLb,
    minimumApplied: totalCents > rawCents,
    totalCents,
    description: `Secure document shredding (${billablePounds} lb)`,
  };
}

export function calculateNotaryCents({acts = 1, feePerActCents = 1500, extraFeeCents = 0} = {}) {
  if (!Number.isSafeInteger(acts) || acts < 1 || acts > 500) return null;
  if (!Number.isSafeInteger(feePerActCents) || feePerActCents < 0 || feePerActCents > 100000) return null;
  if (!Number.isSafeInteger(extraFeeCents) || extraFeeCents < 0 || extraFeeCents > 1000000) return null;
  const actsTotalCents = acts * feePerActCents;
  const totalCents = actsTotalCents + extraFeeCents;
  return {
    acts,
    feePerActCents,
    extraFeeCents,
    actsTotalCents,
    totalCents,
    description: `Notary public service (${acts} ${acts === 1 ? 'act' : 'acts'}${extraFeeCents > 0 ? ' + extra fee' : ''})`,
  };
}

export const PACKING_TIERS = Object.freeze([
  {id: 'standard', label: 'Standard pack', multiplierBasisPoints: 10000, baseMaterialCents: 300, perUnitedInchCents: 20},
  {id: 'fragile', label: 'Fragile / bubble pack', multiplierBasisPoints: 15000, baseMaterialCents: 500, perUnitedInchCents: 35},
  {id: 'custom', label: 'Custom / double-wall pack', multiplierBasisPoints: 20000, baseMaterialCents: 900, perUnitedInchCents: 50},
]);

export function calculatePackingTierEstimate({length = 0, width = 0, height = 0, tierId = 'standard'} = {}) {
  const l = Number(length), w = Number(width), h = Number(height);
  if (![l, w, h].every(Number.isFinite) || l <= 0 || w <= 0 || h <= 0 || l > 500 || w > 500 || h > 500) return null;
  const tier = PACKING_TIERS.find(t => t.id === tierId) || PACKING_TIERS[0];
  const unitedInches = Math.ceil(l + w + h);
  const cubicInches = Math.round(l * w * h * 100) / 100;
  const rawCents = tier.baseMaterialCents + unitedInches * tier.perUnitedInchCents;
  const totalCents = Math.round(rawCents / 25) * 25;
  return {
    tierId: tier.id,
    tierLabel: tier.label,
    unitedInches,
    cubicInches,
    totalCents,
    description: `${tier.label} (${l}×${w}×${h} in)`,
  };
}
