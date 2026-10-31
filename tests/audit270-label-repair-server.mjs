import {readFile} from 'node:fs/promises';
// Disposable QA: memory records and fake Zebra only. Never opens installed store data.
import {randomUUID,createHash} from 'node:crypto';
import {once} from 'node:events';
import {createShippingBrowserFixture} from './shipping-browser-server.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {validateZpl} from '../lib/printer.mjs';
import {fixturePaymentLedger} from './register-test-ledger.mjs';
const base=await createShippingBrowserFixture({log:()=>{}}),register=await createRegisterStore({memory:true}),hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const items=[{id:randomUUID(),name:'Synthetic packing tape',category:'products',unitPriceCents:499,unitCostCents:123,barcode:'001234567890',trackStock:true,stockQuantity:8,reorderPoint:2,active:true},{id:randomUUID(),name:'Synthetic greeting card',category:'products',unitPriceCents:299,unitCostCents:101,barcode:'',trackStock:false,stockQuantity:0,reorderPoint:0,active:true}];
await register.saveCatalog({requestId:randomUUID(),expectedRevision:0,items});
const staffStore=await createStaffStore({memory:true}),staff=createStaffService(staffStore,{identityRequired:true}),person=await staff.savePerson({managerUnlocked:true},{requestId:randomUUID(),name:'Synthetic Label Alex',pin:'246810',role:'supervisor',active:true});
await staff.configure({managerUnlocked:true},{requestId:randomUUID(),expectedRevision:0,enabled:true,autoLockMinutes:30});
const spools=[],original={catalog:hash(register.catalog({manager:true})),business:hash(register.read()),store:hash(base.store.read())};let external=0;
const labelJobId=randomUUID(),labelPieces=[1,2,3].map(sequenceNumber=>({sequenceNumber,trackingNumber:'SYNTHETIC-LABEL-'+sequenceNumber})),labelSource=[1,2,3].map(packageSequenceNumber=>({format:'ZPL',dpi:203,widthInches:4,heightInches:6,packageSequenceNumber,trackingNumber:'SYNTHETIC-LABEL-'+packageSequenceNumber,dataBase64:Buffer.from(`^XA^PW812^LL1218^FO20,20^FDSYNTHETIC BOX ${packageSequenceNumber} - NOT POSTAGE^FS^PQ1^XZ`).toString('base64')}));
await base.shipmentStore.create({id:labelJobId,quoteId:randomUUID(),status:'purchased',source:'api',carrier:'ups',serviceName:'Synthetic Ground',trackingNumber:labelPieces[0].trackingNumber,packageCount:3,packages:labelPieces,labels:labelSource,documents:[],customerTotalCents:3600,carrierChargeCents:3000,paymentSource:'test_fixture',payment:{confirmed:true,source:'test_fixture'},printStatus:'queued',physicalLabelConfirmed:true,documentsConfirmed:true,shipment:{label:{format:'ZPL',dpi:203,widthInches:4,heightInches:6},packages:[1,2,3].map(sequenceNumber=>({sequenceNumber,weight:{pounds:2},dimensions:{length:12,width:9,height:6,unit:'IN'}})),origin:base.store.read().settings.origin,destination:{streetLines:['2 Synthetic Street'],city:'New York',state:'NY',postalCode:'10001',countryCode:'US',contact:{name:'Synthetic Recipient',phone:'2095550101'}}},carrierCredentialFingerprint:hash(base.store.read().carriers.ups),configFingerprint:hash({settings:base.store.read().settings,shipping:base.store.read().shipping,credentials:base.store.read().carriers.ups})});
const printer={...base.printer,async printZpl(request,options){options.assertCurrent();validateZpl(request.dataBase64,{retailQuantity:options.retailQuantity});options.assertCurrent();const windowsJobId=9000+spools.length+1;spools.push({printerName:request.printerName,zpl:Buffer.from(request.dataBase64,'base64').toString('ascii'),quantity:options.retailQuantity,operation:options.operation,windowsJobId});return {status:'queued',windowsJobId};}};
const fetchImpl=async()=>{external++;throw Error('LABEL QA BLOCKED EXTERNAL NETWORK');},api=createApi({paymentLedger:fixturePaymentLedger,requireStaffIdentity:true,staffStore,store:base.store,security:base.security,registerStore:register,shipmentStore:base.shipmentStore,adapters:base.adapters,shippingAdapters:{...base.shippingAdapters,ups:{...base.shippingAdapters.ups,async voidShipment(){base.counters.voids++;return {status:'void_requested',warnings:['Synthetic request only']};}}},printer,fetchImpl});
let losePrintReply=false;const printRequests=[],tracked=['dist/checkout.mjs','dist/staff-entry.mjs','dist/counter.mjs','lib/shipping.mjs','lib/staff-permissions.mjs'],hashes=async()=>Object.fromEntries(await Promise.all(tracked.map(async f=>[f,hash(await readFile(f,'utf8'))]))),startupSources=await hashes();
const server=await createAppServer({store:base.store,security:base.security,fetchImpl,apiHandler:async(req,res,url,context)=>{
 const send=value=>{res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
 if(['/api/store-network/connection','/api/store-network/local-state'].includes(url.pathname)&&req.method==='GET')return send({mode:'standalone',connected:true,pendingPairing:false,repairRequired:false});
 if(url.pathname==='/api/audit270-label-repair/status')return send({memoryOnly:true,realStoreTouched:false,startupSources,currentSources:await hashes(),printRequests,original,preserved:{catalog:hash(register.catalog({manager:true})),business:hash(register.read()),store:hash(base.store.read())},spools,external,counters:base.counters,staffShifts:staffStore.read().shifts,labelJob:await base.shipmentStore.get(labelJobId),originalLabels:labelSource});
 if(url.pathname==='/api/audit270-label-repair/shutdown'&&req.method==='POST'){send({memoryOnly:true});setTimeout(async()=>{await api.close();server.closeAllConnections();server.close(()=>process.exit(0));},20);return true;}
 if(url.pathname==='/api/audit270-label-repair/interrupt'&&req.method==='POST'){losePrintReply=true;return send({ok:true});}
 if(url.pathname==='/api/shipments/'+labelJobId+'/print'&&req.method==='POST'){
  const end=res.end.bind(res);res.end=(bytes,...rest)=>{if(res.statusCode===200&&losePrintReply){losePrintReply=false;res.writeHead(503,{'Content-Type':'application/json'});return end(JSON.stringify({error:'Synthetic lost successful printer reply',code:'AUDIT_REPLY_INTERRUPTED'}));}return end(bytes,...rest);};printRequests.push({path:url.pathname,at:Date.now()});
 }
 return api(req,res,url,context);
}});server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;if([4173,4174,4175].includes(port))throw Error('Real counter port forbidden');console.log(JSON.stringify({memoryOnly:true,requireStaffIdentity:true,realStoreTouched:false,port,pid:process.pid,origin:'http://127.0.0.1:'+port,person:{...person,pin:'246810'},ownerPin:'824691',items,labelJobId}));
