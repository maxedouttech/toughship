import {drawDesignerBitmap} from './label-designer-logo.mjs';
import {privateViewIdentity} from './private-view-scope.mjs';

const captions = {
  ready: 'Ready to print',
  printing: 'Sending to Windows',
  queued: 'Sent to Windows — check the physical label',
  unknown: 'Check Windows and the physical printer',
  failed: 'Print needs attention'
};

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = String(text);
  if (cls) node.className = cls;
  return node;
}

function button(text, action, primary = false) {
  const node = el('button', text, 'psl-button' + (primary ? ' psl-primary' : ''));
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

export function initPackageShelfLabels({api, getContext, openPackage} = {}) {
  if (!document.getElementById('psl-style')) {
    const css = el('link');
    css.id = 'psl-style';
    css.rel = 'stylesheet';
    css.href = new URL('./package-shelf-labels-ui.css', import.meta.url).href;
    document.head.append(css);
  }

  const dialog = el('dialog', undefined, 'psl-dialog');
  dialog.id = 'psl-dialog';
  dialog.setAttribute('aria-labelledby', 'psl-title');
  const head = el('header', undefined, 'psl-head');
  const title = el('h2', 'Package shelf label');
  title.id = 'psl-title';
  title.tabIndex = -1;
  const close = button('Close', () => dialog.close());
  head.append(title, close);
  const body = el('div', undefined, 'psl-body');
  const status = el('p', '', 'psl-status');
  status.tabIndex = -1;
  status.setAttribute('role', 'status');
  const content = el('div');
  body.append(status, content);
  dialog.append(head, body);
  document.body.append(dialog);

  let view, timer, active;
  const call = (path, payload, method = 'POST') => api('/api/package-shelf-labels' + path, payload, method);

  function viewer() {
    const state = getContext()?.state;
    if (!state) return null;
    const {staff, manager} = state;
    if (Number.isFinite(staff?.current?.expiresAt) && staff.current.expiresAt <= Date.now()) return null;
    const clerk = !staff?.signInRequired && staff?.current && staff.current.expiresAt > Date.now();
    const owner = manager?.unlocked === true && staff?.ownerUnlocked !== false &&
      (!Number.isFinite(manager.expiresAt) || manager.expiresAt > Date.now());
    if (staff?.enabled && !clerk && !owner) return null;
    return privateViewIdentity(state);
  }
  const current = scope => !!scope && view === scope && dialog.open && scope.viewer === viewer();

  function message(text, error = false) {
    status.classList.toggle('psl-error', error);
    status.setAttribute('role', error ? 'alert' : 'status');
    status.textContent = text;
  }

  function setBusy(scope) {
    active = scope;
    dialog.setAttribute('aria-busy', String(!!scope));
    close.disabled = content.inert = !!scope;
  }

  function clear() {
    clearInterval(timer);
    view = null;
    setBusy(null);
    content.replaceChildren();
    message('');
  }

  function checkAccess() {
    if (!view || current(view)) return;
    clear();
    if (dialog.open) dialog.close();
  }

  function goBack(scope, label = 'Back to package record') {
    return button(label, () => {
      if (!current(scope)) return;
      dialog.close();
      openPackage?.(scope.packageId);
    });
  }

  async function run(scope, action) {
    if (active || !current(scope)) return;
    setBusy(scope);
    let focus;
    try {
      focus = await action();
    } catch (error) {
      if (!current(scope)) return;
      const checking = !!scope.jobId;
      const retry = button(checking ? 'Check saved print result' : 'Retry preview',
        () => run(scope, () => checking ? readJob(scope) : load(scope)), true);
      // Neither an old checkbox nor the first-print action can survive a failed read.
      content.replaceChildren(retry, goBack(scope));
      message((checking ? 'Check the saved result and Windows queue before printing. ' : '') +
        (error.message || 'The shelf label could not be checked.'), true);
      focus = retry;
    } finally {
      if (active === scope) {
        setBusy(null);
        if (current(scope)) focus?.focus();
        else checkAccess();
      }
    }
  }

  async function load(scope) {
    message('Opening the saved package…');
    let data = await call('?packageId=' + encodeURIComponent(scope.packageId), undefined, 'GET');
    if (!current(scope)) return;
    if (data.package.status !== 'received') {
      message('This package has already left active custody. Open its saved history.', true);
      const back = goBack(scope, 'Open package history');
      content.replaceChildren(back);
      return back;
    }
    if (!data.job?.current) {
      data = await call('/preview', {requestId:scope.previewId, packageId:scope.packageId});
      if (!current(scope)) return;
    }
    return show(scope, data);
  }

  async function readJob(scope) {
    message('Checking the saved print result…');
    const data = await call('/jobs/' + scope.jobId, undefined, 'GET');
    if (current(scope)) return show(scope, data);
  }

  async function submit(scope, reprint) {
    scope.request ??= {requestId:crypto.randomUUID(), confirmed:true, reprint, printerChecked:reprint};
    message('Sending one shelf label…');
    let data;
    try {
      data = await call('/jobs/' + scope.jobId + '/print', scope.request);
    } catch (error) {
      if (!current(scope)) return;
      // Read back the original job. Never send another print during recovery.
      const focus = await readJob(scope);
      if (current(scope) && scope.request) message(error.message || 'Check Windows before retrying the same print.', true);
      return focus;
    }
    if (!current(scope)) return;
    scope.request = null;
    return show(scope, data);
  }

  function show(scope, {job, printer}) {
    if (job.packageId !== scope.packageId || (scope.jobId && job.id !== scope.jobId))
      throw Error('The saved label did not match this package. Open the current package record.');
    scope.jobId = job.id;
    // Once Windows has a recorded attempt, a deliberate extra copy must have
    // a new ID and fresh confirmation. Missing attempts keep their original ID.
    if (scope.request && job.attempts.some(attempt => attempt.id === scope.request.requestId))
      scope.request = null;
    const needs = job.requiresQueueCheck;
    if (scope.request && scope.request.reprint !== needs) scope.request = null;
    message('');
    const section = el('section', undefined, 'psl-result');
    const image = el('figure', undefined, 'psl-preview');
    const picture = el('img');
    picture.decoding = 'sync';
    picture.width = job.page.width;
    picture.height = job.page.height;
    picture.alt = 'Complete 4 by 6 inch incoming-package shelf label, including the barcode and NOT POSTAGE footer';
    image.append(picture, el('figcaption', 'Complete 4 × 6 label · exact saved print pixels · text prints in CAPITAL letters.'));
    const info = el('div', undefined, 'psl-info');
    const heading = !job.current ? 'Previous shelf label' : needs ? 'Check the saved print result' : 'Check, then print one label';
    info.append(el('h3', heading), el('p', job.source.customerName, 'psl-name'),
      el('p', 'Shelf: ' + job.source.shelf, 'psl-location'), el('p', job.source.trackingNumber),
      el('p', job.code, 'psl-code'), el('p', captions[job.status] || job.status, 'psl-note'),
      el('p', 'This identifies a package stored here. It is NOT POSTAGE. Scanning opens the record without releasing the package or collecting money.'));
    section.append(image, info);
    const bitmap = drawDesignerBitmap(job.page);
    picture.src = bitmap.toDataURL('image/png');
    content.replaceChildren(section);
    if (!job.current) {
      const back = goBack(scope, 'Open current package record');
      info.append(el('p', 'This package was moved, corrected or released. Check the current record before making a new label.', 'psl-warning'), back);
      return back;
    }
    const review = el('label', undefined, 'psl-check');
    const input = el('input');
    input.type = 'checkbox';
    input.id = 'psl-reviewed';
    review.append(input, el('span', needs ?
      'I checked the Windows queue and physical printer. I need one more copy.' :
      'I checked the complete label and want one copy.'));
    const print = button(needs ? 'Print one more copy' : 'Print one label on Zebra', () => {
      if (!canPrint()) return;
      void run(scope, () => submit(scope, needs));
    }, true);
    print.id = 'psl-print';
    const refresh = button('Check saved print result', () => run(scope, () => readJob(scope)));
    const ready = () => current(scope) && content.contains(picture) && printer.ready &&
      job.status !== 'printing' && picture.complete && picture.naturalWidth === job.page.width &&
      picture.naturalHeight === job.page.height;
    const canPrint = () => ready() && input.checked;
    const update = () => {
      input.disabled = !ready();
      print.disabled = !canPrint();
    };
    picture.addEventListener('load', update);
    picture.addEventListener('error', () => {
      if (!current(scope) || !content.contains(picture)) return;
      message('The complete preview could not be displayed. Check the saved result before printing.', true);
      update();
    });
    input.addEventListener('change', update);
    update();
    if (!printer.ready) info.append(el('p', 'The owner must finish and physically test the 4 × 6 Zebra setup before printing.', 'psl-warning'));
    if (scope.request) message('No saved result for the original attempt yet. Check Windows and the physical printer before retrying.', true);
    info.append(review, print, refresh, goBack(scope));
    return needs || scope.request ? refresh : title;
  }

  async function open({packageId} = {}) {
    if (active) return;
    clear();
    const identity = viewer();
    if (!identity) return;
    const scope = view = {packageId, viewer:identity, previewId:crypto.randomUUID()};
    if (!dialog.open) dialog.showModal();
    title.focus();
    timer = setInterval(checkAccess, 500);
    await run(scope, () => load(scope));
  }

  async function lookup(code) {
    const identity = viewer();
    if (!identity) throw Error('Sign in before looking up a shelf label.');
    const result = await call('/lookup', {code:code.trim().toUpperCase()});
    if (viewer() !== identity) throw Error('Access changed. Scan the label again.');
    return result;
  }

  for (const name of ['cancel','shipsimple:request-back'])
    dialog.addEventListener(name, event => { if (active) event.preventDefault(); });
  dialog.addEventListener('close', () => { if (!dialog.open) clear(); });
  document.addEventListener('shipsimple:staff-needed', () => {
    if (view) { clear(); dialog.close(); }
  });
  for (const name of ['shipsimple:staff','shipsimple:manager','shipsimple:state'])
    document.addEventListener(name, checkAccess);
  return {open, lookup};
}
