// ShipSimple 3.5 Repeat Shipment ("Ship Again") & Held Draft Label Core
// Pure helpers — never copies old tracking numbers, labels, or paid receipts.

function cleanText(val, max = 120) {
  if (val === undefined || val === null) return '';
  return String(val).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * Converts a saved shipment record into a fresh Shipment Draft input
 * suitable for applyShipmentDraftInput(), stripping all payment/tracking/label fields.
 */
export function buildRepeatShipmentDraft(job) {
  if (!job || typeof job !== 'object') return null;
  const s = job.shipment && typeof job.shipment === 'object' ? job.shipment : job;
  const recipient = s.recipient || job.recipient || {};
  const recipientAddr = recipient.address || s.destination || {};
  const sender = s.sender || job.sender || {};
  const senderAddr = sender.address || {};

  const rawBoxes = Array.isArray(s.packages) && s.packages.length
    ? s.packages
    : Array.isArray(job.packages) && job.packages.length
      ? job.packages
      : (s.weightOz || s.weightLb || s.length) ? [s] : [];

  const packages = rawBoxes.slice(0, 20).map(box => {
    const totalOz = Number.isFinite(box.weightOz) ? Number(box.weightOz) : null;
    const lb = Number.isFinite(box.weightLb)
      ? String(box.weightLb)
      : totalOz !== null
        ? String(Math.floor(totalOz / 16))
        : '';
    const oz = Number.isFinite(box.weightLb) && Number.isFinite(box.weightOz)
      ? String(box.weightOz)
      : totalOz !== null
        ? String(Math.round((totalOz % 16) * 10) / 10)
        : '';
    return {
      weightLb: lb,
      weightOz: oz,
      length: box.length ? String(box.length) : '',
      width: box.width ? String(box.width) : '',
      height: box.height ? String(box.height) : '',
      contents: cleanText(box.contents || s.contents || '', 200),
      declaredValue: Number.isSafeInteger(box.declaredValueCents) && box.declaredValueCents > 0
        ? (box.declaredValueCents / 100).toFixed(2)
        : (box.declaredValue ? String(box.declaredValue) : ''),
      signature: ['none', 'signature', 'adult'].includes(box.signature) ? box.signature : 'none',
    };
  });

  const streetLines = Array.isArray(recipientAddr.streetLines)
    ? recipientAddr.streetLines.map(l => cleanText(l, 120)).filter(Boolean)
    : [cleanText(recipientAddr.street1 || recipientAddr.street || '', 120), cleanText(recipientAddr.street2 || '', 120)].filter(Boolean);

  const senderLines = Array.isArray(senderAddr.streetLines)
    ? senderAddr.streetLines.map(l => cleanText(l, 120)).filter(Boolean)
    : [cleanText(senderAddr.street1 || senderAddr.street || '', 120), cleanText(senderAddr.street2 || '', 120)].filter(Boolean);

  const country = cleanText(recipientAddr.country || s.country || 'US', 2).toUpperCase() || 'US';

  return {
    fields: {
      country,
      destination: cleanText(recipientAddr.postalCode || s.destinationPostalCode || '', 20),
      destinationStreet: streetLines[0] || '',
      destinationStreet2: streetLines[1] || '',
      destinationCity: cleanText(recipientAddr.city || '', 80),
      destinationState: cleanText(recipientAddr.state || '', 40),
      addressType: ['residential', 'commercial', 'poBox'].includes(s.addressType) ? s.addressType : 'residential',
      contents: cleanText(s.contents || packages[0]?.contents || '', 200),
      declaredValue: Number.isSafeInteger(s.declaredValueCents) && s.declaredValueCents > 0
        ? (s.declaredValueCents / 100).toFixed(2)
        : (packages[0]?.declaredValue || ''),
      signature: ['none', 'signature', 'adult'].includes(s.signature) ? s.signature : (packages[0]?.signature || 'none'),
    },
    sender: {
      name: cleanText(sender.name || '', 100),
      phone: cleanText(sender.phone || '', 40),
      address: {
        streetLines: senderLines,
        city: cleanText(senderAddr.city || '', 80),
        state: cleanText(senderAddr.state || '', 40),
        postalCode: cleanText(senderAddr.postalCode || '', 20),
      },
    },
    recipientContact: {
      name: cleanText(recipient.name || '', 100),
      phone: cleanText(recipient.phone || '', 40),
      company: cleanText(recipient.company || '', 100),
      email: cleanText(recipient.email || '', 120),
    },
    packages,
    packing: [],
    manualPrices: [],
  };
}

/**
 * Produces a friendly human-readable label for a held/unfinished shipment draft
 * so clerks immediately know which customer is parked.
 */
export function describeHeldDraft(data) {
  if (!data || typeof data !== 'object') return 'Held customer shipment';
  const sender = cleanText(data.sender?.name || '', 40);
  const recipient = cleanText(data.recipientContact?.name || '', 40);
  const destCity = cleanText(data.fields?.destinationCity || '', 30);
  const destState = cleanText(data.fields?.destinationState || '', 10);
  const destZip = cleanText(data.fields?.destination || '', 14);
  const dest = [destCity, destState].filter(Boolean).join(', ') || destZip;
  if (sender && recipient) return `${sender} → ${recipient}${dest ? ` (${dest})` : ''}`;
  if (recipient) return `To ${recipient}${dest ? ` · ${dest}` : ''}`;
  if (sender) return `From ${sender}${dest ? ` → ${dest}` : ''}`;
  if (dest) return `Package to ${dest}`;
  return 'Held customer shipment';
}
