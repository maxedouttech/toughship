import {fixturePaymentLedger} from './register-test-ledger.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createMemoryStore} from '../lib/store.mjs';
import {createMemoryShipmentStore} from '../lib/shipment-store.mjs';
import {createShippingService,prepareShipment} from '../lib/shipping.mjs';
import {createSecurity} from '../lib/security.mjs';
import {PrintError} from '../lib/printer.mjs';
import {buildReport,reportToCsv,createMemoryReportStore} from '../lib/reports.mjs';

const contact={name:'Fixture Contact',phone:'2095550100'};
const origin={streetLines:['1 Private Origin St'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact};
const destination={streetLines:['2 Private Recipient St'],city:'New York',state:'NY',postalCode:'10001',countryCode:'US',residential:true};
const pieces=[{sequenceNumber:1,weight:{pounds:2},dimensions:{length:12,width:9,height:6,unit:'IN'},declaredValueCents:1000},{sequenceNumber:2,weight:{pounds:3},dimensions:{length:15,width:10,height:8,unit:'IN'},declaredValueCents:2000}];
const rawPieces=[{weightLb:'2',weightOz:'0',length:'12',width:'9',height:'6',declaredValue:'10.00'},{weightLb:'3',weightOz:'0',length:'15',width:'10',height:'8',declaredValue:'20.00'}];
const queue={name:'Fixture ZD421',driverName:'ZDesigner ZD421-203dpi ZPL',dpi:203,isZebra:true,model:'ZD421'};
const shipping={printerName:queue.name,dpi:203,widthInches:4,heightInches:6,enabledCarriers:['ups'],verifiedAt:'2026-01-01'};
const staff={id:'fixture-staff',managerUnlocked:false};
const label=sequence=>Buffer.from(`^XA^FO20,20^FDTEST ONLY BOX ${sequence} - NOT POSTAGE^FS^PQ1^XZ`).toString('base64');
function completeResult(){return {carrier:'ups',trackingNumber:'MASTER-TEST',shipmentId:'SHIP-TEST',packageCount:2,packages:pieces.map(box=>({sequenceNumber:box.sequenceNumber,trackingNumber:`BOX-${box.sequenceNumber}-TEST`})),labels:pieces.map(box=>({packageSequenceNumber:box.sequenceNumber,trackingNumber:`BOX-${box.sequenceNumber}-TEST`,format:'ZPL',dpi:203,dataBase64:label(box.sequenceNumber)})),documents:[],carrierChargeCents:3000,currency:'USD',warnings:[]};}
function fixture({result=completeResult,printFailureAt=0}={}){
  const store=createMemoryStore({settings:{origin,markupPercent:'20',flatFee:'2.00',configured:true,pickupMethod:'dropoff'},carriers:{ups:{environment:'production',clientId:'TEST',clientSecret:'PRIVATE_SECRET',accountNumber:'TEST'}},shipping});
  const shipmentStore=createMemoryShipmentStore();let purchases=0,prints=0,preparedId='';
  const quoteId=randomUUID(),shipment={shipDate:'2099-01-01',origin,destination,...pieces[0],packages:pieces,contents:{kind:'goods',description:'Fixture contents',valueCents:3000},packaging:'CUSTOM',signature:'none'};
  const quoteRecord={quote:{id:quoteId,carrier:'ups',serviceCode:'03',serviceName:'Fixture Ground',baseCents:3000,totalCents:3800},shipment};
  const service=createShippingService({paymentLedger:fixturePaymentLedger,store,security:createSecurity({store}),shipmentStore,getQuote:id=>{assert.equal(id,quoteId);return structuredClone(quoteRecord);},shippingAdapters:{ups:{createShipment:async()=>{purchases++;return result();}}},printer:{listPrinters:async()=>[queue],printZpl:async request=>{
    prints++;
    const saved=await shipmentStore.get(preparedId),current=saved.printProgress.boxes.find(box=>box.status==='printing');
    assert.equal(saved.printStatus,'printing');assert.ok(current,'A box print is durably reserved before entering Windows');
    assert.equal(request.dataBase64,label(current.sequenceNumber));
    if(prints===printFailureAt)throw new PrintError('PRINT_UNCONFIRMED','Fixture uncertain print',{needsManualCheck:true});
    return {windowsJobId:9000+prints};
  }},fetchImpl:async()=>{throw Error('No carrier network is allowed in this fixture.');}});
  async function request(route,payload,method='POST'){
    let status,body;const res={writeHead(code){status=code;},end(value){body=JSON.parse(value);}};
    try{assert.equal(await service.handle({method},res,new URL(route,'http://127.0.0.1:4173'),staff,payload),true);return {status,body};}catch(error){return {status:error.status||500,body:{code:error.code,error:error.message}};}
  }
  async function prepare(){const prepared=await request('/api/shipments/prepare',{quoteId,recipientContact:contact,contentsAllowed:true,ticketNumber:'ONE-SILVER-TICKET'});assert.equal(prepared.status,200,JSON.stringify(prepared.body));preparedId=prepared.body.id;return prepared.body;}
  const purchase=job=>request(`/api/shipments/${job.id}/purchase`,{paymentConfirmed:true,customerTotalCents:job.customerTotalCents});
  return {store,shipmentStore,request,prepare,purchase,purchases:()=>purchases,prints:()=>prints,shipment};
}
const manualPayload=patch=>({requestId:randomUUID(),carrier:'ups',serviceName:'Fixture Ground',carrierCost:'30.00',expectedCustomerTotalCents:3800,ticketNumber:'ONE-SILVER-TICKET',paymentConfirmed:true,externalCompletionConfirmed:true,packageTrackingNumbers:['BOX-1-TEST','BOX-2-TEST'],shipment:{country:'US',destination:'10001',destinationCity:'New York',destinationState:'NY',destinationStreet:'2 Private Recipient St',...rawPieces[0],packages:rawPieces,shipDate:'2099-01-01',addressType:'residential',packaging:'own',signature:'none',contents:''},...patch});

test('two-box purchase saves one charge and every original label with durable per-box print progress',async()=>{
  const f=fixture(),prepared=await f.prepare();assert.equal(prepared.packageCount,2);assert.equal(prepared.packages[1].weight.pounds,3);
  const response=await f.purchase(prepared);assert.equal(response.status,200,JSON.stringify(response.body));assert.equal(response.body.status,'purchased');assert.equal(response.body.labelCount,2);assert.deepEqual(response.body.trackingNumbers,['BOX-1-TEST','BOX-2-TEST']);assert.equal(response.body.printStatus,'queued');
  assert.deepEqual(response.body.printProgress.boxes.map(box=>[box.sequenceNumber,box.status,box.windowsJobId]),[[1,'queued',9001],[2,'queued',9002]]);
  const again=await f.purchase(prepared);assert.equal(again.body.id,prepared.id);assert.equal(f.purchases(),1);assert.equal(f.prints(),2);
  const saved=await f.shipmentStore.get(prepared.id);assert.equal(saved.labels[1].dataBase64,label(2));
  const metadata=(await f.shipmentStore.listAll())[0];assert.equal(metadata.packageCount,2);assert.equal(metadata.labelCount,2);assert.deepEqual(metadata.trackingNumbers,['BOX-1-TEST','BOX-2-TEST']);
  for(const privateValue of ['Private Origin','Private Recipient','PRIVATE_SECRET',label(1)])assert.equal(JSON.stringify(metadata).includes(privateValue),false);
  const report=buildReport({records:await f.shipmentStore.listAll()});assert.equal(report.totals.rowCount,1);assert.equal(report.totals.boxCount,2);assert.equal(report.totals.confirmedCustomerChargeCents,3800);assert.equal(report.totals.confirmedCarrierChargeCents,3000);assert.equal(report.totals.confirmedDifferenceCents,800);
});

test('partial, duplicate or mismatched carrier label groups hold the purchase and retain recovery tracking without another charge',async()=>{
  for(const patch of [result=>result.labels.pop(),result=>{result.packageCount=1;},result=>{result.labels[1].trackingNumber='WRONG';},result=>{result.packages[1].trackingNumber=result.packages[0].trackingNumber;},result=>{result.labels[1].packageSequenceNumber=1;},result=>{result.labels[1].dataBase64=result.labels[0].dataBase64;}]){
    const f=fixture({result:()=>{const result=completeResult();patch(result);return result;}}),prepared=await f.prepare(),response=await f.purchase(prepared);
    assert.equal(response.status,409,JSON.stringify(response.body));assert.equal(response.body.code,'PURCHASE_CHECK_REQUIRED');assert.equal(f.purchases(),1);assert.equal(f.prints(),0);assert.equal(f.store.read().shippingHold.id,prepared.id);
    const saved=await f.shipmentStore.get(prepared.id);assert.equal(saved.status,'purchase_unknown');assert.ok(saved.recovery.trackingNumbers.includes('MASTER-TEST'));assert.ok(saved.recovery.trackingNumbers.includes('BOX-1-TEST'));
    const publicJob=await f.request(`/api/shipments/${prepared.id}`,undefined,'GET');assert.ok(publicJob.body.recoveryTrackingNumbers.includes('MASTER-TEST'));
    const report=buildReport({records:await f.shipmentStore.listAll()});assert.ok(report.rows[0].recoveryTrackingNumbers.includes('MASTER-TEST'));assert.equal(report.totals.confirmedCount,0);assert.ok(reportToCsv(report).includes('Recovery tracking candidates (check carrier)'));
    assert.equal((await f.purchase(prepared)).status,409);assert.equal(f.purchases(),1);
  }
});

test('partial two-box printing records the queued and unknown boxes and requires an explicit check before printing the whole saved group',async()=>{
  const f=fixture({printFailureAt:2}),prepared=await f.prepare(),response=await f.purchase(prepared);assert.equal(response.body.status,'purchased');assert.equal(response.body.printStatus,'print_unknown');assert.deepEqual(response.body.printProgress.boxes.map(box=>box.status),['queued','unknown']);
  assert.equal((await f.request(`/api/shipments/${prepared.id}/print`,{})).body.code,'CHECK_PRINTER_FIRST');assert.equal(f.prints(),2);await f.purchase(prepared);assert.equal(f.purchases(),1);assert.equal(f.prints(),2);
  const reprint=await f.request(`/api/shipments/${prepared.id}/print`,{confirmed:true,printerChecked:true});assert.equal(reprint.body.printStatus,'queued');assert.equal(reprint.body.printProgress.reprint,true);assert.equal(f.prints(),4);assert.equal(f.purchases(),1);
});

test('recovery retains malformed tracking candidates without inventing or duplicating box mappings',async()=>{
  for(const mutate of [
    result=>{for(const box of result.packages)delete box.sequenceNumber;},
    result=>{for(const box of result.packages)box.sequenceNumber=1;},
    result=>{result.packages[1].trackingNumber=result.packages[0].trackingNumber;},
  ]){
    const f=fixture({result:()=>{const result=completeResult();mutate(result);return result;}}),prepared=await f.prepare();assert.equal((await f.purchase(prepared)).status,409);
    const saved=await f.shipmentStore.get(prepared.id);assert.deepEqual(saved.recovery.packages,[]);assert.ok(saved.recovery.trackingNumbers.includes('BOX-1-TEST'));assert.ok(saved.recovery.trackingNumbers.includes('BOX-2-TEST'));
    const response=await f.request(`/api/shipments/${prepared.id}`,undefined,'GET');assert.deepEqual(response.body.packages.map(box=>box.trackingNumber),[null,null]);assert.deepEqual(response.body.trackingNumbers,[]);assert.ok(response.body.recoveryTrackingNumbers.includes('BOX-2-TEST'));assert.equal(f.prints(),0);
  }
  const f=fixture({result:()=>{const result=completeResult();result.packages[1].sequenceNumber=3;return result;}}),prepared=await f.prepare();assert.equal((await f.purchase(prepared)).status,409);
  const saved=await f.shipmentStore.get(prepared.id);assert.deepEqual(saved.recovery.packages,[{sequenceNumber:1,trackingNumber:'BOX-1-TEST'}]);assert.ok(saved.recovery.trackingNumbers.includes('BOX-2-TEST'));
});

test('website multi-box completion keeps one protected total and ticket, all boxes and tracking, with idempotency across group edits',async()=>{
  const f=fixture(),payload=manualPayload(),response=await f.request('/api/shipments/manual',payload);assert.equal(response.status,200,JSON.stringify(response.body));assert.equal(response.body.packageCount,2);assert.equal(response.body.customerTotalCents,3800);assert.equal(response.body.staffReportedCarrierCostCents,3000);assert.deepEqual(response.body.trackingNumbers,payload.packageTrackingNumbers);
  const saved=await f.shipmentStore.get(response.body.id);assert.deepEqual(saved.shipment.packages,rawPieces);assert.equal(saved.packages[1].trackingNumber,'BOX-2-TEST');assert.equal((await f.request('/api/shipments/manual',payload)).body.id,response.body.id);
  const changed=structuredClone(payload);changed.shipment.packages[1].weightLb='4';assert.equal((await f.request('/api/shipments/manual',changed)).body.code,'MANUAL_REQUEST_CONFLICT');
  assert.equal((await f.request('/api/shipments/manual',{...payload,packageTrackingNumbers:['BOX-1-TEST','DIFFERENT']})).body.code,'MANUAL_REQUEST_CONFLICT');
  const report=buildReport({records:await f.shipmentStore.listAll()});assert.equal(report.totals.rowCount,1);assert.equal(report.totals.boxCount,2);assert.equal(report.totals.staffReportedCustomerChargeCents,3800);assert.equal(report.totals.staffReportedCarrierChargeCents,3000);assert.equal(report.totals.staffReportedDifferenceCents,800);assert.equal(f.purchases(),0);assert.equal(f.prints(),0);
  const csv=reportToCsv(report);assert.ok(csv.includes('"Box count"'));assert.ok(csv.includes('"BOX-1-TEST; BOX-2-TEST"'));assert.equal(csv.includes('Private Recipient'),false);
});

test('manual box tracking allows unknown blanks but rejects duplicate numbers and incorrect field counts',async()=>{
  const f=fixture();for(const numbers of [['ONLY-ONE'],['SAME','SAME'],['ONE','TWO','THREE'],['ONE','<bad>']])assert.equal((await f.request('/api/shipments/manual',manualPayload({packageTrackingNumbers:numbers}))).status,400);
  const valid=await f.request('/api/shipments/manual',manualPayload({packageTrackingNumbers:['ONE','']}));assert.equal(valid.status,200);assert.equal(valid.body.packages[1].trackingNumber,null);assert.deepEqual(valid.body.trackingNumbers,['ONE']);
});

test('multi-box customs item weights are compared with the total packed weight, without multiplying the shipment value',()=>{
  const f=fixture(),shipment={...f.shipment,destination:{...destination,countryCode:'CA',postalCode:'M5V 2T6',city:'Toronto',state:'ON'},contents:{kind:'goods',description:'Cotton shirts',valueCents:3000}};
  const customs={confirmed:true,reason:'SALE',items:[{description:'Cotton shirt',hsCode:'610910',countryOfManufacture:'US',quantity:1,unitValue:'30.00',unitWeightPounds:4}]};
  const prepared=prepareShipment({shipment,quote:{carrier:'ups',serviceCode:'TEST'}},{recipientContact:contact,contentsAllowed:true,customs},shipping,randomUUID());assert.equal(prepared.customs.items[0].unitWeightPounds,4);assert.equal(prepared.contents.valueCents,3000);
  customs.items[0].unitWeightPounds=6;assert.throws(()=>prepareShipment({shipment,quote:{carrier:'ups',serviceCode:'TEST'}},{recipientContact:contact,contentsAllowed:true,customs},shipping,randomUUID()),{code:'CUSTOMS_MISMATCH'});
});

test('legacy one-box saved reports reopen with a derived box count and new box totals remain validated',async()=>{
  const record={id:randomUUID(),quoteId:randomUUID(),createdAt:'2026-10-21T12:00:00.000Z',carrier:'ups',status:'purchased',trackingNumber:'LEGACY-ONE',customerTotalCents:1200,carrierChargeCents:1000,payment:{confirmed:true}};
  const report=buildReport({records:[record]});assert.equal(report.totals.boxCount,1);const legacy=structuredClone(report);delete legacy.totals.boxCount;for(const row of legacy.rows){delete row.packageCount;delete row.trackingNumbers;}
  const reports=createMemoryReportStore(),saved=await reports.save(legacy);assert.equal(saved.rows[0].packageCount,1);assert.equal(saved.totals.boxCount,1);
  const corrupted=structuredClone(report);corrupted.totals.boxCount=2;assert.throws(()=>reportToCsv(corrupted),/totals do not match/);
});
