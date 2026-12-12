// Run with runtime/node.exe scripts/test-safety/launch.mjs tests/private-report-exports-browser.mjs.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createClaimsApi} from '../lib/claims-api.mjs';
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
      let releaseCsv;
      async function api(route) {
        const first = state.staff.current.id === 'first';
        if (first && !(kind === 'analytics' && route.endsWith('?days=30'))) {
          await new Promise(resolve => pending.push(resolve));
        }
        if (kind === 'analytics' && !first) {
          if (route.endsWith('?days=14')) throw Error('Period unavailable');
          if (route.endsWith('?days=90&format=csv')) await new Promise(resolve => {releaseCsv = resolve;});
        }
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
      if (kind === 'analytics') await opening;
      let fileUrls = 0;
      const makeUrl = URL.createObjectURL.bind(URL);
      URL.createObjectURL = blob => { fileUrls++; return makeUrl(blob); };
      window.handoff = async () => {
        if (kind === 'analytics') ui.dialog.querySelector('[data-days="7"]').click();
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
      if (kind === 'analytics') window.checkPeriods = async () => {
        const choose = days => ui.dialog.querySelector('[data-days="' + days + '"]').click();
        const exportBtn = ui.dialog.querySelector('.sa-head-controls .sa-btn');
        const cards = () => ui.dialog.querySelector('.sa-kpis');
        const settle = () => new Promise(resolve => setTimeout(resolve, 0));
        choose(14);
        if (cards() || !exportBtn.disabled) throw Error('Old analytics remain available while changing periods');
        await settle();
        if (cards() || !exportBtn.disabled || !ui.dialog.innerText.includes('Period unavailable')) {
          throw Error('A failed report retained the previous period or enabled export');
        }
        choose(90);
        await settle();
        if (!cards() || exportBtn.disabled) throw Error('A successful report could not be exported');
        const before = fileUrls;
        exportBtn.click();
        if (!releaseCsv || !exportBtn.disabled) throw Error('Expected a pending 90-day CSV');
        choose(7);
        await settle();
        releaseCsv();
        await settle();
        if (fileUrls !== before || !cards() || exportBtn.disabled) {
          throw Error('A stale CSV affected the new period');
        }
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
    if (kind === 'analytics') await page.evaluate(() => window.checkPeriods());
    verified.push(kind);
  }
  return verified;
};

const verifyClaims = async page => {
  await page.reload();
  await page.evaluate(async () => {
    const {initClaimsUI} = await import('/claims-ui.mjs');
    const state = {register:{}, staff:{current:{id:'clerk'}}};
    const writes = [];
    let dropReply = true;
    const api = async (path,payload) => {
      const response = await fetch(path,payload ? {method:'POST',body:JSON.stringify(payload)} : {});
      const result = await response.json();
      if (payload) writes.push(payload);
      if (path.startsWith('/api/claims?') && claimTest.holdList) {
        claimTest.holdList = false;
        await new Promise(resolve=>{claimTest.releaseList=resolve;});
      }
      if (!response.ok) throw Object.assign(Error(result.error),{status:response.status,code:result.code});
      if (dropReply && path === '/api/claims' && payload) {
        dropReply = false;
        throw Error('Synthetic interrupted save response');
      }
      return result;
    };
    const ui = initClaimsUI({api,getContext:()=>({state})});
    window.claimTest = {api,writes,async switchTo(id) {
      state.staff.current = {id};
      document.dispatchEvent(new CustomEvent('shipsimple:staff'));
      await ui.open();
    }};
    await ui.open({prefill:{customerName:'Synthetic',trackingNumber:'TEST-123456'}});
  });
  const button = name=>page.getByRole('button',{name,exact:true});
  const amount = page.getByLabel('Claim amount (USD)');
  for (const value of ['1e2','-100','0.001','$12']) {
    await amount.fill(value);
    await button('Save claim').click();
    if (await amount.evaluate(n=>n.validity.valid) || await page.evaluate(()=>claimTest.writes.length)) throw Error('Invalid amount was submitted');
  }
  await amount.fill('50.00');
  const tracking = page.getByLabel('Tracking number');
  await tracking.fill('<invalid>');
  await button('Save claim').click();
  await tracking.waitFor();
  if (await amount.inputValue()!=='50.00' || await tracking.inputValue()!=='<invalid>') throw Error('Rejection lost the editable details');
  await page.evaluate(()=>{claimTest.writes.length=0;});
  await tracking.fill('TEST-123456');
  await button('Save claim').click();
  const retry = button('Retry original claim');
  await retry.waitFor();
  await page.evaluate(()=>claimTest.switchTo('second'));
  if (await retry.count()) throw Error('A second employee could retry a private request');
  await page.evaluate(()=>claimTest.switchTo('clerk'));
  /* Only a different claim matches the search when the original is retried. */
  await page.evaluate(async()=>{
    const response = await fetch('/api/claims',{method:'POST',body:JSON.stringify({
      ...claimTest.writes[0],requestId:crypto.randomUUID(),customerName:'Other Customer',trackingNumber:'OTHER-123456',
    })});
    claimTest.other = (await response.json()).claim.id;
  });
  await page.locator('#clm-search').fill('OTHER-123456');
  await page.getByText('Other Customer',{exact:true}).first().waitFor();
  await retry.click();
  const note = page.getByLabel('Add progress note');
  await note.waitFor();
  if (await button('Reload saved claim').count()) throw Error('Unexpected conflict on a new claim');
  const original = await page.evaluate(async()=>{
    const {api,writes} = claimTest;
    const list = await api('/api/claims');
    if (list.total !== 2 || writes.length !== 2 || JSON.stringify(writes[0])!==JSON.stringify(writes[1])) throw Error('Non-idempotent retry');
    return list.claims.find(row=>row.id!==claimTest.other);
  });
  if (!(await page.locator('.clm-det-kicker').innerText()).includes(original.claimCode)) throw Error('Retry opened a different payout form');
  await page.evaluate(row=>claimTest.api('/api/claims/'+row.id+'/update',{
    expectedFingerprint:row.editFingerprint,status:'paid_to_store',payoutReceivedCents:5000,customerReimbursedCents:3500
  }),original);
  await note.fill('Synthetic progress note');
  await button('Save update').click();
  await button('Reload saved claim').waitFor();
  const stale = await page.evaluate(()=>claimTest.writes.at(-1));
  if (Object.keys(stale).sort().join()!=='expectedFingerprint,note') throw Error('A progress note sent unrelated old values');
  await button('Reload saved claim').click();
  const payout = page.getByLabel('Carrier payout received ($)');
  const reimbursed = page.getByLabel('Reimbursed customer ($)');
  await page.waitForFunction(()=>document.querySelector('.clm-status').textContent.includes('latest saved claim'));
  if (await payout.inputValue()!=='50.00' || await reimbursed.inputValue()!=='35.00' ||
    await note.inputValue()!=='Synthetic progress note') throw Error('Reload lost a note or a payout');
  await payout.fill('');
  await reimbursed.fill('1e2');
  await button('Save update').click();
  if (await reimbursed.evaluate(n=>n.validity.valid)) throw Error('Invalid update amount was accepted');
  await reimbursed.fill('0.00');
  await button('Save update').click();
  await page.waitForFunction(()=>document.querySelector('.clm-status').textContent.startsWith('Updated '));
  const end = await page.evaluate(async id=>{
    const {claims} = await claimTest.api('/api/claims');
    const other = claims.find(row=>row.id===claimTest.other);
    if (other.history.length!==1 || other.payoutReceivedCents!==0) throw Error('Unrelated claim was edited');
    return claims.find(row=>row.id===id);
  },original.id);
  if (end.payoutReceivedCents!==5000 || end.customerReimbursedCents!==0 || end.status!=='paid_to_store' ||
    end.history.length!==3 || !end.history.at(-1).note.includes('Synthetic progress note')) throw Error('Blank and zero were confused');
  await page.evaluate(()=>{claimTest.holdList=true;});
  await note.fill('Another progress note');
  await button('Save update').click();
  await page.waitForFunction(()=>!!claimTest.releaseList);
  await button('New claim').click();
  await tracking.fill('NEW-DRAFT');
  await page.evaluate(async()=>{
    claimTest.releaseList();
    await new Promise(resolve=>setTimeout(resolve,0));
  });
  if (await tracking.inputValue()!=='NEW-DRAFT') throw Error('A late list response discarded the next draft');
  return true;
};

const qa = await createQaRunner(import.meta.url);
const claims = createClaimsApi({memory:true,security:{rateLimit(){}}});
const assets = new Set(['claims-ui.mjs', 'store-analytics-ui.mjs', 'private-view-scope.mjs', 'counter-icons.mjs',
  'local-file-download.mjs', 'quote-core.mjs', 'claims-ui.css', 'store-analytics-ui.css']);
const server = createServer(async (req, res) => {
  if (req.url === '/') {
    res.writeHead(200, {'Content-Type': 'text/html'}).end('<!doctype html><title>Private report test</title>');
    return;
  }
  if (req.url.startsWith('/api/claims')) {
    let body = '';
    for await (const chunk of req) body += chunk;
    return claims.handle(req,res,new URL(req.url,'http://127.0.0.1'),{
      counterPermissionCheckNow:()=>({name:'Synthetic clerk'})
    },body ? JSON.parse(body) : {});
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
  const saved = await qa.exec(session,['run-code',verifyClaims.toString().replace(/\r?\n/g,' ')]);
  assert.match(saved.stdout,/### Result\s*\r?\ntrue/,saved.stdout);
  console.log('Passed claim amount validation, lost-reply retry, stale update and explicit zero checks.');
} finally {
  try { if (opened) await qa.exec(session, ['close']); }
  finally { await new Promise(resolve => server.close(resolve)); }
}
