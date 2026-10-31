// Disposable full-tools walkthrough. All records are memory-only; devices and network setup are blocked.
import {once} from 'node:events';
import {writeFile,mkdir,readFile} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {notificationFixture} from './notifications-fixture.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createCounterData} from '../lib/counter-data.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
const base=await createShippingBrowserFixture({log:()=>{}}),f=await notificationFixture();f.advance(Date.now()-f.now());const staffStore=await createStaffStore({memory:true}),seed=createStaffService(staffStore,{now:f.now}),owner={managerUnlocked:true};
const person=await seed.savePerson(owner,{requestId:randomUUID(),name:'Sample Team Member',pin:'246810',role:'counter',active:true});
const secondPerson=await seed.savePerson(owner,{requestId:randomUUID(),name:'Sample Second Member',pin:'135790',role:'counter',active:true});
await seed.configure(owner,{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:30});
await createCounterData({store:base.store}).setPreferences({onlineAddressSuggestions:false});
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex'),financial=()=>{const r=f.register.read();return {sales:r.sales,carts:r.carts,refunds:r.refunds,tills:r.tills,catalog:r.catalog};},original={register:hash(f.register.read()),financial:hash(financial()),committedFinancial:hash((({carts,...records})=>records)(financial())),savedCartIds:Object.keys(f.register.read().carts),savedCarts:hash(f.register.read().carts),business:hash(base.store.read())};
const sourcePaths=['register-ui','register-context-core','settings-navigation','staff-ui','store-network-ui','device-check-ui','customer-accounts-ui','customer-import-ui','reports-hub-ui','accounting-export-ui','shipping-overview-ui','notifications-ui','receipt-branding-ui','backup-ui','readiness-ui','practice-ui','counter-preferences','counter-utilities-ui','label-designer-ui','imported-labels-ui','carrier-closeout-ui','counter-hints','staff-entry','counter-shell','counter-guide','setup-guide-ui','mail-services-ui'].flatMap(name=>['dist/'+name+'.mjs','dist/'+name+'.css']);
const sourceHashes=async()=>Object.fromEntries(await Promise.all(sourcePaths.map(async name=>{try{return [name,createHash('sha256').update(await readFile(name)).digest('hex')];}catch{return [name,null];}})));const startupSources=await sourceHashes();
let external=0,deviceCalls=0,smtpCalls=0,nativeWrites=0;const mutations=[];
const blockedFetch=async()=>{external++;throw Error('UI walkthrough external request blocked');};
const printer={...base.printer,printZpl:async()=>{deviceCalls++;throw Error('No device is connected in this UI walkthrough');}};
const api=createApi({now:f.now,requireStaffIdentity:true,store:base.store,security:base.security,registerStore:f.register,customerAccountsStore:f.accounts,notificationsStore:f.storage,staffStore,shipmentStore:base.shipmentStore,adapters:base.adapters,shippingAdapters:base.shippingAdapters,printer,notificationTransport:{mode:'test',verify:async()=>{smtpCalls++;throw Error('SMTP is not connected in this walkthrough');},send:async()=>{smtpCalls++;throw Error('No email can be sent in this walkthrough');}},fetchImpl:blockedFetch});
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
const handler=async(req,res,url,session)=>{
 if(url.pathname==='/api/qa-ui-tools/status')return send(res,200,{memoryOnly:true,realStoreTouched:false,external,deviceCalls,smtpCalls,nativeWrites,mutations,original,registerHash:hash(f.register.read()),financialHash:hash(financial()),committedFinancialHash:hash((({carts,...records})=>records)(financial())),savedCartsHash:hash(Object.fromEntries(original.savedCartIds.map(id=>[id,f.register.read().carts[id]]))),registerCarts:f.register.read().carts,invoiceReservations:f.register.read().invoiceStockReservations,businessHash:hash(base.store.read()),startupSources,currentSources:await sourceHashes(),notificationMessages:f.storage.read().messages.length,accounts:f.accounts.read(),staff:staffStore.snapshot().people.map(({id,name})=>({id,name}))});
 if(url.pathname==='/api/qa-ui-tools/shutdown'){send(res,200,{closed:true});setTimeout(async()=>{await api.close();server.closeAllConnections();server.close(()=>process.exit(0));},20);return true;}
 if(['/api/store-network/local-state','/api/store-network/connection'].includes(url.pathname)&&req.method==='GET')return send(res,200,{mode:'standalone',connected:true,joinAllowed:false,pendingPairing:false,repairRequired:false,csrfToken:'synthetic-ui-only-local-state'});
 if(url.pathname==='/api/store-network/state'&&req.method==='GET'){const session=base.security.getSession(req,res);base.security.requireManager(session);return send(res,200,{mode:'standalone',devices:[],hub:null,interfaces:[{host:'127.0.0.1',name:'Synthetic loopback QA connection'}],hubReady:false,setup:{staffReady:false},station:{id:'00000000-0000-4000-8000-000000000001',name:'Register 1',main:true},printer:{pending:0,needsQueueCheck:0}});}
 if((url.pathname.startsWith('/api/store-network/')||url.pathname==='/api/practice/start')&&req.method!=='GET'){nativeWrites++;return send(res,409,{error:'This test store cannot enable Windows sharing or firewall rules.',code:'QA_NATIVE_BLOCKED'});}
 if(req.method!=='GET')mutations.push(url.pathname);
 return api(req,res,url,session);
};Object.assign(handler,{emptyStoreGuard:api.emptyStoreGuard,close:api.close});
const server=await createAppServer({store:base.store,security:base.security,apiHandler:handler,fetchImpl:blockedFetch});server.listen(0,'127.0.0.1');await once(server,'listening');
const metadata={memoryOnly:true,realStoreTouched:false,requireStaffIdentity:true,staff:{id:person.id,name:person.name,pin:'246810'},alternateStaff:{id:secondPerson.id,name:secondPerson.name,pin:'135790'},pid:process.pid,port:server.address().port,origin:'http://127.0.0.1:'+server.address().port};if([4173,4174].includes(metadata.port))throw Error('Protected counter port forbidden');await mkdir('output/playwright',{recursive:true});await writeFile('output/device220-retail-mail-fixture.json',JSON.stringify(metadata));console.log(JSON.stringify(metadata));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{server.closeAllConnections();server.close(async()=>{await api.close();process.exit(0);});});
