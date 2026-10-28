// Isolated actual-main browser fixture. Synthetic network and printer only.
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {hashPin,createSecurity} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {createEasyPostFixture,settings,shipping,readyPrinter,liveKey,accountIds} from './easypost-fixture.mjs';
const network=createEasyPostFixture(),store=createMemoryStore({settings:structuredClone(settings),shipping:structuredClone(shipping),managerPinHash:await hashPin('824691'),easypost:{apiKey:liveKey,environment:'production',carrierAccounts:accountIds,resaleConfirmed:true}}),jobs=createMemoryShipmentStore(),security=createSecurity({store}),counts={starts:0,cancels:0,legacy:0,spools:0},fetchImpl=async(url,init={})=>{
 if(init.method==='POST'&&new URL(url).pathname==='/v2/shipments'){
  const carrier=JSON.parse(init.body).shipment.carrier_accounts[0]===accountIds.ups?'ups':'fedex';await new Promise((resolve,reject)=>{const timer=setTimeout(resolve,carrier==='ups'?180:3000);if(init.signal.aborted){clearTimeout(timer);reject(init.signal.reason);}else init.signal.addEventListener('abort',()=>{clearTimeout(timer);reject(init.signal.reason);},{once:true});});
 }
 return network.fetchImpl(url,init);
},api=createApi({store,security,shipmentStore:jobs,fetchImpl,printer:{listPrinters:async()=>[readyPrinter],printZpl:async()=>{counts.spools++;throw Error('Browser fixture cannot print.');}}}),server=await createAppServer({store,security,apiHandler:async(req,res,url,context)=>{
 if(url.pathname==='/api/autoquote-qa/status'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,counts,buyCount:network.buyCount(),jobCount:(await jobs.listAll()).length,rateCalls:network.calls.filter(call=>call.method==='POST'&&new URL(call.url).pathname==='/v2/shipments').length}));return true;}
 if(req.method==='POST'&&url.pathname==='/api/rate-searches')counts.starts++;if(req.method==='DELETE'&&url.pathname.startsWith('/api/rate-searches/'))counts.cancels++;if(req.method==='POST'&&url.pathname==='/api/rates')counts.legacy++;
 return api(req,res,url,context);
}});server.listen(4287,'127.0.0.1',()=>console.log('ISOLATED AUTOQUOTE QA4287 memory only; zero real carriers or printers.'));
