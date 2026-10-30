// Controlled native boundary: no Windows printer, USB device or label purchase is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createMemoryStore} from '../lib/store.mjs';
import {createStationPrintStore} from '../lib/station-print-store.mjs';
import {createStationPrinter} from '../lib/station-print.mjs';
import {createStationPrintAgent} from '../windows/station-print-agent.mjs';
import {runWithStation,SECONDARY_STATION_ID} from '../lib/station-context.mjs';
const info=name=>({name,driverName:'ZDesigner ZD421-203dpi ZPL',portName:name==='Front Zebra'?'USB001':'USB002',dpi:203,isZebra:true,model:'ZD421',status:'ready'});
test('register217 controlled local Zebra accepts the destination job once, even after a lost acknowledgement, without using the source queue',async t=>{
 const store=createMemoryStore({shipping:{printerName:'Front Zebra',dpi:203,widthInches:4,heightInches:6,enabledCarriers:['ups']}}),queue=await createStationPrintStore({memory:true}),journal=await createStationPrintStore({memory:true,kind:'agent'}),station={stationId:SECONDARY_STATION_ID,stationName:'Packing desk',deviceId:randomUUID(),deviceGeneration:1,assertCurrent:()=>true};
 let frontCalls=0,destinationCalls=0,loseAck=true;const destinationRequests=[];
 const hub=createStationPrinter({store,queueStore:queue,waitMs:5000,pollMs:1,nativePrinter:{listPrinters:async()=>[info('Front Zebra')],async printZpl(){frontCalls++;throw Error('Source printer must not receive the destination job');}}});await hub.ready;t.after(()=>hub.stop());
 await hub.publishInventory(station,{printers:[info('Packing Zebra')]});await runWithStation(station,()=>hub.saveShippingConfig({...store.read().shipping,printerName:'Packing Zebra'}));await runWithStation(station,()=>hub.recordTest({test:{id:randomUUID(),windowsJobId:999,at:'2099-01-01'}}));await runWithStation(station,()=>hub.confirmTest({testId:hub.shippingConfig().test.id}));
 const transport={async request({path,body}){const payload=JSON.parse(body.toString('utf8')),action=path.split('/').at(-1),value=await({inventory:()=>hub.publishInventory(station,payload),pull:()=>hub.pull(station),start:()=>hub.start(station,payload),ack:()=>hub.ack(station,payload)}[action])();if(action==='ack'&&loseAck){loseAck=false;throw Error('Controlled lost acknowledgement reply');}return {statusCode:200,headers:{},body:Buffer.from(JSON.stringify(value))};}};
 const agent=await createStationPrintAgent({transport,journal,station,nativePrinter:{listPrinters:async()=>[info('Packing Zebra')],async printZpl(request,options){options.assertCurrent();destinationCalls++;destinationRequests.push(request);return {status:'queued',windowsJobId:217};}}});t.after(()=>agent.stop());
 const operation={sourceKind:'shipment',sourceId:randomUUID(),attemptId:randomUUID(),sequenceNumber:1,requestId:randomUUID()},request={printerName:'Packing Zebra',dataBase64:Buffer.from('^XA^FO20,20^FDSYNTHETIC QA ONLY - NOT POSTAGE^FS^PQ1^XZ').toString('base64'),documentName:'SYNTHETIC register217 no physical print'},options={expectedDpi:203,operation,assertCurrent:()=>true};
 const pending=runWithStation(station,()=>hub.printZpl(request,options));await new Promise(resolve=>setImmediate(resolve));assert.equal(Object.values(queue.read().jobs)[0].status,'pending');assert.equal(frontCalls+destinationCalls,0);
 await agent.tick();const accepted=await pending;assert.equal(accepted.status,'queued');assert.equal(accepted.windowsJobId,217);assert.equal(accepted.destination.stationId,SECONDARY_STATION_ID);assert.equal(accepted.destination.printer.name,'Packing Zebra');assert.equal(destinationRequests[0].dataBase64,request.dataBase64);assert.equal(frontCalls,0);assert.equal(destinationCalls,1);assert.equal(agent.publicState().pendingAcknowledgements,1);
 await agent.tick();const duplicate=await runWithStation(station,()=>hub.printZpl(request,options));assert.equal(duplicate.windowsJobId,217);assert.equal(agent.publicState().pendingAcknowledgements,0);assert.equal(destinationCalls,1);assert.equal(frontCalls,0);assert.equal(store.read().shipping.printerName,'Front Zebra');
});
