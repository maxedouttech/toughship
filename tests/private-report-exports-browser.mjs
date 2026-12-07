// Run with runtime/node.exe scripts/test-safety/launch.mjs tests/private-report-exports-browser.mjs.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createQaRunner} from '../scripts/qa/runner.mjs';

const verifyHandoff = async page => {
  const verified = [];
  for (const kind of ['claims', 'analytics']) {
    await page.reload();
    await page.evaluate(async kind => {
      const state = {register: {}, manager: {unlocked: true}, staff: {current: {id: 'first'}}};
      const init = kind === 'claims'
        ? (await import('/claims-ui.mjs')).initClaimsUI
        : (await import('/store-analytics-ui.mjs')).initStoreAnalyticsUI;
      const pending = [];
      async function api(route) {
        const first = state.staff.current.id === 'first';
        if (first) await new Promise(resolve => pending.push(resolve));
        const employee = first ? 'first' : 'second';
        if (route.includes('export') || route.includes('format=csv')) {
          return {filename: employee + '.csv', csv: employee + ',123\r\n'};
        }
        return kind === 'claims'
          ? {claims: [], summary: {total: first ? 7 : 23, openCount: 0}}
          : {filters: {}, summary: {peakHourLabel: employee + ' hour'}};
      }
      const ui = init({api, getContext: () => ({state})});
      const opening = ui.open();
      let fileUrls = 0;
      const makeUrl = URL.createObjectURL.bind(URL);
      URL.createObjectURL = blob => { fileUrls++; return makeUrl(blob); };
      window.handoff = async () => {
        if (pending.length !== 2) throw Error('Expected both a pending view and a pending download');
        state.staff.current = {id: 'second'};
        document.dispatchEvent(new CustomEvent('shipsimple:staff'));
        if (ui.dialog.open) throw Error('Employee switch must close the first view');
        await ui.open();
        const before = ui.dialog.innerText;
        for (const release of pending) release();
        await opening;
        await new Promise(resolve => setTimeout(resolve, 0));
        return {before, after: ui.dialog.innerText, fileUrls};
      };
    }, kind);
    const button = page.getByRole('button', {name: 'Export CSV', exact: true});
    await button.click();
    const result = await page.evaluate(() => window.handoff());
    const expected = kind === 'claims' ? '23 total recorded' : 'second hour';
    if (!result.before.includes(expected) || result.before !== result.after || result.fileUrls !== 0) {
      throw Error(kind + ': an earlier response or CSV escaped its employee view');
    }
    const waiting = page.waitForEvent('download');
    await button.click();
    const download = await waiting;
    const stream = await download.createReadStream();
    let text = '';
    for await (const chunk of stream) text += chunk.toString('utf8');
    if (download.suggestedFilename() !== 'second.csv' || text !== 'second,123\r\n' || await download.failure() !== null) {
      throw Error(kind + ': the current employee could not download the expected file');
    }
    verified.push(kind);
  }
  return verified;
};

const qa = await createQaRunner(import.meta.url);
const assets = new Set(['claims-ui.mjs', 'store-analytics-ui.mjs', 'private-view-scope.mjs', 'counter-icons.mjs',
  'local-file-download.mjs', 'claims-ui.css', 'store-analytics-ui.css']);
const server = createServer(async (req, res) => {
  if (req.url === '/') {
    res.writeHead(200, {'Content-Type': 'text/html'}).end('<!doctype html><title>Private report test</title>');
    return;
  }
  const name = req.url.slice(1);
  if (!assets.has(name)) { res.writeHead(404).end(); return; }
  const bytes = await readFile(new URL('../dist/' + name, import.meta.url));
  res.writeHead(200, {'Content-Type': name.endsWith('.css') ? 'text/css' : 'text/javascript'}).end(bytes);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const session = 'private-report-handoff';
let opened = false;
try {
  await qa.exec(session, ['open', 'http://127.0.0.1:' + server.address().port + '/', '--browser', 'chrome']);
  opened = true;
  const result = await qa.exec(session, ['run-code', verifyHandoff.toString().replace(/\r?\n/g, ' ')]);
  const match = result.stdout.match(/### Result\s*\r?\n([^\r\n]+)/);
  assert.ok(match, result.stdout);
  assert.deepEqual(JSON.parse(match[1]), ['claims', 'analytics']);
  console.log('Passed delayed display and download across employee switches in claims and store analytics.');
} finally {
  try { if (opened) await qa.exec(session, ['close']); }
  finally { await new Promise(resolve => server.close(resolve)); }
}
