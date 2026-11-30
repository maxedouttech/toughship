/**
 * LTL Freight Class (NMFC Density Scale) & Custom Wood Crating Estimator.
 * Pure domain calculations for oversized / >150 lb pack-and-ship store jobs.
 */

export const NMFC_DENSITY_TIERS = Object.freeze([
  { minPcf: 50, freightClass: 50, label: 'Class 50 — Very dense, durable freight' },
  { minPcf: 35, freightClass: 55, label: 'Class 55 — Bricks, cement, heavy hardware' },
  { minPcf: 30, freightClass: 60, label: 'Class 60 — Auto accessories, steel parts' },
  { minPcf: 22.5, freightClass: 65, label: 'Class 65 — Bottled goods, dense parts' },
  { minPcf: 15, freightClass: 70, label: 'Class 70 — Machinery, tools, hardware' },
  { minPcf: 13.5, freightClass: 77.5, label: 'Class 77.5 — Tires, bathroom fixtures' },
  { minPcf: 12, freightClass: 85, label: 'Class 85 — Crated machinery, boxed goods' },
  { minPcf: 10.5, freightClass: 92.5, label: 'Class 92.5 — Computers, monitors, equipment' },
  { minPcf: 9, freightClass: 100, label: 'Class 100 — Wine cases, cased instruments' },
  { minPcf: 8, freightClass: 110, label: 'Class 110 — Cabinets, framed artwork' },
  { minPcf: 7, freightClass: 125, label: 'Class 125 — Small appliances, fragile crates' },
  { minPcf: 6, freightClass: 150, label: 'Class 150 — Assembled furniture, bikes' },
  { minPcf: 5, freightClass: 175, label: 'Class 175 — Clothing, stuffed furniture' },
  { minPcf: 4, freightClass: 200, label: 'Class 200 — Packaged furniture, light equipment' },
  { minPcf: 3, freightClass: 250, label: 'Class 250 — Mattresses, bamboo furniture' },
  { minPcf: 2, freightClass: 300, label: 'Class 300 — Wood cabinets, light displays' },
  { minPcf: 1, freightClass: 400, label: 'Class 400 — Very light bulky freight' },
  { minPcf: 0, freightClass: 500, label: 'Class 500 — Low-density / ping-pong balls' }
]);

export const CRATE_STYLES = Object.freeze({
  palletize: { id: 'palletize', label: 'Palletize & Shrink-Wrap Only', materialRatePerSqFtCents: 0, baseMaterialsCents: 4500, laborHoursBase: 0.5, addDimsIn: [4, 4, 6], tareWeightLb: 42 },
  economy_crate: { id: 'economy_crate', label: 'Standard Wood Crate (1/2" Plywood)', materialRatePerSqFtCents: 375, baseMaterialsCents: 3500, laborHoursBase: 1.5, addDimsIn: [4, 4, 8], tareWeightLb: 55 },
  export_ispm15: { id: 'export_ispm15', label: 'Export ISPM-15 Heat-Treated Crate', materialRatePerSqFtCents: 525, baseMaterialsCents: 5500, laborHoursBase: 2.0, addDimsIn: [5, 5, 9], tareWeightLb: 68 },
  museum_foam: { id: 'museum_foam', label: 'Double-Wall Art / Museum Foam Crate', materialRatePerSqFtCents: 650, baseMaterialsCents: 7500, laborHoursBase: 2.5, addDimsIn: [6, 6, 9], tareWeightLb: 72 }
});

const posNum = v => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export function lookupFreightClass(pcf) {
  const density = posNum(pcf);
  for (const tier of NMFC_DENSITY_TIERS) {
    if (density >= tier.minPcf) return tier;
  }
  return NMFC_DENSITY_TIERS[NMFC_DENSITY_TIERS.length - 1];
}

export function calculateFreightAndCrate({
  itemLengthIn,
  itemWidthIn,
  itemHeightIn,
  itemWeightLb,
  crateStyle = 'economy_crate',
  laborRatePerHourCents = 8500,
  carrierLinehaulCents = 0,
  markupPercent = 25,
  liftgatePickup = false,
  liftgateDelivery = false,
  residentialDelivery = false,
  insideDelivery = false
} = {}) {
  const il = posNum(itemLengthIn);
  const iw = posNum(itemWidthIn);
  const ih = posNum(itemHeightIn);
  const wt = posNum(itemWeightLb);
  if (!il || !iw || !ih || !wt) return null;

  const style = CRATE_STYLES[crateStyle] || CRATE_STYLES.economy_crate;
  const [addL, addW, addH] = style.addDimsIn;

  // Standard 48x40 pallet footprint minimum when palletizing or crating heavy freight
  const outerLengthIn = Math.ceil(il + addL);
  const outerWidthIn = Math.ceil(iw + addW);
  const outerHeightIn = Math.ceil(ih + addH);

  const cubicFeet = (outerLengthIn * outerWidthIn * outerHeightIn) / 1728;
  const surfaceAreaSqFt = (2 * (outerLengthIn * outerWidthIn + outerLengthIn * outerHeightIn + outerWidthIn * outerHeightIn)) / 144;

  // Estimate crate tare weight scaled slightly by surface area for large builds
  const scaledTareLb = Math.round(style.tareWeightLb + Math.max(0, surfaceAreaSqFt - 24) * (style.id === 'palletize' ? 0.4 : 1.35));
  const totalWeightLb = Math.ceil(wt + scaledTareLb);
  const densityPcf = totalWeightLb / Math.max(0.1, cubicFeet);
  const nmfc = lookupFreightClass(densityPcf);

  const materialsCents = Math.round(style.baseMaterialsCents + surfaceAreaSqFt * style.materialRatePerSqFtCents);
  const extraLaborHours = surfaceAreaSqFt > 40 ? Math.round(((surfaceAreaSqFt - 40) / 35) * 4) / 4 : 0;
  const laborHours = Math.round((style.laborHoursBase + extraLaborHours) * 100) / 100;
  const laborCents = Math.round(laborHours * Math.max(0, Number(laborRatePerHourCents) || 0));

  const accessorials = [];
  if (liftgatePickup) accessorials.push({ label: 'Liftgate pickup', cents: 9500 });
  if (liftgateDelivery) accessorials.push({ label: 'Liftgate delivery', cents: 9500 });
  if (residentialDelivery) accessorials.push({ label: 'Residential freight delivery', cents: 11000 });
  if (insideDelivery) accessorials.push({ label: 'Inside delivery / threshold', cents: 12500 });
  const accessorialTotalCents = accessorials.reduce((sum, a) => sum + a.cents, 0);

  const safeCarrierCents = Math.max(0, Math.round(Number(carrierLinehaulCents) || 0));
  const safeMarkupPct = Math.max(0, Math.min(300, Number(markupPercent) || 0));
  const freightCustomerCents = Math.round((safeCarrierCents + accessorialTotalCents) * (1 + safeMarkupPct / 100));
  const cratingSubtotalCents = materialsCents + laborCents;
  const totalCustomerQuoteCents = cratingSubtotalCents + freightCustomerCents;

  const warnings = [];
  if (outerLengthIn > 96 || outerWidthIn > 96) {
    warnings.push('Overlength freight (>8 ft) — carrier extreme-length surcharge likely applies.');
  }
  if (outerHeightIn > 84) {
    warnings.push('Tall crate (>84") — verify standard LTL trailer door clearance.');
  }
  if (totalWeightLb > 2500) {
    warnings.push('Exceeds standard 2,500 lb liftgate capacity — dock-to-dock or specialized rigging required.');
  }

  return {
    style,
    outerDimensionsIn: { length: outerLengthIn, width: outerWidthIn, height: outerHeightIn },
    cubicFeet: Math.round(cubicFeet * 100) / 100,
    surfaceAreaSqFt: Math.round(surfaceAreaSqFt * 10) / 10,
    itemWeightLb: wt,
    crateTareWeightLb: scaledTareLb,
    totalWeightLb,
    densityPcf: Math.round(densityPcf * 100) / 100,
    freightClass: nmfc.freightClass,
    freightClassLabel: nmfc.label,
    materialsCents,
    laborHours,
    laborCents,
    cratingSubtotalCents,
    accessorials,
    accessorialTotalCents,
    carrierLinehaulCents: safeCarrierCents,
    freightCustomerCents,
    totalCustomerQuoteCents,
    warnings
  };
}
