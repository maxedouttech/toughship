import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createQaRunner} from '../scripts/qa/runner.mjs';
import {createStripeRegisterFixture, demoStripeRegisterConfig} from '../scripts/stripe-demo/stripe-register-fixture.mjs';
import {createApi} from '../lib/api.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createAppServer} from '../server.mjs';
import {settings} from './easypost-fixture.mjs';
import {fixturePaymentLedger} from './register-test-ledger.mjs';

const qa=await createQaRunner(import.meta.url);
const fixtureMode=process.argv.includes('--fixture')||process.env.SHIPSIMPLE_QA_STRIPE_FIXTURE==='1';
const checkedSources=[
  'dist/index.html','dist/card-receipt.mjs','dist/register-ui.mjs','dist/register-receipt-ui.mjs','dist/register-card-payments.mjs','dist/register-square-terminal-ui.mjs','dist/stripe-terminal-setup-ui.mjs',
  'lib/api.mjs','lib/register-api.mjs','lib/register.mjs','lib/stripe-register-api.mjs','lib/stripe-terminal-setup.mjs','lib/stripe-terminal.mjs',
  'scripts/stripe-demo/stripe-register-fixture.mjs','scripts/stripe-demo/stripe-sandbox-transport.mjs'
];
const flow=fixtureMode?'tests/stripe-demo-fixture-browser-flow.mjs':'tests/stripe-demo-register-browser-flow.mjs';
const checkedTests=['tests/stripe-demo-register-browser-run.mjs',flow];
const hashes=async files=>Object.fromEntries(await Promise.all(files.map(async file=>[file,createHash('sha256').update(await readFile(file)).digest('hex')])));
const startupSources=await hashes(checkedSources),startupTests=await hashes(checkedTests);
const store=createMemoryStore({settings});
const security=createSecurity({store});
await security.setupManager('824691');
const originalStore=store.read();
const staffStore=await createStaffStore({memory:true});
const staff=createStaffService(staffStore),owner={managerUnlocked:true};
await staff.savePerson(owner,{requestId:randomUUID(),name:'Demo Cashier',pin:'246810',role:fixtureMode?'supervisor':'counter',active:true});
await staff.configure(owner,{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:0});
const register=await createRegisterStore({memory:true,business:()=>store.read().settings});
await register.configure({requestId:randomUUID(),expectedRevision:0,acceptChecks:true,
  taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]))});
let providerCalls=0;
let providerHistory;
const outsideProvider=async()=>{
  providerCalls++;
  throw Error('No provider call is expected from the isolated demo browser test');
};
const api=createApi({store,security,staffStore,requireStaffIdentity:true,registerStore:register,paymentLedger:fixturePaymentLedger,
  stripeTestOnly:true,postageReferenceAutoRefresh:false,
  ...(fixtureMode?{stripeDemoRegisterConfig:demoStripeRegisterConfig}:{}),
  fetchImpl:fixtureMode?createStripeRegisterFixture({save:async state=>{providerHistory=state;},fallback:outsideProvider}):outsideProvider
});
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
const label=fixtureMode?'stripe-demo-fixture':'stripe-demo-register';
const cli=args=>qa.exec(label,args,{timeout:90000,maxBuffer:1024*1024});
const summary={toolchain:qa.evidence,actualFullApp:true,memoryOnly:true,realStoreTouched:false,
  fixture:{port:server.address().port},stats:{startupSources,startupTests},cleanup:{ownedResourcesOnly:true}};
let opened=false,result;
try{
  await cli(['open',origin,'--browser','chrome']);
  opened=true;
  const output=await cli(['run-code','--filename',flow]);
  assert.doesNotMatch(output.stdout,/### Error/);
  result=JSON.parse(output.stdout.match(/### Result\s*\r?\n([^\r\n]+)/)[1]);
  const snapshot=register.snapshot();
  assert.equal(providerCalls,0);
  assert.equal(Object.keys(snapshot.sales).length,fixtureMode?1:0);
  assert.equal(Object.values(snapshot.carts).filter(cart=>cart.status==='open'&&cart.lines?.length===1).length,1);
  if(fixtureMode){
    assert.equal(Object.keys(snapshot.refunds).length,1);
    assert.equal(Object.keys(providerHistory.refunds).length,1);
    assert.deepEqual(Object.values(providerHistory.intents).map(intent=>intent.status),['succeeded','canceled']);
  }
  assert.deepEqual(store.read(),originalStore);
  const controlledChecks=[fixtureMode?'Exactly one local sale and one original-card refund match the demo reader history':'Opening the separate test setup preserves the original unfinished cart'];
  const checks=[...result.checks,...controlledChecks];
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
    summary.stats.currentSources=await hashes(checkedSources);
    summary.stats.currentTests=await hashes(checkedTests);
    assert.deepEqual(summary.stats.currentSources,startupSources);
    assert.deepEqual(summary.stats.currentTests,startupTests);
    summary.sourceStable=true;
    await mkdir('output/playwright',{recursive:true});
    await writeFile('output/playwright/'+label+'-browser-summary.json',JSON.stringify(summary,null,2));
  }
}
console.log(JSON.stringify({passed:summary.browser.passed,providerCalls,paidSales:fixtureMode?1:0,isolated:true}));
