import {fixturePaymentLedger} from './register-test-ledger.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createWebsiteWorkflow} from '../lib/website-workflow.mjs';
import {createMemoryStore,createStore} from '../lib/store.mjs';
import {createMemoryShipmentStore,createShipmentStore} from '../lib/shipment-store.mjs';
import {buildReport} from '../lib/reports.mjs';
import {buildCustomerReceipt} from '../lib/receipts.mjs';
import {createApi} from '../lib/api.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createAppServer} from '../server.mjs';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createBackupService} from '../lib/backups.mjs';

const now=()=>Date.UTC(2099,0,1,18);
const settings={configured:true,businessName:'Test Counter',origin:{streetLines:['123 Store Street'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'Store Staff',phone:'2095550123'}},markupPercent:'20',flatFee:'0.00',pickupMethod:'dropoff'};
const parcel={country:'US',destination:'10001',destinationCity:'New York',destinationState:'NY',destinationStreet:'20 Test Street',destinationStreet2:'Unit 5',weightLb:'2',weightOz:'3',length:'12',width:'9',height:'6',shipDate:'2099-01-01',addressType:'residential',packaging:'own',declaredValue:'',signature:'none',contents:''};
const sender={name:'Customer Sender',phone:'2095550199',address:{streetLines:['45 Return Street'],city:'Hughson',state:'CA',postalCode:'95326',countryCode:'US'}};
function payload(extra={}){return{requestId:randomUUID(),carrier:'ups',serviceName:'UPS Ground',carrierCostUSD:'10.00',expectedCustomerTotalCents:1200,packingLines:[],packingCatalogRevision:0,shipment:copy(parcel),recipientContact:{name:'Recipient Person',phone:'2125550123'},ticketNumber:'SILVER-125',paymentConfirmed:true,...extra};}
const copy=value=>structuredClone(value);
async function fixture({jobs=createMemoryShipmentStore([],{now}),store=createMemoryStore({settings:copy(settings)})}={}){
  await store.update(data=>{data.settings=copy(settings);});
  const security={rateLimit(){},requireManager(session){if(!session?.managerUnlocked){const error=new Error('Manager unlock required');error.name='SecurityError';error.code='manager_required';error.status=403;throw error;}}},service=createWebsiteWorkflow({store,security,getShipmentStore:async()=>jobs,now});
  return{store,jobs,service};
}
const action=(f,w,action,extra={})=>f.service.action(w.id,{action,expectedRevision:w.revision,...extra});
const review=(f,w,extra={})=>action(f,w,'review',{formReviewed:true,carrierCostUSD:'10.00',shippingMode:'together',...extra});
const purchase=(f,w,extra={})=>action(f,w,'purchase',{purchaseConfirmed:true,actualCarrierCostUSD:'10.00',packageTrackingNumbers:['1ZTEST101'],...extra});
const printed=(f,w,extra={})=>action(f,w,'print',{printedBoxes:Array(w.packageCount).fill(true),labelSizeConfirmed:true,...extra});
async function route(f,pathname,method='GET',body){let result,status;const res={writeHead(code){status=code;},end(data){result=JSON.parse(data);}};const handled=await f.service.handle({method},res,new URL(pathname,'http://127.0.0.1:4195'),{id:'test-session'},body);return{status,body:result,handled};}

test('a reopened guide updates historical system wording and preserves the customer name and ticket',async()=>{
  const f=await fixture();
  const guide=await f.service.start(payload({recipientContact:{name:'Alex Silver',phone:'2125550123'},ticketNumber:'SILVER-99'}));
  const message='A manager closed this paid workflow after checking every carrier label and the Silver refund or adjustment. No refund or void was submitted by ShipSimple. Carrier refunds are not assumed; check carrier billing.';
  await f.jobs.update(guide.id,job=>{job.message=message;});
  const {body:{workflow}}=await route(f,`/api/website-workflows/${guide.id}`);
  assert.match(workflow.message,/customer refund or payment adjustment/);
  assert.equal(workflow.recipientContact.name,'Alex Silver');
  assert.equal(workflow.ticketNumber,'SILVER-99');
  assert.equal((await f.jobs.get(guide.id)).message,message);
});

test('payment and exact protected retail total are required before a durable guide or helper packet exists',async()=>{
  const f=await fixture();
  await assert.rejects(f.service.start(payload({paymentConfirmed:false})),{code:'PAYMENT_REQUIRED'});
  await assert.rejects(f.service.start(payload({expectedCustomerTotalCents:1000})),{code:'WEBSITE_PRICE_CHANGED'});
  assert.deepEqual(await f.jobs.listAll(),[]);assert.equal(f.store.read().shippingHold,undefined);
  await assert.rejects(route(f,'/api/website-workflows/helper?carrier=ups&capability=website-label-v1'),{code:'WEBSITE_WORKFLOW_REQUIRED'});
});

test('protected physical origin, sender, recipient, packing and paid total are frozen and never leak into active/history summaries',async()=>{
  const f=await fixture();await f.store.update(data=>{data.packingCatalog={revision:1,items:[{id:'small-box',name:'Small box',unitPriceCents:500,unitCostCents:200,enabled:true}]};});
  const w=await f.service.start(payload({shipment:{...parcel,origin:'99999',originDetails:{postalCode:'99999'},sender},packingLines:[{itemId:'small-box',quantity:2}],packingCatalogRevision:1,expectedCustomerTotalCents:2200}));
  assert.equal(w.shipment.origin,'95354');assert.equal(w.shipment.originDetails.streetLines[0],'123 Store Street');assert.deepEqual(w.shipment.sender,sender);assert.equal(w.customerTotalCents,2200);assert.equal(w.shippingCustomerTotalCents,1200);assert.equal(w.packingTotalCents,1000);
  const list=(await route(f,'/api/website-workflows')).body.workflows;assert.equal(list.length,1);
  const summary=JSON.stringify(list);for(const secret of ['Recipient Person','Customer Sender','20 Test Street','45 Return Street','123 Store Street','2125550123'])assert.ok(!summary.includes(secret));
  const metadata=JSON.stringify(await f.jobs.listAll());assert.ok(!metadata.includes('Return Street'));assert.ok(!metadata.includes('Recipient Person'));assert.ok(!metadata.includes('Store Street'));
  assert.equal(f.store.read().shippingHold.id,w.id);assert.equal(f.store.read().shippingHold.type,'website_workflow');
  const report=buildReport({records:await f.jobs.listAll(),timeZone:'America/Los_Angeles'});assert.equal(report.rows[0].financialStatus,'pending');assert.equal(report.totals.pendingCount,1);
  const packet=(await route(f,'/api/website-workflows/helper?carrier=ups&capability=website-label-v1')).body;assert.equal(packet.shipment.originDetails.postalCode,'95354');assert.deepEqual(packet.shipment.sender,sender);assert.equal(packet.shipment.recipientContact.name,'Recipient Person');
});

test('stable request replay resumes the same ID, conflicts fail and simultaneous different requests create only one paid guide',async()=>{
  const f=await fixture(),p=payload(),w=await f.service.start(p);assert.equal((await f.service.start(p)).id,w.id);
  await assert.rejects(f.service.start({...p,ticketNumber:'changed'}),{code:'WEBSITE_REQUEST_CONFLICT'});
  await assert.rejects(f.service.start(payload()),{code:'WEBSITE_WORKFLOW_ACTIVE'});
  assert.equal((await f.jobs.listAll()).length,1);
  const f2=await fixture(),results=await Promise.allSettled([f2.service.start(payload()),f2.service.start(payload())]);assert.equal(results.filter(item=>item.status==='fulfilled').length,1);assert.equal((await f2.jobs.listAll()).length,1);
});

test('all four carriers complete with one saved job, frozen charged amount, individual tracking, physical print checks and staff reported reports',async()=>{
  for(const carrier of ['dhl','fedex','ups','usps']){
    const f=await fixture();let w=await f.service.start(payload({carrier,serviceName:`${carrier} Test`}));const id=w.id;
    await assert.rejects(action(f,w,'finish'),{code:'WEBSITE_STEP_REQUIRED'});
    await assert.rejects(purchase(f,w),{code:'WEBSITE_STEP_REQUIRED'});
    w=await review(f,w);
    await assert.rejects(purchase(f,w,{packageTrackingNumbers:[]}),{code:'TRACKING_REQUIRED'});
    w=await purchase(f,w,{actualCarrierCostUSD:'11.25'});assert.equal(w.customerTotalCents,1200);assert.equal(w.costDifferenceCents,125);assert.equal(w.staffReportedCarrierCostCents,1125);
    await assert.rejects(route(f,`/api/website-workflows/helper?carrier=${carrier}&capability=website-label-v1`),{code:'WEBSITE_FILL_UNAVAILABLE'});
    await assert.rejects(printed(f,w,{printedBoxes:[false]}),{code:'WEBSITE_PRINT_CHECK_REQUIRED'});
    w=await printed(f,w,{printMethod:carrier==='dhl'?'carrier_native':'zebra_4x6'});const finish={action:'finish',expectedRevision:w.revision};w=await f.service.action(w.id,finish);assert.equal(w.id,id);assert.equal(w.phase,'completed');assert.equal(f.store.read().shippingHold,undefined);
    assert.equal((await f.service.action(w.id,finish)).id,id);assert.equal((await f.jobs.listAll()).length,1);assert.equal((await route(f,'/api/website-workflows')).body.workflows.length,0);
    const job=await f.jobs.get(id),receipt=buildCustomerReceipt(job,settings),report=buildReport({records:await f.jobs.listAll(),timeZone:'America/Los_Angeles'});
    assert.equal(job.status,'external_completed');assert.equal(job.carrierChargeCents,null);assert.equal(receipt.completed,true);assert.equal(receipt.paymentAttested,true);assert.equal(report.rows[0].financialStatus,'staff_reported');assert.equal(report.totals.staffReportedCarrierChargeCents,1125);
  }
});

test('stale tabs cannot mutate paid workflow; exact timeout retry is idempotent',async()=>{
  const f=await fixture(),w=await f.service.start(payload()),request={action:'review',expectedRevision:w.revision,formReviewed:true,carrierCostUSD:'10.00',shippingMode:'together'};
  const next=await f.service.action(w.id,request),retry=await f.service.action(w.id,request);assert.equal(next.revision,retry.revision);
  await assert.rejects(f.service.action(w.id,{...request,shippingMode:'separate'}),{code:'WEBSITE_WORKFLOW_CHANGED'});
  await assert.rejects(f.service.action(w.id,{action:'uncertain',note:'Unknown result'}),{code:'WEBSITE_REVISION_REQUIRED'});
});

test('USPS separate box checkpoints survive restart, block repurchase and uncertainty preserves purchased boxes',async()=>{
  const f=await fixture(),shipment={...parcel,packages:[Object.fromEntries(BOX_FIELDS.map(key=>[key,parcel[key]])),{weightLb:'5',weightOz:'0',length:'18',width:'12',height:'8',declaredValue:''}]};
  let w=await f.service.start(payload({carrier:'usps',shipment}));await assert.rejects(review(f,w),{code:'WEBSITE_SHIPPING_MODE_REQUIRED'});w=await review(f,w,{shippingMode:'separate'});
  await assert.rejects(purchase(f,w,{packageTrackingNumbers:['USPS1','USPS2']}),{code:'WEBSITE_BOX_CHECKPOINT_REQUIRED'});
  w=await action(f,w,'purchase_box',{purchaseConfirmed:true,packageSequenceNumber:1,trackingNumber:'USPS1',actualCarrierCostUSD:'4.00'});assert.equal(w.phase,'ready_to_buy');assert.equal(w.packages[0].purchased,true);assert.equal(w.packages[1].purchased,false);
  const restarted=await fixture({store:f.store,jobs:f.jobs}),packet=(await route(restarted,'/api/website-workflows/helper?carrier=usps&capability=website-label-v1')).body;assert.deepEqual(packet.purchasedSequenceNumbers,[1]);
  await assert.rejects(action(restarted,w,'purchase_box',{purchaseConfirmed:true,packageSequenceNumber:1,trackingNumber:'DIFFERENT',actualCarrierCostUSD:'4.00'}),{code:'WEBSITE_BOX_ALREADY_PURCHASED'});
  w=await action(restarted,w,'uncertain',{note:'The second carrier page stopped responding.'});await assert.rejects(route(restarted,'/api/website-workflows/helper?carrier=usps&capability=website-label-v1'),{code:'WEBSITE_FILL_UNAVAILABLE'});
  w=await action(restarted,w,'resolve',{accountChecked:true,purchased:false});assert.equal(w.phase,'ready_to_buy');assert.equal(w.packages[0].trackingNumber,'USPS1');
  w=await action(restarted,w,'purchase_box',{purchaseConfirmed:true,packageSequenceNumber:2,trackingNumber:'USPS2',actualCarrierCostUSD:'6.50'});assert.equal(w.phase,'purchased');assert.equal(w.staffReportedCarrierCostCents,1050);assert.equal(w.customerTotalCents,1200);
  w=await printed(restarted,w);w=await action(restarted,w,'finish');assert.equal(w.packages.length,2);assert.equal(w.phase,'completed');
});
const BOX_FIELDS=['weightLb','weightOz','length','width','height','declaredValue'];

test('grouped multi-box needs exact unique tracking; 20 boxes accepted and 21 rejected',async()=>{
  const f=await fixture(),boxes=Array.from({length:20},()=>Object.fromEntries(BOX_FIELDS.map(key=>[key,parcel[key]])));let w=await f.service.start(payload({shipment:{...parcel,packages:boxes}}));assert.equal(w.packageCount,20);w=await review(f,w);
  await assert.rejects(purchase(f,w,{packageTrackingNumbers:Array(20).fill('REPEATED')}),{code:'TRACKING_REQUIRED'});
  w=await purchase(f,w,{packageTrackingNumbers:Array.from({length:20},(_,i)=>`BOX${i+1}`)});assert.equal(w.phase,'purchased');assert.equal(w.packages.filter(box=>box.purchased).length,20);
  const second=await fixture();await assert.rejects(second.service.start(payload({shipment:{...parcel,packages:[...boxes,boxes[0]]}})),{code:'INVALID_WEBSITE_SHIPMENT'});
});

test('uncertain separate purchases can reconcile all existing labels without changing a previously saved box or understating known charges',async()=>{
  const f=await fixture(),shipment={...parcel,packages:Array.from({length:2},()=>Object.fromEntries(BOX_FIELDS.map(key=>[key,parcel[key]])))};
  let w=await f.service.start(payload({carrier:'usps',shipment}));w=await review(f,w,{shippingMode:'separate'});w=await action(f,w,'purchase_box',{purchaseConfirmed:true,packageSequenceNumber:1,trackingNumber:'SAVEDBOX1',actualCarrierCostUSD:'6.00'});assert.equal(w.costDifferenceCents,null);
  w=await action(f,w,'uncertain',{note:'Need account history to verify the second box.'});
  await assert.rejects(action(f,w,'resolve',{accountChecked:true,purchased:true,actualCarrierCostUSD:'10.00',packageTrackingNumbers:['WRONGBOX1','FOUND2']}),{code:'WEBSITE_BOX_ALREADY_PURCHASED'});
  await assert.rejects(action(f,w,'resolve',{accountChecked:true,purchased:true,actualCarrierCostUSD:'5.00',packageTrackingNumbers:['SAVEDBOX1','FOUND2']}),{code:'WEBSITE_COST_MISMATCH'});
  w=await action(f,w,'resolve',{accountChecked:true,purchased:true,actualCarrierCostUSD:'10.00',packageTrackingNumbers:['SAVEDBOX1','FOUND2']});assert.equal(w.phase,'purchased');assert.equal(w.packages[0].carrierCostCents,600);assert.equal(w.packages[0].trackingNumber,'SAVEDBOX1');assert.equal(w.packages[1].trackingNumber,'FOUND2');assert.equal(w.staffReportedCarrierCostCents,1000);
});

test('a three-box separate group can recover only the uncertain middle purchase and continue without rebuying either saved label',async()=>{
  const f=await fixture(),shipment={...parcel,packages:Array.from({length:3},()=>Object.fromEntries(BOX_FIELDS.map(key=>[key,parcel[key]])))};
  let w=await f.service.start(payload({carrier:'usps',shipment}));w=await review(f,w,{shippingMode:'separate'});w=await action(f,w,'purchase_box',{purchaseConfirmed:true,packageSequenceNumber:1,trackingNumber:'FIRSTSAVED',actualCarrierCostUSD:'4.00'});w=await action(f,w,'uncertain',{note:'Box 2 purchase page timed out before the tracking number was saved.'});
  const recovery={accountChecked:true,packageSequenceNumber:2,trackingNumber:'MIDDLEFOUND',actualCarrierCostUSD:'3.00'};
  await assert.rejects(action(f,w,'resolve_box',{...recovery,accountChecked:false}),{code:'WEBSITE_ACCOUNT_CHECK_REQUIRED'});
  await assert.rejects(action(f,w,'resolve_box',{...recovery,packageSequenceNumber:1,trackingNumber:'CHANGEDFIRST'}),{code:'WEBSITE_BOX_ALREADY_PURCHASED'});
  w=await action(f,w,'resolve_box',recovery);assert.equal(w.phase,'ready_to_buy');assert.deepEqual(w.packages.map(box=>box.purchased),[true,true,false]);assert.deepEqual(w.packages.map(box=>box.trackingNumber),['FIRSTSAVED','MIDDLEFOUND',null]);assert.equal(w.staffReportedCarrierCostCents,700);assert.equal(w.customerTotalCents,1200);
  const packet=(await route(f,'/api/website-workflows/helper?carrier=usps&capability=website-label-v1')).body;assert.deepEqual(packet.purchasedSequenceNumbers,[1,2]);
  w=await action(f,w,'purchase_box',{purchaseConfirmed:true,packageSequenceNumber:3,trackingNumber:'FINALBOX',actualCarrierCostUSD:'3.00'});assert.equal(w.phase,'purchased');assert.equal(w.staffReportedCarrierCostCents,1000);w=await printed(f,w);w=await action(f,w,'finish');assert.equal(w.phase,'completed');assert.deepEqual(w.packages.map(box=>box.trackingNumber),['FIRSTSAVED','MIDDLEFOUND','FINALBOX']);assert.equal((await f.jobs.listAll()).length,1);
});

test('international completion requires carrier customs confirmation and complete carrier label format',async()=>{
  const f=await fixture(),shipment={...parcel,country:'CA',destination:'M5V 3A8',destinationCity:'Toronto',destinationState:'ON',contents:'Cotton shirts',contentsKind:'goods',customsValue:'45.00',manufactureCountry:'US',customsConfirmed:true};
  await assert.rejects(f.service.start(payload({shipment:{...shipment,customsConfirmed:false}})),{code:'CUSTOMS_REQUIRED'});
  let w=await f.service.start(payload({shipment}));w=await review(f,w);w=await purchase(f,w);
  await assert.rejects(printed(f,w),{code:'WEBSITE_DOCUMENTS_REQUIRED'});
  w=await printed(f,w,{documentsConfirmed:true,printMethod:'carrier_native'});assert.equal(w.printMethod,'carrier_native');w=await action(f,w,'finish');assert.equal(w.documentsConfirmed,true);
});

test('capture candidates need matching official host, omit URL tokens, preserve purchase state and map separate boxes only explicitly',async()=>{
  const f=await fixture();let w=await f.service.start(payload());
  await assert.rejects(f.service.capture(w.id,{expectedRevision:w.revision,pageUrl:'https://www.ups.com.evil.example/confirm',trackingNumbers:['TEST1']}),{code:'INVALID_CARRIER_PAGE'});
  await assert.rejects(f.service.capture(w.id,{expectedRevision:w.revision,carrier:'fedex',pageUrl:'https://www.ups.com/confirm',trackingNumbers:['TEST1']}),{code:'WEBSITE_CARRIER_MISMATCH'});
  w=await f.service.capture(w.id,{expectedRevision:w.revision,pageUrl:'https://www.ups.com/confirm?token=SECRET#private',trackingNumbers:['TEST1'],totalUSD:'10.00',evidenceText:'Tracking number TEST1'});
  assert.equal(w.phase,'review');assert.equal(w.packages[0].purchased,false);assert.equal(w.capture.pageUrl,'https://www.ups.com/confirm');assert.equal(w.capture.requiresReview,true);
  const f2=await fixture(),shipment={...parcel,packages:Array.from({length:2},()=>Object.fromEntries(BOX_FIELDS.map(key=>[key,parcel[key]])))};let v=await f2.service.start(payload({carrier:'usps',shipment}));
  for(const number of [2,1])v=await f2.service.capture(v.id,{expectedRevision:v.revision,pageUrl:'https://cns.usps.com/confirm',scope:'box',packageSequenceNumber:number,trackingNumbers:[`TRACK${number}`]});
  assert.deepEqual(v.capture.trackingNumbers,['TRACK1','TRACK2']);assert.ok(v.packages.every(box=>!box.purchased));
});

test('validation rejects incomplete sender, missing recipient, malformed box values and unsupported helper versions',async()=>{
  for(const change of [{recipientContact:{name:'A',phone:'123'}},{shipment:{...parcel,destinationCity:''}},{shipment:{...parcel,sender:{name:'Partial'}}},{shipment:{...parcel,weightLb:'-1'}}]){
    const f=await fixture();await assert.rejects(f.service.start(payload(change)));assert.equal((await f.jobs.listAll()).length,0);
  }
  const f=await fixture();await f.service.start(payload());await assert.rejects(route(f,'/api/website-workflows/helper?carrier=ups'),{code:'WEBSITE_HELPER_UPDATE_REQUIRED'});await assert.rejects(route(f,'/api/website-workflows/helper?carrier=fedex&capability=website-label-v1'),{code:'WEBSITE_CARRIER_MISMATCH'});
});

test('existing purchase holds and restore reviews block new paid guides without overwriting held IDs',async()=>{
  for(const extra of [{shippingHold:{id:randomUUID(),carrier:'fedex'}},{restoreReviewRequired:true},{maintenanceRestorePending:true}]){
    const f=await fixture();await f.store.update(data=>Object.assign(data,extra));await assert.rejects(f.service.start(payload()));assert.equal((await f.jobs.listAll()).length,0);if(extra.shippingHold)assert.equal(f.store.read().shippingHold.id,extra.shippingHold.id);
  }
});

test('failed durable create leaves payment reservation held and cannot silently start another shipment',async()=>{
  const memory=createMemoryShipmentStore([],{now}),jobs={...memory,async create(){throw new Error('simulated disk failure');}},f=await fixture({jobs});
  await assert.rejects(f.service.start(payload()),/simulated disk failure/);const held=f.store.read().shippingHold.id;assert.ok(held);await assert.rejects(f.service.start(payload()),{code:'PURCHASE_ON_HOLD'});assert.equal(f.store.read().shippingHold.id,held);
});

test('completed action retry clears a leftover reservation without changing the same record',async()=>{
  const f=await fixture();let w=await f.service.start(payload());w=await review(f,w);w=await purchase(f,w);w=await printed(f,w);const request={action:'finish',expectedRevision:w.revision};w=await f.service.action(w.id,request);await f.store.update(data=>{data.shippingHold={id:w.id,type:'website_workflow'};});const retry=await f.service.action(w.id,request);assert.equal(retry.id,w.id);assert.equal(f.store.read().shippingHold,undefined);
});

test('a new service repairs a terminal leftover hold after final-record save and release failure, without needing the old request ID',async()=>{
  for(const terminal of ['finish','cancel']){
    const base=createMemoryStore(),state={failRelease:false},store={read:()=>base.read(),update:mutator=>base.update(async data=>{const held=data.shippingHold,result=await mutator(data);if(state.failRelease&&held&&!data.shippingHold){state.failRelease=false;throw Error('simulated terminal hold release failure');}return result;})},f=await fixture({store});let w=await f.service.start(payload());
    let request;if(terminal==='finish'){w=await review(f,w);w=await purchase(f,w);w=await printed(f,w);request={action:'finish',expectedRevision:w.revision};}else request={action:'cancel',expectedRevision:w.revision,accountChecked:true,labelsReconciled:true,silverRefundConfirmed:true,note:'Carrier account checked and Silver payment reconciliation recorded.'};
    state.failRelease=true;await assert.rejects(f.service.action(w.id,request,{managerUnlocked:true}),/terminal hold release failure/);assert.equal(f.store.read().shippingHold.id,w.id);assert.equal((await f.jobs.get(w.id)).websiteWorkflow.phase,terminal==='finish'?'completed':'cancelled');
    const restarted=await fixture({jobs:f.jobs,store});
    if(terminal==='finish'){assert.deepEqual((await route(restarted,'/api/website-workflows')).body.workflows,[]);assert.equal(store.read().shippingHold,undefined);}else{const next=await restarted.service.start(payload());assert.notEqual(next.id,w.id);assert.equal(store.read().shippingHold.id,next.id);}
    assert.equal((await f.jobs.get(w.id)).id,w.id);
  }
});

test('terminal hold reconciliation never releases missing, corrupt, incomplete, unknown or another subsystem’s reservations',async()=>{
  for(const mode of ['missing','corrupt','incomplete_terminal','unknown','api_hold']){
    const f=await fixture();let w=await f.service.start(payload());const hold=copy(f.store.read().shippingHold);
    if(mode==='missing')hold.id=randomUUID();
    else if(mode==='corrupt'){const read=f.jobs.get;f.jobs.get=async id=>{if(id===w.id)throw Error('unreadable protected record');return read.call(f.jobs,id);};}
    else if(mode==='incomplete_terminal')await f.jobs.update(w.id,job=>{job.status='external_completed';job.websiteWorkflow.phase='completed';});
    else if(mode==='unknown')w=await action(f,w,'uncertain',{note:'The carrier result is uncertain.'});
    else{hold.type='api';await f.jobs.update(w.id,job=>{job.status='external_completed';job.websiteWorkflow.phase='completed';});}
    await f.store.update(data=>{data.shippingHold=hold;});
    try{await route(f,'/api/website-workflows');}catch(error){assert.equal(mode,'corrupt');}
    assert.equal(f.store.read().shippingHold.id,hold.id,mode);assert.equal(f.store.read().shippingHold.type,hold.type,mode);
  }
});

test('protected record format survives reopen while ordinary metadata and report projection exclude customer identities',async t=>{
  const directory=await mkdtemp(path.join(tmpdir(),'shipsimple-guided-test-'));t.after(()=>rm(directory,{recursive:true,force:true}));
  const cipher={id:'test-base64',async encrypt(value){return Buffer.from(value).toString('base64');},async decrypt(value){return Buffer.from(value,'base64').toString('utf8');}};
  const jobs=await createShipmentStore({directory,cipher,restrictPermissions:false,now}),f=await fixture({jobs}),w=await f.service.start(payload({shipment:{...parcel,sender}}));
  const reopened=await createShipmentStore({directory,cipher,restrictPermissions:false,now}),other=await fixture({jobs:reopened,store:f.store});const detail=(await route(other,`/api/website-workflows/${w.id}`)).body.workflow;assert.equal(detail.shipment.sender.name,'Customer Sender');assert.equal(detail.payment.confirmed,true);
  const index=JSON.parse(await cipher.decrypt(JSON.parse(await readFile(path.join(directory,'index.protected.json'),'utf8')).ciphertext));assert.ok(!JSON.stringify(index).includes('Customer Sender'));assert.ok(!JSON.stringify(index).includes('Return Street'));
});

test('real HTTP integration applies CSRF and blocks legacy actions or manual duplicate records for a paid guided job',async t=>{
  const store=createMemoryStore(),jobs=createMemoryShipmentStore([],{now}),security=createSecurity({store,now}),api=createApi({paymentLedger:fixturePaymentLedger,store,security,shipmentStore:jobs,now,fetchImpl:async()=>{throw Error('No carrier call allowed');}}),server=await createAppServer({store,security,apiHandler:api});server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));const base=`http://127.0.0.1:${server.address().port}`;let cookie='',csrf='';
  async function request(route,body,{omitCsrf=false}={}){const response=await fetch(base+route,{method:body?'POST':'GET',headers:{...(cookie?{cookie}:{}),...(body?{origin:base,'content-type':'application/json',...(omitCsrf?{}:{'x-csrf-token':csrf})}:{})},...(body?{body:JSON.stringify(body)}:{})});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const value=await response.json();if(value.csrfToken)csrf=value.csrfToken;return{status:response.status,body:value};}
  await request('/api/session');assert.equal((await request('/api/setup',{pin:'824691',settings})).status,200);assert.equal((await request('/api/website-workflows',payload(),{omitCsrf:true})).status,403);
  const begun=await request('/api/website-workflows',payload());assert.equal(begun.status,200,JSON.stringify(begun.body));const w=begun.body.workflow;
  for(const legacy of ['resolve','purchase','print','void','confirm']){const result=await request(`/api/shipments/${w.id}/${legacy}`,{confirmed:true,outcome:'handled_on_carrier',note:'Should be blocked'});assert.equal(result.body.code,'WEBSITE_WORKFLOW_REQUIRED');}
  assert.equal((await request('/api/shipments/manual',{requestId:randomUUID()})).body.code,'WEBSITE_WORKFLOW_ACTIVE');
  const resume=await request(`/api/website-workflows/${w.id}`);assert.equal(resume.body.workflow.id,w.id);assert.equal((await request('/api/website-workflows')).body.workflows.length,1);
  await request('/api/lock',{});const cancellation={action:'cancel',expectedRevision:w.revision,accountChecked:true,labelsReconciled:true,silverRefundConfirmed:true,note:'No carrier labels were bought and the Silver payment was refunded.'};assert.equal((await request(`/api/website-workflows/${w.id}/action`,cancellation)).status,401);assert.equal(store.read().shippingHold.id,w.id);
  await request('/api/unlock',{pin:'824691'});assert.equal((await request(`/api/website-workflows/${w.id}/action`,cancellation)).body.workflow.phase,'cancelled');assert.equal(store.read().shippingHold,undefined);
});

test('finished guided records and their frozen addresses remain compatible with verified encrypted backups',async t=>{
  const root=await mkdtemp(path.join(tmpdir(),'shipsimple-guided-backup-test-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const directory=path.join(root,'Live Data'),cipher={id:'guided-backup-test',async encrypt(value){return Buffer.from(value).toString('base64');},async decrypt(value){return Buffer.from(value,'base64').toString('utf8');}},store=await createStore({directory,cipher,restrictPermissions:false}),jobs=await createShipmentStore({directory:path.join(directory,'shipments'),cipher,restrictPermissions:false,now}),f=await fixture({store,jobs}),backups=await createBackupService({store,cipher,restrictPermissions:false,now});
  const passphrase='Only a fixture backup password';await backups.setup({folder:path.join(root,'Backup Copies'),passphrase,automatic:false});let w=await f.service.start(payload({shipment:{...parcel,sender}}));await assert.rejects(backups.create(),{code:'BACKUP_BUSY'});w=await review(f,w);w=await purchase(f,w);w=await printed(f,w);w=await action(f,w,'finish');
  const saved=await backups.create(),bytes=await readFile(path.join(root,'Backup Copies',saved.filename)),backup=bytes.toString('utf8'),inspection=await backups.inspect({backup,passphrase});assert.equal(inspection.counts.shipments,1);assert.ok(!backup.includes('Customer Sender'));assert.ok(!backup.includes('Return Street'));assert.ok(!backup.includes(passphrase));assert.equal((await jobs.get(w.id)).websiteWorkflow.phase,'completed');
});

test('only a manager can close a paid partial group after reconciling carrier labels and the customer payment; tracking and frozen payment remain in history',async()=>{
  const f=await fixture(),p=payload({carrier:'usps',shipment:{...parcel,packages:Array.from({length:2},()=>Object.fromEntries(BOX_FIELDS.map(key=>[key,parcel[key]])))}});let w=await f.service.start(p);w=await review(f,w,{shippingMode:'separate'});w=await action(f,w,'purchase_box',{purchaseConfirmed:true,packageSequenceNumber:1,trackingNumber:'CANCELBOX1',actualCarrierCostUSD:'4.00'});
  const request={action:'cancel',expectedRevision:w.revision,accountChecked:true,labelsReconciled:true,silverRefundConfirmed:true,note:'Carrier label void checked and Silver adjustment completed.'};
  await assert.rejects(f.service.action(w.id,request),{code:'manager_required'});
  await assert.rejects(f.service.action(w.id,{...request,labelsReconciled:false},{managerUnlocked:true}),{code:'WEBSITE_CANCEL_RECONCILIATION_REQUIRED'});
  w=await f.service.action(w.id,request,{managerUnlocked:true});assert.equal(w.phase,'cancelled');assert.equal(w.packages[0].trackingNumber,'CANCELBOX1');assert.equal(w.customerTotalCents,1200);assert.equal(w.payment.confirmed,true);assert.equal(w.payment.refundAttested,true);assert.equal(f.store.read().shippingHold,undefined);assert.equal((await route(f,'/api/website-workflows')).body.workflows.length,0);
  assert.equal((await f.service.start(p)).phase,'cancelled');assert.equal(f.store.read().shippingHold,undefined);const report=buildReport({records:await f.jobs.listAll(),timeZone:'America/Los_Angeles'});assert.equal(report.rows[0].financialStatus,'void_or_refund_review');assert.equal(report.totals.staffReportedCount,0);assert.equal(report.totals.voidOrRefundCount,1);assert.ok(w.message.includes('No refund or void was submitted'));
  const next=await f.service.start(payload());assert.notEqual(next.id,w.id);
});
