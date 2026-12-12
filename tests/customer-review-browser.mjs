// Run with runtime/node.exe scripts/test-safety/launch.mjs tests/customer-review-browser.mjs.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {createQaRunner} from '../scripts/qa/runner.mjs';
import {createAuditMailFixture} from './audit270-mail-fixture.mjs';

const verify = async page => {
  const checks = [], errors = [];
  const check = (condition, label) => { if (!condition) throw Error(label); checks.push(label); };
  const field = id => page.locator('#' + id);
  const button = name => page.getByRole('button',{name,exact:true});
  const click = id => page.evaluate(id=>document.getElementById(id).click(),id);
  const reject = route => route.fulfill({status:503,json:{code:'QA_UNAVAILABLE',error:'Synthetic interruption'}});
  const delayed = async (path,reply) => {
    let signal, release;
    const started = new Promise(resolve=>{signal=resolve;});
    const gate = new Promise(resolve=>{release=resolve;});
    await page.route(path,async route=>{signal();await gate;await reply(route);},{times:1});
    return {
      async wait(){await Promise.race([started,page.waitForTimeout(5500).then(()=>{throw Error('Did not reach '+path);})]);},
      release,
    };
  };
  page.setDefaultTimeout(7000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width:1366,height:940});
  await field('staff-entry-person').selectOption({label:'Sample Alex'});
  await field('staff-entry-pin').fill('246810');
  await field('staff-entry-submit').click();
  await field('staff-entry-dialog').waitFor({state:'hidden'});
  await page.evaluate(async()=>{
    const connected=await import('/connected.mjs');
    await connected.api('/api/unlock',{pin:'824691'});
    await connected.refreshConnectedState({invalidateQuotes:false});
  });
  await click('station-customers');
  await button('+ Add a customer').click();
  await field('ca-customer-name').fill('Morgan Sample');
  await field('ca-customer-phone').fill('2095550100');
  await field('ca-customer-address').fill('12 Linden Way, Modesto, CA 95354');
  await field('ca-customer-consent').check();
  const contact = await delayed('**/api/customer-accounts/customers',reject);
  await button('Save customer').click();
  await contact.wait();
  check(await field('ca-customer-name').isDisabled() && await field('ca-customer-consent').isDisabled(),'Submitted customer details and consent stay fixed');
  contact.release();
  await field('ca-error').waitFor();
  check(await field('ca-customer-name').isEnabled() && await field('ca-customer-name').inputValue()==='Morgan Sample' && await field('ca-customer-consent').isChecked(),'An unsuccessful save leaves the same editable draft');
  await field('ca-customer-name').fill('Jamie Example');
  check(!await field('ca-customer-consent').isChecked() && await field('ca-notice').isVisible(),'Permission does not carry forward to a different contact');
  await field('ca-customer-name').fill('Morgan Sample');
  await field('ca-customer-consent').check();
  await button('Save customer').click();
  await button('Back to customers').click();
  for(const [id,query] of [['ca-customer-search','Morgan'],['ca-invoice-search','INV-385']]){
    if(id==='ca-invoice-search')await field('ca-invoices-tab').click();
    await field(id).fill(query);
    await page.route(/\/api\/customer-accounts\?.*query=/,reject,{times:1});
    await field(id).press('Enter');
    await field('ca-error').waitFor();
    check(await field(id).inputValue()===query && await page.locator('#ca-dialog .ca-results').count()===0,'Failed search keeps the query and clears stale results for '+id);
    await field(id).press('Enter');
    await page.locator('#ca-dialog .ca-results').waitFor();
    check(await field('ca-error').isHidden(),'Retry succeeds for '+id);
  }
  await field('ca-close').click();
  const customer = await page.evaluate(async()=> (await (await import('/connected.mjs')).api('/api/customer-accounts?view=customers',undefined,'GET')).customers[0]);
  const openImport = async()=>{
    await click('manager-customer-import');
    await field('ci-file').waitFor();
    await page.waitForFunction(()=>document.getElementById('customer-import-dialog').getAttribute('aria-busy')==='false');
  };
  await openImport();
  const source = 'id,name,company,phone,email,billing_address,consent\r\n'+
    customer.id+',Morgan Sample,Maple Books,2095550100,morgan@example.test,"82 Linden Way, Modesto, CA 95354",yes\r\n'+
    ',Riley Example,,2095550101,riley@example.test,15 Sample Way,yes';
  const upload = async(name,text) => {
    await field('ci-file').setInputFiles({name,mimeType:'text/csv',buffer:Buffer.from(text)});
    await page.waitForFunction(name=>document.getElementById('ci-file-status').textContent.includes(name),name);
    await field('ci-preview-file').click();
    await field('ci-preview').waitFor();
  };
  await upload('First-file.csv',source);
  await page.locator('.ci-review').first().check();
  await field('ci-file').setInputFiles({name:'bad.txt',mimeType:'text/plain',buffer:Buffer.from('not csv')});
  await field('ci-error').waitFor();
  check(await field('ci-file-status').isHidden() && await field('ci-preview').count()===0 && await field('ci-notice').isHidden(),'A rejected replacement clears the previous review and filename');
  const closing=await delayed('**/api/work-drafts/save',route=>route.continue());
  await upload('December contacts.csv',source);
  await page.locator('.ci-review').first().check();
  await field('ci-close').click();
  await closing.wait();
  check(await field('ci-close').isDisabled() && await field('ci-file').isDisabled() && await field('ci-commit').isDisabled() && await page.locator('.ci-review:disabled').count()===2,'Closing waits for the protected draft save and freezes approvals');
  await page.keyboard.press('Escape');
  check(await field('customer-import-dialog').isVisible() && await field('ci-close').isDisabled(),'Escape cannot start another close during the draft save');
  closing.release();
  await field('customer-import-dialog').waitFor({state:'hidden'});
  await openImport();
  await button('Continue this import').first().click();
  await field('ci-preview').waitFor();
  check(await page.locator('.ci-review:checked').count()===0 && await field('ci-commit').isDisabled(),'Reopened draft requires new row approvals');
  let previews=0;
  page.on('request',r=>{if(new URL(r.url()).pathname==='/api/customer-import/preview')previews++;});
  await page.route('**/api/customer-import/commit',route=>route.fulfill({status:409,json:{code:'CUSTOMER_IMPORT_CHANGED',error:'The saved contacts changed'}}),{times:1});
  await page.locator('.ci-review').first().check();
  await field('ci-commit').click();
  await field('ci-refresh-review').waitFor();
  check(previews===0 && await page.locator('.ci-review:checked').count()===0 && await field('ci-commit').isDisabled(),'Stale permissions cleared before explicit review');
  await field('ci-refresh-review').click();
  await field('ci-preview').waitFor();
  check(previews===1 && await page.locator('.ci-review:enabled').count()===2 && await field('ci-commit').isDisabled(),'One refresh loads an editable, unapproved review');
  await page.locator('.ci-review').first().check();
  check(await field('ci-review-count').innerText()==='1 of 2 reviewed','Review progress counts checked contacts only');
  await page.setViewportSize({width:390,height:840});
  check(await field('customer-import-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Review fits a narrow screen');
  await page.setViewportSize({width:1366,height:1160});
  await page.evaluate(()=>{
    const dialog=document.getElementById('customer-import-dialog');
    dialog.scrollTop+=document.getElementById('ci-preview').getBoundingClientRect().top-dialog.querySelector('.ci-heading').getBoundingClientRect().bottom-14;
  });
  await page.screenshot({path:'output/playwright/customer-permission-review.png'});
  let posts=0;
  page.on('request',r=>{if(new URL(r.url()).pathname==='/api/customer-import/commit')posts++;});
  await page.route('**/api/customer-import/receipts/**',reject,{times:1});
  const save=await delayed('**/api/customer-import/commit',async route=>{
    const response=await route.fetch();
    if(!response.ok())throw Error(await response.text());
    await reject(route);
  });
  await field('ci-commit').click();
  await save.wait();
  check(await field('ci-target').isDisabled() && await field('ci-file').isDisabled() && await page.locator('.ci-review:disabled').count()===2,'Submitted file, destination and reviewed permissions are frozen together');
  save.release();
  await field('ci-check-result').waitFor();
  check(await field('ci-commit').isDisabled() && await field('ci-file').isDisabled(),'A missing receipt blocks a second import');
  await field('ci-check-result').click();
  await field('ci-saved').waitFor();
  check(posts===1 && (await field('ci-saved').innerText()).includes('1 skipped') && await field('ci-file-status').isHidden(),'Read-only retry recovers one save with one skipped row');
  check(await field('ci-file').isEnabled() && await field('ci-target').isEnabled(),'New file controls return after recovery');
  check(!errors.length,errors.join(', ')||'No page errors');
  return checks;
};

const qa = await createQaRunner(import.meta.url);
const fixture = await createAuditMailFixture();
const session = 'customer-review-' + Date.now();
let opened = false;
try {
  await mkdir('output/playwright',{recursive:true});
  await qa.exec(session,['open',fixture.nodes[0].origin + '/','--browser','chrome']);
  opened = true;
  const result = await qa.exec(session,['run-code',verify.toString().replace(/\r?\n/g,' ')]).catch(error=>{throw Error(error.stdout || error.message);});
  const match = result.stdout.match(/### Result\s*\r?\n([^\r\n]+)/);
  assert.ok(match,result.stdout);
  const accounts=fixture.accountsRaw.snapshot();
  assert.equal(accounts.customers.length,1);
  assert.equal(accounts.customers[0].company,'Maple Books');
  assert.equal(accounts.imports.length,1);
  assert.deepEqual(fixture.effects,{external:0,devices:0,email:0});
  console.log(JSON.parse(match[1]).length+' customer review checks passed with memory-only records.');
}finally{
  try{if(opened)await qa.exec(session,['close']);}
  finally{await fixture.close();}
}
