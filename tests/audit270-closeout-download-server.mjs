import {randomUUID,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {once} from 'node:events';
import {closeoutFixture} from './carrier-closeout-fixture.mjs';
import {createAppServer} from '../server.mjs';
import {createApi} from '../lib/api.mjs';
import {createSecurity,hashPin,readJson} from '../lib/security.mjs';
import {createCarrierCloseoutApi} from '../lib/carrier-closeout-api.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
const f=await closeoutFixture(),job=await f.addJob({count:2}),prepared=await f.service.createForm({requestId:randomUUID(),jobIds:[job.id],confirmed:true},f.session);
const ownerHash=await hashPin('824691');await f.store.update(data=>{data.managerPinHash=ownerHash;});
const staffStore=await createStaffStore({memory:true}),staff=createStaffService(staffStore,{identityRequired:true}),person=await staff.savePerson({managerUnlocked:true},{requestId:randomUUID(),name:'Synthetic Paperwork Alex',pin:'246810',role:'counter',active:true});await staff.configure({managerUnlocked:true},{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:30});
const hash=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex'),files=['dist/checkout.mjs','dist/carrier-closeout-ui.mjs','dist/carrier-closeout-ui.css','dist/local-file-download.mjs','dist/connected.mjs','dist/counter.mjs','dist/staff-entry.mjs','lib/carrier-closeout-api.mjs'],hashes=async()=>Object.fromEntries(await Promise.all(files.map(async file=>[file,hash(await readFile(file,'utf8'))]))),startupSources=await hashes(),original={store:hash(f.store.read()),register:hash(f.register.read()),paperwork:hash(f.storage.snapshot()),shipments:hash(f.jobs)};
const security=createSecurity({store:f.store}),api=createApi({store:f.store,security,registerStore:f.register,staffStore,requireStaffIdentity:true,shipmentStore:f.shipmentStore,carrierCloseoutStore:f.storage,fetchImpl:async()=>{throw Error('No external requests allowed in download QA');},postageReferenceAutoRefresh:false,printer:{listPrinters:async()=>[],printZpl:async()=>{throw Error('No physical printing in download QA');}}});
let failNext=false,holdNext=false,release,documentReads=0;
// Exercise writes in a separate in-memory register. The original download
// fixture and all of its preservation checks remain unchanged.
let review,reviewApi,reviewOriginal;
const reviewOptions={lostCreate:true};
async function startReview(){
 review=await closeoutFixture(reviewOptions);
 const a=await review.addJob(),b=await review.addJob(),pickup=await review.addJob({carrier:'fedex'});
 reviewOriginal={register:hash(review.register.read()),shipments:hash(review.jobs)};
 reviewApi=createCarrierCloseoutApi({
  store:review.store,security,now:review.now,memory:true,closeoutStore:review.storage,
  getShipmentStore:async()=>review.shipmentStore,withShipmentLock:review.withShipmentLock,
  verifyPaidShipment:review.verifyPaidShipment,fetchImpl:review.fetchImpl
 });
 return {a:a.id,b:b.id,pickup:pickup.id};
}
const server=await createAppServer({store:f.store,security,apiHandler:async(req,res,url,context)=>{
 const send=value=>{res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
 if(['/api/store-network/connection','/api/store-network/local-state'].includes(url.pathname))return send({mode:'standalone',connected:true,pendingPairing:false,repairRequired:false});
 if(url.pathname==='/api/audit270-closeout-download/status')return send({memoryOnly:true,realStoreTouched:false,isolated:true,startupSources,currentSources:await hashes(),original,preserved:{store:hash(f.store.read()),register:hash(f.register.read()),paperwork:hash(f.storage.snapshot()),shipments:hash(f.jobs)},posts:f.posts(),pickupPosts:f.pickupPosts(),documentReads,held:!!release});
 if(url.pathname==='/api/audit270-closeout-download/start-review')return send(await startReview());
 if(url.pathname==='/api/audit270-closeout-download/review-status')return send({
  original:reviewOriginal,preserved:{register:hash(review.register.read()),shipments:hash(review.jobs)},
  posts:review.posts(),pickups:review.pickupPosts(),
  forms:review.storage.snapshot().forms.map(r=>({id:r.id,status:r.status,jobIds:r.members.map(m=>m.jobId)}))
 });
 if(reviewApi&&url.pathname.startsWith('/api/carrier-closeout')){
  if(review.posts()>0)reviewOptions.lostCreate=false;
  const session={...context.session,...review.session};
  return reviewApi.handle(req,res,url,session,req.method==='POST'?await readJson(req):{});
 }
 if(url.pathname==='/api/audit270-closeout-download/fail-next'){failNext=true;return send({ready:true});}
 if(url.pathname==='/api/audit270-closeout-download/hold-next'){holdNext=true;return send({ready:true});}
 if(url.pathname==='/api/audit270-closeout-download/release'){release?.();release=null;return send({released:true});}
 if(url.pathname==='/api/audit270-closeout-download/shutdown'){release?.();send({closed:true});setTimeout(async()=>{await api.close();server.closeAllConnections();server.close(()=>process.exit(0));},20);return true;}
 if(/^\/api\/carrier-closeout\/forms\/[^/]+\/document$/.test(url.pathname)){documentReads++;if(failNext){failNext=false;res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'The saved paperwork is temporarily unavailable.',code:'QA_FILE_UNAVAILABLE'}));return true;}if(holdNext){holdNext=false;await new Promise(resolve=>release=resolve);}}
 return api(req,res,url,context);
}});server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;if([4173,4174,4175].includes(port))throw Error('Installed counter ports forbidden');console.log(JSON.stringify({memoryOnly:true,realStoreTouched:false,requireStaffIdentity:true,pid:process.pid,port,origin:'http://127.0.0.1:'+port,person:{id:person.id,name:person.name,pin:'246810'},formId:prepared.form?.id||prepared.id}));
