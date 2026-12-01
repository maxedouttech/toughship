// ShipSimple 3.2 USB Scale Shredding-by-the-Pound & Quick-Service Pricer (Pure Core)

export const DEFAULT_SHREDDING_TIERS = Object.freeze([
  {minLb: 0, maxLb: 25, rateCentsPerLb: 149, label: 'Standard (1–25 lb)'},
  {minLb: 25, maxLb: 99, rateCentsPerLb: 119, label: 'Volume (26–99 lb)'},
  {minLb: 99, maxLb: Infinity, rateCentsPerLb: 99, label: 'Bulk (100+ lb)'},
]);

export const QUICK_SERVICE_PRESETS = Object.freeze([
  {id: 'notary', name: 'Notary Public Acknowledgment / Jurat', unitLabel: 'signatures', defaultRateCents: 1500, taxable: false},
  {id: 'passport', name: 'Passport / Visa Photo Set (2 prints)', unitLabel: 'sets', defaultRateCents: 1695, taxable: true},
  {id: 'fax', name: 'Domestic Fax Transmission', unitLabel: 'pages', defaultRateCents: 150, taxable: false},
  {id: 'scan', name: 'Document Scan to Email / USB', unitLabel: 'pages', defaultRateCents: 100, taxable: false},
  {id: 'laminate', name: 'Thermal Pouch Laminating', unitLabel: 'sheets', defaultRateCents: 250, taxable: true},
]);

/**
 * Calculates integer-cent shredding price from gross scale weight (lb + oz),
 * bin tare weight, rounding rule, tiered volume rate, and minimum charge.
 */
export function calculateShreddingPrice({
  pounds = 0,
  ounces = 0,
  tareLb = 0,
  minimumCents = 500,
  roundUpWholeLb = true,
  tiers = DEFAULT_SHREDDING_TIERS,
} = {}) {
  const grossLb = Math.max(0, (Number(pounds) || 0) + (Number(ounces) || 0) / 16);
  const tare = Math.max(0, Number(tareLb) || 0);
  const netLb = Math.max(0, Math.round((grossLb - tare) * 100) / 100);

  if (netLb <= 0) {
    return {
      grossLb,
      tareLb: tare,
      netLb: 0,
      billableLb: 0,
      tierLabel: tiers[0]?.label || 'Standard',
      rateCentsPerLb: tiers[0]?.rateCentsPerLb || 149,
      rawCents: 0,
      totalCents: 0,
      minimumApplied: false,
      lineName: 'Secure Document Shredding (0 lb)',
    };
  }

  const billableLb = roundUpWholeLb ? Math.ceil(netLb) : Math.ceil(netLb * 2) / 2;
  const activeTier = tiers.find(t => billableLb > t.minLb && billableLb <= t.maxLb) || tiers[tiers.length - 1];
  const rateCentsPerLb = activeTier.rateCentsPerLb;
  const rawCents = Math.round(billableLb * rateCentsPerLb);
  const minCents = Math.max(0, Number.isSafeInteger(minimumCents) ? minimumCents : 500);
  const minimumApplied = rawCents < minCents;
  const totalCents = minimumApplied ? minCents : rawCents;

  return {
    grossLb: Math.round(grossLb * 100) / 100,
    tareLb: tare,
    netLb,
    billableLb,
    tierLabel: activeTier.label,
    rateCentsPerLb,
    rawCents,
    totalCents,
    minimumApplied,
    lineName: `Secure Document Shredding (${billableLb} lb @ $${(rateCentsPerLb / 100).toFixed(2)}/lb)`,
  };
}

export function calculateQuickService({presetId, quantity = 1, unitRateCents} = {}) {
  const preset = QUICK_SERVICE_PRESETS.find(p => p.id === presetId) || QUICK_SERVICE_PRESETS[0];
  const qty = Math.max(1, Math.min(1000, Math.trunc(Number(quantity) || 1)));
  const rate = Number.isSafeInteger(unitRateCents) && unitRateCents >= 0 ? unitRateCents : preset.defaultRateCents;
  const totalCents = qty * rate;
  const unitWord = qty === 1 ? preset.unitLabel.replace(/s$/, '') : preset.unitLabel;
  return {
    presetId: preset.id,
    name: preset.name,
    quantity: qty,
    unitLabel: unitWord,
    unitRateCents: rate,
    totalCents,
    taxable: preset.taxable,
    lineName: `${preset.name} (${qty} ${unitWord})`,
  };
}
