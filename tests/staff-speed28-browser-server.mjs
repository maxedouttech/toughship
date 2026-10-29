// ISOLATED actual-main QA: synthetic staff and fake clock, no persistent data/devices.
import {writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
const base=await createShippingBrowserFixture({log:()=>{}}),staffStore=await createStaffStore({memory:true});
let tick=Date.now();const now=()=>tick,seed=createStaffService(staffStore,{now}),owner={managerUnlocked:true};
const initialPeople=process.env.SHIPSIMPLE_QA_STAFF_COUNT===undefined?3:Number(process.env.SHIPSIMPLE_QA_STAFF_COUNT);
for(const[name,pin]of [['Alex Sample','246810'],['Blair Sample','135790'],['Casey Sample','123456']].slice(0,initialPeople))await seed.savePerson(owner,{requestId:randomUUID(),name,pin,role:'counter',active:true});
const security=createSecurity({store:base.store,now}),api=createApi({store:base.store,security,now,staffStore,shipmentStore:base.shipmentStore,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer:base.printer,fetchImpl:async()=>{throw Error('Staff speed QA blocks external network');}});
const server=await createAppServer({store:base.store,security,apiHandler:async(req,res,url,context)=>{
 if(url.pathname==='/api/staff-speed28-qa'){const s=staffStore.snapshot();res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true,shifts:s.shifts,audit:s.audit.map(({action,staffId})=>({action,staffId})),people:s.people.map(({id,name})=>({id,name})),counters:base.counters}));return true;}
 if(url.pathname==='/api/staff-speed28-qa/advance'){tick+=60000;res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({isolated:true}));return true;}
 return api(req,res,url,context);
}});
server.listen(0,'127.0.0.1',async()=>{const value={isolated:true,port:server.address().port,pid:process.pid};await writeFile('output/staff-speed28-fixture.json',JSON.stringify(value));console.log(JSON.stringify(value));});
