// Actual loopback counters, paired TLS transport, API and printer workers.
// Memory records, invented carrier labels and synthetic printers only.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createReturnChargesStore} from '../lib/return-charges-store.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createStoreNetworkRuntime} from '../lib/store-network-runtime.mjs';
import {createStoreNetworkIdentity} from '../windows/store-network-certificate.mjs';
import {createStationPrintAgent} from '../windows/station-print-agent.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {createTestLabel,PrintError} from '../lib/printer.mjs';
import {PRIMARY_STATION_ID as A,SECONDARY_STATION_ID as B} from '../lib/station-context.mjs';
import {settings,packageDetails,recipientContact} from './easypost-fixture.mjs';

const id=()=>randomUUID(),ownerPin='824691',pins=['246810','135790','975310'];
const pause=()=>new Promise(resolve=>setTimeout(resolve,10));
async function listen(server){server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;assert.notEqual(port,4173);assert.notEqual(port,4174);return port;}
function browser(origin){
  const cookies=new Map();let csrf='',localCsrf='';
  return {async request(route,body){
    const local=/^\/api\/store-network\/(?:join|resume)$/.test(route);
    const response=await fetch(origin+route,{method:body===undefined?'GET':'POST',headers:{cookie:[...cookies].map(([key,value])=>key+'='+value).join('; '),...(body===undefined?{}:{origin,'content-type':'application/json','x-csrf-token':local?localCsrf:csrf})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(30000)});
    for(const raw of response.headers.getSetCookie()){const value=raw.split(';')[0],split=value.indexOf('=');cookies.set(value.slice(0,split),value.slice(split+1));}
    const value = response.headers.get('content-type')?.startsWith('text/html') ? await response.text() : await response.json();
    if(route==='/api/session')csrf=value.csrfToken||csrf;if(route==='/api/store-network/local-state')localCsrf=value.csrfToken||localCsrf;return {status:response.status,body:value};
  },async ok(route,body){const reply=await this.request(route,body);assert.equal(reply.status,200,route+': '+JSON.stringify(reply.body));return reply.body;}};
}
const printerInfo=name=>({name,driverName:'ZDesigner ZD421-203dpi ZPL',portName:'SYNTHETIC-'+name,dpi:203,isZebra:true,model:'ZD421'});
const label=Buffer.from('^XA^PW812^LL1218^FO20,20^FDSYNTHETIC HANDOFF - NOT POSTAGE^FS^PQ1^XZ').toString('base64');

async function fixture(t,{third=false}={}){
  let tick=Date.now();const now=()=>tick;
  const certificate=await createStoreNetworkIdentity({hosts:['127.0.0.1'],allowLoopbackForTests:true}),reservation=http.createServer(),tlsPort=await listen(reservation);await new Promise(resolve=>reservation.close(resolve));
  const nodes=[],spools=[],events=[],records=createMemoryShipmentStore([],{now}),fees=await createReturnChargesStore({memory:true}),staffStore=await createStaffStore({memory:true}),seed=createStaffService(staffStore,{now}),seedOwner={managerUnlocked:true},people=[];
  for(const [index,name]of ['Employee A','Employee B','Employee C'].entries())people.push(await seed.savePerson(seedOwner,{requestId:id(),name,role:'counter',active:true,pin:pins[index]}));
  await seed.configure(seedOwner,{requestId:id(),expectedRevision:0,enabled:true,autoLockMinutes:0});
  const mainStore=createMemoryStore({settings,carriers:{ups:{environment:'production',clientId:'SYNTHETIC',clientSecret:'SYNTHETIC',accountNumber:'SYNTHETIC'}},managerPinHash:await hashPin(ownerPin)});
  let purchases=0,losePath='',loseAck=false,unknownNext=false;
  async function node(name,store){
    const security=createSecurity({store,now}),native={createTestLabel,listPrinters:async()=>[printerInfo(name+' Zebra')],async printZpl(request,options){
      options.assertCurrent();const practice=request.documentName.includes('TEST ONLY');spools.push({register:name,printerName:request.printerName,dataBase64:request.dataBase64,practice});
      if(!practice&&unknownNext){unknownNext=false;throw new PrintError('SYNTHETIC_SPOOL_UNKNOWN','Synthetic Windows acknowledgement was lost',{needsManualCheck:true});}
      return {status:'queued',windowsJobId:100+spools.length};
    }};
    let worker;
    const runtime=await createStoreNetworkRuntime({store,security,now,memory:true,allowLoopbackForTests:true,hosts:()=>[{name:'Synthetic loopback',host:'127.0.0.1'}],createIdentity:async()=>certificate,allowFirewall:async()=>{throw Error('Physical firewall forbidden in this fixture');},printer:native,workerFactory:async options=>{
      const transport={request:async request=>{const reply=await options.transport.request(request);if(name==='Second'&&loseAck&&request.path.endsWith('/ack')){loseAck=false;events.push('lost-worker-ack');throw Error('Synthetic acknowledgement reply lost');}return reply;}};
      worker=await createStationPrintAgent({...options,transport,pollMs:10});return worker;
    }});
    if(name==='Main'){const configure=runtime.service.configureHub;runtime.service.configureHub=(session,payload)=>configure(session,{...payload,port:tlsPort});}
    const api=createApi({store,security,now,requireStaffIdentity:true,storeNetwork:runtime,printer:runtime.printer,...(name==='Main'?{staffStore,returnChargesStore:fees,shipmentStore:records,adapters:{ups:async()=>({rates:[{carrier:'ups',serviceCode:'03',serviceName:'SYNTHETIC Ground',packageCount:1,baseCents:1000,currency:'USD',pricingBasis:'account',warnings:[]}],warnings:[]})},shippingAdapters:{ups:{async createShipment(){purchases++;return {carrier:'ups',shipmentId:'SYNTHETIC-'+purchases,trackingNumber:'SYNTHETIC-'+purchases,packageCount:1,labels:[{format:'ZPL',dpi:203,widthInches:4,heightInches:6,packageSequenceNumber:1,dataBase64:label}],documents:[],carrierChargeCents:1000,currency:'USD',warnings:[]};}}}}:{}),fetchImpl:async()=>{throw Error('External network forbidden in this fixture');}});
    const handler=Object.assign(async(req,res,url,context)=>{if(req.method==='POST'&&url.pathname===losePath){const end=res.end.bind(res);res.end=(bytes,...args)=>{let result;try{result=JSON.parse(String(bytes));}catch{}if(result&&!result.code){losePath='';events.push('lost-api-reply');res.destroy();return res;}return end(bytes,...args);};}return api(req,res,url,context);},{emptyStoreGuard:api.emptyStoreGuard,close:api.close});
    const server=await createAppServer({store,security,apiHandler:handler,storeNetworkRuntime:runtime}),port=await listen(server);await runtime.onListening();
    const result={api,runtime,server,store,browser:browser('http://127.0.0.1:'+port),worker:()=>worker};nodes.push(result);return result;
  }
  t.after(async()=>{for(const value of nodes.reverse()){await value.runtime.close();value.server.closeAllConnections();await new Promise(resolve=>value.server.close(resolve));await value.api.close();}});
  const main=await node('Main',mainStore),second=await node('Second',createMemoryStore()),a=main.browser,b=second.browser;
  await a.ok('/api/session');await a.ok('/api/unlock',{pin:ownerPin});
  const denied=await a.request('/api/register/carts',{requestId:id()});assert.equal(denied.body.code,'STAFF_SIGN_IN_REQUIRED');
  await a.ok('/api/staff/sign-in',{staffId:people[0].id,pin:pins[0]});
  await a.ok('/api/register/settings',{requestId:id(),expectedRevision:0,taxRules:{products:{percent:'8.75'},packing:{percent:'7.25'},postage:{exempt:true},services:{exempt:true}}});
  const itemId=id();await a.ok('/api/register/catalog',{requestId:id(),expectedRevision:0,items:[{id:itemId,name:'Synthetic tape',category:'products',unitPriceCents:350,trackStock:true,stockQuantity:10,reorderPoint:0,active:true}]});
  await a.ok('/api/store-network/configure',{host:'127.0.0.1',requestId:id()});
  async function join(client,person,index,stationId){const pairing=await a.ok('/api/store-network/pair',{requestId:id(),...(stationId?{stationId}:{})});await client.ok('/api/store-network/local-state');await client.ok('/api/store-network/join',{requestId:id(),pairingCode:pairing.pairingCode});await client.ok('/api/session');assert.equal((await client.request('/api/register/carts',{requestId:id()})).body.code,'STAFF_SIGN_IN_REQUIRED');await client.ok('/api/staff/sign-in',{staffId:person.id,pin:pins[index]});await client.ok('/api/unlock',{pin:ownerPin});}
  await join(b,people[1],1);
  let c,thirdNode,thirdId;
  if(third){thirdId=(await a.ok('/api/store-network/stations',{requestId:id(),name:'Third register'})).station.id;thirdNode=await node('Third',createMemoryStore());c=thirdNode.browser;await join(c,people[2],2,thirdId);}
  for(const client of [a,b,...(c?[c]:[])])await client.ok('/api/register/till/open',{requestId:id(),openingCashCents:client===a?1000:2000});
  async function mixedCart(client=a){let cart=await client.ok('/api/register/carts',{requestId:id()});cart=await client.ok('/api/register/carts/'+cart.id+'/lines',{requestId:id(),expectedRevision:cart.revision,itemId,quantity:2});return client.ok('/api/register/carts/'+cart.id+'/service',{requestId:id(),expectedRevision:cart.revision,name:'Synthetic packing labor',amountCents:275,taxCategory:'services'});}
  async function approve(client,name){for(let count=0;count<100;count++){if((await client.ok('/api/printers')).printers.some(row=>row.name===name+' Zebra'))break;await pause();}await client.ok('/api/shipping/setup',{printerName:name+' Zebra',dpi:203,widthInches:4,heightInches:6,enabledCarriers:['ups'],dhl4x6Validated:false,uspsUntracked4x6Validated:false});const result=await client.ok('/api/printer/test',{confirmed:true,requestId:id()});await client.ok('/api/printer/confirm',{confirmed:true,testId:result.test.id});}
  async function prepare(){const rates=await a.ok('/api/rates',{...packageDetails,sender:undefined,shipDate:new Date(Date.now()+86400000).toISOString().slice(0,10)}),job=await a.ok('/api/shipments/prepare',{quoteId:rates.quotes[0].id,recipientContact,contentsAllowed:true}),checkout=await a.ok('/api/register/shipping-checkout',{action:'begin',shipmentId:job.id});return {job,cart:checkout.cart};}
  return {a,b,c,main,second,thirdNode,thirdId,itemId,people,staffStore,records,fees,spools,events,mixedCart,approve,prepare,advance:ms=>{tick+=ms;},purchases:()=>purchases,loseReply:path=>{losePath=path;},loseAck:()=>{loseAck=true;},unknown:()=>{unknownNext=true;}};
}

test('strict named employees move the same unpaid sale over TLS and a lost payment reply never loses items or duplicates cash and stock',{skip:process.platform!=='win32'},async t=>{
  const f=await fixture(t),original=await f.mixedCart(),move={requestId:id(),expectedRevision:original.revision},path='/api/register/carts/'+original.id;
  assert.equal(original.totalCents,1036);assert.equal(original.taxCents,61);
  f.loseReply(path+'/resume');assert.equal((await f.b.request(path+'/resume',move)).status,503);
  const moved=await f.b.ok(path+'/resume',move);assert.equal(moved.id,original.id);assert.equal(moved.stationId,B);assert.deepEqual(moved.lines,original.lines);assert.equal(moved.totalCents,original.totalCents);assert.equal(moved.taxCents,original.taxCents);assert.equal(moved.transfers.length,1);assert.equal(moved.transfers[0].actor.staffId,f.people[1].id);
  assert.equal((await f.a.request(path)).body.code,'REGISTER_CART_OTHER_STATION');assert.equal((await f.a.request(path+'/lines',{requestId:id(),expectedRevision:original.revision,itemId:f.itemId,quantity:1})).body.code,'REGISTER_CART_OTHER_STATION');assert.equal((await f.a.request(path+'/pay',{requestId:id(),expectedRevision:original.revision,tenderedCents:2000})).body.code,'REGISTER_CART_OTHER_STATION');
  const payment={requestId:id(),expectedRevision:moved.revision,tenderedCents:2000};f.loseReply(path+'/pay');assert.equal((await f.b.request(path+'/pay',payment)).status,503);
  const sale=await f.b.ok(path+'/pay',payment);assert.equal(sale.actor.staffId,f.people[1].id);assert.equal(sale.actor.name,'Employee B');assert.equal(sale.stationId,B);assert.equal(sale.changeCents,964);assert.deepEqual(sale.lines,moved.lines);assert.equal((await f.b.ok(path+'/pay',payment)).id,sale.id);
  const savedReceiptPath = '/api/register/sales/' + sale.id + '/receipt';
  const html = await f.a.ok(savedReceiptPath + '?format=html&paper=58mm');
  assert.ok(html.includes(sale.receiptNumber) && html.includes('Employee B'));
  assert.equal(await f.b.ok(savedReceiptPath + '?format=html&paper=58mm'), html);
  const remotePrint = await f.b.request('/api/printer-routing/print-sale', {saleId: sale.id});
  assert.equal(remotePrint.body.code, 'USE_LOCAL_PRINT_WINDOW');
  assert.equal((await f.b.ok(savedReceiptPath)).id, sale.id);
  const receipt=await f.a.ok('/api/register/sales/'+sale.id+'/receipt');assert.equal(receipt.actor.staffId,f.people[1].id);assert.equal(receipt.totalCents,original.totalCents);assert.equal((await f.a.ok('/api/register/sales')).sales.length,1);assert.equal((await f.a.ok('/api/register/catalog')).items[0].stockQuantity,8);assert.equal((await f.a.ok('/api/register/till')).current.expectedCashCents,1000);assert.equal((await f.b.ok('/api/register/till')).current.expectedCashCents,3036);assert.equal(f.staffStore.read().shifts.length,0);assert.equal(f.events.filter(value=>value==='lost-api-reply').length,2);assert.equal(f.spools.length,0);assert.equal(f.purchases(),0);
});

test('two authenticated TLS destinations racing an unfinished sale get one owner and stale retries cannot take it back',{skip:process.platform!=='win32'},async t=>{
  const f=await fixture(t,{third:true}),original=await f.mixedCart(),path='/api/register/carts/'+original.id,clients=[f.b,f.c],requests=clients.map(()=>({requestId:id(),expectedRevision:original.revision}));
  const results=await Promise.all(clients.map((client,index)=>client.request(path+'/resume',requests[index])));assert.equal(results.filter(value=>value.status===200).length,1);assert.equal(results.find(value=>value.status!==200).body.code,'REGISTER_CHANGED');
  const winner=results.findIndex(value=>value.status===200),loser=1-winner,moved=results[winner].body;assert.deepEqual(moved.lines,original.lines);assert.equal(moved.totalCents,original.totalCents);assert.equal((await clients[winner].ok(path+'/resume',requests[winner])).revision,moved.revision);assert.equal((await clients[loser].request(path+'/pay',{requestId:id(),expectedRevision:moved.revision,tenderedCents:2000})).body.code,'REGISTER_CART_OTHER_STATION');
  const later=await clients[loser].ok(path+'/resume',{requestId:id(),expectedRevision:moved.revision});assert.equal(later.transfers.length,2);assert.equal((await clients[winner].request(path+'/resume',requests[winner])).body.code,'REGISTER_CART_OTHER_STATION');assert.equal((await f.a.request(path+'/abandon',{requestId:id(),expectedRevision:original.revision})).body.code,'REGISTER_CART_OTHER_STATION');
  const sale=await clients[loser].ok(path+'/pay',{requestId:id(),expectedRevision:later.revision,tenderedCents:later.totalCents});assert.equal(sale.actor.staffId,f.people[loser+1].id);assert.equal(sale.stationId,loser===0?B:f.thirdId);assert.equal((await f.a.ok('/api/register/catalog')).items[0].stockQuantity,8);assert.equal((await f.a.ok('/api/register/sales')).sales.length,1);assert.equal((await clients[winner].ok('/api/register/till')).current.expectedCashCents,2000);assert.equal((await clients[loser].ok('/api/register/till')).current.expectedCashCents,3036);
});

test('a real received return retains Employee A and its dedicated fee link when Employee B moves and pays the sale over TLS',{skip:process.platform!=='win32'},async t=>{
  const f=await fixture(t),unrelated=await f.mixedCart(),received=await f.a.ok('/api/operations/returns',{requestKey:id(),retailer:'amazon',carrier:'ups',trackingNumbers:['1Z999AA10123456784'],packageCount:1,returnLabelConfirmed:true,staff:'Spoofed initials'}),record=received.record;
  assert.equal(record.receivedBy.staffId,f.people[0].id);assert.equal(record.receivedBy.name,'Employee A');
  const options=await f.a.ok('/api/return-charges/options'),payload={requestId:id(),expectedOptionsFingerprint:options.fingerprint,printing:{quantity:2,unitPriceCents:150},packingLaborCents:200,items:[{itemId:f.itemId,quantity:2}],staff:'Spoofed fee initials'},fee=await f.a.ok('/api/return-charges/'+record.id+'/prepare',payload),path='/api/register/carts/'+fee.cartId;
  assert.equal(fee.status,'unpaid');assert.equal(fee.cart.lines.length,3);assert.equal(fee.cart.totalCents,1261);assert.notEqual(fee.cartId,unrelated.id);const savedFees=f.fees.read(),savedReturn=(await f.a.ok('/api/operations/intakes/'+record.id)).record;
  const other=await f.b.ok('/api/return-charges/'+record.id);assert.equal(other.status,'other_register');assert.equal(other.cartId,fee.cartId);assert.equal((await f.a.ok('/api/register/catalog')).items[0].stockQuantity,10);
  const move={requestId:id(),expectedRevision:fee.cart.revision},moved=await f.b.ok(path+'/resume',move);assert.equal(moved.id,fee.cartId);assert.deepEqual(moved.lines,fee.cart.lines);assert.equal(moved.totalCents,fee.cart.totalCents);assert.equal((await f.a.request(path+'/pay',{requestId:id(),expectedRevision:fee.cart.revision,tenderedCents:2000})).body.code,'REGISTER_CART_OTHER_STATION');
  const request={requestId:id(),expectedRevision:moved.revision,tenderedCents:2000},sale=await f.b.ok(path+'/pay',request);assert.equal(sale.actor.staffId,f.people[1].id);assert.equal(sale.stationId,B);assert.equal((await f.b.ok(path+'/pay',request)).id,sale.id);
  for(const client of [f.a,f.b]){const view=await client.ok('/api/return-charges/'+record.id);assert.equal(view.status,'paid');assert.equal(view.returnId,record.id);assert.equal(view.cartId,fee.cartId);assert.equal(view.saleId,sale.id);assert.equal(view.cart.receipt.actor.staffId,f.people[1].id);const detail=await client.ok('/api/operations/intakes/'+record.id);assert.deepEqual(detail.record.receivedBy,savedReturn.receivedBy);assert.deepEqual(detail.record.events,savedReturn.events);}
  assert.deepEqual(f.fees.read(),savedFees);assert.deepEqual((await f.a.ok('/api/operations/intakes/'+record.id)).record,savedReturn);assert.deepEqual(await f.a.ok('/api/register/carts/'+unrelated.id),unrelated);assert.equal((await f.a.ok('/api/register/catalog')).items[0].stockQuantity,8);assert.equal((await f.a.ok('/api/register/till')).current.expectedCashCents,1000);assert.equal((await f.b.ok('/api/register/till')).current.expectedCashCents,3261);assert.equal((await f.a.ok('/api/register/sales')).sales.length,1);assert.equal(f.spools.length,0);assert.equal(f.purchases(),0);
});

test('TLS shipping handoff refuses an untested destination and an expired price without moving or collecting money',{skip:process.platform!=='win32'},async t=>{
  const f=await fixture(t);await f.approve(f.a,'Main');const prepared=await f.prepare(),path='/api/register/carts/'+prepared.cart.id,request={requestId:id(),expectedRevision:prepared.cart.revision},jobBefore=await f.records.get(prepared.job.id);
  const untested=await f.b.request(path+'/resume',request);assert.equal(untested.body.code,'SHIPPING_SETUP_REQUIRED');assert.deepEqual(await f.a.ok(path),prepared.cart);assert.deepEqual(await f.records.get(prepared.job.id),jobBefore);
  await f.approve(f.b,'Second');f.advance(16*60000);const expired=await f.b.request(path+'/resume',request);assert.equal(expired.body.code,'STALE_QUOTE');assert.deepEqual(await f.a.ok(path),prepared.cart);assert.deepEqual(await f.records.get(prepared.job.id),jobBefore);assert.equal((await f.a.ok('/api/register/sales')).sales.length,0);assert.equal(f.purchases(),0);assert.equal(f.spools.filter(value=>!value.practice).length,0);
});

for(const uncertain of [false,true])test('moved shipping keeps destination Zebra for '+(uncertain?'an uncertain original and explicit reviewed reprint':'queued original, lost worker acknowledgement and reprint'),{skip:process.platform!=='win32'},async t=>{
  const f=await fixture(t);await f.approve(f.a,'Main');await f.approve(f.b,'Second');const prepared=await f.prepare(),path='/api/register/carts/'+prepared.cart.id,moved=await f.b.ok(path+'/resume',{requestId:id(),expectedRevision:prepared.cart.revision});
  assert.deepEqual(moved.lines,prepared.cart.lines);assert.equal((await f.records.get(prepared.job.id)).stationId,B);const sale=await f.b.ok(path+'/pay',{requestId:id(),expectedRevision:moved.revision,tenderedCents:2000});assert.equal(sale.actor.staffId,f.people[1].id);assert.equal(sale.stationId,B);assert.equal(sale.totalCents,1200);
  if(uncertain)f.unknown();else f.loseAck();const bought=await f.b.ok('/api/shipments/'+prepared.job.id+'/purchase',{saleId:sale.id,customerTotalCents:1200});assert.equal(bought.status,'purchased');assert.equal(bought.printStatus,uncertain?'print_unknown':'queued');assert.equal(f.purchases(),1);
  const output=()=>f.spools.filter(value=>!value.practice);assert.deepEqual(output().map(value=>value.register),['Second']);assert.equal(output()[0].printerName,'Second Zebra');assert.equal(output()[0].dataBase64,label);
  assert.equal((await f.a.request('/api/shipments/'+prepared.job.id+'/print',{requestId:id(),confirmed:true,printerChecked:true})).body.code,'SHIPMENT_STATION_REQUIRED');assert.equal((await f.b.request('/api/shipments/'+prepared.job.id+'/print',{requestId:id()})).body.code,'CHECK_PRINTER_FIRST');
  const replay=await f.b.ok('/api/shipments/'+prepared.job.id+'/purchase',{saleId:sale.id,customerTotalCents:1200});assert.equal(replay.printStatus,bought.printStatus);assert.equal(output().length,1);assert.equal(f.purchases(),1);
  assert.notEqual((await f.a.request(path+'/resume',{requestId:id(),expectedRevision:moved.revision})).status,200);assert.equal((await f.records.get(prepared.job.id)).stationId,B);assert.equal(output().length,1);
  if(!uncertain){for(let i=0;i<100&&f.second.worker().publicState().pendingAcknowledgements;i++)await pause();assert.equal(f.second.worker().publicState().pendingAcknowledgements,0);assert.equal(f.events.filter(value=>value==='lost-worker-ack').length,1);}else assert.equal(f.second.worker().publicState().needsQueueCheck,1);
  const print={requestId:id(),confirmed:true,printerChecked:true};f.loseReply('/api/shipments/'+prepared.job.id+'/print');assert.equal((await f.b.request('/api/shipments/'+prepared.job.id+'/print',print)).status,503);const printed=await f.b.ok('/api/shipments/'+prepared.job.id+'/print',print);assert.equal(printed.printStatus,'queued');assert.deepEqual(output().map(value=>value.register),['Second','Second']);assert.ok(output().every(value=>value.printerName==='Second Zebra'));assert.equal(f.purchases(),1);assert.equal((await f.a.ok('/api/register/sales')).sales.length,1);assert.equal((await f.a.ok('/api/register/till')).current.expectedCashCents,1000);assert.equal((await f.b.ok('/api/register/till')).current.expectedCashCents,3200);assert.equal((await f.a.ok('/api/session')).shipping.verified,true);assert.equal((await f.b.ok('/api/session')).shipping.verified,true);
});
