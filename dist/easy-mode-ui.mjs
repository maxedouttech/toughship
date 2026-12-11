// ToughShip 3.3 Day-1 Clerk Easy Mode UI — Quick-Start Strip, Live Next-Step Coach & "How Do I...?" Helper
import {icon} from './counter-icons.mjs';
import {EVERYDAY_SCENARIOS} from './easy-mode-core.mjs';

const EASY_MODE_KEY = 'shipsimple-330-easy-mode';

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
}

export function initEasyModeUI({
  shipmentGuide,
  openDropoffs,
  openRegister,
  openMailboxes,
  openShredding,
  openClosing,
  openReset,
  announce,
} = {}) {
  if (document.getElementById('ss3-how-do-i-dialog')) return null;

  const css = el('link');
  css.rel = 'stylesheet';
  css.href = new URL('./easy-mode-ui.css', import.meta.url).href;
  document.head.append(css);

  let easyMode = true;
  try {
    const saved = localStorage.getItem(EASY_MODE_KEY);
    if (saved === 'false') easyMode = false;
  } catch { /* ignore */ }

  function applyEasyMode() {
    document.body.classList.toggle('ss3-easy-mode', easyMode);
    if (modeToggleBtn) {
      modeToggleBtn.textContent = easyMode ? 'Easy Mode: ON (Click for Compact)' : 'Easy Mode: OFF (Click to Turn On)';
    }
  }

  function runAction(key) {
    if (key === 'ship') {
      focusShipment();
    } else if (key === 'dropoffs') {
      openDropoffs?.();
    } else if (key === 'register') {
      openRegister?.();
    } else if (key === 'mailboxes') {
      openMailboxes?.();
    } else if (key === 'shredding') {
      openShredding?.();
    } else if (key === 'closing') {
      openClosing?.();
    } else if (key === 'reset') {
      if (typeof openReset === 'function') openReset();
      else document.getElementById('new-package')?.click();
    }
  }

  // 1. Big 4-Card "What is the customer here for?" Quick-Start Strip
  const quickStart = el('section');
  quickStart.id = 'ss3-quickstart';
  quickStart.setAttribute('aria-label', 'Quick start everyday jobs');

  const qsHead = el('div', undefined, 'qs3-head');
  qsHead.append(el('h2', 'What is the customer here for today?'));
  const qsHeadActions = el('div', undefined, 'qs3-head-actions');
  const openHelpBtn = el('button', 'Step-by-step help', 'qs3-mini-btn');
  openHelpBtn.type = 'button';
  openHelpBtn.addEventListener('click', () => openHowDoI());
  const hideBtn = el('button', 'Hide guide', 'qs3-mini-btn');
  hideBtn.type = 'button';
  hideBtn.title = 'Switch to Compact Mode (you can turn Easy Mode back on anytime from How Do I…?)';
  hideBtn.addEventListener('click', () => {
    easyMode = false;
    try { localStorage.setItem(EASY_MODE_KEY, 'false'); } catch { /* ignore */ }
    applyEasyMode();
    announce?.('Easy Mode hidden. Click How Do I…? anytime to bring it back.');
  });
  qsHeadActions.append(openHelpBtn, hideBtn);
  qsHead.append(qsHeadActions);

  const qsGrid = el('div', undefined, 'qs3-grid');
  qsGrid.id = 'qs3-jobs';
  const jobsToggle = el('button', 'Hide jobs', 'qs3-mini-btn');
  jobsToggle.type = 'button';
  jobsToggle.setAttribute('aria-controls', qsGrid.id);
  jobsToggle.setAttribute('aria-expanded', 'true');
  qsHeadActions.prepend(jobsToggle);
  function setJobsVisible(visible) {
    qsGrid.hidden = !visible;
    jobsToggle.textContent = visible ? 'Hide jobs' : 'Show jobs';
    jobsToggle.setAttribute('aria-expanded', String(visible));
    quickStart.classList.toggle('qs3-collapsed', !visible);
  }
  jobsToggle.addEventListener('click', () => setJobsVisible(qsGrid.hidden));
  function focusShipment() {
    if (document.querySelector('dialog[open]')) return;
    if (easyMode) setJobsVisible(false);
    shipmentGuide?.focus();
  }
  const cards = [
    {key: 'ship', iconName: 'parcel', title: 'Ship a Package', desc: 'Weigh, pick a price & print label'},
    {key: 'dropoffs', iconName: 'return', title: 'Drop-Off / Return', desc: 'Amazon, UPS, FedEx or USPS label'},
    {key: 'register', iconName: 'register', title: 'Ring Up a Sale', desc: 'Notary, boxes, tape, shredding or payment'},
    {key: 'mailboxes', iconName: 'mailbox', title: 'Mailbox / Pickup', desc: 'Hand out a waiting package or mail'},
  ];
  for (const c of cards) {
    const btn = el('button', undefined, 'qs3-card');
    btn.type = 'button';
    btn.dataset.qsAction = c.key;
    const textWrap = el('div');
    textWrap.append(el('strong', c.title), el('span', c.desc));
    btn.append(icon(c.iconName, 26), textWrap);
    btn.addEventListener('click', () => runAction(c.key));
    qsGrid.append(btn);
  }
  quickStart.append(qsHead, qsGrid);

  // 2. Live "What To Do Next" Counter Coach Bar
  const coachBar = el('section');
  coachBar.id = 'ss3-next-step-bar';
  coachBar.setAttribute('role', 'status');
  coachBar.setAttribute('aria-live', 'polite');

  const coachLeft = el('div', undefined, 'ns3-left');
  const coachDots = el('div', undefined, 'ns3-dots');
  const dotEls = [1, 2, 3].map(() => el('span', undefined, 'ns3-dot'));
  coachDots.append(...dotEls);
  const coachText = el('div');
  const coachTitle = el('strong', '');
  const coachDesc = el('p', '');
  coachText.append(coachTitle, coachDesc);
  coachLeft.append(coachDots, coachText);

  const coachCta = el('button', 'Jump to Address', 'primary-button');
  coachCta.type = 'button';
  coachBar.append(coachLeft, coachCta);

  coachCta.addEventListener('click', () => {
    setJobsVisible(false);
    shipmentGuide?.advance();
  });

  function refreshCoach() {
    const currentStep = shipmentGuide?.read();
    if (!currentStep) return;
    if (coachTitle.textContent !== currentStep.title) coachTitle.textContent = currentStep.title;
    if (coachDesc.textContent !== currentStep.instruction) coachDesc.textContent = currentStep.instruction;
    if (coachCta.textContent !== currentStep.ctaLabel) coachCta.textContent = currentStep.ctaLabel;
    dotEls.forEach((dot, i) => {
      dot.classList.toggle('is-done', i + 1 < currentStep.step);
      dot.classList.toggle('is-now', i + 1 === currentStep.step);
    });
  }

  const mainShell = document.querySelector('main.shell');
  const intro = mainShell?.querySelector('.intro');
  if (intro) {
    intro.before(quickStart);
    intro.after(coachBar);
  } else if (mainShell) {
    mainShell.prepend(quickStart, coachBar);
  }

  // The station publishes after updating the visible panels, including on draft restore.
  document.addEventListener('shipsimple:shipment-step', refreshCoach);
  document.getElementById('package-form')?.addEventListener('change', refreshCoach);
  document.getElementById('station-new-shipment')?.addEventListener('click', focusShipment);
  document.getElementById('confirm-reset')?.addEventListener('click', () => requestAnimationFrame(focusShipment));

  // 3. Plain-English "How Do I...?" Helper Dialog
  const dialog = el('dialog');
  dialog.id = 'ss3-how-do-i-dialog';
  dialog.setAttribute('aria-labelledby', 'hdi-title');

  const head = el('div', undefined, 'hdi-head');
  const hTitle = el('h2');
  hTitle.id = 'hdi-title';
  hTitle.append(icon('help', 22), el('span', 'How Do I…? (Plain-English Counter Guide)'));
  const closeBtn = el('button', 'Close', 'secondary-button');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => dialog.close());
  head.append(hTitle, closeBtn);

  const body = el('div', undefined, 'hdi-body');

  const toggleCard = el('div', undefined, 'hdi-toggle-card');
  const toggleText = el('div');
  toggleText.append(
    el('strong', 'New to the counter? Keep Easy Mode turned on.'),
    el('div', 'Shows the 4 everyday quick-start buttons, live step-by-step guide, and hides keyboard shortcut clutter.'),
  );
  const modeToggleBtn = el('button', 'Easy Mode: ON', 'primary-button');
  modeToggleBtn.type = 'button';
  modeToggleBtn.addEventListener('click', () => {
    easyMode = !easyMode;
    try { localStorage.setItem(EASY_MODE_KEY, String(easyMode)); } catch { /* ignore */ }
    applyEasyMode();
    announce?.(easyMode ? 'Easy Mode enabled.' : 'Compact Mode enabled.');
  });
  toggleCard.append(toggleText, modeToggleBtn);

  const list = el('div', undefined, 'hdi-list');
  for (const sc of EVERYDAY_SCENARIOS) {
    const card = el('article', undefined, 'hdi-card');
    const left = el('div', undefined, 'hdi-card-left');
    const txt = el('div');
    txt.append(el('h3', sc.title), el('p', sc.summary));
    left.append(icon(sc.iconName, 24), txt);
    const go = el('button', sc.actionLabel + ' →', 'secondary-button');
    go.type = 'button';
    go.addEventListener('click', () => {
      dialog.close();
      runAction(sc.actionKey);
    });
    card.append(left, go);
    list.append(card);
  }

  body.append(toggleCard, list);
  dialog.append(head, body);
  document.body.append(dialog);

  function openHowDoI() {
    applyEasyMode();
    if (!dialog.open) dialog.showModal();
  }

  applyEasyMode();
  refreshCoach();

  function toggleEasyMode() {
    easyMode = !easyMode;
    try { localStorage.setItem(EASY_MODE_KEY, String(easyMode)); } catch { /* ignore */ }
    applyEasyMode();
    announce?.(easyMode ? 'Easy Mode enabled.' : 'Compact Mode enabled.');
    return easyMode;
  }

  return {
    openHowDoI,
    focusShipment,
    refreshCoach,
    isEasyMode: () => easyMode,
    toggleEasyMode,
  };
}
