// Disposable settings QA only: memory stores, loopback listeners and fake devices.
import {writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {createCounterData} from '../lib/counter-data.mjs';
import {once} from 'node:events';

const base=await createShippingBrowserFixture({log:()=>{}}),servers=[],apis=[];
let externalRequests=0;
const blockedFetch=async()=>{externalRequests++;throw Error('SETTINGS SIMPLE QA BLOCKED EXTERNAL REQUEST');};
async function make(first=false){
  const store=first?createMemoryStore():base.store,security=first?createSecurity({store}):base.security,mutations=[];
  // Establish a canonical unchanged preference for the explicit no-op Save check.
  if(!first)await createCounterData({store}).setPreferences({onlineAddressSuggestions:false});
  const originalHash=createHash('sha256').update(JSON.stringify(store.read())).digest('hex');
  const api=createApi({store,security,shipmentStore:base.shipmentStore,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer:base.printer,fetchImpl:blockedFetch});apis.push(api);
  const server=await createAppServer({store,security,apiHandler:async(req,res,url,station)=>{
    if(['/api/store-network/local-state','/api/store-network/connection'].includes(url.pathname)&&req.method==='GET'){
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify({mode:'standalone',connected:true,joinAllowed:false,pendingPairing:false,repairRequired:false,csrfToken:'synthetic-read-only-local-state'}));return true;
    }
    // Read-only native-setup display shape. No hub, Windows rule or pairing is enabled.
    if(url.pathname==='/api/store-network/state'&&req.method==='GET'){
      const session=security.getSession(req,res);security.requireManager(session);
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify({mode:'standalone',devices:[],hub:null,interfaces:[{host:'127.0.0.1',name:'Synthetic loopback QA connection'}],hubReady:false,setup:{staffReady:false},station:{id:'00000000-0000-4000-8000-000000000001',name:'Register 1',main:true},printer:{pending:0,needsQueueCheck:0}}));return true;
    }
    if(url.pathname==='/api/settings-simple35/status'){
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify({isolated:true,first,counters:base.counters,externalRequests,configured:store.read().settings.configured,managerConfigured:!!store.read().managerPinHash,originalHash,storeHash:createHash('sha256').update(JSON.stringify(store.read())).digest('hex'),mutations}));return true;
    }
    if(url.pathname==='/api/settings-simple35/expire'&&req.method==='POST'){
      const session=security.getSession(req,res);session.managerUntil=Date.now()-1;
      res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,expired:true}));return true;
    }
    if(url.pathname==='/api/settings-simple35/shutdown'&&req.method==='POST'){
      res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true}));
      setTimeout(async()=>{for(const item of servers)item.closeAllConnections();await Promise.all(servers.map(item=>new Promise(resolve=>item.close(resolve))));await Promise.all(apis.map(item=>item.close()));process.exit(0);},30);return true;
    }
    if(req.method!=='GET')mutations.push(url.pathname);
    return api(req,res,url,station);
  },fetchImpl:blockedFetch});
  servers.push(server);server.listen(0,'127.0.0.1');await once(server,'listening');
  return {origin:'http://127.0.0.1:'+server.address().port,port:server.address().port,first};
}
const main=await make(),first=await make(true),metadata={isolated:true,memoryOnly:true,pid:process.pid,main,first};
await writeFile('output/settings-simple35-fixture.json',JSON.stringify(metadata));
console.log('ISOLATED settings QA '+main.origin+' / '+first.origin+'; no real store, external service or device.');
