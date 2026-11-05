// Disposable two-register browser QA. Memory records, loopback-only TLS, fake hardware.
import http from 'node:http';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {createAppServer} from '../server.mjs';
import {createApi} from '../lib/api.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createStoreNetworkRuntime} from '../lib/store-network-runtime.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createStoreNetworkIdentity} from '../windows/store-network-certificate.mjs';
import {createTestLabel} from '../lib/printer.mjs';

const listen=async server=>{server.listen(0,'127.0.0.1');await once(server,'listening');return server.address().port;};
export async function createBrowserNetwork29Fixture({additionalClients=0,requireStaffIdentity=false,enforceRelease=false,shippingRecords=[],businessNow=Date.now,createMainAccountHistoryStores}={}){
 if(typeof businessNow!=='function')throw Error('Use an explicit trusted synthetic business clock.');
 if(!Number.isSafeInteger(additionalClients)||additionalClients<0||additionalClients>14)throw Error('Use a bounded disposable register count.');
 if(!Array.isArray(shippingRecords)||shippingRecords.length>10)throw Error('Use a bounded synthetic shipping fixture.');
 if(createMainAccountHistoryStores!==undefined&&typeof createMainAccountHistoryStores!=='function')throw Error('Use the explicit main-memory account history factory.');
 const certificate=await createStoreNetworkIdentity({hosts:['127.0.0.1'],allowLoopbackForTests:true}),reservation=http.createServer(),tlsPort=await listen(reservation);await new Promise(resolve=>reservation.close(resolve));
 const origin={streetLines:['1 Synthetic Test Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'Synthetic Test Store',phone:'2095550100'}},spools=[],firewalls=[],nodes=[];
 const mainStore=createMemoryStore({managerPinHash:await hashPin('824691'),settings:{configured:true,origin,markupPercent:'20',flatFee:'0.00',pickupMethod:'dropoff'}}),clientStore=createMemoryStore(),staffStore=await createStaffStore({memory:true}),staff=createStaffService(staffStore,{now:businessNow}),owner={managerUnlocked:true};const person=await staff.savePerson(owner,{requestId:randomUUID(),name:'Synthetic Counter Staff',role:'counter',active:true,pin:'654321'});
 let accountHistoryStores;const accountHistoryEffects={outside:0,email:0};if(createMainAccountHistoryStores){accountHistoryStores=await createMainAccountHistoryStores({store:mainStore});if(!accountHistoryStores||Object.keys(accountHistoryStores).sort().join(',')!=='customerAccountsStore,registerStore')throw Error('Return only the two explicit memory account-history stores.');for(const value of Object.values(accountHistoryStores))if(value?.memory!==true||value.directory!==undefined)throw Error('Account history fixture business stores must be memory-only.');if(typeof accountHistoryStores.registerStore.financialSnapshot!=='function'||typeof accountHistoryStores.registerStore.read!=='function'||typeof accountHistoryStores.customerAccountsStore.captureHistoryReadGuard!=='function'||typeof accountHistoryStores.customerAccountsStore.update!=='function')throw Error('Use the real memory account and financial Reader factories.');}
 async function node(store,name,staffRecords){
  const security=createSecurity({store,now:businessNow}),printer={createTestLabel,listPrinters:async()=>[{name:name+' Zebra',driverName:'ZDesigner ZD421-203dpi ZPL',portName:'SYNTHETIC-'+name,dpi:203,isZebra:true,model:'ZD421',status:'ready'}],async printZpl(request,options){options.assertCurrent();spools.push({station:name,printerName:request.printerName});return {status:'queued',windowsJobId:100+spools.length};}},runtime=await createStoreNetworkRuntime({store,security,memory:true,allowLoopbackForTests:true,createIdentity:async()=>certificate,hosts:()=>[{name:'Synthetic loopback test connection',host:'127.0.0.1'}],allowFirewall:async value=>{firewalls.push(value.port);return {configured:true};},printer});
  if(name==='Main'){const original=runtime.service.configureHub;runtime.service.configureHub=(session,payload)=>original(session,{...payload,port:tlsPort});}
   const api=createApi({store,security,now:businessNow,printer:runtime.printer,storeNetwork:runtime,requireStaffIdentity,shipmentStore:createMemoryShipmentStore(name==='Main'?shippingRecords:[]),...(staffRecords?{staffStore:staffRecords}:{}),...(name==='Main'&&accountHistoryStores?{...accountHistoryStores,coordinatedBackground:true,notificationTransport:{mode:'test',verify:async()=>{accountHistoryEffects.email++;throw Error('E10 email verification forbidden');},send:async()=>{accountHistoryEffects.email++;throw Error('E10 email send forbidden');}}}:{}),fetchImpl:async()=>{if(accountHistoryStores)accountHistoryEffects.outside++;throw Error('External service unavailable in isolated browser fixture');}}),handler=async(req,res,url,context)=>{
   if(url.pathname.startsWith('/api/qa-network/')){let value={};if(req.method==='POST'){for await(const chunk of req)value=JSON.parse(chunk.toString('utf8'));}if(url.pathname.endsWith('/availability')){await nodes[0].runtime.storage.update(s=>{s.hub.enabled=value.available===true;});await nodes[0].runtime.onListening();}if(url.pathname.endsWith('/shutdown')){setTimeout(()=>stop().then(()=>process.exit(0)),30);}
    res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({memoryOnly:true,spools,firewalls,mode:runtime.service.publicState().mode,station:name,staffId:person.id}));return true;}
   return api(req,res,url,context);
  };Object.assign(handler,{emptyStoreGuard:api.emptyStoreGuard,close:api.close});
  const server=await createAppServer({store,security,apiHandler:handler,storeNetworkRuntime:runtime,releaseOptions:{enforceBrowser:enforceRelease}}),port=await listen(server);const result={store,security,runtime,api,server,port,name};nodes.push(result);return result;
 }
 const main=await node(mainStore,'Main',staffStore),client=await node(clientStore,'Second');
 const extraClients=[];for(let index=0;index<additionalClients;index++)extraClients.push(await node(createMemoryStore(),'Extra-'+(index+3)));
 async function stop(){for(const item of [...nodes].reverse()){await item.runtime.close();item.server.closeAllConnections();await new Promise(resolve=>item.server.close(resolve));await item.api.close?.();}}
 const publicState={memoryOnly:true,mainBase:'http://127.0.0.1:'+main.port,clientBase:'http://127.0.0.1:'+client.port,tlsPort,staffId:person.id,...(additionalClients?{extraClientBases:extraClients.map(value=>'http://127.0.0.1:'+value.port)}:{})};return {main,client,extraClients,stop,publicState,...(accountHistoryStores?{accountHistoryStores,accountHistoryEffects}: {})};
}
if(process.argv[1]?.replaceAll('\\','/').endsWith('/browser-network29-server.mjs')){const fixture=await createBrowserNetwork29Fixture();await writeFile('output/browser-network29-fixture.json',JSON.stringify(fixture.publicState,null,2));console.log(JSON.stringify(fixture.publicState));for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>fixture.stop().then(()=>process.exit(0)));}
