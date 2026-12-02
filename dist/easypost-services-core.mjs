// ShipSimple 3.6 EasyPost Shipping Services Catalog & Filter Core (Pure Shared Module)
// Zero external dependencies; used by both browser UI and Node backend persistence.

export const EASYPOST_SERVICE_CARRIERS = Object.freeze([
  Object.freeze({id: 'ups', name: 'UPS'}),
  Object.freeze({id: 'fedex', name: 'FedEx'}),
  Object.freeze({id: 'usps', name: 'USPS'}),
  Object.freeze({id: 'dhl', name: 'DHL Express'}),
]);

export const EASYPOST_CARRIER_SET = Object.freeze(new Set(EASYPOST_SERVICE_CARRIERS.map(c => c.id)));

export const DEFAULT_EASYPOST_SERVICES = Object.freeze([
  // UPS
  Object.freeze({carrier: 'ups', code: 'Ground', label: 'UPS Ground'}),
  Object.freeze({carrier: 'ups', code: '3DaySelect', label: 'UPS 3 Day Select'}),
  Object.freeze({carrier: 'ups', code: '2ndDayAir', label: 'UPS 2nd Day Air'}),
  Object.freeze({carrier: 'ups', code: '2ndDayAirAM', label: 'UPS 2nd Day Air AM'}),
  Object.freeze({carrier: 'ups', code: 'NextDayAirSaver', label: 'UPS Next Day Air Saver'}),
  Object.freeze({carrier: 'ups', code: 'NextDayAir', label: 'UPS Next Day Air'}),
  Object.freeze({carrier: 'ups', code: 'NextDayAirEarlyAM', label: 'UPS Next Day Air Early'}),
  Object.freeze({carrier: 'ups', code: 'Expedited', label: 'UPS Worldwide Expedited'}),
  Object.freeze({carrier: 'ups', code: 'UPSSaver', label: 'UPS Worldwide Saver'}),
  // FedEx
  Object.freeze({carrier: 'fedex', code: 'FEDEX_GROUND', label: 'FedEx Ground'}),
  Object.freeze({carrier: 'fedex', code: 'GROUND_HOME_DELIVERY', label: 'FedEx Home Delivery'}),
  Object.freeze({carrier: 'fedex', code: 'FEDEX_EXPRESS_SAVER', label: 'FedEx Express Saver'}),
  Object.freeze({carrier: 'fedex', code: 'FEDEX_2_DAY', label: 'FedEx 2Day'}),
  Object.freeze({carrier: 'fedex', code: 'FEDEX_2_DAY_AM', label: 'FedEx 2Day AM'}),
  Object.freeze({carrier: 'fedex', code: 'STANDARD_OVERNIGHT', label: 'FedEx Standard Overnight'}),
  Object.freeze({carrier: 'fedex', code: 'PRIORITY_OVERNIGHT', label: 'FedEx Priority Overnight'}),
  Object.freeze({carrier: 'fedex', code: 'FIRST_OVERNIGHT', label: 'FedEx First Overnight'}),
  Object.freeze({carrier: 'fedex', code: 'INTERNATIONAL_ECONOMY', label: 'FedEx International Economy'}),
  Object.freeze({carrier: 'fedex', code: 'INTERNATIONAL_PRIORITY', label: 'FedEx International Priority'}),
  // USPS
  Object.freeze({carrier: 'usps', code: 'GroundAdvantage', label: 'USPS Ground Advantage'}),
  Object.freeze({carrier: 'usps', code: 'Priority', label: 'USPS Priority Mail'}),
  Object.freeze({carrier: 'usps', code: 'Express', label: 'USPS Priority Mail Express'}),
  Object.freeze({carrier: 'usps', code: 'MediaMail', label: 'USPS Media Mail'}),
  Object.freeze({carrier: 'usps', code: 'FirstClassPackageInternationalService', label: 'USPS First-Class Intl'}),
  Object.freeze({carrier: 'usps', code: 'PriorityMailInternational', label: 'USPS Priority Mail Intl'}),
  // DHL Express
  Object.freeze({carrier: 'dhl', code: 'ExpressWorldwideNonDoc', label: 'DHL Express Worldwide'}),
  Object.freeze({carrier: 'dhl', code: 'Express1200NonDoc', label: 'DHL Express 12:00'}),
  Object.freeze({carrier: 'dhl', code: 'Express0900NonDoc', label: 'DHL Express 9:00'}),
]);

export function normalizeServiceToken(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/^(ups|fedex|usps|dhl\s*express|dhl)\b[\s_-]*/i, '')
    .replace(/[^a-z0-9]+/g, '');
}

export function serviceKey(carrier, nameOrCode) {
  const c = String(carrier || '').trim().toLowerCase();
  const tok = normalizeServiceToken(nameOrCode);
  return c && tok ? `${c}:${tok}` : '';
}

export function normalizeEasyPostServicesConfig(input = {}) {
  const hiddenCarriers = [];
  const hiddenCarrierSet = new Set();
  if (Array.isArray(input?.hiddenCarriers)) {
    for (const raw of input.hiddenCarriers) {
      const c = String(raw || '').trim().toLowerCase();
      if (EASYPOST_CARRIER_SET.has(c) && !hiddenCarrierSet.has(c)) {
        hiddenCarrierSet.add(c);
        hiddenCarriers.push(c);
      }
    }
  }

  const hiddenServices = [];
  const hiddenServiceSet = new Set();
  if (Array.isArray(input?.hiddenServices)) {
    for (const raw of input.hiddenServices) {
      const s = String(raw || '').trim().toLowerCase();
      if (/^(ups|fedex|usps|dhl):[a-z0-9]{1,80}$/.test(s) && !hiddenServiceSet.has(s)) {
        hiddenServiceSet.add(s);
        hiddenServices.push(s);
      }
    }
  }

  const customServices = [];
  const seenCustom = new Set();
  if (Array.isArray(input?.customServices)) {
    for (const entry of input.customServices) {
      if (customServices.length >= 100) break;
      const carrier = String(entry?.carrier || '').trim().toLowerCase();
      const label = String(entry?.label || entry?.name || '').replace(/[\u0000-\u001F\u007F<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
      const code = String(entry?.code || label).replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 80);
      if (!EASYPOST_CARRIER_SET.has(carrier) || !label) continue;
      const key = serviceKey(carrier, code || label);
      if (!key || seenCustom.has(key)) continue;
      seenCustom.add(key);
      customServices.push({carrier, code: code || label, label});
    }
  }

  return {
    version: 1,
    hiddenCarriers,
    hiddenServices,
    customServices,
    updatedAt: Number.isFinite(input?.updatedAt) ? input.updatedAt : null,
  };
}

/**
 * Returns all known EasyPost services for a carrier (built-in + custom + live-discovered),
 * each with its normalized key and enabled boolean.
 */
export function listServicesForCarrier(carrier, config = null, discoveredQuotes = []) {
  const c = String(carrier || '').trim().toLowerCase();
  const cfg = normalizeEasyPostServicesConfig(config || {});
  const hiddenCarrier = cfg.hiddenCarriers.includes(c);
  const hiddenSet = new Set(cfg.hiddenServices);
  const byKey = new Map();

  for (const def of DEFAULT_EASYPOST_SERVICES) {
    if (def.carrier !== c) continue;
    const key = serviceKey(c, def.label);
    const codeKey = serviceKey(c, def.code);
    byKey.set(key, {
      carrier: c,
      code: def.code,
      label: def.label,
      key,
      codeKey,
      custom: false,
      enabled: !hiddenCarrier && !hiddenSet.has(key) && !hiddenSet.has(codeKey),
    });
  }

  for (const cust of cfg.customServices) {
    if (cust.carrier !== c) continue;
    const key = serviceKey(c, cust.label);
    const codeKey = serviceKey(c, cust.code);
    if (byKey.has(key)) continue;
    byKey.set(key, {
      carrier: c,
      code: cust.code,
      label: cust.label,
      key,
      codeKey,
      custom: true,
      enabled: !hiddenCarrier && !hiddenSet.has(key) && !hiddenSet.has(codeKey),
    });
  }

  for (const q of Array.isArray(discoveredQuotes) ? discoveredQuotes : []) {
    if (String(q?.carrier || '').toLowerCase() !== c) continue;
    const label = String(q.serviceName || q.service || '').trim();
    const code = String(q.service || label).trim();
    if (!label) continue;
    const key = serviceKey(c, label);
    const codeKey = serviceKey(c, code);
    const already = [...byKey.values()].some(v => v.key === key || v.codeKey === codeKey || v.key === codeKey || v.codeKey === key);
    if (already) continue;
    byKey.set(key, {
      carrier: c,
      code,
      label,
      key,
      codeKey,
      custom: false,
      discovered: true,
      enabled: !hiddenCarrier && !hiddenSet.has(key) && !hiddenSet.has(codeKey),
    });
  }

  return [...byKey.values()];
}

/**
 * Checks whether a returned EasyPost quote should be shown on the Prices & Payment screen.
 */
export function isEasyPostQuoteEnabled(quote, config = null) {
  if (!quote || typeof quote !== 'object') return false;
  const cfg = normalizeEasyPostServicesConfig(config || {});
  const carrier = String(quote.carrier || '').trim().toLowerCase();
  if (cfg.hiddenCarriers.includes(carrier)) return false;
  if (!cfg.hiddenServices.length) return true;
  const hiddenSet = new Set(cfg.hiddenServices);
  const candidates = [
    serviceKey(carrier, quote.serviceName),
    serviceKey(carrier, quote.service),
  ].filter(Boolean);
  for (const cand of candidates) {
    if (hiddenSet.has(cand)) return false;
  }
  // Also match canonical preset alias (e.g. hiding label "USPS Priority Mail" hides EasyPost code "Priority")
  for (const def of DEFAULT_EASYPOST_SERVICES) {
    if (def.carrier !== carrier) continue;
    const defLabelKey = serviceKey(carrier, def.label);
    const defCodeKey = serviceKey(carrier, def.code);
    if (candidates.includes(defLabelKey) || candidates.includes(defCodeKey)) {
      if (hiddenSet.has(defLabelKey) || hiddenSet.has(defCodeKey)) return false;
    }
  }
  return true;
}
