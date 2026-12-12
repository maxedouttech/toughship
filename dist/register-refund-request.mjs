// The refund action is a deliberate button click, not a native form submission.
// Validate every field, including adjacent lines with a negative or partial unit.
export function selectedRefundLines(fields) {
  const lines = [];
  for (const { id, input, remaining } of fields) {
    const quantity = Number(input.value);
    if (input.validity?.badInput || !Number.isSafeInteger(quantity) || quantity < 0 || quantity > remaining) {
      input.focus();
      throw new Error(`Enter a whole quantity from 0 to ${remaining} for this item.`);
    }
    if (quantity > 0) lines.push({ lineId: id, quantity });
  }
  return lines;
}

// These checks run before the register writes a refund or sends one to a reader.
// A network failure, processor error or request conflict is never a rejection here.
const rejectedBeforeSave = new Set([
  'REGISTER_INVALID',
  'REGISTER_INVALID_AMOUNT',
  'REGISTER_INVALID_QUANTITY',
  'REGISTER_INVALID_REFUND',
  'REGISTER_REFUND_EXCEEDS_SALE',
  'REGISTER_SHIPPING_CHECK_REQUIRED',
  'REGISTER_TILL_REQUIRED',
  'REGISTER_TILL_CASH_SHORT',
]);

// Only the cash path guarantees that approval failure precedes the payout.
// Card settlement can report an approval change AFTER the provider refunded.
function cashApprovalRejected(payload, error) {
  return payload.method === 'cash' && error.status === 409 &&
    ['REGISTER_APPROVAL_CHANGED', 'REGISTER_APPROVER_CHANGED', 'STAFF_APPROVER_CHANGED'].includes(error.code);
}

export function createRegisterRefundRequest({ requestId, submit, read }) {
  const pendingBySale = new Map();

  function receiptOpened(record) {
    const saleId = record.id || record.saleId;
    const pending = pendingBySale.get(saleId);
    if (pending && record.refunds?.some(saved => saved.requestId === pending.requestId))
      pendingBySale.delete(saleId);
  }

  async function save(record, payload, viewCurrent) {
    const saleId = record.id || record.saleId;
    const fingerprint = JSON.stringify({ saleId, ...payload });
    const pending = pendingBySale.get(saleId);
    if (pending && pending.fingerprint !== fingerprint)
      throw new Error('Check the earlier refund in Saved sales before changing its items or amount.');
    const own = pending ?? { saleId, fingerprint, requestId: requestId() };
    const current = () => pendingBySale.get(saleId) === own && viewCurrent();
    // Until the response arrives, an employee switch can also hide the result.
    pendingBySale.set(saleId, own);
    try {
      const result = await submit(own, payload);
      if (!current()) throw new Error(
        'The employee changed. The original refund must be checked in Saved sales before money is returned.'
      );
      pendingBySale.delete(saleId);
      return result;
    } catch (error) {
      if (!current()) throw error;
      const staleCashApproval = cashApprovalRejected(payload, error);
      if (!pending && (own.awaitingApproval || staleCashApproval ||
          (error.status >= 400 && error.status < 500 && rejectedBeforeSave.has(error.code)))) {
        pendingBySale.delete(saleId);
        throw error;
      }
      // One missing result does not prove a pending processor request failed.
      // Keep the original request ID for any retry, even after a failed lookup.
      let saved;
      try {
        saved = await read(saleId, own.requestId);
      } catch (lookupError) {
        // After a lost cash reply, require both a definitive rejection of the
        // identical retry and a confirmed missing record before reapproval.
        if (staleCashApproval && lookupError.code === 'REGISTER_REFUND_NOT_FOUND' &&
            lookupError.status === 404 && current()) pendingBySale.delete(saleId);
        throw error;
      }
      if (!saved || !current()) throw error;
      pendingBySale.delete(saleId);
      return saved;
    }
  }

  return { receiptOpened, save };
}
