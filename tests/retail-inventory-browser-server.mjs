// ISOLATED QA ONLY: canonical main app/API, memory catalog, no external or device access.
import {writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
const base=await createShippingBrowserFixture({log:()=>{}}),register=await createRegisterStore({memory:true});
const items=[{id:randomUUID(),name:'Synthetic packing tape',category:'products',unitPriceCents:499,unitCostCents:123,barcode:'001234567890',trackStock:true,stockQuantity:8,reorderPoint:3,active:true},{id:randomUUID(),name:'Synthetic greeting card',category:'products',unitPriceCents:299,barcode:'',trackStock:false,stockQuantity:0,reorderPoint:0,active:true}];
await register.saveCatalog({requestId:randomUUID(),expectedRevision:0,items});
await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]))});
const api=createApi({store:base.store,security:base.security,registerStore:register,shipmentStore:base.shipmentStore,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer:base.printer,fetchImpl:async()=>{throw Error('RETAIL INVENTORY QA BLOCKED EXTERNAL REQUEST');}});
const server=await createAppServer({store:base.store,security:base.security,apiHandler:async(req,res,url,context)=>{if(url.pathname==='/api/retail-inventory-qa'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,catalog:register.catalog({manager:true}),sales:register.read().sales,counters:base.counters}));return true;}return api(req,res,url,context);}});
server.listen(0,'127.0.0.1',async()=>{await writeFile('output/retail-inventory-fixture.json',JSON.stringify({port:server.address().port,pid:process.pid,isolated:true}));console.log('ISOLATED retail inventory memory QA '+server.address().port+'; no installed data, carriers or printer.');});
