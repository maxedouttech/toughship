// Interactive, non-blocking Practice Mode spotlight and real-scenario tooltip engine.
// Guides trainees step-by-step on actual counter controls without ever blocking clicks or typing.
import {icon} from './counter-icons.mjs';

const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
};

const isVisible = node => {
  if (!node || !node.isConnected || node.hidden || node.disabled) return false;
  const rect = node.getBoundingClientRect();
  return rect.width > 4 && rect.height > 4 && getComputedStyle(node).visibility !== 'hidden';
};

function resolveScenarioHint({ progress, openDialog }) {
  const active = progress?.active;
  const complete = Boolean(active && progress?.complete);

  // 1. Inside Register Dialog
  if (openDialog?.id === 'register-dialog') {
    const search = document.getElementById('register-search');
    const cashInput = document.getElementById('register-cash-received');
    const payCash = document.getElementById('register-pay-cash');
    const closeBtn = openDialog.querySelector(':scope > .dialog-heading .close-button');
    const returnMailBtn = [...openDialog.querySelectorAll('button')].find(b =>
      /Return to this mailbox/i.test(b.textContent || '')
    );
    const lines = openDialog.querySelectorAll('.register-line');
    const receiptView = openDialog.dataset.registerView === 'receipt';

    if (active === 'items' && !complete) {
      if (lines.length === 0 && isVisible(search)) {
        return {
          id: 'items-1',
          step: 'Step 1 of 2',
          target: search,
          title: 'Scan or type your first item',
          body: 'Type PRACTICE-TAPE and press Enter, or tap "Practice tape" in the product grid below.',
          realWorld: 'At the real counter: handheld USB barcode scanners type straight into this box and press Enter automatically.'
        };
      }
      if (lines.length === 1 && isVisible(search)) {
        return {
          id: 'items-2',
          step: 'Step 2 of 2',
          target: search,
          title: 'Add the second item to the same sale',
          body: 'Now type PRACTICE-MARKER (or tap "Practice marker") to bring the sample total to $3.00.',
          realWorld: 'At the real counter: ask if the customer also needs tape, boxes, or stamps so everything goes on one receipt.'
        };
      }
    }

    if (active === 'cash' && !complete) {
      if (receiptView) return null;
      if (lines.length < 2 && isVisible(search)) {
        return {
          id: 'cash-add',
          step: 'Step 1 of 3',
          target: search,
          title: 'Add the two sample items first',
          body: 'Add Practice tape ($1.00) and Practice marker ($2.00) so the sale totals $3.00.',
          realWorld: 'At the real counter: verify the item list and tax in the middle column before asking for payment.'
        };
      }
      const cashVal = Number.parseFloat((cashInput?.value || '').replace(/[^0-9.]/g, '')) || 0;
      if (cashVal < 5 && isVisible(cashInput)) {
        return {
          id: 'cash-enter',
          step: 'Step 2 of 3',
          target: cashInput,
          title: 'Enter $5.00 cash received',
          body: 'Type 5.00 here (or tap a Quick Cash chip). Notice pressing Enter will NOT charge by accident.',
          realWorld: 'At the real counter: keep the customer’s bill on top of the drawer until you finish counting back their change.'
        };
      }
      if (isVisible(payCash)) {
        return {
          id: 'cash-pay',
          step: 'Step 3 of 3',
          target: payCash,
          title: 'Confirm the pretend cash payment',
          body: 'Click "Record pretend cash payment" to complete the $3.00 sale and check the $2.00 change due.',
          realWorld: 'At the real counter: only a saved receipt confirms payment — never hand out paid postage before checkout finishes.'
        };
      }
    }

    if (active === 'unfinished' && !complete) {
      if (!progress.unfinishedCartId && isVisible(search)) {
        return {
          id: 'unfinished-add',
          step: 'Step 1 of 3',
          target: search,
          title: 'Build a sample sale to pause',
          body: 'Add Practice tape and Practice marker to create an open cart.',
          realWorld: 'At the real counter: every scanned item saves automatically, so stepping away never loses a customer’s cart.'
        };
      }
      if (progress.unfinishedCartId && !progress.closedConfirmed && isVisible(closeBtn)) {
        return {
          id: 'unfinished-close',
          step: 'Step 2 of 3',
          target: closeBtn,
          title: 'Close the Register without paying',
          body: 'Click Close here to return to the counter — your unpaid cart stays safely saved.',
          realWorld: 'At the real counter: use this when a customer walks out to their car to grab another box or check an address.'
        };
      }
    }

    if (active === 'mailbox' && !complete) {
      if (isVisible(returnMailBtn)) {
        return {
          id: 'mailbox-return',
          step: 'Next step',
          target: returnMailBtn,
          title: 'Link this payment back to the mailbox',
          body: 'Click "Return to this mailbox" so ToughShip confirms the paid receipt on the rental.',
          realWorld: 'At the real counter: returning to the mailbox confirms payment and activates or extends the box immediately.'
        };
      }
      const cashVal = Number.parseFloat((cashInput?.value || '').replace(/[^0-9.]/g, '')) || 0;
      if (cashVal < 5 && isVisible(cashInput)) {
        return {
          id: 'mailbox-cash',
          step: 'Register payment',
          target: cashInput,
          title: 'Enter $5.00 pretend cash',
          body: 'Type 5.00 in cash received for the sample mailbox charge.',
          realWorld: 'At the real counter: mailbox rentals and renewals flow through the exact same Register & cash drawer audit log.'
        };
      }
      if (isVisible(payCash)) {
        return {
          id: 'mailbox-pay',
          step: 'Confirm payment',
          target: payCash,
          title: 'Record the pretend mailbox payment',
          body: 'Click here to complete the pretend $5.00 payment, then click "Return to this mailbox".',
          realWorld: 'At the real counter: a linked paid receipt ensures mailbox billing and daily till totals stay 100% reconciled.'
        };
      }
    }

    // Free practice inside Register (no active lesson)
    if (!active && !receiptView) {
      if (lines.length === 0 && isVisible(search)) {
        return {
          id: 'free-reg-scan',
          step: 'Register tip',
          target: search,
          title: 'Try ringing up any practice item',
          body: 'Scan/type a barcode here or tap any product tile below to add items to the cart.',
          realWorld: 'At the real counter: use Quick Cash chips or exact cash for fast checkout, or "Unfinished sales" to park a cart.'
        };
      }
      if (lines.length > 0 && isVisible(cashInput)) {
        return {
          id: 'free-reg-pay',
          step: 'Checkout tip',
          target: cashInput,
          title: 'Practice taking cash & checking change',
          body: 'Enter a pretend cash amount here and click "Record pretend cash payment" to see a sample receipt.',
          realWorld: 'At the real counter: nothing is charged or printed in Practice Mode, so feel free to test discounts and splits too.'
        };
      }
    }
    return null;
  }

  // 2. Inside Mailboxes / Incoming Packages Dialog
  if (openDialog?.id === 'ms-dialog') {
    if (active === 'package' && !complete) {
      const receiveTrack = document.getElementById('ms-receive-tracking');
      const pickupId = document.getElementById('ms-pickup-identity');
      const receiveBtn = [...openDialog.querySelectorAll('button')].find(b =>
        /Receive a package/i.test(b.textContent || '')
      );
      if (isVisible(receiveTrack) && !receiveTrack.value.trim()) {
        const fillBtn = document.getElementById('practice-lesson-fill');
        return {
          id: 'pkg-fill',
          step: 'Step 1 of 2',
          target: isVisible(fillBtn) ? fillBtn : receiveTrack,
          title: 'Log the incoming package details',
          body: 'Use "Fill sample text" (or enter tracking, customer, and shelf) then click "Save received package".',
          realWorld: 'At the real counter: scanning the carrier barcode auto-detects UPS, FedEx, USPS, or DHL and records shelf custody.'
        };
      }
      if (isVisible(pickupId)) {
        return {
          id: 'pkg-pickup',
          step: 'Step 2 of 2',
          target: pickupId.closest('label') || pickupId,
          title: 'Verify ID & hand back the package',
          body: 'Check the sample ID confirmation box, then click "Record completed pickup".',
          realWorld: 'At the real counter: always check photo ID and authorized pickup names before releasing a held parcel.'
        };
      }
      if (!progress.packageId && isVisible(receiveBtn)) {
        return {
          id: 'pkg-open-form',
          step: 'Step 1 of 2',
          target: receiveBtn,
          title: 'Start receiving a package',
          body: 'Click "+ Receive a package" to log an incoming carrier parcel onto a shelf.',
          realWorld: 'At the real counter: logging packages immediately lets staff answer "Is my package here?" in seconds.'
        };
      }
    }

    if (active === 'mailbox' && !complete) {
      const leaseName = document.getElementById('ms-lease-name');
      const newLeaseBtn = document.getElementById('ms-new-lease');
      const payInReg = openDialog.querySelector('#ms-rental-next button');
      const renewBtn = [...openDialog.querySelectorAll('button')].find(b =>
        /Renew rental/i.test(b.textContent || '')
      );
      if (isVisible(leaseName) && !leaseName.value.trim()) {
        const fillBtn = document.getElementById('practice-lesson-fill');
        return {
          id: 'mb-fill',
          step: 'Step 1 of 4',
          target: isVisible(fillBtn) ? fillBtn : leaseName,
          title: 'Fill the sample mailbox rental',
          body: 'Click "Fill sample text", check the authorization box, then save to prepare the $5.00 charge.',
          realWorld: 'At the real counter: USPS Form 1583 requires two forms of valid ID before activating a CMRA mailbox.'
        };
      }
      if (isVisible(payInReg)) {
        return {
          id: 'mb-pay',
          step: progress.rentalPaid ? 'Step 4 of 4' : 'Step 2 of 4',
          target: payInReg,
          title: 'Send this mailbox charge to Register',
          body: 'Click "Pay in register" to collect the pretend $5.00 payment and link the receipt automatically.',
          realWorld: 'At the real counter: collecting rental & renewal payments in Register keeps your daily till and A/R exact.'
        };
      }
      if (progress.rentalPaid && !progress.renewalChargeId && isVisible(renewBtn)) {
        return {
          id: 'mb-renew',
          step: 'Step 3 of 4',
          target: renewBtn,
          title: 'Practice renewing the mailbox',
          body: 'Click "Renew rental" and prepare the $5.00 renewal payment.',
          realWorld: 'At the real counter: renewing extends the existing lease dates without losing mailbox history or ID records.'
        };
      }
      if (!progress.leaseId && isVisible(newLeaseBtn)) {
        return {
          id: 'mb-start',
          step: 'Step 1 of 4',
          target: newLeaseBtn,
          title: 'Open a new sample mailbox rental',
          body: 'Click here to assign sample Mailbox 101 to a customer.',
          realWorld: 'At the real counter: available mailboxes appear on the Mailbox Wall so you can pick a size with the customer.'
        };
      }
    }
    return null;
  }

  // Leave a completed lesson's instructions visible until the trainee leaves it.
  if (openDialog || complete) return null;

  if (active) {
    const openBtn = document.getElementById('practice-lesson-open');
    if (isVisible(openBtn)) {
      return {
        id: 'lesson-launch-' + active + '-' + (progress.action || ''),
        step: 'Next lesson action',
        target: openBtn,
        title: progress.title || 'Continue your practice lesson',
        body: progress.instruction || 'Click here to jump straight to the next step.',
        realWorld: 'Everything in Practice Mode uses sample data — your real store sales, customers, and printers are completely untouched.'
      };
    }
    return null;
  }

  // End-to-End Practice Shipment walkthrough on the main counter!
  const step = document.body.dataset.counterStep || '1';
  if (step === '1') {
    const senderName = document.getElementById('counter-sender-name');
    const recipName = document.getElementById('counter-recipient-name');
    const fillExample = document.getElementById('practice-fill-example');
    const nextBtn = document.getElementById('station-next');
    if (senderName && !senderName.value.trim() && recipName && !recipName.value.trim() && isVisible(fillExample)) {
      return {
        id: 'ship-1-fill',
        step: 'Shipping Walkthrough · 1/3',
        target: fillExample,
        title: 'Try an end-to-end practice shipment',
        body: 'Click "Fill a sample two-box shipment" to load realistic sender, recipient, and 2 packed boxes — or type your own.',
        realWorld: 'At the real counter: typing the ZIP code auto-fills City and State, or open "Use a saved or copied address" for repeat customers.'
      };
    }
    if (isVisible(nextBtn)) {
      return {
        id: 'ship-1-next',
        step: 'Shipping Walkthrough · 1/3',
        target: nextBtn,
        title: 'Addresses look good — move to Boxes',
        body: 'Verify both customer names and street addresses, then click "Continue to boxes".',
        realWorld: 'At the real counter: double-check apartment/suite numbers and residential vs. business delivery to avoid carrier correction fees.'
      };
    }
  } else if (step === '2') {
    const weightLb = document.getElementById('weightLb');
    const nextBtn = document.getElementById('station-next');
    const hasWeight = Number.parseFloat(weightLb?.value || '0') > 0;
    if (!hasWeight && isVisible(weightLb)) {
      return {
        id: 'ship-2-weight',
        step: 'Shipping Walkthrough · 2/3',
        target: weightLb,
        title: 'Weigh and measure the packed box',
        body: 'Enter the packed pounds/ounces and outside L × W × H inches. Watch the live DIM weight bar update automatically.',
        realWorld: 'At the real counter: always round dimensions up to the next whole inch — carriers bill the higher of actual weight or DIM weight.'
      };
    }
    if (isVisible(nextBtn)) {
      return {
        id: 'ship-2-next',
        step: 'Shipping Walkthrough · 2/3',
        target: nextBtn,
        title: 'Check optional packing charges, then compare prices',
        body: 'Add any store box or packing labor if needed, then click "Continue to prices".',
        realWorld: 'At the real counter: adding packing charges here bundles them cleanly with shipping on the customer’s single Register total.'
      };
    }
  } else if (step === '3') {
    const manualReg = document.getElementById('station-manual-register');
    const reviewLabel = document.getElementById('review-label');
    const selectBtn = document.querySelector('#rate-options .select-quote:not(:disabled), .carrier-card .select-quote:not(:disabled)');
    if (isVisible(manualReg)) {
      return {
        id: 'ship-3-reg',
        step: 'Shipping Walkthrough · 3/3',
        target: manualReg,
        title: 'Send this shipment to the Register',
        body: 'Click here to add the marked-up shipping total to the Register and take pretend payment.',
        realWorld: 'At the real counter: always collect payment in the Register BEFORE buying or printing carrier labels.'
      };
    }
    if (isVisible(reviewLabel)) {
      return {
        id: 'ship-3-buy',
        step: 'Shipping Walkthrough · 3/3',
        target: reviewLabel,
        title: 'Review & preview sample labels',
        body: 'Click here to finish checkout and inspect the on-screen sample 4 × 6 label preview.',
        realWorld: 'At the real counter: verify every tracking number and destination label physically before handing boxes to the driver.'
      };
    }
    if (isVisible(selectBtn)) {
      return {
        id: 'ship-3-pick',
        step: 'Shipping Walkthrough · 3/3',
        target: selectBtn,
        title: 'Choose a shipping rate for the customer',
        body: 'Compare transit speed and customer price (with store markup included), then choose a service.',
        realWorld: 'At the real counter: quote the customer-facing total (never your raw wholesale carrier cost) and confirm delivery expectations.'
      };
    }
  }
  return null;
}

export function initPracticeTooltips({ getProgress, isAllowed } = {}) {
  let enabled = true;
  let dismissedId = null;
  let currentTarget = null;
  let currentHintId = null;
  let stopped = false;
  let rafId = 0;

  const tip = el('aside', undefined, 'pl-tooltip');
  tip.id = 'practice-spotlight-tip';
  tip.setAttribute('role', 'note');
  tip.setAttribute('aria-label', 'Practice hint');
  tip.hidden = true;

  function clearHighlight() {
    if (currentTarget) {
      currentTarget.classList.remove('pl-spotlight-target');
      currentTarget = null;
    }
  }

  function hide() {
    clearHighlight();
    tip.hidden = true;
    currentHintId = null;
  }

  function placeTip(target, host) {
    if (!target || !isVisible(target)) {
      tip.hidden = true;
      return;
    }
    // The shelf already shows the full instruction. Keep its action hint in
    // the row so a floating tip cannot cover the barcode and lesson menus.
    if (target.id === 'practice-lesson-open' && target.closest('.pl-actions')) {
      if (target.nextElementSibling !== tip) target.after(tip);
      tip.dataset.arrow = 'none';
      tip.hidden = false;
      return;
    }
    if (tip.parentElement !== host) host.append(tip);
    tip.hidden = false;

    const r = target.getBoundingClientRect();
    const tw = Math.min(340, window.innerWidth - 24);
    tip.style.width = tw + 'px';
    const th = tip.offsetHeight || 148;
    const pad = 12;

    // Choose best placement without overlapping target: prefer below, then above, then right/left
    let top;
    let left;
    let arrow = 'top';

    if (r.bottom + pad + th <= window.innerHeight - 10) {
      top = r.bottom + pad;
      left = Math.max(12, Math.min(r.left, window.innerWidth - tw - 12));
      arrow = 'top';
    } else if (r.top - pad - th >= 10) {
      top = r.top - pad - th;
      left = Math.max(12, Math.min(r.left, window.innerWidth - tw - 12));
      arrow = 'bottom';
    } else if (r.right + pad + tw <= window.innerWidth - 10) {
      top = Math.max(12, Math.min(r.top, window.innerHeight - th - 12));
      left = r.right + pad;
      arrow = 'left';
    } else {
      top = Math.max(12, Math.min(window.innerHeight - th - 12, r.bottom + 8));
      left = Math.max(12, window.innerWidth - tw - 12);
      arrow = 'none';
    }

    tip.dataset.arrow = arrow;
    tip.style.top = Math.round(top) + 'px';
    tip.style.left = Math.round(left) + 'px';
  }

  function renderContent(hint) {
    tip.replaceChildren();
    const head = el('div', undefined, 'pl-tip-head');
    const stepBadge = el('span', hint.step, 'pl-tip-step');
    const dismiss = el('button', 'Got it', 'pl-tip-dismiss');
    dismiss.type = 'button';
    dismiss.addEventListener('click', () => {
      dismissedId = hint.id;
      const target = currentTarget;
      hide();
      if (target?.id === 'practice-lesson-open') target.focus({preventScroll:true});
    });
    head.append(stepBadge, dismiss);
    if (hint.target.id === 'practice-lesson-open') {
      tip.append(head);
      return;
    }

    const title = el('strong', hint.title, 'pl-tip-title');
    const body = el('p', hint.body, 'pl-tip-body');

    const realBox = el('div', undefined, 'pl-tip-real');
    realBox.append(icon('help', 15), el('span', hint.realWorld));

    tip.append(head, title, body, realBox);
  }

  function update() {
    if (stopped) return;
    if (!enabled || !isAllowed?.()) {
      hide();
      return;
    }
    const openDialogs = [...document.querySelectorAll('dialog[open]')].filter(
      d => d.id !== 'staff-entry-dialog'
    );
    const topDialog = openDialogs.at(-1) || null;
    if (document.getElementById('staff-entry-dialog')?.open) {
      hide();
      return;
    }

    const hint = resolveScenarioHint({ progress: getProgress?.(), openDialog: topDialog });
    if (!hint || !hint.target || !isVisible(hint.target) || hint.id === dismissedId) {
      hide();
      return;
    }

    if (currentTarget !== hint.target) {
      clearHighlight();
      currentTarget = hint.target;
      currentTarget.classList.add('pl-spotlight-target');
    }
    if (currentHintId !== hint.id) {
      currentHintId = hint.id;
      renderContent(hint);
    }
    placeTip(hint.target, topDialog || document.body);
  }

  const schedule = () => {
    if (stopped || rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      update();
    });
  };

  window.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('scroll', schedule, true);
  document.addEventListener('input', schedule, true);
  document.addEventListener('change', schedule, true);
  document.addEventListener('click', schedule, true);

  return {
    update: schedule,
    setEnabled(next) {
      enabled = Boolean(next);
      if (enabled) dismissedId = null;
      schedule();
    },
    isEnabled() {
      return enabled;
    },
    resetDismissed() {
      dismissedId = null;
      schedule();
    },
    stop() {
      stopped = true;
      if (rafId) cancelAnimationFrame(rafId);
      clearHighlight();
      tip.remove();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      document.removeEventListener('input', schedule, true);
      document.removeEventListener('change', schedule, true);
      document.removeEventListener('click', schedule, true);
    }
  };
}
