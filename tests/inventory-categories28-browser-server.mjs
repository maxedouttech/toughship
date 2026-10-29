// ISOLATED QA ONLY: empty canonical register, synthetic dependencies, memory only.
import {writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
const base=await createShippingBrowserFixture({log:()=>{}}),register=await createRegisterStore({memory:true});
await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]))});
const api=createApi({store:base.store,security:base.security,registerStore:register,shipmentStore:base.shipmentStore,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer:base.printer,fetchImpl:async()=>{throw Error('Inventory novice QA blocks all external requests');}});
const server=await createAppServer({store:base.store,security:base.security,apiHandler:async(req,res,url,context)=>{if(url.pathname==='/api/inventory-categories28-qa'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,catalog:register.catalog({manager:true}),sales:register.read().sales,counters:base.counters}));return true;}return api(req,res,url,context);}});
server.listen(0,'127.0.0.1',async()=>{const origin='http://127.0.0.1:'+server.address().port;await writeFile('output/inventory-categories28-fixture.json',JSON.stringify({port:server.address().port,pid:process.pid,origin,isolated:true}));console.log('ISOLATED inventory categories QA '+origin+'; no installed store, money or device.');});
