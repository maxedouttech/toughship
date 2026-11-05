import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import {requireTestStorageScope,assertTestStoragePath} from '../lib/test-storage-scope.mjs';
import {createCustomerAccountsStore} from '../lib/customer-accounts-store.mjs';
import {createCustomerAccounts,validateCustomerAccountsSnapshot,validateCustomerAccountsRegisterLinks} from '../lib/customer-accounts.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {validateRegisterState} from '../lib/register.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {releaseToken} from '../lib/release-compatibility.mjs';
import {accountHistoryRange,readAccountCustomerHistory} from '../lib/account-customer-history-reader.mjs';

export const at=Date.UTC(2026,9,28,18),req=value=>({requestId:randomUUID(),...value});
export const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const gate=()=>{let started,release;return {entered:new Promise(r=>started=r),wait:new Promise(r=>release=r),start:()=>started(),release:()=>release()};};
export async function accountHistoryFixture({disk=false,invoiceStock=false}={}){
 requireTestStorageScope();let accounts,holdEncrypt=null,root;const key=randomBytes(32);
 const cipher={id:'SYNTHETIC-E10-'+randomUUID(),async encrypt(text){const held=holdEncrypt;if(held){holdEncrypt=null;held.start();await held.wait;}const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(text),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(text){const b=Buffer.from(text,'base64'),d=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));d.setAuthTag(b.subarray(-16));return Buffer.concat([d.update(b.subarray(12,-16)),d.final()]).toString('utf8');}};
 if(disk){root=await mkdtemp(path.join(tmpdir(),'shipsimple-health-canonical240-'));assertTestStoragePath(root);console.error('E10 retained synthetic account root: '+root);}
 const storage=await createCustomerAccountsStore(disk?{directory:path.join(root,'accounts'),cipher,restrictPermissions:false}:{memory:true});
 const register=await createRegisterStore({memory:true,now:()=>at,business:()=>({businessName:'SYNTHETIC E10',origin:{timeZone:'America/Los_Angeles'}}),resolveSource:payload=>accounts.getChargeForSale(payload)});
 await register.configure(req({expectedRevision:0,taxRules:{products:{exempt:true},packing:{exempt:true},postage:{exempt:true},services:{percent:'8.375'}}}));
 const itemId=randomUUID();if(invoiceStock)await register.saveCatalog(req({expectedRevision:0,items:[{id:itemId,name:'SYNTHETIC invoice stock item',category:'products',unitPriceCents:101,barcode:'E10-SYNTHETIC',trackStock:true,stockQuantity:20,reorderPoint:1,active:true}]}));
 accounts=createCustomerAccounts(storage,{now:()=>at,timeZone:()=> 'America/Los_Angeles',business:()=>({businessName:'SYNTHETIC E10'}),getTaxRules:()=>({configured:true,revision:register.publicState().settings.revision,taxRules:register.publicState().settings.taxRules}),getCatalog:()=>register.catalog(),lookupSourcePayment:p=>register.sourcePayment(p),validatePaidSource:p=>register.verifyPaidSource(p),...(invoiceStock?{reserveInvoiceStock:(payload,session)=>register.reserveInvoiceStock(payload,session),lookupInvoiceStock:payload=>register.lookupInvoiceStock(payload),releaseInvoiceStock:(payload,session)=>register.releaseInvoiceStock(payload,session)}:{})});
 await accounts.saveServicePrices(req({staff:'Synthetic owner',expectedRevision:0,services:['print-bw','print-color','copy-bw','copy-color','scan'].map(id=>({id,enabled:id==='print-bw',unitPriceCents:id==='print-bw'?101:null}))}));
 const customers=[];for(const name of ['SYNTHETIC Person A','SYNTHETIC Person B'])customers.push(await accounts.saveCustomer(req({staff:'Synthetic owner',name,phone:'2095550100',email:'shared@example.test',address:'10 Synthetic Street',consentConfirmed:true})));
 const invoices=[],charges=[];for(let i=0;i<2;i++){const input={customerId:customers[i].id,items:invoiceStock?[{catalogItemId:itemId,quantity:3-i}]:[{serviceId:'print-bw',pages:3-i,copies:1}]},preview=await accounts.previewInvoice(input),invoice=await accounts.createInvoice(req({...input,staff:'Synthetic owner',expectedOptionsFingerprint:preview.optionsFingerprint}));invoices.push(invoice);charges.push(await accounts.prepareInvoicePayment(invoice.id,req({staff:'Synthetic owner',grossCents:invoice.totalCents})));}
 let cart=await register.createCart(req());for(const charge of charges)cart=await register.addSource(cart.id,req({expectedRevision:cart.revision,sourceType:'customer-accounts',sourceId:charge.id}));cart=await register.addService(cart.id,req({expectedRevision:cart.revision,name:'SYNTHETIC unrelated retail service',amountCents:99,taxCategory:'services'}));
 const sale=await register.pay(cart.id,req({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents}));
 let unfinished=await register.createCart(req());unfinished=await register.addService(unfinished.id,req({expectedRevision:unfinished.revision,name:'SYNTHETIC unfinished retained sale',amountCents:75}));
 const actor={kind:'owner',authenticated:true,name:'Synthetic original operator'},session={managerUnlocked:true,managerLeaseId:randomUUID(),managerCredentialEpoch:randomUUID(),counterActor:actor,counterPermissionCheckNow:()=>actor,counterPermissionCheck:async()=>actor};
 const validate=()=>{validateRegisterState(register.read());validateCustomerAccountsSnapshot(storage.read());validateCustomerAccountsRegisterLinks(storage.read(),register.read());};validate();
 return {accounts,storage,register,customers,invoices,charges,sale,unfinished,session,root,cipher,validate,
  holdEncryption(){const held=gate();holdEncrypt=held;return held;},
  async read(input={},options={}){const authorizeNow=options.authorizeNow||(()=>true),accountSource=storage.captureHistoryReadGuard({authorizeNow}),reader=options.reader||await register.financialSnapshot({session,permission:'counter',authorizeNow});return readAccountCustomerHistory({accountSource,registerReader:reader,customerId:customers[0].id,range:accountHistoryRange(input,'America/Los_Angeles',at),authorizeNow,...options});}
 };
}

/** One actual-main HTTP server, all business stores memory. No native fixture. */
export async function accountHistoryMainFixture(t){
 const f=await accountHistoryFixture(),store=createMemoryStore({settings:{configured:true,businessName:'SYNTHETIC E10',origin:{postalCode:'95354',timeZone:'America/Los_Angeles',countryCode:'US'},markupPercent:20,flatFee:0}}),security=createSecurity({store,now:()=>at});await security.setupManager('824691');
 const staffStore=await createStaffStore({memory:true}),staff=createStaffService(staffStore,{now:()=>at}),person=await staff.savePerson({managerUnlocked:true},req({name:'SYNTHETIC current employee',pin:'246810',role:'supervisor',active:true}));await staff.configure({managerUnlocked:true},req({expectedRevision:0,enabled:true,autoLockMinutes:0}));
 let outside=0,email=0,print=0;const forbidden=()=>{outside++;throw Error('Outside fetch forbidden');};const jobs=createMemoryShipmentStore([],{now:()=>at});
 const api=createApi({store,security,now:()=>at,registerStore:f.register,customerAccountsStore:f.storage,staffStore,shipmentStore:jobs,requireStaffIdentity:true,coordinatedBackground:true,fetchImpl:forbidden,notificationTransport:{mode:'test',verify:async()=>{email++;throw Error('Email verification forbidden');},send:async()=>{email++;throw Error('Email send forbidden');}},printer:{listPrinters:async()=>[],printZpl:async()=>{print++;throw Error('Print forbidden');}}});
 const server=await createAppServer({store,security,apiHandler:api,releaseOptions:{enforceBrowser:true}});server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;assert.ok(![4173,4174,4175].includes(port));
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await api.close();f.validate();assert.deepEqual({outside,email,print},{outside:0,email:0,print:0});});
 const origin='http://127.0.0.1:'+port,response=await fetch(origin+'/api/session'),state=await response.json(),headers={cookie:response.headers.get('set-cookie').split(';')[0],origin,'content-type':'application/json','x-csrf-token':state.csrfToken,'x-shipsimple-browser-release':releaseToken(server.releaseIdentity)};
 const call=async(route,payload,extra={})=>{const r=await fetch(origin+route,{method:payload===undefined?'GET':'POST',headers:{...headers,...extra},...(payload===undefined?{}:{body:JSON.stringify(payload)}),signal:AbortSignal.timeout(15000)});return {status:r.status,body:await r.json()};};assert.equal((await call('/api/staff/sign-in',{staffId:person.id,pin:'246810'})).status,200);
 return {...f,store,staff,staffStore,person,call,origin,headers,path:'/api/customer-accounts/customers/'+f.customers[0].id+'/history'};
}
