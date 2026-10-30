// Disposable full-tools walkthrough. All records are memory-only; devices and network setup are blocked.
import {once} from 'node:events';
import {writeFile,mkdir,readFile,readdir} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {notificationFixture} from './notifications-fixture.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createCounterData} from '../lib/counter-data.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
let offset=0;const now=()=>Date.now()+offset;
const base=await createShippingBrowserFixture({log:()=>{}}),f=await notificationFixture(),staffStore=await createStaffStore({memory:true}),seed=createStaffService(staffStore,{now}),owner={managerUnlocked:true},security=createSecurity({store:base.store,now});
await seed.savePerson(owner,{requestId:randomUUID(),name:'Sample Team Member',pin:'246810',role:'counter',active:true});
await seed.savePerson(owner,{requestId:randomUUID(),name:'Second Sample Member',pin:'135790',role:'counter',active:true});
const staffEnabled=process.env.THEME216_STAFF_ENABLED!=='0';
if(staffEnabled)await seed.configure(owner,{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:1});
let savedDraft=await f.register.createCart({requestId:randomUUID()});savedDraft=await f.register.addService(savedDraft.id,{requestId:randomUUID(),expectedRevision:savedDraft.revision,name:'Sample preserved Subscription',amountCents:500});
await f.register.openTill({requestId:randomUUID(),openingCashCents:0,note:'Synthetic memory-only till for staff-attribution QA'});
await createCounterData({store:base.store}).setPreferences({onlineAddressSuggestions:false});
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex'),original={register:hash(f.register.read()),business:hash(base.store.read()),savedDraft:hash(f.register.read().carts[savedDraft.id])};
const sourcePaths=[...(await readdir('dist')).filter(name=>/\.(?:css|mjs|html)$/.test(name)).map(name=>'dist/'+name),...(await readdir('lib')).filter(name=>name.endsWith('.mjs')).map(name=>'lib/'+name),'server.mjs','package.json'];
const sourceHashes=async()=>Object.fromEntries(await Promise.all(sourcePaths.map(async name=>{try{return [name,createHash('sha256').update(await readFile(name)).digest('hex')];}catch{return [name,null];}})));const startupSources=await sourceHashes();
let external=0,deviceCalls=0,smtpCalls=0,nativeWrites=0;const mutations=[],results=[];
const blockedFetch=async()=>{external++;throw Error('UI walkthrough external request blocked');};
const printer={...base.printer,printZpl:async()=>{deviceCalls++;throw Error('No device is connected in this UI walkthrough');}};
const api=createApi({store:base.store,security,now,requireStaffIdentity:true,registerStore:f.register,customerAccountsStore:f.accounts,notificationsStore:f.storage,staffStore,shipmentStore:base.shipmentStore,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer,notificationTransport:{mode:'test',verify:async()=>{smtpCalls++;throw Error('SMTP is not connected in this walkthrough');},send:async()=>{smtpCalls++;throw Error('No email can be sent in this walkthrough');}},fetchImpl:blockedFetch});
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
const handler=async(req,res,url,session)=>{
 if(url.pathname==='/api/qa-ui-tools/status')return send(res,200,{memoryOnly:true,realStoreTouched:false,tick:now(),external,deviceCalls,smtpCalls,nativeWrites,mutations,results,original,registerHash:hash(f.register.read()),businessHash:hash(base.store.read()),savedDraftHash:hash(f.register.read().carts[savedDraft.id]),register:f.register.read(),startupSources,currentSources:await sourceHashes(),notificationMessages:f.storage.read().messages.length,staffState:staffStore.snapshot(),staff:staffStore.snapshot().people.map(({id,name})=>({id,name}))});
 if(url.pathname==='/api/qa-ui-tools/advance'&&req.method==='POST'){const seconds=Number(url.searchParams.get('seconds'));if(!Number.isSafeInteger(seconds)||seconds<1||seconds>7200)throw Error('Invalid sample time advance');offset+=seconds*1000;return send(res,200,{tick:now()});}
 if(url.pathname==='/api/qa-ui-tools/shutdown'){send(res,200,{closed:true});setTimeout(async()=>{await api.close();server.closeAllConnections();server.close(()=>process.exit(0));},20);return true;}
 if(['/api/store-network/local-state','/api/store-network/connection'].includes(url.pathname)&&req.method==='GET')return send(res,200,{mode:'standalone',connected:true,joinAllowed:false,pendingPairing:false,repairRequired:false,csrfToken:'synthetic-ui-only-local-state'});
 if(url.pathname==='/api/store-network/state'&&req.method==='GET'){const session=security.getSession(req,res);security.requireManager(session);return send(res,200,{mode:'standalone',devices:[],hub:null,interfaces:[{host:'127.0.0.1',name:'Synthetic loopback QA connection'}],hubReady:false,setup:{staffReady:false},station:{id:'00000000-0000-4000-8000-000000000001',name:'Register 1',main:true},printer:{pending:0,needsQueueCheck:0}});}
 if(url.pathname.startsWith('/api/store-network/')&&req.method!=='GET'){nativeWrites++;return send(res,409,{error:'This test store cannot enable Windows sharing or firewall rules.',code:'QA_NATIVE_BLOCKED'});}
 if(req.method!=='GET')mutations.push(url.pathname);
 if(req.method==='POST'&&url.pathname==='/api/operations/returns'){const end=res.end.bind(res);res.end=(body,...args)=>{try{results.push({path:url.pathname,status:res.statusCode,body:JSON.parse(String(body))});}catch{}return end(body,...args);};}
 return api(req,res,url,session);
};Object.assign(handler,{emptyStoreGuard:api.emptyStoreGuard,close:api.close});
const server=await createAppServer({store:base.store,security,apiHandler:handler,fetchImpl:blockedFetch});server.listen(0,'127.0.0.1');await once(server,'listening');
if([4173,4174].includes(server.address().port))throw Error('Protected store port forbidden');
const metadata={memoryOnly:true,realStoreTouched:false,staffEnabled,savedDraftId:savedDraft.id,pid:process.pid,port:server.address().port,origin:'http://127.0.0.1:'+server.address().port};await mkdir('output/playwright',{recursive:true});await writeFile('output/playwright/theme216-fixture.json',JSON.stringify(metadata));console.log(JSON.stringify(metadata));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{server.closeAllConnections();server.close(async()=>{await api.close();process.exit(0);});});
