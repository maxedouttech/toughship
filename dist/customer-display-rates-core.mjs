// ShipSimple 3.2 Customer Display Tap-to-Choose Shipping Rate Cards (Pure Core)
// Strictly customer-facing: never includes store wholesale carrier cost or markup %.

const CARRIER_NAMES = {
  ups: 'UPS',
  fedex: 'FedEx',
  usps: 'USPS',
  dhl: 'DHL Express',
};

function cleanStr(v, max = 120) {
  return String(v ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * Selects up to `maxCards` distinct customer-facing shipping options with clear badges
 * (Best Value, Fastest, Express) sorted from lowest price to fastest speed.
 */
export function buildCustomerRateCards(quotes = [], {maxCards = 4} = {}) {
  const valid = [];
  const seen = new Set();

  for (const q of Array.isArray(quotes) ? quotes : []) {
    const totalCents = Number.isSafeInteger(q?.totalCents) ? q.totalCents : Math.round(Number(q?.totalDollars || 0) * 100);
    if (!Number.isSafeInteger(totalCents) || totalCents <= 0) continue;
    const carrier = cleanStr(q?.carrier || '', 24).toLowerCase();
    const carrierName = cleanStr(q?.carrierName || CARRIER_NAMES[carrier] || carrier.toUpperCase() || 'Carrier', 40);
    const serviceName = cleanStr(q?.serviceName || q?.service || 'Standard Shipping', 90);
    const key = `${carrierName.toLowerCase()}|${serviceName.toLowerCase()}|${totalCents}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const deliveryDays = Number.isSafeInteger(q?.deliveryDays) && q.deliveryDays > 0 && q.deliveryDays <= 60 ? q.deliveryDays : null;
    const deliveryText = cleanStr(
      q?.deliveryText || (deliveryDays ? `Est. ${deliveryDays} business day${deliveryDays === 1 ? '' : 's'}` : 'Carrier standard transit'),
      80,
    );

    valid.push({
      optionId: cleanStr(q?.optionId || q?.id || `${carrier || 'rate'}-${valid.length + 1}`, 80),
      carrier: carrier || carrierName.toLowerCase(),
      carrierName,
      serviceName,
      totalCents,
      deliveryDays,
      deliveryText,
      badge: '',
    });
  }

  if (!valid.length) return [];

  // Sort by price ascending, then fastest delivery
  valid.sort((a, b) => a.totalCents - b.totalCents || (a.deliveryDays ?? 99) - (b.deliveryDays ?? 99));

  const picked = [];
  const pickedIds = new Set();
  const take = (item, badge) => {
    if (!item || pickedIds.has(item.optionId)) return;
    pickedIds.add(item.optionId);
    picked.push({...item, badge});
  };

  // 1. Best Value (lowest price)
  take(valid[0], 'Best Value');

  // 2. Fastest (lowest deliveryDays if available & distinct)
  const withDays = valid.filter(v => v.deliveryDays !== null).sort((a, b) => a.deliveryDays - b.deliveryDays || a.totalCents - b.totalCents);
  if (withDays.length && !pickedIds.has(withDays[0].optionId)) {
    take(withDays[0], 'Fastest');
  }

  // 3. Fill remaining slots with diverse carriers / speeds
  const limit = Math.max(1, Math.min(6, Number(maxCards) || 4));
  for (const item of valid) {
    if (picked.length >= limit) break;
    if (pickedIds.has(item.optionId)) continue;
    const isExpress = /overnight|next day|priority|2nd day|2day|express|air/i.test(item.serviceName);
    take(item, isExpress ? 'Faster' : 'Standard');
  }

  // Present cleanly from lowest price to highest price
  picked.sort((a, b) => a.totalCents - b.totalCents);
  return picked;
}
