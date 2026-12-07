import test from 'node:test';
import assert from 'node:assert/strict';
import {saveBlob, saveCsv} from '../dist/local-file-download.mjs';

function captureDownload(t, {onClick} = {}) {
  let attached = false;
  let payload;
  let timer;
  const revoked = [];
  const link = {
    click() {
      assert.ok(attached);
      onClick?.();
    },
    remove() { attached = false; }
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement(tag) { assert.equal(tag, 'a'); return link; },
      body: {append(anchor) { assert.equal(anchor, link); attached = true; }}
    }
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
  });
  t.mock.method(URL, 'createObjectURL', blob => { payload = blob; return 'blob:local-export'; });
  t.mock.method(URL, 'revokeObjectURL', url => revoked.push(url));
  t.mock.method(globalThis, 'setTimeout', callback => { timer = callback; });
  return {
    link, revoked,
    payload: () => payload,
    checkCleanup() {
      assert.equal(attached, false);
      assert.deepEqual(revoked, []);
      timer();
      assert.deepEqual(revoked, ['blob:local-export']);
    }
  };
}

test('CSV downloads preserve the file name and exact UTF-8 contents', async t => {
  const download = captureDownload(t);
  const csv = '\uFEFFName,City\r\n"François, Sr.",Montréal\r\n';
  saveCsv('June inventory.csv', csv);
  assert.equal(download.link.download, 'June inventory.csv');
  assert.equal(download.link.href, 'blob:local-export');
  assert.equal(download.link.hidden, true);
  assert.equal(download.payload().type, 'text/csv;charset=utf-8');
  assert.deepEqual(new Uint8Array(await download.payload().arrayBuffer()), new TextEncoder().encode(csv));
  download.checkCleanup();
});

test('a failed download still releases the file without masking the browser error', t => {
  const error = Error('Download interrupted');
  const download = captureDownload(t, {onClick: () => { throw error; }});
  const blob = new Blob([new Uint8Array([0, 1, 255])], {type: 'application/octet-stream'});
  assert.throws(() => saveBlob('label.zpl', blob), error);
  assert.equal(download.payload(), blob);
  download.checkCleanup();
});
