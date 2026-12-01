// ShipSimple 3.0 Pure Barcode & Tracking Classifier (Global Scan-Anything Engine)

function verifyGs1CheckDigit(digits) {
  if (!/^\d+$/.test(digits)) return false;
  const len = digits.length;
  if (![8, 12, 13, 14].includes(len)) return false;
  let sum = 0;
  for (let i = 0; i < len - 1; i++) {
    const n = digits.charCodeAt(i) - 48;
    const fromRight = len - 2 - i;
    sum += fromRight % 2 === 0 ? n * 3 : n;
  }
  const check = (10 - (sum % 10)) % 10;
  return check === digits.charCodeAt(len - 1) - 48;
}

/**
 * Parses ANSI MH10.8.2 2D PDF417 carrier shipping label barcodes (FedEx / UPS)
 * Format starts with "[)>\x1e01\x1d" (or ASCII substitute "[)>01") and GS (\x1d) separated fields.
 */
export function parseCarrier2dBarcode(raw) {
  const input = String(raw ?? '');
  if (!input.startsWith('[)>')) return null;
  const fields = input.split(/[\x1d\x1e\x04|]/).map(s => s.trim()).filter(Boolean);
  let tracking = '';
  let carrier = '';
  let carrierName = '';
  let postalCode = '';
  let serviceCode = '';

  for (const f of fields) {
    if (!tracking && /^1Z[0-9A-Z]{16}$/i.test(f)) {
      tracking = f.toUpperCase();
      carrier = 'ups';
      carrierName = 'UPS';
    } else if (!tracking && /^(?:96\d{18,20}|\d{12}|\d{15}|\d{20})$/.test(f) && !/^01\d{2}$/.test(f)) {
      tracking = f;
      carrier = 'fedex';
      carrierName = 'FedEx';
    } else if (!carrier && /^(?:FDX|FDE|FXG|FEDEX)$/i.test(f)) {
      carrier = 'fedex';
      carrierName = 'FedEx';
    } else if (!carrier && /^(?:UPSN|UPS)$/i.test(f)) {
      carrier = 'ups';
      carrierName = 'UPS';
    } else if (!postalCode && /^(?:\d{5}(?:-\d{4})?)$/.test(f)) {
      postalCode = f;
    } else if (!serviceCode && /^[A-Z0-9]{2,4}$/.test(f) && ['01', '02', '03', '92', 'XS', '2DA', 'GND'].includes(f)) {
      serviceCode = f;
    }
  }

  if (!tracking) return null;
  if (!carrier) {
    carrier = tracking.startsWith('1Z') ? 'ups' : 'fedex';
    carrierName = carrier === 'ups' ? 'UPS' : 'FedEx';
  }
  return {
    kind: 'tracking',
    format: 'pdf417_2d',
    carrier,
    carrierName,
    raw: input,
    normalized: tracking,
    postalCode,
    serviceCode,
    route: 'tracking',
    label: `${carrierName} 2D PDF417 Label`,
  };
}

/**
 * Classifies any scanned barcode string into a deterministic counter route:
 * - tracking (ups | fedex | usps | dhl | 2D PDF417)
 * - receipt (ShipSimple receipt number)
 * - mailbox (mailbox number / MB- / BOX-)
 * - retail (UPC-A / EAN-13 / EAN-8 / SKU)
 */
export function classifyBarcode(raw) {
  const input = String(raw ?? '').trim();
  if (!input) return {kind: 'unknown', raw: '', normalized: '', label: 'Empty scan'};

  const parsed2d = parseCarrier2dBarcode(input);
  if (parsed2d) return parsed2d;

  const compact = input.replace(/[\s-]+/g, '').toUpperCase();
  const digitsOnly = input.replace(/\D/g, '');

  // 1. ShipSimple Receipt reference (e.g. R-20261130-001, SS-1042)
  if (/^(?:R|SS|RCPT)-[A-Z0-9-]{4,28}$/i.test(input.trim())) {
    return {
      kind: 'receipt',
      raw: input,
      normalized: input.trim().toUpperCase(),
      route: 'register_receipt',
      label: 'ShipSimple Receipt',
    };
  }

  // 2. Mailbox shortcut (e.g. MB-101, BOX-204, #101)
  const mbMatch = input.trim().match(/^(?:MB|BOX|PMB)[-\s#]?(\d{1,5}[A-Z]?)$|^#(\d{1,5}[A-Z]?)$/i);
  if (mbMatch) {
    const boxNumber = (mbMatch[1] || mbMatch[2]).toUpperCase();
    return {
      kind: 'mailbox',
      raw: input,
      normalized: boxNumber,
      boxNumber,
      route: 'mailbox',
      label: `Mailbox #${boxNumber}`,
    };
  }

  // 3. UPS Tracking (1Z + 16 alphanumeric)
  if (/^1Z[0-9A-Z]{16}$/.test(compact)) {
    return {
      kind: 'tracking',
      carrier: 'ups',
      carrierName: 'UPS',
      raw: input,
      normalized: compact,
      route: 'tracking',
      label: 'UPS Tracking',
    };
  }

  // 4. USPS GS1-128 with 420+ZIP5 or 420+ZIP9 routing prefix (30-34 digits)
  if (/^420\d{5}(9[1-5]\d{18,22})$/.test(digitsOnly)) {
    const tracking = digitsOnly.replace(/^420\d{5}/, '');
    return {
      kind: 'tracking',
      carrier: 'usps',
      carrierName: 'USPS',
      raw: input,
      normalized: tracking,
      route: 'tracking',
      label: 'USPS Tracking (GS1-128)',
    };
  }
  if (/^420\d{9}(9[1-5]\d{18,22})$/.test(digitsOnly)) {
    const tracking = digitsOnly.replace(/^420\d{9}/, '');
    return {
      kind: 'tracking',
      carrier: 'usps',
      carrierName: 'USPS',
      raw: input,
      normalized: tracking,
      route: 'tracking',
      label: 'USPS Tracking (GS1-128)',
    };
  }

  // 5. USPS Domestic 20-22 digits starting with 91/92/93/94/95, or S10 International (EA123456789US)
  if (/^9[1-5]\d{18,21}$/.test(digitsOnly) || /^[A-Z]{2}\d{9}[A-Z]{2}$/.test(compact)) {
    return {
      kind: 'tracking',
      carrier: 'usps',
      carrierName: 'USPS',
      raw: input,
      normalized: digitsOnly.length >= 20 ? digitsOnly : compact,
      route: 'tracking',
      label: 'USPS Tracking',
    };
  }

  // 6. FedEx SmartPost / Ground 96... (20-22 digits) or Door Tag DT... or 34-digit barcode ending in 12/15
  if (/^96\d{18,20}$/.test(digitsOnly) || /^DT\d{12}$/.test(compact)) {
    return {
      kind: 'tracking',
      carrier: 'fedex',
      carrierName: 'FedEx',
      raw: input,
      normalized: digitsOnly.length >= 20 ? digitsOnly : compact,
      route: 'tracking',
      label: 'FedEx Tracking',
    };
  }
  if (/^\d{34}$/.test(digitsOnly)) {
    const extracted = digitsOnly.slice(-12);
    return {
      kind: 'tracking',
      carrier: 'fedex',
      carrierName: 'FedEx',
      raw: input,
      normalized: extracted,
      route: 'tracking',
      label: 'FedEx 2D/Code-128 Tracking',
    };
  }
  if (/^\d{15}$/.test(digitsOnly) || (/^\d{20}$/.test(digitsOnly) && !digitsOnly.startsWith('9'))) {
    return {
      kind: 'tracking',
      carrier: 'fedex',
      carrierName: 'FedEx',
      raw: input,
      normalized: digitsOnly,
      route: 'tracking',
      label: 'FedEx Tracking',
    };
  }

  // 7. DHL Express (JD01... piece ID or 10-digit waybill)
  if (/^JD\d{14,20}$/.test(compact) || /^\d{10}$/.test(digitsOnly)) {
    return {
      kind: 'tracking',
      carrier: 'dhl',
      carrierName: 'DHL',
      raw: input,
      normalized: compact,
      route: 'tracking',
      label: 'DHL Tracking',
    };
  }

  // 8. Retail UPC-A (12 digits) / EAN-13 / EAN-8 (check GS1 check digit before assuming FedEx 12-digit)
  if ((digitsOnly.length === 12 || digitsOnly.length === 13 || digitsOnly.length === 8) && verifyGs1CheckDigit(digitsOnly)) {
    return {
      kind: 'retail',
      raw: input,
      normalized: digitsOnly,
      route: 'register_item',
      label: digitsOnly.length === 12 ? 'Retail UPC-A Barcode' : digitsOnly.length === 13 ? 'Retail EAN-13 Barcode' : 'Retail EAN-8 Barcode',
    };
  }

  // 9. 12-digit non-UPC numeric -> FedEx Express/Ground tracking
  if (/^\d{12}$/.test(digitsOnly)) {
    return {
      kind: 'tracking',
      carrier: 'fedex',
      carrierName: 'FedEx',
      raw: input,
      normalized: digitsOnly,
      route: 'tracking',
      label: 'FedEx 12-Digit Tracking',
    };
  }

  // 10. Generic retail SKU / custom box barcode
  if (/^[A-Z0-9._-]{3,40}$/.test(compact)) {
    return {
      kind: 'retail',
      raw: input,
      normalized: compact,
      route: 'register_item',
      label: 'Retail SKU / Box Barcode',
    };
  }

  return {
    kind: 'unknown',
    raw: input,
    normalized: compact,
    route: 'find_anything',
    label: 'General Lookup',
  };
}
