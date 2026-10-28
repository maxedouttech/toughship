// Isolated QA: memory settings and real counter routes; carrier/device dependencies are fake.
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createCounterData} from '../lib/counter-data.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
const base=await createShippingBrowserFixture({log:()=>{}}),counter=createCounterData({store:base.store});
await counter.savePreset({name:'ISOLATED SMALL BOX',length:12.125,width:9,height:6,barcode:'000-SMALL'});await counter.savePreset({name:'ISOLATED LARGE BOX',length:20,width:15,height:12,barcode:'LARGE-20'});await counter.savePreset({name:'ISOLATED LEGACY SIZE',length:8,width:6,height:4});
const fetchImpl=async()=>{base.counters.blockedExternalRequests++;throw Error('ISOLATED BARCODE QA blocks external requests');};
const api=createApi({store:base.store,security:base.security,shipmentStore:base.shipmentStore,printer:base.printer,fetchImpl});
const handler=async(req,res,url,context)=>{if(url.pathname==='/api/barcode-qa/status'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,counters:base.counters}));return true;}return api(req,res,url,context);};
const server=await createAppServer({store:base.store,security:base.security,apiHandler:handler,fetchImpl});server.listen(4292,'127.0.0.1',()=>console.log('ISOLATED BOX BARCODE QA4292: memory-only; no real carriers, payments or printers.'));
