import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createMemoryStore} from '../lib/store.mjs';
import {createStationPrintStore} from '../lib/station-print-store.mjs';
import {createStationPrinter} from '../lib/station-print.mjs';
import {createStationPrintAgent} from '../windows/station-print-agent.mjs';
import {runWithStation} from '../lib/station-context.mjs';
import {assertPulledJob} from '../lib/station-print-core.mjs';
import {validateZpl,PrintError} from '../lib/printer.mjs';

const info=name=>({name,driverName:'ZDesigner ZD421-203dpi ZPL',portName:'SYNTHETIC-ONLY',dpi:203,isZebra:true,model:'ZD421',status:'ready'});
const encoded=quantity=>Buffer.from(`^XA^PW406^LL203^FO20,20^FDRETAIL TEST ONLY^FS^PQ${quantity}^XZ`,'ascii').toString('base64');
const operation=sourceKind=>({sourceKind,sourceId:randomUUID(),attemptId:randomUUID(),sequenceNumber:1,requestId:randomUUID()});
const settle=()=>new Promise(resolve=>setImmediate(resolve));
async function fixture(){
  const store=createMemoryStore({shipping:{printerName:'Main fake Zebra',dpi:203,widthInches:4,heightInches:6,enabledCarriers:['ups']}}),queue=await createStationPrintStore({memory:true}),journal=await createStationPrintStore({memory:true,kind:'agent'}),context={stationId:randomUUID(),stationName:'Register 2',deviceId:randomUUID(),deviceGeneration:1,assertCurrent(){if(!deviceCurrent)throw Error('SYNTHETIC DEVICE REVOKED');return true;}};
  let sourceCurrent=true,deviceCurrent=true,lostAck=false,printsA=0,printsB=0,uncertain=false;const received=[];
  const nativeA={listPrinters:async()=>[info('Main fake Zebra')],async printZpl(){printsA++;throw Error('Main Zebra must never receive Register2 stickers');}},nativeB={listPrinters:async()=>[info('Second fake Zebra')],async printZpl(request,options){options.assertCurrent();validateZpl(request.dataBase64,{retailQuantity:options.retailQuantity});received.push({request:structuredClone(request),quantity:options.retailQuantity});printsB++;if(uncertain)throw new PrintError('SYNTHETIC_PARTIAL_BATCH','A synthetic batch result was lost',{needsManualCheck:true});return {status:'queued',windowsJobId:201};}};
  const hub=createStationPrinter({store,queueStore:queue,nativePrinter:nativeA,waitMs:5000,pollMs:1});await hub.ready;await hub.publishInventory(context,{printers:[info('Second fake Zebra')]});await runWithStation(context,()=>hub.saveShippingConfig({...store.read().shipping,printerName:'Second fake Zebra'},{assertCurrent(){}}));await runWithStation(context,()=>hub.recordTest({test:{id:randomUUID(),windowsJobId:999,at:'2099-01-01'}}));await runWithStation(context,()=>hub.confirmTest({testId:hub.shippingConfig().test.id}));
  const transport={async request({path,body}){const payload=JSON.parse(body.toString('utf8')),action=path.split('/').at(-1);try{const value=await({inventory:()=>hub.publishInventory(context,payload),pull:()=>hub.pull(context),start:()=>hub.start(context,payload),ack:()=>hub.ack(context,payload)}[action])();if(action==='ack'&&lostAck){lostAck=false;throw Object.assign(Error('Synthetic lost acknowledgement reply'),{lost:true});}return {statusCode:200,headers:{},body:Buffer.from(JSON.stringify(value))};}catch(error){if(error.lost)throw error;return {statusCode:error.status||409,headers:{},body:Buffer.from(JSON.stringify({code:error.code||'SYNTHETIC',error:error.message}))};}}};
  const guard=()=>{if(!sourceCurrent)throw Object.assign(Error('Synthetic saved item changed'),{needsManualCheck:false});};
  const request=quantity=>({printerName:'Second fake Zebra',documentName:'ISOLATED retail stickers',dataBase64:encoded(quantity)});
  const enqueue=(op=operation('utility'),quantity=10,optionQuantity=quantity)=>runWithStation(context,()=>hub.printZpl(request(quantity),{operation:op,retailQuantity:optionQuantity,expectedDpi:203,assertCurrent:guard})).then(value=>({value}),error=>({error}));
  return {store,queue,journal,context,hub,transport,received,request,enqueue,makeAgent:()=>createStationPrintAgent({transport,journal,station:context,nativePrinter:nativeB}),prints:()=>({a:printsA,b:printsB}),loseAck:()=>{lostAck=true;},expireSource:()=>{sourceCurrent=false;},revoke:()=>{deviceCurrent=false;},uncertain:()=>{uncertain=true;}};
}

test('a paired retail batch preserves ten copies as one second-register Windows job and lost ack replay never prints again',async()=>{
  const f=await fixture(),op=operation('utility'),pending=f.enqueue(op);await settle();const queued=Object.values(f.queue.read().jobs)[0];assert.equal(queued.retailQuantity,10);assert.deepEqual(f.prints(),{a:0,b:0});const agent=await f.makeAgent();f.loseAck();await agent.tick();const first=await pending;assert.equal(first.value.windowsJobId,201);assert.equal(first.value.destination.stationId,f.context.stationId);assert.equal(agent.publicState().pendingAcknowledgements,1);await agent.tick();assert.equal(agent.publicState().pendingAcknowledgements,0);assert.equal((await f.enqueue(op)).value.windowsJobId,201);assert.deepEqual(f.prints(),{a:0,b:1});assert.equal(f.received[0].quantity,10);assert.equal(Buffer.from(f.received[0].request.dataBase64,'base64').toString('ascii').includes('^PQ10'),true);assert.equal(f.store.read().shipping.printerName,'Main fake Zebra');await agent.stop();await f.hub.stop();
});

test('station printing refuses bulk for carrier/test/imported sources, unapproved counts and mismatched copy bytes before creating a job',async()=>{
  const f=await fixture();for(const kind of ['shipment','test','imported','designer','shelf'])assert.equal((await f.enqueue(operation(kind))).error.code,'RETAIL_PRINT_QUANTITY_INVALID');for(const quantity of [0,101,1.5,'10',null])assert.equal((await f.enqueue(operation('utility'),10,quantity)).error.code,'RETAIL_PRINT_QUANTITY_INVALID');assert.equal((await f.enqueue(operation('utility'),10,9)).error.code,'RETAIL_QUANTITY_MISMATCH');assert.equal(Object.keys(f.queue.read().jobs).length,0);assert.deepEqual(f.prints(),{a:0,b:0});await f.hub.stop();
});

test('retail quantity cannot change in protected hub/journal records, pulled bytes or the same original request',async()=>{
  const f=await fixture(),op=operation('utility'),pending=f.enqueue(op);await settle();const {job}=await f.hub.pull(f.context);assert.equal(job.retailQuantity,10);assert.equal(assertPulledJob(job,{...f.context,generation:1}),job);assert.throws(()=>assertPulledJob({...job,retailQuantity:9},{...f.context,generation:1}));assert.throws(()=>assertPulledJob({...job,retailQuantity:undefined},{...f.context,generation:1}));assert.throws(()=>assertPulledJob({...job,operation:{...job.operation,sourceKind:'shipment'}},{...f.context,generation:1}));await assert.rejects(f.queue.update(s=>{s.jobs[job.id].retailQuantity=9;}),{code:'STATION_PRINT_STORAGE'});assert.equal((await f.enqueue(op,11)).error.code,'PRINT_REQUEST_CHANGED');const agent=await f.makeAgent();await agent.tick();assert.equal((await pending).value.windowsJobId,201);await assert.rejects(f.journal.update(s=>{s.jobs[job.id].retailQuantity=11;}),{code:'STATION_PRINT_STORAGE'});await assert.rejects(f.journal.update(s=>{s.jobs[job.id].job.retailQuantity=11;}),{code:'STATION_PRINT_STORAGE'});assert.deepEqual(f.prints(),{a:0,b:1});await agent.stop();await f.hub.stop();
});

test('an uncertain partial retail batch remains one attempt and cannot be automatically resumed or re-spooled',async()=>{
  const f=await fixture(),op=operation('utility');f.uncertain();const pending=f.enqueue(op);await settle();const agent=await f.makeAgent();await agent.tick();assert.equal((await pending).error.needsManualCheck,true);await agent.tick();assert.equal((await f.enqueue(op)).error.needsManualCheck,true);assert.deepEqual(f.prints(),{a:0,b:1});assert.equal(agent.publicState().needsQueueCheck,1);await agent.stop();await f.hub.stop();
});

test('changed source or revoked device prevents a pending retail batch and never falls back to the main Zebra',async()=>{
  for(const kind of ['source','device']){const f=await fixture(),pending=f.enqueue();await settle();if(kind==='source')f.expireSource();else f.revoke();const agent=await f.makeAgent();if(kind==='source')await agent.tick();else assert.match((await agent.tick()).message,/DEVICE REVOKED/);await f.hub.cancelPending();assert.ok((await pending).error);assert.deepEqual(f.prints(),{a:0,b:0});await agent.stop();await f.hub.stop();}
});
