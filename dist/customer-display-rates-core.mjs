// ToughShip 3.2 Customer Display Tap-to-Choose Shipping Rate Cards (Pure Core)
// Strictly customer-facing: never includes store wholesale carrier cost or markup %.
import {displayServiceName} from './service-label.mjs';

const CARRIER_NAMES = {
  ups: 'UPS',
  fedex: 'FedEx',
  usps: 'USPS',
  dhl: 'DHL Express',
};

function cleanStr(v, max = 120) {
  return String(v ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

// Both sources have already applied store pricing and packing. Never infer a
// price from a card's text, a carrier cost input or an old receipt.
export function customerRateOptions(quotes, {automatic, selectedId, now = Date.now()} = {}) {
  const options = [];
  for (const q of quotes) {
    if (!Number.isFinite(q.expiresAt) || q.expiresAt <= now) continue;
    if (automatic ? q.environment !== 'production' || !q.id : !q.valid) continue;
    const totalCents = automatic ? q.totalCents : q.customerTotalCents;
    if (!Number.isSafeInteger(totalCents) || totalCents <= 0) continue;
    const deliveryDays = automatic && Number.isInteger(q.deliveryDays) && q.deliveryDays > 0 ? q.deliveryDays : null;
    const deliveryText = automatic && (q.deliveryText || q.deliveryDate) ||
      (deliveryDays ? `Est. ${deliveryDays} business day${deliveryDays === 1 ? '' : 's'}` : '');
    options.push({
      optionId: automatic ? q.id : 'manual-' + q.carrier,
      carrier: q.carrier,
      carrierName: CARRIER_NAMES[q.carrier] || 'Carrier',
      serviceName: automatic ? displayServiceName(q.serviceName) : q.serviceName,
      totalCents,
      deliveryText,
      deliveryDays,
      expiresAt: q.expiresAt,
      selected: automatic ? selectedId === q.id : q.selected === true,
    });
  }
  return options;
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
  const limit = Math.max(1, Math.min(6, Math.trunc(Number(maxCards)) || 4));
  const take = (item, badge) => {
    if (!item || picked.length >= limit || pickedIds.has(item.optionId)) return;
    pickedIds.add(item.optionId);
    picked.push({...item, badge});
  };

  // 1. Best Value (lowest price)
  take(valid[0], valid.length > 1 && limit > 1 ? 'Best Value' : '');

  // 2. Fastest (lowest deliveryDays if available & distinct)
  const withDays = valid.filter(v => v.deliveryDays !== null).sort((a, b) => a.deliveryDays - b.deliveryDays || a.totalCents - b.totalCents);
  if (withDays.length && !pickedIds.has(withDays[0].optionId)) {
    take(withDays[0], 'Fastest');
  }

  // 3. Fill remaining slots with diverse carriers / speeds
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
