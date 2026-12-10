const el = (tag, text, css) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (css) node.className = css;
  return node;
};

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '0 MB';
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString(undefined, {year: 'numeric', month: 'short', day: 'numeric'});
  } catch {
    return '';
  }
}

function formatCheckedAt(ts) {
  if (!ts) return 'Not checked yet';
  try {
    return 'Checked ' + new Date(ts).toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'});
  } catch {
    return 'Checked recently';
  }
}

function attachLightDismissFallback(dialog) {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  const outside = event => {
    const r = dialog.getBoundingClientRect();
    return event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom;
  };
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', event => {
    pressedOutside = dialog.getAttribute('closedby') !== 'none' && outside(event);
  });
  dialog.addEventListener('pointerup', event => {
    if (pressedOutside && dialog.getAttribute('closedby') !== 'none' && outside(event)) {
      dialog.close();
    }
    pressedOutside = false;
  });
}

export function initOtaUpdates({api, getContext, openManager, announce} = {}) {
  const link = el('link');
  link.rel = 'stylesheet';
  link.href = new URL('./ota-updates-ui.css', import.meta.url).href;
  document.head.append(link);

  const dialog = el('dialog', undefined, 'ota-update-dialog');
  dialog.id = 'ota-update-dialog';
  dialog.setAttribute('closedby', 'any');
  dialog.setAttribute('aria-labelledby', 'ota-update-title');

  const head = el('header', undefined, 'ota-update-head');
  const titleWrap = el('div');
  titleWrap.append(el('p', 'TOUGHSHIP UPDATES', 'ota-update-eyebrow'));
  const title = el('h1', 'Software updates');
  title.id = 'ota-update-title';
  titleWrap.append(title);

  const closeBtn = el('button', '×', 'close-button');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Close software updates');
  closeBtn.addEventListener('click', () => {
    if (!isBusy()) dialog.close();
  });
  head.append(titleWrap, closeBtn);

  const body = el('div', undefined, 'ota-update-body');
  const liveStatus = el('p', '', 'ota-live-status');
  liveStatus.setAttribute('role', 'status');
  liveStatus.setAttribute('aria-live', 'polite');

  dialog.append(head, body);
  document.body.append(dialog);
  attachLightDismissFallback(dialog);

  // Subtle topbar pill shown only when a newer GitHub Release is available
  const topbarPill = el('button', '↑ Update available', 'ota-update-pill');
  topbarPill.id = 'ota-update-pill';
  topbarPill.type = 'button';
  topbarPill.hidden = true;
  topbarPill.addEventListener('click', () => void open({checkNow: false}));
  const settingsBtn = document.getElementById('settings-button');
  if (settingsBtn) settingsBtn.before(topbarPill);

  // Store Setup entry (sits alongside App updates so existing cluster update tests stay intact)
  const managerBtn = el('button', 'Software updates (OTA)', 'secondary-button');
  managerBtn.id = 'manager-ota-updates';
  managerBtn.type = 'button';
  managerBtn.dataset.counterIcon = 'download';
  managerBtn.addEventListener('click', () => {
    const manager = document.getElementById('manager-dialog');
    if (manager?.open) manager.close();
    void open({checkNow: true});
  });
  document.getElementById('manager-app-updates')?.before(managerBtn);

  // More tools shortcut so any user can check version / updates quickly
  const navBtn = el('button', 'Check for updates', 'station-nav-button');
  navBtn.id = 'station-ota-updates';
  navBtn.type = 'button';
  navBtn.dataset.counterIcon = 'download';
  navBtn.addEventListener('click', () => void open({checkNow: true}));
  document.querySelector('#fast-more-tools .fast-more-content')?.append(navBtn);

  let state = null;
  let checking = false;
  let pollTimer = null;

  function isBusy() {
    return checking || Boolean(state?.busy);
  }

  function syncClosePolicy() {
    const locked = Boolean(state?.busy);
    dialog.setAttribute('closedby', locked ? 'none' : 'any');
    closeBtn.disabled = locked;
  }

  function syncTopbarPill() {
    if (state?.updateAvailable && state?.latest?.tag) {
      topbarPill.textContent = `↑ Update ${state.latest.tag}`;
      topbarPill.hidden = false;
    } else {
      topbarPill.hidden = true;
    }
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function startProgressPolling() {
    if (pollTimer) return;
    pollTimer = setInterval(() => {
      void fetchStatus().then(() => {
        if (!state?.busy) stopPolling();
      }).catch(() => {
        // Server may have exited to let the silent installer finish.
        if (state?.state === 'installing') {
          stopPolling();
        }
      });
    }, 450);
  }

  async function fetchStatus({auto = false} = {}) {
    const query = auto ? '?auto=1' : '';
    const data = await api('/api/ota/status' + query, undefined, 'GET');
    state = data;
    syncTopbarPill();
    syncClosePolicy();
    if (dialog.open) render();
    return data;
  }

  async function checkNow() {
    if (isBusy()) return;
    checking = true;
    liveStatus.className = 'ota-live-status';
    liveStatus.textContent = 'Checking GitHub Releases for the latest ToughShip version…';
    if (dialog.open) render();
    try {
      const data = await api('/api/ota/check', {});
      state = data;
      syncTopbarPill();
      if (data.updateAvailable && data.latest?.tag) {
        liveStatus.textContent = `ToughShip ${data.latest.tag} is available to install.`;
      } else {
        liveStatus.textContent = `You're up to date on ToughShip ${data.currentTag || ''}.`;
      }
    } catch (error) {
      liveStatus.className = 'ota-live-status error';
      liveStatus.textContent = error.message || 'Could not check for updates right now.';
    } finally {
      checking = false;
      syncClosePolicy();
      if (dialog.open) render();
    }
  }

  async function installNow() {
    if (isBusy()) return;
    if (state?.managerRequired && !state?.managerUnlocked) {
      liveStatus.className = 'ota-live-status error';
      liveStatus.textContent = 'Unlock Store setup with the owner PIN before installing an update.';
      render();
      return;
    }
    liveStatus.className = 'ota-live-status';
    liveStatus.textContent = `Downloading ToughShip ${state?.latest?.tag || ''} and verifying SHA-256 checksum…`;
    state = {...(state || {}), state: 'downloading', busy: true, progress: {downloadedBytes: 0, totalBytes: state?.latest?.installerSize || 0, percent: 0}};
    syncClosePolicy();
    render();
    startProgressPolling();

    try {
      const data = await api('/api/ota/install', {});
      state = data;
      syncTopbarPill();
      if (data.state === 'installing') {
        stopPolling();
        liveStatus.className = 'ota-live-status';
        liveStatus.textContent = `Installing ToughShip ${data.latest?.tag || ''}… ToughShip will close and reopen automatically.`;
        announce?.(`Installing ToughShip ${data.latest?.tag || ''}. The app will reopen automatically.`);
      }
    } catch (error) {
      stopPolling();
      await fetchStatus().catch(() => {});
      liveStatus.className = 'ota-live-status error';
      liveStatus.textContent = error.message || 'Update could not be installed. You can also download the installer from GitHub Releases.';
    } finally {
      syncClosePolicy();
      if (dialog.open) render();
    }
  }

  function render() {
    body.replaceChildren();
    if (!state) {
      body.append(el('p', 'Loading update status…'));
      return;
    }

    const bar = el('div', undefined, 'ota-update-status-bar');
    const meta = el('div', undefined, 'ota-version-meta');
    meta.append(el('strong', state.currentTag ? `ToughShip ${state.currentTag}` : 'ToughShip'));
    if (state.appBuildVersion) meta.append(el('span', `Build ${state.appBuildVersion}`));
    meta.append(el('span', state.installMode === 'installed' ? 'Windows App' : 'Portable Folder', 'ota-badge'));

    let stateBadge;
    if (state.state === 'installing') {
      stateBadge = el('span', 'Installing…', 'ota-badge available');
    } else if (state.state === 'downloading' || state.state === 'verifying') {
      stateBadge = el('span', state.state === 'verifying' ? 'Verifying SHA-256…' : 'Downloading…', 'ota-badge available');
    } else if (state.updateAvailable) {
      stateBadge = el('span', `Update ${state.latest?.tag || ''} ready`, 'ota-badge available');
    } else if (state.state === 'error') {
      stateBadge = el('span', 'Check needed', 'ota-badge error');
    } else {
      stateBadge = el('span', 'Up to date', 'ota-badge');
    }
    bar.append(meta, stateBadge);
    body.append(bar);

    if (liveStatus.textContent) {
      body.append(liveStatus);
    }

    if (state.state === 'downloading' || state.state === 'verifying' || state.state === 'installing') {
      const card = el('section', undefined, 'ota-card highlight');
      const heading = state.state === 'installing'
        ? `Installing ToughShip ${state.latest?.tag || ''}`
        : state.state === 'verifying'
          ? 'Verifying installer integrity (SHA-256)'
          : `Downloading ToughShip ${state.latest?.tag || ''}`;
      card.append(el('h2', heading));

      const progressWrap = el('div', undefined, 'ota-progress-wrap');
      const barEl = el('progress');
      barEl.max = 100;
      if (state.state === 'downloading' && state.progress?.totalBytes > 0) {
        barEl.value = state.progress.percent || 0;
      } else if (state.state === 'installing' || state.state === 'verifying') {
        barEl.value = 100;
      }
      const pMeta = el('div', undefined, 'ota-progress-meta');
      pMeta.append(
        el('span', state.state === 'installing'
          ? 'Windows installer is running silently…'
          : `${formatBytes(state.progress?.downloadedBytes)} of ${formatBytes(state.progress?.totalBytes || state.latest?.installerSize)}`),
        el('span', state.state === 'installing' ? 'Restarting soon' : `${state.progress?.percent || 0}%`)
      );
      progressWrap.append(barEl, pMeta);
      card.append(progressWrap);
      card.append(el('p', 'Keep this computer on. Your saved sales, customers, API keys, and printer settings stay intact.', 'ota-safety-note'));
      body.append(card);
      return;
    }

    if (state.updateAvailable && state.latest) {
      const card = el('section', undefined, 'ota-card highlight');
      const published = formatDate(state.latest.publishedAt);
      card.append(el('h2', `${state.latest.name || `ToughShip ${state.latest.tag}`}${published ? ' · ' + published : ''}`));
      card.append(el(
        'p',
        state.installMode === 'installed'
          ? 'Install this update in one click. ToughShip verifies the SHA-256 checksum, closes cleanly, updates your app files, and reopens automatically.'
          : 'You are running a portable folder copy. Clicking Install runs the official Windows installer using your same saved store data, or you can open GitHub Releases to download the new portable ZIP.'
      ));

      if (state.latest.notes) {
        const notes = el('pre', state.latest.notes, 'ota-notes');
        card.append(notes);
      }

      const actions = el('div', undefined, 'ota-actions');
      if (state.managerRequired && !state.managerUnlocked) {
        const unlockBtn = el('button', 'Unlock Store setup to install', 'primary-button');
        unlockBtn.type = 'button';
        unlockBtn.autofocus = true;
        unlockBtn.addEventListener('click', () => {
          dialog.close();
          void openManager?.();
        });
        actions.append(unlockBtn);
      } else if (state.canOneClickInstall) {
        const sizeLabel = state.latest.installerSize ? ` (${formatBytes(state.latest.installerSize)})` : '';
        const installBtn = el('button', `Download & Install ${state.latest.tag}${sizeLabel}`, 'primary-button');
        installBtn.type = 'button';
        installBtn.autofocus = true;
        installBtn.disabled = isBusy();
        installBtn.addEventListener('click', () => void installNow());
        actions.append(installBtn);
      }

      const checkBtn = el('button', 'Check again', 'secondary-button');
      checkBtn.type = 'button';
      checkBtn.disabled = isBusy();
      checkBtn.addEventListener('click', () => void checkNow());
      actions.append(checkBtn);

      if (state.latest.htmlUrl) {
        const ghLink = el('a', 'Open GitHub Release ↗', 'ota-release-link');
        ghLink.href = state.latest.htmlUrl;
        ghLink.target = '_blank';
        ghLink.rel = 'noopener noreferrer';
        actions.append(ghLink);
      }

      card.append(actions);
      card.append(el(
        'p',
        'Finish any current customer payment or label print before installing. All store records in %LOCALAPPDATA%\\ShipSimple stay untouched.',
        'ota-safety-note'
      ));
      body.append(card);
    } else {
      const card = el('section', undefined, 'ota-card');
      card.append(el('h2', state.enabled ? 'ToughShip is up to date' : 'Updates paused in test mode'));
      card.append(el(
        'p',
        state.enabled
          ? `Running ToughShip${state.currentTag ? ' ' + state.currentTag : ''} (${formatCheckedAt(state.lastCheckedAt)}). When a new release is published on GitHub, ToughShip can download, verify, and install it in one click.`
          : 'Automatic GitHub Release checks are disabled in this isolated test environment.'
      ));
      const actions = el('div', undefined, 'ota-actions');
      const checkBtn = el('button', checking ? 'Checking…' : 'Check for updates', 'primary-button');
      checkBtn.type = 'button';
      checkBtn.autofocus = true;
      checkBtn.disabled = !state.enabled || isBusy();
      checkBtn.addEventListener('click', () => void checkNow());
      actions.append(checkBtn);

      if (state.releasesUrl) {
        const ghLink = el('a', 'View GitHub Releases ↗', 'ota-release-link');
        ghLink.href = state.releasesUrl;
        ghLink.target = '_blank';
        ghLink.rel = 'noopener noreferrer';
        actions.append(ghLink);
      }
      card.append(actions);
      body.append(card);
    }
  }

  async function open({checkNow: shouldCheck = false} = {}) {
    if (!dialog.open) {
      liveStatus.textContent = '';
      dialog.showModal();
    }
    try {
      await fetchStatus();
      if (shouldCheck && state?.enabled && !state?.busy) {
        await checkNow();
      }
    } catch (error) {
      liveStatus.className = 'ota-live-status error';
      liveStatus.textContent = error.message || 'Could not load update status.';
      render();
    }
  }

  dialog.addEventListener('cancel', event => {
    if (state?.busy) {
      event.preventDefault();
      liveStatus.className = 'ota-live-status';
      liveStatus.textContent = 'Update is in progress. Please wait for installation to finish.';
    }
  });

  dialog.addEventListener('close', () => {
    dialog.returnValue = '';
    if (!state?.busy) stopPolling();
  });

  document.addEventListener('shipsimple:state', () => {
    if (dialog.open && state) {
      const unlocked = getContext?.()?.state?.manager?.unlocked === true;
      if (state.managerUnlocked !== unlocked) {
        state = {...state, managerUnlocked: unlocked};
        render();
      }
    }
  });

  function checkRouteHash() {
    if (window.location.hash === '#software-updates') {
      try {
        history.replaceState(null, '', window.location.pathname + window.location.search);
      } catch {}
      void open({checkNow: true});
    }
  }

  window.addEventListener('hashchange', checkRouteHash);

  // Gentle background check after startup (only queries local /api/ota/status; server skips network in tests)
  setTimeout(() => {
    void fetchStatus({auto: true}).then(data => {
      if (data?.enabled && data?.state === 'checking') {
        setTimeout(() => void fetchStatus().catch(() => {}), 3500);
      }
    }).catch(() => {});
  }, 4000);

  setTimeout(checkRouteHash, 250);

  return {open, checkNow};
}
