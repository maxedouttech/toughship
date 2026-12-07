const unavailable = () => Object.assign(
  new Error('The file could not be downloaded. Check the connection and try Download again.'),
  {status: 503, code: 'FILE_DOWNLOAD_UNAVAILABLE'}
);
const changed = () => Object.assign(
  new Error('This reply is not the expected file. Nothing was downloaded. Try Download again.'),
  {code: 'FILE_DOWNLOAD_INVALID'}
);
const tooLarge = () => Object.assign(
  new Error('This file is too large to download here. Ask the owner for help.'),
  {code: 'FILE_DOWNLOAD_TOO_LARGE'}
);
const cleanName = value => String(value || 'ToughShip-download')
  .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 180) || 'ToughShip-download';

/** Fetch a bounded file from this register. The caller owns authorization and view identity. */
export async function readLocalFile(route, {
  filename,
  expectedTypes,
  maxBytes = 1024 * 1024,
  timeoutMs = 20000,
  isCurrent = () => true,
  signal,
  fetchImpl = globalThis.fetch,
  baseUrl = globalThis.location?.href
} = {}) {
  if (!isCurrent()) return null;
  const url = new URL(route, baseUrl);
  if (url.origin !== new URL(baseUrl).origin || !url.pathname.startsWith('/api/')) throw changed();
  if (!Array.isArray(expectedTypes) || !expectedTypes.length || !Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw TypeError('Downloads need an expected file type and bounded size.');
  }

  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  combined.throwIfAborted();
  let response;
  try {
    response = await fetchImpl(url.href, {
      method: 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: combined
    });
  } catch (error) {
    if (!isCurrent()) return null;
    if (signal?.aborted) throw error;
    throw unavailable();
  }

  if (!isCurrent()) {
    await response.body?.cancel().catch(() => {});
    return null;
  }
  if (!response.ok) {
    const error = unavailable();
    error.status = response.status;
    error.message = 'The file could not be downloaded. Reopen this screen and try Download again.';
    try {
      const body = await response.json();
      if (typeof body?.error === 'string' && body.error.length > 0 && body.error.length <= 1000) error.message = body.error;
    } catch { /* A non-JSON error response keeps the fallback message. */ }
    throw error;
  }

  const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!expectedTypes.includes(type)) throw changed();
  const length = response.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes)) throw tooLarge();

  const reader = response.body?.getReader();
  if (!reader) throw changed();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      combined.throwIfAborted();
      if (!isCurrent()) {
        await reader.cancel();
        return null;
      }
      const next = await reader.read();
      if (next.done) break;
      total += next.value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw tooLarge();
      }
      chunks.push(next.value);
    }
  } catch (error) {
    if (!isCurrent()) return null;
    if (error.code === 'FILE_DOWNLOAD_TOO_LARGE' || signal?.aborted) throw error;
    throw unavailable();
  } finally {
    reader.releaseLock();
  }

  if (!isCurrent()) return null;
  if (!total || (length !== null && Number(length) !== total)) throw changed();
  const disposition = response.headers.get('content-disposition') || '';
  const savedName = filename || disposition.match(/filename="([^"]+)"/i)?.[1] || disposition.match(/filename=([^;\s]+)/i)?.[1];
  return {blob: new Blob(chunks, {type}), filename: cleanName(savedName)};
}

/** Hand a ready file to the browser and release its temporary URL after it starts the download. */
export function saveBlob(filename, blob) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  try {
    link.href = url;
    link.download = filename;
    link.hidden = true;
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export function saveCsv(filename, text) {
  saveBlob(filename, new Blob([text], {type: 'text/csv;charset=utf-8'}));
}

export async function downloadLocalFile(route, options = {}) {
  const file = await readLocalFile(route, options);
  if (!file || options.isCurrent?.() === false) return false;
  saveBlob(file.filename, file.blob);
  return true;
}
