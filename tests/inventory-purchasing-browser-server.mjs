/** ISOLATED QA: canonical main app/API/register, memory records, fake carriers and printer. */
import {randomUUID} from 'node:crypto';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
const base=await createShippingBrowserFixture({log:()=>{}}),register=await createRegisterStore({memory:true});
const item={id:randomUUID(),name:'Synthetic medium shipping box',category:'packing',unitPriceCents:599,unitCostCents:777,trackStock:true,stockQuantity:2,reorderPoint:5,active:true};
await register.saveCatalog({requestId:randomUUID(),expectedRevision:0,items:[item]});
const api=createApi({store:base.store,security:base.security,registerStore:register,shipmentStore:base.shipmentStore,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer:base.printer,fetchImpl:async()=>{throw Error('ISOLATED PURCHASING QA BLOCKED EXTERNAL REQUEST');}});
const server=await createAppServer({store:base.store,security:base.security,apiHandler:async(req,res,url,context)=>{if(url.pathname==='/api/purchasing-qa'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,item,register:register.read(),counters:base.counters}));return true;}return api(req,res,url,context);}});
server.listen(4218,'127.0.0.1',()=>console.log('ISOLATED PURCHASING QA4218: memory-only, no supplier messages/payments, no carrier or physical printer.'));
