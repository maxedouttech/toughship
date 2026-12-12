import { icon } from './counter-icons.mjs';
import { parseMoneyToCents } from './quote-core.mjs';
import { action, el, input, money } from './register-controls-ui.mjs';
import { calculateSplitTender } from './register-split-tender-core.mjs';

const CASH_WARNING = 'Enter enough cash to cover the customer total.';

// Only the register controller may commit a payment. Each form still goes through
// its employee-bound button handler, then checks for scans awaiting confirmation.
export function createRegisterTenders({ getTotal, deliberateForm, scanPaymentGuard, notice, clearNotice, onPay }) {
  function cashForm() {
    const payment = el('form', undefined, 'register-cash'),
      tender = input('Cash received ($)', 'register-cash-received', { placeholder: '0.00', max: 14 });
    tender.field.inputMode = 'decimal';
    const change = el('p', 'Enter cash to see change.', 'register-change'),
      pay = el('button', 'Finish cash sale', 'primary-button full-width');
    pay.id = 'register-pay-cash';
    pay.type = 'submit';
    const paymentHeading = el('h4', 'Cash');
    paymentHeading.prepend(icon('cash', 24));
    payment.append(paymentHeading);
    tender.field.addEventListener('input', () => {
      const amount = parseMoneyToCents(tender.field.value.trim());
      change.textContent =
        amount === null
          ? 'Enter an amount such as 20.00.'
          : amount < getTotal()
            ? `${money(getTotal() - amount)} still needed`
            : `Change to give: ${money(amount - getTotal())}`;
      if (amount !== null && amount >= getTotal()) clearNotice(CASH_WARNING);
    });
    const cashEntry = el('div', undefined, 'register-cash-entry'),
      cashHelp = el('div', undefined, 'register-cash-help');
    const setCashAmount = cents => {
      tender.field.value = String(Math.trunc(cents / 100)) + '.' + String(cents % 100).padStart(2, '0');
      tender.field.dispatchEvent(new Event('input', { bubbles: true }));
      tender.field.focus();
    };
    const exactCash = action(
      'Exact cash',
      () => setCashAmount(getTotal()),
      'secondary-button register-exact-cash'
    );
    exactCash.id = 'register-exact-cash';
    const quickBills = el('div', undefined, 'register-quick-bills');
    quickBills.setAttribute('role', 'group');
    quickBills.setAttribute('aria-label', 'Quick cash bills');
    for (const dollars of [5, 10, 20, 50, 100]) {
      const bill = action(
        '$' + dollars,
        () => setCashAmount(dollars * 100),
        'secondary-button register-quick-bill',
        'Set cash received to $' + dollars
      );
      bill.dataset.cashBill = String(dollars);
      quickBills.append(bill);
    }
    cashHelp.append(change, exactCash);
    cashEntry.append(tender.wrap, cashHelp);
    payment.append(cashEntry, quickBills, pay);
    deliberateForm(payment, pay, () => {
      if (!scanPaymentGuard()) return;
      const tenderedCents = parseMoneyToCents(tender.field.value.trim());
      if (tenderedCents === null || tenderedCents < getTotal()) {
        notice(CASH_WARNING, true);
        tender.field.focus();
        return;
      }
      onPay({ tenderType: 'cash', tenderedCents });
    });
    return payment;
  }

  // This calculator only previews a balance. Never reuse the real split payment's cash input.
  function cardBalanceCalculator() {
    const splitCalc = el('details');
    splitCalc.className = 'register-split-helper';
    splitCalc.append(el('summary', 'Cash + Card calculator (estimate only)'));
    const splitBox = el('div', undefined, 'register-split-box'),
      suggestedSplit = getTotal() > 200 ? (Math.floor(getTotal() / 2) / 100).toFixed(2) : '1.00',
      splitCash = input('Cash portion ($)', 'register-card-calculator-cash', {
        placeholder: suggestedSplit,
        max: 14,
      });
    splitCash.field.dataset.money = 'usd';
    splitCash.field.inputMode = 'decimal';
    const splitResult = el(
      'p',
      'Enter a cash amount to estimate the balance. Pay by card uses the full sale total.',
      'field-hint'
    );
    splitResult.setAttribute('role', 'status');
    splitCash.field.addEventListener('input', () => {
      const c = parseMoneyToCents(splitCash.field.value.trim());
      const res = calculateSplitTender({
        totalCents: getTotal(),
        cashCents: c === null ? 0 : c,
        secondMethod: 'card',
      });
      splitResult.textContent = res.valid ? res.summary : res.reason;
    });
    splitBox.append(splitCash.wrap, splitResult);
    splitCalc.append(splitBox);
    return splitCalc;
  }

  function customerCheck() {
    const checks = el('details');
    checks.append(el('summary', 'Customer is paying by check'));
    const checkForm = el('form'),
      reference = input('Check number', 'register-check-number', { max: 80 }),
      finish = el('button', 'Record check payment', 'secondary-button full-width');
    finish.type = 'submit';
    checkForm.append(
      reference.wrap,
      el(
        'p',
        'Accept and check the physical payment using the store’s policy. This records the check; it does not verify bank clearance.',
        'field-hint'
      ),
      finish
    );
    deliberateForm(checkForm, finish, () => {
      if (!scanPaymentGuard()) return;
      if (!reference.field.value.trim()) {
        notice('Enter the check number.', true);
        reference.field.focus();
        return;
      }
      onPay({
        tenders: [
          { method: 'check', amountCents: getTotal(), reference: reference.field.value.trim() },
        ],
      });
    });
    checks.append(checkForm);
    return checks;
  }

  function checkAndCashForm(needsDrawerCount) {
    const details = el('details', undefined, 'register-split-payment');
    details.append(el('summary', 'Pay part by check and part in cash'));
    if (needsDrawerCount) {
      details.append(
        el(
          'p',
          'Open and count this register’s cash drawer before taking part of a payment in cash.',
          'field-hint'
        )
      );
      return details;
    }
    const form = el('form'),
      check = input('Check amount ($)', 'register-split-check', { max: 14 }),
      reference = input('Check number', 'register-split-reference', { max: 80 }),
      cash = input('Cash received ($)', 'register-split-cash', { max: 14 }),
      change = el('p', 'Enter both amounts to see the cash still needed and any change.', 'register-change'),
      save = el('button', 'Finish split payment', 'secondary-button full-width');
    save.type = 'submit';
    check.field.inputMode = cash.field.inputMode = 'decimal';
    function update() {
      const checkCents = parseMoneyToCents(check.field.value.trim()),
        cashCents = parseMoneyToCents(cash.field.value.trim());
      if (checkCents === null || cashCents === null) {
        change.textContent = 'Enter both amounts, such as 10.00.';
        return;
      }
      if (checkCents > getTotal()) {
        change.textContent = 'The check cannot be more than the sale total.';
        return;
      }
      const remaining = getTotal() - checkCents - cashCents;
      change.textContent =
        remaining > 0 ? `${money(remaining)} more cash needed` : `Cash change to give: ${money(-remaining)}`;
    }
    check.field.addEventListener('input', update);
    cash.field.addEventListener('input', update);
    form.append(
      check.wrap,
      reference.wrap,
      cash.wrap,
      change,
      el(
        'p',
        'Check the physical check using the store’s policy. Change is returned from the cash portion only.',
        'field-hint'
      ),
      save
    );
    deliberateForm(form, save, () => {
      if (!scanPaymentGuard()) return;
      const checkCents = parseMoneyToCents(check.field.value.trim()),
        cashCents = parseMoneyToCents(cash.field.value.trim());
      if (
        checkCents === null ||
        cashCents === null ||
        checkCents <= 0 ||
        cashCents <= 0 ||
        checkCents > getTotal() ||
        checkCents + cashCents < getTotal() ||
        !reference.field.value.trim()
      ) {
        notice('Enter a valid check amount and number, plus enough cash for the rest of the sale.', true);
        (checkCents === null || checkCents <= 0 || checkCents > getTotal()
          ? check.field
          : !reference.field.value.trim()
            ? reference.field
            : cash.field
        ).focus();
        return;
      }
      onPay({
        tenders: [
          { method: 'check', amountCents: checkCents, reference: reference.field.value.trim() },
          { method: 'cash', amountCents: cashCents },
        ],
      });
    });
    details.append(form);
    return details;
  }

  return function appendTenders(checkout, { allowCheck, needsDrawerCount }) {
    checkout.append(cashForm());
    checkout.append(cardBalanceCalculator());
    if (allowCheck) checkout.append(customerCheck(), checkAndCashForm(needsDrawerCount));
  };
}
