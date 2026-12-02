// Keeps the local ToughShip desktop host informed while any ToughShip browser window is open.
// When the last window closes, ToughShip.exe automatically shuts down cleanly unless tray-stay mode is enabled.
let started = false;

export function initDesktopLifecycleClient() {
  if (started) return;
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') return;
  if (!['127.0.0.1', 'localhost'].includes(window.location.hostname)) return;
  started = true;

  let source = null;
  let closing = false;

  function connect() {
    if (closing || source) return;
    try {
      source = new EventSource('/api/lifecycle/client');
      source.onerror = () => {
        if (closing) {
          try { source?.close(); } catch {}
          source = null;
        }
      };
    } catch {
      source = null;
    }
  }

  function notifyClosing() {
    if (closing) return;
    closing = true;
    try { source?.close(); } catch {}
    source = null;
    try {
      navigator.sendBeacon?.('/api/lifecycle/closing');
    } catch {}
  }

  connect();
  window.addEventListener('pagehide', notifyClosing);
  window.addEventListener('beforeunload', notifyClosing);
  window.addEventListener('pageshow', event => {
    if (event.persisted && closing) {
      closing = false;
      connect();
    }
  });
}
