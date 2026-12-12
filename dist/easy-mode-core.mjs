// ToughShip 3.3 Day-1 Clerk Easy Mode — Live Next-Step Guide & Plain-English Scenarios (Pure Core)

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
    summary: 'Enter both addresses, weigh and measure each box, then choose a service and review payment on Prices & payment.',
    actionLabel: 'Start a Shipment',
    actionKey: 'ship',
    iconName: 'parcel',
  },
  {
    id: 'retail',
    title: 'Customer is buying boxes, tape, copies, or paying a bill',
    summary: 'Open Register to scan items or tap quick buttons. Choose Cash or Card for the full balance. The cash and card calculator only estimates amounts. It does not record cash or reduce the card charge.',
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

// Follow the visible station step. Values alone cannot tell which panel is active.
export function computeNextCounterStep({step = 1, missingAddress, boxes = [], automatic, hasSelectedQuote} = {}) {
  const guide = (title, instruction, ctaLabel, action, focusId) => ({
    step, totalSteps: 3, title: `Step ${step} of 3 · ${title}`, instruction, ctaLabel, action, focusId,
  });
  if (step === 1) {
    return missingAddress
      ? guide('Addresses', missingAddress.message, 'Go to field', 'focus', missingAddress.id)
      : guide('Addresses', 'Check the sender and recipient details before weighing the boxes.', 'Continue to boxes', 'boxes');
  }
  if (step === 2) {
    for (const [index, box] of boxes.entries()) {
      const field = Number(box.weightLb) * 16 + Number(box.weightOz) > 0
        ? ['length', 'width', 'height'].find(key => !(Number(box[key]) > 0))
        : 'weightLb';
      if (!field) continue;
      const weight = field === 'weightLb';
      return guide('Boxes', weight ? `Weigh box ${index + 1} or enter pounds and ounces.` :
        `Enter the outside ${field} of box ${index + 1} in inches.`, weight ? 'Enter weight' : 'Enter size',
        'focus', `packages.${index}.${field}`);
    }
    return guide('Boxes', 'Check packaging and any customs details before comparing prices.',
      automatic ? 'Find prices' : 'Continue to prices', 'prices');
  }
  if (hasSelectedQuote) {
    return guide('Prices & payment', 'Review the selected service and total, then check payment status.',
      'Review payment', 'payment');
  }
  return guide('Prices & payment', automatic ? 'Compare available services and select a shipping price.' :
    'Enter the carrier website cost and select the service for this shipment.', 'Go to prices', 'compare');
}
