/** Isolated settings navigation QA: all data in memory, no real accounts, carrier or printer. */
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createSecurity} from '../lib/security.mjs';
const base=await createShippingBrowserFixture({log:()=>{}}),store=process.argv.includes('--first')?createMemoryStore():base.store,security=store===base.store?base.security:createSecurity({store}),api=createApi({store,security,shipmentStore:base.shipmentStore,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer:base.printer,fetchImpl:async()=>{throw Error('External network disabled in settings QA');}});
const server=await createAppServer({store,security,apiHandler:async(req,res,url,context)=>{
 if(url.pathname==='/api/settings-qa'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,counters:base.counters,storeConfigured:store.read().settings.configured}));return true;}
 return api(req,res,url,context);
}});
server.listen(Number(process.env.SHIPSIMPLE_SETTINGS_QA_PORT||0),'127.0.0.1',()=>console.log(JSON.stringify({isolated:true,port:server.address().port})));
