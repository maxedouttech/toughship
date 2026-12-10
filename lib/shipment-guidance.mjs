export const shipmentGuidance = Object.freeze({
  paymentCheck: 'Staff reported the customer payment, carrier purchase, cost and printing. Check the original payment receipt and carrier records for confirmation.',
  cancelled: 'A manager closed this shipment after checking each carrier label and the customer refund or payment adjustment. No refund or void was submitted when the shipment was closed. Check the original payment receipt and carrier billing for the refund status.',
  completed: 'Carrier website purchase and every printed label confirmed by staff. Saved locally with the receipt or ticket reference and shipment receipt.',
  chargeReview: 'Check the difference against the original payment receipt and the carrier account. Do not buy another label.',
});

// Display guidance saved by older versions without rewriting shipment history or customer text.
const historicalGuidance = new Map([
  [
    'Silver payment, carrier purchase, cost and physical printing are confirmed by staff. They are not verified by Silver or a carrier API.',
    shipmentGuidance.paymentCheck,
  ],
  [
    'A manager closed this paid workflow after checking every carrier label and the Silver refund or adjustment. No refund or void was submitted by ShipSimple. Carrier refunds are not assumed; check carrier billing.',
    shipmentGuidance.cancelled,
  ],
  [
    'Carrier website purchase and every printed label confirmed by staff. Saved locally with the Silver ticket and customer receipt.',
    shipmentGuidance.completed,
  ],
]);

const oldChargeWarning = /^(Carrier charge differs from the estimate: estimate \$\d+\.\d{2}, returned charge \$\d+\.\d{2}\.) Reconcile this difference in Silver and the carrier account\. Do not buy another label\.$/;

export function displayShipmentGuidance(message) {
  if (historicalGuidance.has(message)) return historicalGuidance.get(message);
  if (typeof message !== 'string') return message;
  return message.replace(oldChargeWarning, `$1 ${shipmentGuidance.chargeReview}`);
}
