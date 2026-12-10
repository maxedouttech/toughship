import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createStaffStore} from '../../lib/staff-store.mjs';
import {createStaffService} from '../../lib/staff.mjs';
import {createApi} from '../../lib/api.mjs';
import {createAppServer} from '../../server.mjs';
import {fileURLToPath} from 'node:url';
import {inspectQaToolchain} from '../qa/toolchain.mjs';
import {requireTestStorageScope} from '../../lib/test-storage-scope.mjs';
import {easyPostApiFixture,packageDetails,boxes} from '../../tests/easypost-fixture.mjs';

requireTestStorageScope();
const cleanup=[];
const fixture=await easyPostApiFixture({after:fn=>cleanup.push(fn)});
const output=path.resolve('output/playwright/guide-current');
await mkdir(output,{recursive:true});
let browser;
try{
  await fixture.configure();
  const recipient={name:'Morgan Lee',phone:'2125550101',company:'',email:''};
  const details={...packageDetails,destinationStreet:'120 Sample Avenue',recipientContact:recipient,
    sender:{...packageDetails.sender,name:'Jamie Morgan',address:{...packageDetails.sender.address,streetLines:['48 Example Street']}},
    packages:boxes};
  const saved=await fixture.prepare({details,payload:{recipientContact:recipient}});
  const qa=await inspectQaToolchain();
  process.env.PLAYWRIGHT_BROWSERS_PATH=fileURLToPath(new URL('../../tools/qa/.cache/browsers',import.meta.url));
  const {chromium}=await import('../../tools/qa/node_modules/playwright/index.mjs');
  browser=await chromium.launch({executablePath:qa.executable,headless:true});
  const context=await browser.newContext({viewport:{width:1365,height:850},deviceScaleFactor:1,reducedMotion:'reduce'});
  const staffStore=await createStaffStore({memory:true}),staff=createStaffService(staffStore,{identityRequired:true});
  const employee=await staff.savePerson({managerUnlocked:true},{requestId:randomUUID(),name:'Jamie Morgan',role:'supervisor',active:true,pin:'246810'});
  await staff.configure({managerUnlocked:true},{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:30});
  const fetchImpl=async()=>{throw Error('Documentation runs offline.');};
  const api=createApi({requireStaffIdentity:true,staffStore,store:fixture.store,security:fixture.security,shipmentStore:fixture.shipmentStore,fetchImpl});
  const server=await createAppServer({store:fixture.store,security:fixture.security,apiHandler:api,fetchImpl});
  server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
  cleanup.push(async()=>{await api.close();server.closeAllConnections();await new Promise(done=>server.close(done));});
  await context.route('**/*',route=>{
    const u=new URL(route.request().url());
    return u.origin===origin||u.protocol==='data:'?route.continue():route.abort();
  });
  const page=await context.newPage();page.setDefaultTimeout(8000);
  await page.goto(origin);
  await page.locator('#staff-entry-person').selectOption(employee.id);
  await page.locator('#staff-entry-pin').fill('246810');
  await page.locator('#staff-entry-submit').click();
  await page.locator('#staff-entry-dialog').waitFor({state:'hidden'});
  await page.waitForSelector('#checkout-dialog',{state:'attached'});
  async function history(){
    await page.evaluate(async()=>{await (await import('/checkout.mjs')).openHistory();});
    await page.locator('#shipment-history-list').getByRole('button',{name:'Open shipment'}).first().click();
    await page.getByRole('button',{name:'Preview label',exact:true}).click();
  }
  const view=page.getByRole('dialog',{name:'Label preview',exact:true});
  await history();
  await view.getByText('Morgan Lee',{exact:true}).waitFor();
  await view.getByLabel('Choose a box').selectOption('2');
  await view.getByText('Box 2 of 2',{exact:true}).last().waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await view.screenshot({path:path.join(output,'27-label-preview.png'),animations:'disabled'});
  assert.equal(fixture.buyCount(),0);assert.equal(fixture.prints(),0);
  await view.getByRole('button',{name:'Close'}).click();
  await page.locator('#checkout-close').click();
  const result=await fixture.request('/api/shipments/'+saved.id+'/purchase',{paymentConfirmed:true,customerTotalCents:saved.customerTotalCents,paymentReference:'TRAINING'});
  assert.equal(result.body.status,'purchased',JSON.stringify(result.body));
  const buys=fixture.buyCount(),prints=fixture.prints();
  await history();
  await view.locator('img').waitFor();
  const first=await view.locator('img').getAttribute('src');
  await view.getByLabel('Choose a box').selectOption('2');
  await page.waitForFunction(src=>document.querySelector('.shipping-preview-dialog img')?.src?.startsWith('data:image/png;base64,')&&document.querySelector('.shipping-preview-dialog img').src!==src,first);
  await page.evaluate(()=>document.dispatchEvent(new CustomEvent('shipsimple:staff-needed')));
  await view.waitFor({state:'detached'});
  assert.equal(fixture.buyCount(),buys);assert.equal(fixture.prints(),prints);
  console.log('Address proof, two original label files, lock cleanup and side-effect checks passed.');
}finally{
  await browser?.close();await fixture.api.close();for(const fn of cleanup.reverse())await fn();
}
