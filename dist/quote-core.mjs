/**
 * Pure quote calculations and validation for the ShipSimple counter.
 * Money is integer cents. This module never stores account information or rates.
 */

const MAX_CENTS = BigInt(Number.MAX_SAFE_INTEGER);
const MAX_MARKUP_BASIS_POINTS = 100000; // 1,000% is a sanity bound, not a carrier rule.
const ZIP_PATTERN = /^\d{5}(?:-\d{4})?$/;
const DECIMAL_PATTERN = /^(?:\d+|\d*\.\d+)$/;
export const MAX_PACKAGES = 20;

function decimalText(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).trim();
  return /^(?:\d+|\d*\.\d{1,2})$/.test(text) ? text : null;
}

/** Parse dollars without accepting signs, exponent notation, separators or rounding. */
export function parseMoneyToCents(value) {
  const text = decimalText(value);
  if (text === null) return null;
  const [whole = '', fraction = ''] = text.split('.');
  const cents = BigInt(whole || '0') * 100n + BigInt(fraction.padEnd(2, '0'));
  return cents <= MAX_CENTS ? Number(cents) : null;
}

/** Format integer cents exactly, including values too large for float-based formatting. */
export function formatMoney(cents) {
  if (!Number.isSafeInteger(cents)) return '—';
  const absolute = BigInt(cents < 0 ? -cents : cents);
  const dollars = String(absolute / 100n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fraction = String(absolute % 100n).padStart(2, '0');
  return `${cents < 0 ? '-' : ''}$${dollars}.${fraction}`;
}

function markupBasisPoints(value) {
  const basisPoints = parseMoneyToCents(value);
  return basisPoints !== null && basisPoints <= MAX_MARKUP_BASIS_POINTS ? basisPoints : null;
}

/**
 * Markup is a percentage of carrier cost, followed by a flat fee.
 * The percentage portion rounds once to the nearest cent, with half cents up.
 * markupCents includes both the percentage portion and the flat fee.
 * Empty settings and unsafe totals return null; an explicit zero is valid.
 */
export function calculateQuote(baseCents, markupPercent, flatCents) {
  if (!Number.isSafeInteger(baseCents) || baseCents < 0 ||
      !Number.isSafeInteger(flatCents) || flatCents < 0) return null;
  const basisPoints = markupBasisPoints(markupPercent);
  if (basisPoints === null) return null;
  const percentageCents = (BigInt(baseCents) * BigInt(basisPoints) + 5000n) / 10000n;
  const markupCents = percentageCents + BigInt(flatCents);
  const totalCents = BigInt(baseCents) + markupCents;
  if (totalCents > MAX_CENTS) return null;
  return { baseCents, markupCents: Number(markupCents), totalCents: Number(totalCents) };
}

function localToday() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function validISODate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function nonnegativeNumber(value, blankAsZero = false) {
  if (blankAsZero && (value === undefined || value === null || value === '')) return 0;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).trim();
  if (blankAsZero && text === '') return 0;
  if (!DECIMAL_PATTERN.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

/**
 * Validate shared quoting details, not carrier eligibility. Carrier sites remain
 * authoritative for their limits, contents restrictions, services and final rates.
 * An ISO local date may be passed as the second argument for deterministic checks.
 */
export function validatePackage(input, today = localToday()) {
  const data = input && typeof input === 'object' ? input : {};
  const errors = {};
  const origin = typeof data.origin === 'string' ? data.origin.trim() : '';
  const destination = typeof data.destination === 'string' ? data.destination.trim() : '';
  const country = typeof data.country === 'string' ? data.country.trim().toUpperCase() : '';

  if (!ZIP_PATTERN.test(origin)) errors.origin = 'Enter the store ZIP code, such as 95354 or 95354-1234.';
  if (!/^[A-Z]{2}$/.test(country)) errors.country = 'Choose a destination country.';
  if (country === 'US') {
    if (!ZIP_PATTERN.test(destination)) errors.destination = 'Enter a destination ZIP code, such as 95354 or 95354-1234.';
  } else if (destination && (destination.length > 20 || !/^[A-Za-z0-9][A-Za-z0-9 -]*$/.test(destination))) {
    errors.destination = 'Enter the destination postal code using letters, numbers, spaces or hyphens.';
  }

  const pounds = nonnegativeNumber(data.weightLb, true);
  const ounces = nonnegativeNumber(data.weightOz, true);
  if (pounds === null) errors.weightLb = 'Enter pounds as zero or a positive number.';
  if (ounces === null || ounces >= 16) errors.weightOz = 'Enter ounces from 0 to less than 16.';
  if (pounds !== null && ounces !== null && ounces < 16) {
    if (pounds + ounces / 16 <= 0) errors.weightLb = 'Enter a package weight greater than zero.';
    else if (pounds + ounces / 16 > 10000) errors.weightLb = 'Enter a package weight of 10,000 pounds or less.';
  }

  for (const dimension of ['length', 'width', 'height']) {
    const value = nonnegativeNumber(data[dimension]);
    if (value === null || value <= 0 || value > 1000) {
      errors[dimension] = 'Enter a measurement greater than 0 and no more than 1,000 inches.';
    }
  }

  const shipDate = typeof data.shipDate === 'string' ? data.shipDate : '';
  const comparisonDate = validISODate(today) ? today : localToday();
  if (!validISODate(shipDate)) errors.shipDate = 'Choose a valid ship date.';
  else if (shipDate < comparisonDate) errors.shipDate = 'Choose today or a future ship date.';

  if (data.contents !== undefined && data.contents !== null &&
      (typeof data.contents !== 'string' || data.contents.length > 500 ||
       /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(data.contents))) {
    errors.contents = 'Describe the contents in 500 characters or fewer, using plain text.';
  }

  if (data.declaredValue !== undefined && data.declaredValue !== '' && parseMoneyToCents(data.declaredValue) === null) errors.declaredValue = 'Enter the declared value in USD with up to two decimals, or leave it blank.';
  if (data.packages !== undefined) {
    if (!Array.isArray(data.packages) || data.packages.length < 1 || data.packages.length > MAX_PACKAGES) errors.packages = `Use between 1 and ${MAX_PACKAGES} boxes for the same recipient.`;
    else {
      const fields=['weightLb','weightOz','length','width','height','declaredValue'];
      data.packages.forEach((box,index)=>{
        if (!box || typeof box !== 'object' || Array.isArray(box)) {errors[`packages.${index}`]=`Enter the actual weight and size for Box ${index+1}.`;return;}
        const values=Object.fromEntries(fields.map(key=>[key,box[key]??'']));
        const checked=validatePackage({...data,...values,packages:undefined},comparisonDate);
        for (const key of fields) if(checked.errors[key]) errors[`packages.${index}.${key}`]=`Box ${index+1}: ${checked.errors[key]}`;
        if(index===0) for(const key of fields){
          if(data[key]===undefined)continue;
          const flat=key==='declaredValue'?(data[key]===''?null:parseMoneyToCents(data[key])):nonnegativeNumber(data[key],['weightLb','weightOz'].includes(key));
          const nested=key==='declaredValue'?(values[key]===''?null:parseMoneyToCents(values[key])):nonnegativeNumber(values[key],['weightLb','weightOz'].includes(key));
          if(flat!==nested)errors.packages='Box 1 details changed. Check the box list and find fresh prices.';
        }
      });
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/** Whitelist local store preferences. Account names, passwords and tokens are never copied. */
export function sanitizeSettings(raw) {
  const data = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const enteredOrigin = typeof data.origin === 'string' ? data.origin.trim() : '';
  const origin = ZIP_PATTERN.test(enteredOrigin) ? enteredOrigin : '';
  const basisPoints = markupBasisPoints(data.markupPercent === undefined ? '20' : data.markupPercent);
  const flatCents = parseMoneyToCents(data.flatFee === undefined ? '0.00' : data.flatFee);
  const markupPercent = basisPoints === null ? '' : String(basisPoints / 100);
  const flatFee = flatCents === null ? '' : `${Math.floor(flatCents / 100)}.${String(flatCents % 100).padStart(2, '0')}`;
  const businessName = typeof data.businessName === 'string'
    ? data.businessName.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100)
    : '';
  return {
    origin,
    markupPercent,
    flatFee,
    businessName,
    configured: basisPoints !== null && flatCents !== null,
  };
}
