// ShipSimple 3.3 Day-1 Clerk Easy Mode — Live Next-Step Guide & Plain-English Scenarios (Pure Core)

export const EVERYDAY_SCENARIOS = Object.freeze([
  {
    id: 'dropoff',
    title: 'Customer has an Amazon, UPS, FedEx, or USPS drop-off',
    summary: 'Open Drop-Offs (or just scan the barcode on their package). Prepaid drop-offs are free to receive — only ring up packing or label-printing fees if needed.',
    actionLabel: 'Open Drop-Offs',
    actionKey: 'dropoffs',
    iconName: 'return',
  },
  {
    id: 'ship',
    title: 'Customer wants to ship a box or envelope',
    summary: 'Follow the 4 steps: 1) Enter who & where, 2) Weigh & measure the packed box, 3) Pick the carrier price they want, 4) Take payment in Register.',
    actionLabel: 'Start a Shipment',
    actionKey: 'ship',
    iconName: 'parcel',
  },
  {
    id: 'retail',
    title: 'Customer is buying boxes, tape, copies, or paying a bill',
    summary: 'Open Register to scan items or tap quick buttons. You can take Cash, Card, or Split Cash + Card — nothing is charged until you press Finish.',
    actionLabel: 'Open Register',
    actionKey: 'register',
    iconName: 'register',
  },
  {
    id: 'shredding',
    title: 'Customer wants notary, shredding, passport photos, or fax',
    summary: 'Tap Notary ($15) right inside Register for 1 signature — or open Notary, Shredding & Quick Services for multiple signatures or weighing shredding on the scale.',
    actionLabel: 'Open Notary & Quick Services',
    actionKey: 'shredding',
    iconName: 'stamp',
  },
  {
    id: 'mailbox',
    title: 'Customer is picking up a package or checking their mailbox',
    summary: 'Open Mailboxes to find their box number or waiting shelf packages, log pickup, and hand over their items.',
    actionLabel: 'Open Mailboxes',
    actionKey: 'mailboxes',
    iconName: 'mailbox',
  },
  {
    id: 'reset',
    title: 'Made a mistake or ready for the next customer?',
    summary: 'Don’t worry — nothing is charged or bought until payment finishes. Tap New Shipment to clear the screen cleanly and start fresh.',
    actionLabel: 'Clear Form & Start Fresh',
    actionKey: 'reset',
    iconName: 'refresh',
  },
  {
    id: 'close-store',
    title: 'Close the store at the end of the day',
    summary: 'Walk through the 5-step closing checklist: carrier handoff paperwork, parked Register carts, cash drawer count, Z-Report, and encrypted backup.',
    actionLabel: 'Open Closing Checklist',
    actionKey: 'closing',
    iconName: 'clock',
  },
]);

/**
 * Computes the single clearest plain-English next action for a clerk on the Ship screen.
 */
export function computeNextCounterStep({
  destinationPostal = '',
  senderName = '',
  weightLb = 0,
  weightOz = 0,
  length = 0,
  width = 0,
  height = 0,
  hasSelectedQuote = false,
} = {}) {
  const hasDest = String(destinationPostal ?? '').trim().length >= 3;
  const hasSender = String(senderName ?? '').trim().length >= 1;
  const totalWeight = (Number(weightLb) || 0) + (Number(weightOz) || 0) / 16;
  const hasDims = (Number(length) || 0) > 0 && (Number(width) || 0) > 0 && (Number(height) || 0) > 0;

  if (!hasDest) {
    return {
      step: 1,
      totalSteps: 3,
      title: 'Step 1 of 3: Enter where the package is going',
      instruction: hasSender
        ? 'Great start! Now enter the destination ZIP / postal code (or tap Walk-In Line if the customer already typed it).'
        : 'Type the sender’s name and destination ZIP code — or tap Walk-In Line if the customer checked in on the tablet.',
      ctaLabel: 'Jump to Address',
      focusId: hasSender ? 'destination' : 'counter-sender-name',
      action: 'focus',
    };
  }

  if (totalWeight <= 0 || !hasDims) {
    return {
      step: 2,
      totalSteps: 3,
      title: 'Step 2 of 3: Weigh & measure the packed box',
      instruction: totalWeight <= 0
        ? 'Put the packed box on the scale (or type its pounds & ounces), then enter Length × Width × Height in inches.'
        : 'Weight is in! Now enter the box’s outside Length, Width, and Height in inches.',
      ctaLabel: totalWeight <= 0 ? 'Enter Weight' : 'Enter Box Size',
      focusId: totalWeight <= 0 ? 'weightLb' : 'length',
      action: 'focus',
    };
  }

  if (!hasSelectedQuote) {
    return {
      step: 3,
      totalSteps: 3,
      title: 'Step 3 of 3: Compare & choose a shipping price',
      instruction: 'Package details look good! Tap Continue to shipping prices and pick the carrier speed the customer wants.',
      ctaLabel: 'Go to Prices',
      focusId: 'carriers-title',
      action: 'prices',
    };
  }

  return {
    step: 3,
    totalSteps: 3,
    title: 'Ready! Ring up in Register & print label',
    instruction: 'Price is chosen! Open Register to take cash or card from the customer, then print the shipping label.',
    ctaLabel: 'Open Register',
    focusId: 'station-register',
    action: 'register',
  };
}
