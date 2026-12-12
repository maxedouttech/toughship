// Isolated counter and second screen. Simulated rates only, no payment or printer.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createQaRunner} from '../scripts/qa/runner.mjs';
import {createApi} from '../lib/api.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createSecurity, hashPin} from '../lib/security.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createAppServer} from '../server.mjs';
import {createEasyPostFixture, settings, shipping, liveKey, accountIds} from './easypost-fixture.mjs';

const verify = async page => {
  const check = (condition, message) => { if (!condition) throw Error(message); };
  const origin = new URL(page.url()).origin;
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.locator('#staff-entry-person').selectOption({label:'Rate Clerk'});
  await page.locator('#staff-entry-pin').fill('246810');
  await page.locator('#staff-entry-submit').click();
  await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});
  const display = await page.context().newPage();
  await page.setViewportSize({width:1366,height:768});
  await display.setViewportSize({width:1366,height:768});
  display.on('pageerror', error => errors.push(error.message));
  await display.goto(origin + '/customer-display.html');
  await page.locator('#send-rates-display').waitFor({state:'attached'});
  const read = id => page.locator('#' + id).textContent();
  const click = id => page.evaluate(id => document.getElementById(id).click(), id);
  const fill = fields => page.evaluate(fields => {
    for (const [id,value] of Object.entries(fields)) {
      const node = document.getElementById(id);
      node.value = value;
      node.dispatchEvent(new Event('input',{bubbles:true}));
      node.dispatchEvent(new Event('change',{bubbles:true}));
    }
  }, fields);
  await page.evaluate(async () => {
    const {setPackingQuantity} = await import('/packing-state.mjs');
    window.pack = quantity => setPackingQuantity('box-small', quantity);
    window.messages = [];
    window.monitor = new BroadcastChannel('shipsimple-customer-display');
    monitor.onmessage = event => messages.push(event.data);
    window.open = () => null;
    Object.defineProperty(navigator, 'clipboard', {value:{writeText:async text=>{window.copied=text;}}});
    window.print = () => { window.printed = document.querySelector('.qs-sheet').textContent; };
  });
  await fill({
    'counter-sender-name':'TEST SENDER', 'counter-sender-phone':'2095550100', 'counter-sender-street':'5 Test Return Street',
    'counter-sender-city':'Modesto','counter-sender-state':'CA','counter-sender-zip':'95354',
    'counter-recipient-name':'TEST RECIPIENT','counter-recipient-phone':'2025550199',
    destination:'10001',destinationStreet:'20 Test Delivery Street',destinationCity:'New York',destinationState:'NY',
    weightLb:'2',weightOz:'8',length:'12',width:'9',height:'6',
  });
  await click('station-find-prices');
  await page.waitForFunction(()=>document.querySelectorAll('.rate-option').length===2, null, {timeout:5500}).catch(async()=>{
    throw Error(JSON.stringify([errors,await read('rate-message'),await read('toast'),await read('rates-error'), await page.locator('dialog[open]').allTextContents().then(items=>items.map(x=>x.slice(0,100)))]));
  });
  await page.evaluate(()=>window.pack(1));
  await fill({'rate-filter-carrier':'fedex'});
  check(await page.locator('.rate-option').count()===1,'Carrier filter failed');
  await click('open-quote-sheet');
  await page.screenshot({path:'output/playwright/desk-estimate.png', animations:'disabled'});
  await click('qs-copy-text');
  await click('qs-print-btn');
  for (const text of await page.evaluate(()=>[window.copied,window.printed])) {
    check(text?.includes('$123.50') && text.includes('2Day') && !/100\.00|120\.00|UPS|markup|account|carrier estimate/i.test(text), 'Automatic price leaked or was incomplete: '+text);
    check(/recheck the price/i.test(text) && !/valid (for )?today/i.test(text),'Estimate promised a full-day price');
  }
  await page.evaluate(()=>window.pack(2));
  check(await page.locator('#qs-copy-text').isDisabled() && await page.locator('#qs-print-btn').isDisabled(), 'Changed estimate remained shareable');
  await page.evaluate(()=>document.querySelector('#quote-sheet-dialog').close());
  await click('send-address-confirm');
  await display.locator('#display-confirm').waitFor({timeout:3000});
  await click('send-rates-display');
  const price = display.locator('.rate-choice-price');
  await price.waitFor({timeout:3500});
  check(await price.textContent()==='$127.00','Wrong packed automatic display total: '+await price.textContent());
  check(!await display.locator('.rate-choice-badge').count() && (await display.locator('#rates-sub').textContent()).includes('sales tax'), 'Single price needs tax context without comparison claims');
  await display.evaluate(()=>new BroadcastChannel('shipsimple-customer-display').postMessage({schema:'shipsimple-display-ready'}));
  await page.waitForTimeout(850);
  check(await price.isVisible() && await page.locator('#address-confirm-badge').isHidden(),'A retired address prompt replaced the newer rates');
  await display.screenshot({path:'output/playwright/desk-customer-rate.png', animations:'disabled'});
  check(await page.evaluate(()=>messages.filter(m=>m.schema==='shipsimple-display-address-confirm-v1').length===1),'Stale address replay');
  const sent = await page.evaluate(()=>messages.find(m=>m.schema==='shipsimple-display-rates-v1'));
  check(sent.options.length===1 && !/baseCents|10000|12000|markup|account|csrf|fingerprint/i.test(JSON.stringify(sent)),'Unexpected private message fields');
  await page.evaluate(()=>window.pack(1));
  await display.locator('#display-rates').waitFor({state:'hidden',timeout:2200});
  let requests = 0;
  page.on('request', r=>{ if(new URL(r.url()).pathname==='/api/quote')requests++; });
  await page.evaluate(sent=>monitor.postMessage({schema:'shipsimple-display-rate-chosen-v1', requestId:sent.requestId,...sent.options[0]}),sent);
  const status = () => page.locator('#rates-display-status').getAttribute('data-state');
  const chosen = () => page.evaluate(async()=>(await import('/connected.mjs')).getContext().selected?.id);
  const tap = async() => {
    await click('send-rates-display');
    await price.waitFor({timeout:3000});
    await display.locator('.rate-choice-card').click();
  };
  let release;
  const blocked = new Promise(resolve=>{release=resolve;});
  let reached;
  const started = new Promise(resolve=>{reached=resolve;});
  await page.route('**/api/quote', async route=>{
    const response = await route.fetch();
    reached();
    await blocked;
    await route.fulfill({response});
  },{times:1});
  await tap();
  await Promise.race([started,page.waitForTimeout(5000).then(()=>{throw Error('Missing request to verify customer choice');})]);
  check(requests===1 && await status()==='waiting' && !await chosen(),'Premature approval or stale tap');
  await fill({'rate-filter-carrier':'ups'});
  const returned = page.waitForResponse(r=>new URL(r.url()).pathname==='/api/quote',{timeout:3500});
  release();
  await returned;
  await display.locator('#display-rates').waitFor({state:'hidden',timeout:2200});
  check(!await chosen() && !await page.locator('#checkout-dialog').isVisible() && await status()==='error','A hidden rate was selected by a late reply');
  await fill({'rate-filter-carrier':'fedex'});
  await page.route('**/api/quote', route=>route.fulfill({status:409,json:{error:'No longer available',code:'TEST_REJECTION'}}),{times:1});
  await tap();
  await display.locator('#display-rates').waitFor({state:'hidden',timeout:2800});
  check(!await chosen() && await status()==='error','A rejected rate was confirmed');
  await page.route('**/api/quote',async route=>{
    const response=await route.fetch();
    const quote=await response.json();
    await route.fulfill({response,json:{...quote,totalCents:quote.totalCents+1}});
  },{times:1});
  await tap();
  await display.locator('#display-rates').waitFor({state:'hidden',timeout:2800});
  check(!await chosen() && await status()==='error','A changed rate was confirmed');
  await click('send-rates-display');
  await price.waitFor({timeout:2800});
  check(await price.textContent()==='$123.50','Revised price missing');
  const selected = page.waitForResponse(r=>new URL(r.url()).pathname==='/api/quote',{timeout:4500});
  await display.locator('.rate-choice-card').click();
  check((await selected).ok(),'Customer tap did not verify the actual quote');
  await page.waitForFunction(()=>document.querySelector('.rate-option.chosen'), null, {timeout:3000});
  check(await status()==='confirmed' && (await read('rates-display-status')).includes('123.50'),'Confirmed wrong price');
  await page.evaluate(()=>document.querySelector('#checkout-dialog[open]')?.close());
  await page.evaluate(()=>window.pack(2));
  check(await page.locator('#rates-display-status').isHidden(),'Stale confirmation remained after packing changed');
  await page.evaluate(()=>window.pack(1));
  await fill({'mode-select':'manual','service-ups':'Ground','amount-ups':'10.00'});
  await click('open-quote-sheet');
  check(await page.locator('.qs-price').textContent()==='$15.50','Manual estimate omitted markup or packing');
  await page.evaluate(()=>document.querySelector('#quote-sheet-dialog').close());
  await click('send-rates-display');
  await display.waitForFunction(()=>document.querySelector('.rate-choice-price')?.textContent==='$15.50', null, {timeout:2800});
  await fill({'service-ups':'New service'});
  await display.locator('#display-rates').waitFor({state:'hidden',timeout:2000});
  await click('open-quote-sheet');
  check(await page.locator('#qs-copy-text').isDisabled() && !/15\.50|123\.50/.test(await read('quote-sheet-dialog')), 'Unreviewed price remained in estimate');
  await page.evaluate(()=>document.querySelector('#quote-sheet-dialog').close());
  await click('send-rates-display');
  check((await read('rates-display-status')).includes('current carrier price'),'Unreviewed price was sent');
  await fill({'amount-ups':'11.00'});
  await tap();
  await page.locator('#rates-display-status[data-state="confirmed"]').waitFor({state:'attached',timeout:2000});
  check(await page.evaluate(()=>document.getElementById('card-ups').classList.contains('chosen')),'The manual quote was not selected');
  await fill({destination:'10002'});
  check(await page.locator('#rates-display-status').isHidden(),'Stale manual badge after shipment changed');
  check(errors.length===0,errors.join(', '));
  await display.close();
  return true;
};

const qa = await createQaRunner(import.meta.url);
const provider = createEasyPostFixture({services:{fedex:'FEDEX_2_DAY'}});
const store = createMemoryStore({
  settings,shipping,managerPinHash:await hashPin('824691'),
  packingCatalog:{revision:0,items:[{id:'box-small',name:'Small box',unitPriceCents:350,unitCostCents:null,enabled:true}]},
  easypost:{apiKey:liveKey,environment:'production',carrierAccounts:accountIds,resaleConfirmed:true},
});
const security = createSecurity({store});
const staffStore = await createStaffStore({memory:true});
const staff = createStaffService(staffStore,{identityRequired:true});
await staff.savePerson({managerUnlocked:true},{requestId:crypto.randomUUID(),name:'Rate Clerk',pin:'246810',role:'counter',active:true});
await staff.configure({managerUnlocked:true},{requestId:crypto.randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:30});
const apiHandler = createApi({store,security,staffStore,requireStaffIdentity:true,shipmentStore:createMemoryShipmentStore(),fetchImpl:provider.fetchImpl,
  printer:{listPrinters:async()=>[],printZpl:async()=>{throw Error('No printer in this fixture');}}});
const server = await createAppServer({store,security,apiHandler,fetchImpl:async()=>{throw Error('External requests disabled');}});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const session = 'customer-rates-' + Date.now();
let opened = false;
try {
  await qa.exec(session,['open','http://127.0.0.1:'+server.address().port+'/','--browser','chrome']);
  opened = true;
  const result = await qa.exec(session,['run-code',verify.toString().replace(/\r?\n/g,' ')]).catch(error=>{throw Error(error.stdout || error.message);});
  assert.match(result.stdout,/### Result\s*\r?\ntrue/,result.stdout);
  assert.equal(provider.buyCount(),0);
  console.log('Passed customer quote sheet and display checks with simulated rates, no purchases.');
} finally {
  try { if (opened) await qa.exec(session,['close']); }
  finally { server.closeAllConnections(); await new Promise(resolve=>server.close(resolve)); }
}
