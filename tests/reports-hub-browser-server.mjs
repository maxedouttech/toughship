// Disposable loopback-only reporting fixture. All canonical business data is in memory.
// Carrier, email and physical device access are rejected rather than simulated.
import {once} from 'node:events';
import {randomUUID,createHash} from 'node:crypto';
import {writeFile,mkdir} from 'node:fs/promises';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {PRIMARY_STATION_ID,SECONDARY_STATION_ID} from '../lib/station-context.mjs';

const request=payload=>({requestId:randomUUID(),...payload}),digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const station={id:PRIMARY_STATION_ID,name:'Front counter'},otherStation={id:SECONDARY_STATION_ID,name:'Packing desk'},today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles'}).format(new Date()),monthStart=today.slice(0,8)+'01';
let now=Date.parse(monthStart+'T18:00:00Z');
const store=createMemoryStore({managerPinHash:await hashPin('824691'),settings:{configured:true,businessName:'SYNTHETIC report store',markupPercent:'20',flatFee:'0.00',pickupMethod:'dropoff',origin:{streetLines:['123 Synthetic Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'Synthetic owner',phone:'2095550100'}}}}),shipmentStore=createMemoryShipmentStore(),register=await createRegisterStore({memory:true,now:()=>now,business:()=>store.read().settings});
const actor={kind:'owner',authenticated:true,name:'Synthetic owner'};
const access=registerStation=>({stationId:registerStation.id,stationName:registerStation.name,sharedStore:true,managerUnlocked:true,counterActor:actor,counterPermissionCheck:async()=>actor});
await register.configure(request({expectedRevision:0,acceptChecks:true,taxRules:{products:{percent:'8.75'},packing:{percent:'8.75'},services:{exempt:true},postage:{exempt:true}}}));
for(const target of [station,otherStation])await register.openTill(request({openingCashCents:10000}),access(target));
const itemId=randomUUID(),lowItemId=randomUUID(),stoppedId=randomUUID();
const items=[{id:itemId,name:'Synthetic original tape',category:'products',unitPriceCents:1000,unitCostCents:77777,barcode:'00007007',trackStock:true,stockQuantity:400,reorderPoint:3,active:true},{id:lowItemId,name:'Synthetic low stock box',category:'packing',unitPriceCents:500,unitCostCents:88888,barcode:'00000009',trackStock:true,stockQuantity:1,reorderPoint:2,active:true},{id:stoppedId,name:'Synthetic stopped product',category:'products',unitPriceCents:250,barcode:'STOPPED',trackStock:false,stockQuantity:0,reorderPoint:0,active:true}];
await register.saveCatalog(request({expectedRevision:0,items}));
async function productSale(item,quantity=1,registerStation=station,discount=0,check=false){const session=access(registerStation);let cart=await register.createCart(request(),session);cart=await register.addItem(cart.id,request({expectedRevision:cart.revision,itemId:item,quantity}),session);if(discount)cart=await register.discountLine(cart.id,cart.lines[0].id,request({expectedRevision:cart.revision,unitDiscountCents:discount,reason:'SYNTHETIC approved discount'}),session);return register.pay(cart.id,request({expectedRevision:cart.revision,...(check?{tenders:[{method:'check',amountCents:cart.totalCents,reference:'SYNTHETIC-TEST-CHECK'}]}:{tenderType:'cash',tenderedCents:cart.totalCents})}),session);}
const oldSale=await productSale(itemId,3,station,100),stoppedSale=await productSale(stoppedId,1,otherStation,0,true);
now=Date.parse(today+'T18:00:00Z');
for(let i=0;i<103;i++){now++;await productSale(itemId,1,i%2?otherStation:station);}
await register.refund(oldSale.id,request({lines:[{lineId:oldSale.lines[0].id,quantity:1}],method:'cash',reason:'SYNTHETIC partial return',restock:true}),access(otherStation));
const current=register.catalog({manager:true});await register.saveCatalog(request({expectedRevision:current.revision,expectedCatalogFingerprint:current.fingerprint,items:current.items.map(item=>item.id===itemId?{...item,name:'Synthetic renamed tape'}:item.id===stoppedId?{...item,active:false}:item)}));
const extraBarcode='00008888',stoppedExtraBarcode='00009999',stoppedExtraId=randomUUID();
await register.saveIdentifiers(request({expectedIdentifierFingerprint:register.identifierSummary().fingerprint,confirmed:true,operations:[
 {kind:'add',aliasId:randomUUID(),itemId,code:extraBarcode,unitsPerScan:6,aliasKind:'case'},
 {kind:'add',aliasId:stoppedExtraId,itemId,code:stoppedExtraBarcode,unitsPerScan:1,aliasKind:'unit'}
]}));
await register.saveIdentifiers(request({expectedIdentifierFingerprint:register.identifierSummary().fingerprint,confirmed:true,operations:[{kind:'disable',aliasId:stoppedExtraId,itemId}]}));
const originalRegisterHash=digest(register.read()),originalBusinessHash=digest(store.read().settings);let external=0,deviceCalls=0,reportRequests=0,mutations=0;
const security=createSecurity({store}),originalSession=security.getSession.bind(security);security.getSession=(req,res)=>originalSession(req,res,{stationId:station.id,stationName:station.name,sharedStore:true});
const deniedFetch=async()=>{external++;throw Error('External network forbidden in report UI fixture');},printer={listPrinters:async()=>[],printZpl:async()=>{deviceCalls++;throw Error('Physical printing forbidden');},createTestLabel:()=>{deviceCalls++;throw Error('Physical printing forbidden');}};
const api=createApi({store,security,registerStore:register,shipmentStore,fetchImpl:deniedFetch,printer});let server;
async function stop(){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await api.close();}
const handler=async(req,res,url,context)=>{
 if(req.method==='GET'&&['/api/store-network/connection','/api/store-network/changes'].includes(url.pathname)){const value=url.pathname.endsWith('/connection')?{mode:'hub',connected:true,memoryOnly:true}:{epoch:'synthetic-report-hub',revision:0,domains:[],memoryOnly:true};res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;}
 if(url.pathname.startsWith('/api/qa-report-hub/')){
  const result={memoryOnly:true,realStoreTouched:false,external,deviceCalls,reportRequests,mutations,originalRegisterHash,registerHash:digest(register.read()),originalBusinessHash,businessHash:digest(store.read().settings),itemId,lowItemId,stoppedId,extraBarcode,stoppedExtraBarcode,oldSaleId:oldSale.id,stoppedSaleId:stoppedSale.id,today,monthStart,station,otherStation};
  if(url.pathname.endsWith('/shutdown')&&req.method==='POST')setTimeout(()=>stop().then(()=>process.exit(0)),30);res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(result));return true;
 }
 if(url.pathname==='/api/register/retail-reports')reportRequests++;
 if(!['GET','HEAD'].includes(req.method)&&!['/api/unlock','/api/lock'].includes(url.pathname))mutations++;
 return api(req,res,url,context);
};Object.assign(handler,{emptyStoreGuard:api.emptyStoreGuard,close:api.close});
server=await createAppServer({store,security,apiHandler:handler,fetchImpl:deniedFetch});server.listen(0,'127.0.0.1');await once(server,'listening');
await mkdir('output/playwright',{recursive:true});const metadata={memoryOnly:true,realStoreTouched:false,pid:process.pid,port:server.address().port,origin:'http://127.0.0.1:'+server.address().port,itemId,lowItemId,stoppedId,today,monthStart,station,otherStation};await writeFile('output/reports-hub-fixture.json',JSON.stringify(metadata,null,2));console.log(JSON.stringify(metadata));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>stop().then(()=>process.exit(0)));
