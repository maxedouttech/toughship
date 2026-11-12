import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {origin,readProfile,verifyHealth} from './demo-profile-config.mjs';

const {scope}=await readProfile();
const health=await verifyHealth(scope);
assert.ok(health,'Start the isolated Stripe demo first.');
const release=health.release;
const releaseToken=[release.protocol,release.version,release.build].join(':');
const cookies=new Map();
let csrf;
async function api(route,body){
  const url=new URL(route,origin);
  assert.equal(url.origin,origin);
  const headers={Cookie:[...cookies].map(([key,value])=>key+'='+value).join('; ')};
  if(body!==undefined)Object.assign(headers,{'Content-Type':'application/json',Origin:origin,'X-CSRF-Token':csrf,'X-ShipSimple-Browser-Release':releaseToken});
  const response=await fetch(url,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
  for(const cookie of response.headers.getSetCookie()){
    const [pair]=cookie.split(';'),equals=pair.indexOf('=');
    cookies.set(pair.slice(0,equals),pair.slice(equals+1));
  }
  const value=await response.json();
  if(value.csrfToken)csrf=value.csrfToken;
  if(!response.ok)throw Error(route+' ('+response.status+'): '+(value.code||'')+' '+(value.error||'Unknown error')+(value.fields?' '+JSON.stringify(value.fields):''));
  return value;
}
const record=fields=>({requestId:randomUUID(),...fields});
const shop='Maple & Main Shipping (Demo)', staff='Jamie Demo', pin='246810', ownerPin='482691';
const date=offset=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles',dateStyle:'short'}).format(new Date(Date.now()+offset*86400000));
const settings={
  businessName:shop,markupPercent:'20',flatFee:'0.00',pickupMethod:'dropoff',
  origin:{streetLines:['100 Example Way'],city:'Modesto',state:'CA',postalCode:'95354',countryCode:'US',timeZone:'America/Los_Angeles',contact:{name:'Maple & Main Demo',company:shop,phone:'2095550100',email:'store@example.test'}},
};
const initial=await api('/api/session');
const firstGuide=await api('/api/setup-guide/status');
assert.equal(initial.register.stripeTerminal.mode,'demo','Only the isolated simulated reader profile can be seeded.');
assert.ok(!initial.station.shared,'Only the standalone test profile can be seeded.');
let lead=initial.staff.people.find(person=>person.name===staff);
if(!initial.manager.configured){
  assert.ok(!initial.settings.configured && initial.staff.people.length===0 && firstGuide.initialSetupRequired);
  await api('/api/setup',{settings,pin:ownerPin});
}else{
  assert.equal(initial.settings.businessName,shop,'Unexpected store data');
  assert.equal(initial.staff.people.length,1,'Unexpected staff in partially initialized profile');
  assert.ok(lead && !initial.staff.enabled && firstGuide.revision===0,'Unexpected setup progress');
  await api('/api/unlock',{pin:ownerPin});
}
lead??=await api('/api/staff/people',record({name:staff,pin,role:'supervisor',active:true}));
await api('/api/staff/people',record({name:'Sam Demo',pin:'135790',role:'counter',active:true}));
await api('/api/staff/settings',record({expectedRevision:0,enabled:true,autoLockMinutes:30}));
await api('/api/staff/sign-in',{staffId:lead.id,pin});
await api('/api/unlock',{pin:ownerPin});
const taxRules={products:{percent:'8.00'},packing:{percent:'8.00'},postage:{exempt:true},services:{exempt:true}};
await api('/api/register/settings',record({expectedRevision:0,taxRules,requireOpenTill:false,acceptChecks:true,receiptFooter:'DEMO ONLY. No real sale. Thanks for trying ShipSimple!'}));
const guide=await api('/api/setup-guide/status');
await api('/api/setup-guide/progress',record({expectedRevision:guide.revision,currentStep:'finish',shippingChoice:'websites',completed:true,deferred:false}));
console.log('Created the demo store and two employees.');

const inventory=[
 ['DEMO-TAPE','Packing tape',349,125,24,5],
 ['DEMO-BOX','Small shipping box',399,160,16,4],
 ['DEMO-MAILER','Padded mailer',249,85,30,6],
 ['DEMO-BUBBLE','Bubble wrap roll',599,250,5,4],
 ['DEMO-MARKER','Permanent marker',229,70,12,3],
 ['DEMO-GIFT','Gift mailer',329,115,8,3],
].map(([barcode,name,unitPriceCents,unitCostCents,stockQuantity,reorderPoint])=>({id:randomUUID(),barcode,name,unitPriceCents,unitCostCents,stockQuantity,reorderPoint,category:'products',active:true,trackStock:true}));
const results={}, failures=[];
async function section(name,work){
  try{results[name]=await work();console.log(name+': '+JSON.stringify(results[name]));}
  catch(error){failures.push({name,error:error.message});console.error(name+': '+error.message);}
}
async function cash(cart){
  return api('/api/register/carts/'+cart.id+'/pay',record({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents}));
}
async function retail(lines){
  let cart=await api('/api/register/carts',record({}));
  for(const [index,quantity] of lines)cart=await api('/api/register/carts/'+cart.id+'/lines',record({expectedRevision:cart.revision,itemId:inventory[index].id,quantity}));
  return cash(cart);
}
async function sourceCart(type,id){
  const cart=await api('/api/register/carts',record({}));
  return api('/api/register/carts/'+cart.id+'/source',record({expectedRevision:cart.revision,sourceType:type,sourceId:id}));
}
await section('Retail and reports',async()=>{
  await api('/api/register/catalog',record({expectedRevision:0,items:inventory}));
  const shift=await api('/api/register/till/open',record({openingCashCents:10000}));
  const sales=[await retail([[0,2],[1,1]]),await retail([[2,3],[4,1]]),await retail([[3,2]])];
  assert.ok(sales.every(value=>value.sale?.id || value.receipt?.id || value.id),'Could not verify retail receipts');
  const expected=10000+sales.reduce((sum,value)=>sum+(value.sale?.totalCents??value.receipt?.totalCents??value.totalCents),0);
  if(Number.isInteger(expected))await api('/api/register/till/close',record({shiftId:shift.id,countedCashCents:expected}));
  let cardCart=await api('/api/register/carts',record({}));
  cardCart=await api('/api/register/carts/'+cardCart.id+'/lines',record({expectedRevision:cardCart.revision,itemId:inventory[0].id,quantity:1}));
  return {catalogItems:inventory.length,cashSales:sales.length,unpaidCardSample:cardCart.totalCents};
});
await section('Mailboxes',async()=>{
  await api('/api/mail-services/settings',{staff,storage:{initialCents:0,dailyCents:0,freeDays:3},signatureRequired:false,typedSignatureAllowed:false});
  const boxes=[];
  for(const [number,size] of [['101','Small'],['102','Small'],['201','Medium']])boxes.push((await api('/api/mail-services/mailboxes',{staff,number,size,active:true})).mailbox);
  const {ratePlan}=await api('/api/mail-services/rate-plans',{staff,name:'Small mailbox monthly',size:'Small',periodUnit:'months',periodCount:1,amountCents:1599,enabled:true});
  const customer={name:'Maya Demo',phone:'2095550101',email:'maya@example.test',address:'10 Example Lane, Modesto CA 95354'};
  const rental=await api('/api/mail-services/leases',record({staff,mailboxId:boxes[0].id,ratePlanId:ratePlan.id,startDate:date(0),customer,occupants:[],authorizedPickup:[],authorizationConfirmed:true}));
  return {mailboxes:boxes.length,rentalSaved:!!rental.lease?.id,rentalStatus:rental.lease?.status||'saved'};
});
await section('Customers and invoice',async()=>{
  const account=await api('/api/customer-accounts');
  await api('/api/customer-accounts/prices',record({staff,expectedRevision:account.pricingRevision??0,services:[['print-bw',20],['print-color',65],['copy-bw',15],['copy-color',60],['scan',50]].map(([id,unitPriceCents])=>({id,unitPriceCents,enabled:true}))}));
  const maya=(await api('/api/customer-accounts/customers',record({staff,name:'Maya Demo',phone:'2095550101',email:'maya@example.test',consentConfirmed:true}))).customer;
  await api('/api/customer-accounts/customers',record({staff,name:'Jordan Demo',company:'Example Studio',phone:'2095550102',email:'jordan@example.test',consentConfirmed:true}));
  const sample={customerId:maya.id,items:[{serviceId:'print-bw',pages:40,copies:1},{serviceId:'print-color',pages:6,copies:1}],dueDate:date(14),note:'Demo print order. No amount is owed.'};
  const {preview}=await api('/api/customer-accounts/invoices/preview',sample);
  const {invoice}=await api('/api/customer-accounts/invoices',record({...sample,staff,expectedOptionsFingerprint:preview.optionsFingerprint}));
  return {customers:2,invoice:invoice.number||invoice.id,balanceCents:invoice.balanceCents};
});
await section('Returns and packages',async()=>{
  const {record:drop}=await api('/api/operations/returns',{requestKey:randomUUID(),retailer:'amazon',carrier:'ups',trackingNumbers:['1Z999AA10123456931','1Z999AA10123456932'],packageCount:2,customerName:'Jordan Demo',note:'Demo only. Two sample boxes.',returnLabelConfirmed:true});
  const intake=await api('/api/operations/intakes',{requestKey:randomUUID(),type:'shipment',customerName:'Maya Demo',packageCount:1,packedBy:'store',note:'Demo only. One sample parcel waiting for packing.'});
  return {returnBoxes:drop.packageCount,intakeSaved:!!(intake.record?.id||intake.intake?.id)};
});
await api('/api/staff/sign-out',{});
if(failures.length){console.error(JSON.stringify({failures}));process.exitCode=1;}
