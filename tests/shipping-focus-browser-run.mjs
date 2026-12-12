import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {createQaRunner} from '../scripts/qa/runner.mjs';
import {createAppServer} from '../server.mjs';
import {createApi} from '../lib/api.mjs';
import {createCounterData} from '../lib/counter-data.mjs';
import {createCustomerAccounts} from '../lib/customer-accounts.mjs';
import {createCustomerAccountsStore} from '../lib/customer-accounts-store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {settings} from './easypost-fixture.mjs';

const qa=await createQaRunner(import.meta.url);
const store=createMemoryStore({settings});
const security=createSecurity({store});
await security.setupManager('482691');
const staffStore=await createStaffStore({memory:true});
const staff=createStaffService(staffStore,{identityRequired:true});
const owner={managerUnlocked:true};
await staff.savePerson(owner,{requestId:randomUUID(),name:'Sample Clerk',pin:'246810',role:'counter',active:true});
await staff.configure(owner,{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:0});
const addresses=process.argv.includes('--saved-addresses');
const counter=createCounterData({store});
await counter.setPreferences({onlineAddressSuggestions:false});
const customerAccountsStore=await createCustomerAccountsStore({memory:true});
if(addresses){
  const accounts=createCustomerAccounts(customerAccountsStore);
  await accounts.saveCustomer({
    staff:'Sample Clerk',requestId:randomUUID(),consentConfirmed:true,
    name:'Robin Lane',company:'Sample Paper Shop',phone:'209-555-0187',
    address:'150 Test Lane, Suite 12, Modesto, CA 95354, United States',
  });
  await accounts.saveCustomer({staff:'Sample Clerk',requestId:randomUUID(),consentConfirmed:true,
    name:'Bryn Sample',phone:'209-555-0112',company:'Example Press',email:'bryn@example.test'});
  await counter.saveContact({name:'Alex Sample',phone:'2095550138',consentConfirmed:true,
    address:{streetLines:['92 Sample Road'],city:'Turlock',state:'CA',postalCode:'95380',countryCode:'US',residential:true}});
  for(const [index,name] of ['Robin West','Robin Young','Robin Zimmer'].entries()){
    await counter.saveContact({name,phone:'209555013'+index,consentConfirmed:true,
      address:{streetLines:['92 Sample Road','Unit '+(index+2)],city:'Turlock',state:'CA',postalCode:'95380',countryCode:'US',residential:true}});
  }
}

let externalRequests=0, printerRequests=0;
const fetchImpl=async()=>{
  externalRequests++;
  throw Error('External network is disabled in the shipping layout fixture.');
};
const printer={
  listPrinters:async()=>[],
  printZpl:async()=>{printerRequests++;throw Error('Printer is disabled in the shipping layout fixture.');}
};
const api=createApi({store,security,staffStore,customerAccountsStore,requireStaffIdentity:true,fetchImpl,printer});
const server=await createAppServer({store,security,apiHandler:api,fetchImpl});
const exec=args=>qa.exec(addresses?'saved-addresses':'shipping-focus',args,{timeout:75000,maxBuffer:1024*1024});
let opened=false;
try{
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  await exec(['open',origin,'--browser','chrome']);
  opened=true;
  await mkdir('output/playwright',{recursive:true});
  const flow=addresses?'tests/saved-addresses-browser-flow.mjs':'tests/shipping-focus-browser-flow.mjs';
  const {stdout}=await exec(['run-code','--filename',flow]);
  const result=stdout.match(/### Result\s*\r?\n([^\r\n]+)/);
  assert.ok(result,stdout);
  const evidence=JSON.parse(result[1]);
  assert.equal(evidence.passed,true,JSON.stringify(evidence,null,2));
  assert.equal(externalRequests,0);
  assert.equal(printerRequests,0);
  console.log(JSON.stringify(evidence));
}finally{
  try{
    if(opened)await exec(['close']);
  }finally{
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
    await server.closeResources();
  }
}
