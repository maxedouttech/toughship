import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {createQaRunner} from '../scripts/qa/runner.mjs';
import {createAppServer} from '../server.mjs';
import {createApi} from '../lib/api.mjs';
import {createCounterData} from '../lib/counter-data.mjs';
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
await createCounterData({store}).setPreferences({onlineAddressSuggestions:false});

let externalRequests=0, printerRequests=0;
const fetchImpl=async()=>{
  externalRequests++;
  throw Error('External network is disabled in the shipping layout fixture.');
};
const printer={
  listPrinters:async()=>[],
  printZpl:async()=>{printerRequests++;throw Error('Printer is disabled in the shipping layout fixture.');}
};
const api=createApi({store,security,staffStore,requireStaffIdentity:true,fetchImpl,printer});
const server=await createAppServer({store,security,apiHandler:api,fetchImpl});
const exec=args=>qa.exec('shipping-focus',args,{timeout:75000,maxBuffer:1024*1024});
let opened=false;
try{
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  await exec(['open',origin,'--browser','chrome']);
  opened=true;
  await mkdir('output/playwright',{recursive:true});
  const {stdout}=await exec(['run-code','--filename','tests/shipping-focus-browser-flow.mjs']);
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
