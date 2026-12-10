import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createQaRunner} from '../scripts/qa/runner.mjs';
import {createApi} from '../lib/api.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {PRIMARY_STATION_ID} from '../lib/station-context.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createAppServer} from '../server.mjs';
import {settings} from './easypost-fixture.mjs';
import {fixturePaymentLedger} from './register-test-ledger.mjs';

const qa=await createQaRunner(import.meta.url),session='square-terminal-cashier';
const checkedSources=['dist/index.html','dist/connected.mjs','dist/card-receipt.mjs','dist/register-ui.mjs','dist/register-receipt-ui.mjs','dist/register-ui.css','dist/register-card-payments.mjs','dist/register-square-terminal-ui.mjs','lib/api.mjs','lib/register-api.mjs','lib/register.mjs','lib/square-register-state.mjs','lib/square-terminal-api.mjs','lib/square-terminal.mjs'];
const sourceHashes=async()=>Object.fromEntries(await Promise.all(checkedSources.map(async file=>[file,createHash('sha256').update(await readFile(file)).digest('hex')])));
const startupSources=await sourceHashes();
const accessToken='synthetic-square-browser-token',locationId='FIXTURE_LOCATION',deviceId='FIXTURE_DEVICE';
const store=createMemoryStore({settings,squareTerminal:{id:randomUUID(),accessToken,locationId,locationName:'Sample Store',devices:{[PRIMARY_STATION_ID]:{name:'Front Terminal',deviceId}}}});
const security=createSecurity({store});
await security.setupManager('824691');
const originalStore=store.read();
const staffStore=await createStaffStore({memory:true}),staff=createStaffService(staffStore),owner={managerUnlocked:true};
await staff.savePerson(owner,{requestId:randomUUID(),name:'Sample Counter Staff',pin:'246810',role:'supervisor',active:true});
await staff.configure(owner,{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:0});
const register=await createRegisterStore({memory:true,business:()=>store.read().settings});
await register.configure({requestId:randomUUID(),expectedRevision:0,acceptChecks:true,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]))});

const checkouts=new Map();
let creates=0,cancels=0,verified=0,refunds=0,refund;
const provider=async(input,init={})=>{
  const url=new URL(input),method=init.method||'GET',path=url.pathname;
  assert.equal(url.origin,'https://connect.squareup.com');
  assert.equal(new Headers(init.headers).get('Authorization'),'Bearer '+accessToken);
  if(method==='POST'&&path==='/v2/terminals/checkouts'){
    const {idempotency_key,checkout}=JSON.parse(init.body);
    assert.equal(idempotency_key,checkout.reference_id);
    assert.deepEqual(checkout.amount_money,{amount:797,currency:'USD'});
    assert.equal(checkout.device_options.device_id,deviceId);
    const saved={...checkout,id:'FixtureCheckout'+ ++creates,location_id:locationId,status:'PENDING'};
    checkouts.set(saved.id,saved);
    return Response.json({checkout:saved});
  }
  if(method==='GET'&&path==='/v2/payments/FixturePayment2'){
    verified++;
    const checkout=checkouts.get('FixtureCheckout2');
    const payment={id:'FixturePayment2',reference_id:checkout.reference_id,terminal_checkout_id:checkout.id,device_details:{device_id:deviceId},location_id:locationId,source_type:'CARD',status:'COMPLETED',amount_money:checkout.amount_money,total_money:checkout.amount_money,version_token:'FixtureVersion',receipt_url:'https://squareup.com/receipt/preview/SampleCardReceipt',card_details:{card:{card_brand:'VISA',last_4:'4242'}}};
    return Response.json({payment});
  }
  if(method==='GET'&&path==='/v2/payments/FixturePayment3'){
    verified++;
    const checkout=checkouts.get('FixtureCheckout3');
    return Response.json({payment:{id:'FixturePayment3',reference_id:checkout.reference_id,terminal_checkout_id:checkout.id,
      device_details:{device_id:deviceId},location_id:locationId,source_type:'CARD',status:'COMPLETED',
      amount_money:checkout.amount_money,total_money:checkout.amount_money}});
  }
  if(method==='POST'&&path==='/v2/refunds'){
    const body=JSON.parse(init.body);
    assert.equal(body.payment_id,'FixturePayment2');
    assert.deepEqual(body.amount_money,{amount:797,currency:'USD'});
    refunds++;
    refund={id:'FixtureRefund',payment_id:body.payment_id,location_id:locationId,amount_money:body.amount_money,reason:body.reason,status:'PENDING'};
    return Response.json({refund});
  }
  if(method==='GET'&&path==='/v2/refunds/FixtureRefund'){
    return Response.json({refund:{...refund,status:'COMPLETED'}});
  }
  const checkoutId=/^\/v2\/terminals\/checkouts\/([^/]+)(\/cancel)?$/.exec(path)?.[1];
  const saved=checkouts.get(checkoutId);
  assert.ok(saved,'Unexpected Square request');
  if(method==='POST'&&path.endsWith('/cancel')){
    cancels++;
    Object.assign(saved,{status:'CANCELED',cancel_reason:'SELLER_CANCELED'});
  }else{
    assert.equal(method,'GET');
    if(saved.id==='FixtureCheckout2')Object.assign(saved,{status:'COMPLETED',payment_ids:['FixturePayment2']});
    if(saved.id==='FixtureCheckout3')Object.assign(saved,{status:'CANCELED',cancel_reason:'TIMED_OUT'});
  }
  return Response.json({checkout:saved});
};

const api=createApi({store,security,staffStore,requireStaffIdentity:true,registerStore:register,paymentLedger:fixturePaymentLedger,fetchImpl:provider});
const server=await createAppServer({store,security,apiHandler:async(req,res,url,context)=>{
  if(url.pathname==='/api/store-network/connection'&&req.method==='GET'){
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({mode:'standalone',connected:true,shared:false}));
    return true;
  }
  return api(req,res,url,context);
}});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const origin='http://127.0.0.1:'+server.address().port;
const cli=args=>qa.exec(session,args,{timeout:90000,maxBuffer:1024*1024});
const summary={toolchain:qa.evidence,memoryOnly:true,realStoreTouched:false,fixture:{port:server.address().port},stats:{startupSources},cleanup:{ownedResourcesOnly:true}};
let opened=false;
try{
  await cli(['open',origin,'--browser','chrome']);
  opened=true;
  const result=await cli(['run-code','--filename','tests/square-terminal-browser-flow.mjs']);
  assert.doesNotMatch(result.stdout,/### Error/);
  const output=JSON.parse(result.stdout.match(/### Result\s*\r?\n([^\r\n]+)/)[1]);
  assert.equal(output.passed,true,`${output.error||''} Completed checks: ${output.checks.join(' | ')}`);
  assert.equal(creates,3);
  assert.equal(cancels,1);
  assert.equal(verified,4);
  assert.equal(refunds,1);
  assert.equal(Object.keys(register.snapshot().sales).length,2);
  const recovery=Object.values(register.snapshot().carts).flatMap(cart=>cart.squareRecoveryHistory||[]);
  assert.equal(recovery.length,1);
  assert.equal(recovery[0].actor.name,'Sample Counter Staff');
  assert.equal(recovery[0].providerStatus,'COMPLETED');
  assert.equal(Object.values(register.snapshot().refunds)[0]?.squareRefundId,'FixtureRefund');
  assert.deepEqual(store.read(),originalStore);
  const controlledChecks=['The original provider request survives a lost browser response without another charge','A canceled checkout, a normal payment and a recovered payment produce exactly two local sales','Protected store settings remain unchanged during checkout'];
  const checks=[...output.checks,...controlledChecks];
  summary.browser={passed:checks.length,failed:0,checks,controlledChecks};
  summary.businessPreserved=true;
}finally{
  try{if(opened){await cli(['close']);summary.browserClosed=true;}}
  finally{
    server.closeAllConnections();
    await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
    await api.close();
    summary.cleanup.portClosed=await fetch(origin,{signal:AbortSignal.timeout(1500)}).then(()=>false,error=>error.cause?.code==='ECONNREFUSED');
    assert.equal(summary.cleanup.portClosed,true);
    summary.cleanup.exitCode=0;
    summary.stats.currentSources=await sourceHashes();
    assert.deepEqual(summary.stats.currentSources,startupSources);
    summary.sourceStable=true;
    await mkdir('output/playwright',{recursive:true});
    await writeFile('output/playwright/square-terminal-browser-summary.json',JSON.stringify(summary,null,2));
  }
}
console.log(JSON.stringify({passed:summary.browser.passed,checkouts:creates,canceled:cancels,verified,isolated:true}));
