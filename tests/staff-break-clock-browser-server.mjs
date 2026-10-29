// Disposable loopback QA. All people, time records and devices are synthetic memory data.
import {writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
const base=await createShippingBrowserFixture({log:()=>{}}),staffStore=await createStaffStore({memory:true});
let tick=Date.now(),externalRequests=0,clockWrites=0;
const now=()=>tick,seed=createStaffService(staffStore,{now}),owner={managerUnlocked:true};
for(const[name,pin]of [['Alex Break Sample','246810'],['Blair Break Sample','135790']])await seed.savePerson(owner,{requestId:randomUUID(),name,pin,role:'counter',active:true});
const blockedFetch=async()=>{externalRequests++;throw Error('BREAK CLOCK QA BLOCKED EXTERNAL REQUEST');},security=createSecurity({store:base.store,now}),api=createApi({store:base.store,security,now,staffStore,shipmentStore:base.shipmentStore,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer:base.printer,fetchImpl:blockedFetch});
const server=await createAppServer({store:base.store,security,fetchImpl:blockedFetch,apiHandler:async(req,res,url,station)=>{
 if(['/api/store-network/local-state','/api/store-network/connection'].includes(url.pathname)&&req.method==='GET'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({mode:'standalone',connected:true,pendingPairing:false,repairRequired:false}));return true;}
 if(url.pathname==='/api/break-clock-qa/status'){const data=staffStore.snapshot();res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,tick,people:data.people.map(({id,name})=>({id,name})),shifts:data.shifts,clockWrites,externalRequests,counters:base.counters}));return true;}
 if(url.pathname==='/api/break-clock-qa/advance'&&req.method==='POST'){const seconds=Number(url.searchParams.get('seconds'));if(!Number.isSafeInteger(seconds)||seconds<1||seconds>7200)throw Error('Invalid synthetic time advance');tick+=seconds*1000;res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,tick}));return true;}
 if(url.pathname==='/api/break-clock-qa/shutdown'&&req.method==='POST'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true}));setTimeout(async()=>{await api.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));process.exit(0);},20);return true;}
 if(url.pathname==='/api/staff/clock'&&req.method==='POST')clockWrites++;
 return api(req,res,url,station);
}});
server.listen(0,'127.0.0.1');await once(server,'listening');const metadata={isolated:true,memoryOnly:true,pid:process.pid,port:server.address().port,origin:'http://127.0.0.1:'+server.address().port};await writeFile('output/staff-break-clock-fixture.json',JSON.stringify(metadata));console.log(JSON.stringify(metadata));
