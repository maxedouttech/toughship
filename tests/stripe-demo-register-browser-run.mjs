import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createQaRunner} from '../scripts/qa/runner.mjs';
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
const store=createMemoryStore({settings});
const security=createSecurity({store});
await security.setupManager('824691');
const staffStore=await createStaffStore({memory:true});
const staff=createStaffService(staffStore),owner={managerUnlocked:true};
await staff.savePerson(owner,{requestId:randomUUID(),name:'Demo Cashier',pin:'246810',role:'counter',active:true});
await staff.configure(owner,{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:0});
const register=await createRegisterStore({memory:true,business:()=>store.read().settings});
await register.configure({requestId:randomUUID(),expectedRevision:0,acceptChecks:true,
  taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]))});
let providerCalls=0;
const api=createApi({store,security,staffStore,requireStaffIdentity:true,registerStore:register,paymentLedger:fixturePaymentLedger,
  stripeTestOnly:true,postageReferenceAutoRefresh:false,fetchImpl:async()=>{
    providerCalls++;
    throw Error('No provider call is expected when opening test payment setup');
  }});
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
const cli=args=>qa.exec('stripe-demo-register',args,{timeout:90000,maxBuffer:1024*1024});
let opened=false,result;
try{
  await cli(['open',origin,'--browser','chrome']);
  opened=true;
  const output=await cli(['run-code','--filename','tests/stripe-demo-register-browser-flow.mjs']);
  assert.doesNotMatch(output.stdout,/### Error/);
  result=JSON.parse(output.stdout.match(/### Result\s*\r?\n([^\r\n]+)/)[1]);
  const snapshot=register.snapshot();
  assert.equal(providerCalls,0);
  assert.equal(Object.keys(snapshot.sales).length,0);
  assert.equal(Object.values(snapshot.carts).filter(cart=>cart.status==='open'&&cart.lines?.length===1).length,1);
}finally{
  try{if(opened)await cli(['close']);}
  finally{
    server.closeAllConnections();
    await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
    await api.close();
    assert.equal(await fetch(origin,{signal:AbortSignal.timeout(1500)}).then(()=>false,error=>error.cause?.code==='ECONNREFUSED'),true);
  }
}
console.log(JSON.stringify({passed:result.checks.length,providerCalls,paidSales:0,isolated:true}));
