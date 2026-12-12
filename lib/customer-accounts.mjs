import {storeDate} from './store-date.mjs';
import {originalReferenceAmbiguous} from './original-reference-selection.mjs';
import {financialLinkReader,financialLinkPages,checkFinancialLinks} from './financial-link-reader.mjs';
import {activeCardRefund} from './register-card-state.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {validateCustomerImportReceipts} from './customer-import-format.mjs';
import {customerInvoiceStockItems,customerInvoiceFingerprint,validateCustomerInvoiceStockProof,validateCustomerInvoiceRegisterStockLinks,validateCustomerInvoiceRegisterStockLinksReader} from './customer-accounts-inventory.mjs';
export {customerInvoiceStockItems,customerInvoiceFingerprint} from './customer-accounts-inventory.mjs';

export const CUSTOMER_ACCOUNTS_FORMAT='shipsimple-customer-accounts-v1';
// Leave room for encryption and base64 inside the portable backup's 16MiB file cap.
export const MAX_CUSTOMER_ACCOUNTS_BYTES=12*1024*1024-65536;
export const MAX_CUSTOMER_ACCOUNTS_PROTECTED_BYTES=16*1024*1024;
export const ACCOUNT_SOURCE_TYPE='customer-accounts';
export const COUNTER_SERVICES=Object.freeze([
  {id:'print-bw',name:'Black & white printing',unit:'printed page',copies:true},
  {id:'print-color',name:'Color printing',unit:'printed page',copies:true},
  {id:'copy-bw',name:'Black & white copies',unit:'copied page',copies:true},
  {id:'copy-color',name:'Color copies',unit:'copied page',copies:true},
  {id:'scan',name:'Scanning',unit:'scanned page',copies:false}
]);
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const CATEGORIES=['products','packing','services'],ALL_CATEGORIES=[...CATEGORIES,'postage'];
const LIMIT=100000000,copy=value=>structuredClone(value),object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export class CustomerAccountsError extends Error{constructor(code,message,status=400){super(message);this.name='CustomerAccountsError';this.code=code;this.status=status;}}
const fail=(code,message,status)=>{throw new CustomerAccountsError(code,message,status);};
function plain(value,label,max=100,required=false){if(value===undefined||value===null)value='';if(typeof value!=='string')fail('ACCOUNT_INVALID',`Enter ${label} as plain text.`);value=value.trim().normalize('NFC');if(value.length>max||/[\u0000-\u001f\u007f-\u009f<>]/u.test(value)||required&&!value)fail('ACCOUNT_INVALID',`Enter ${label} in ${max} characters or fewer.`);return value;}
function uid(value){if(typeof value!=='string'||!UUID.test(value))fail('ACCOUNT_INVALID_ID','This saved record reference is invalid.');return value.toLowerCase();}
function integer(value,label,min=0,max=LIMIT){if(!Number.isSafeInteger(value)||value<min||value>max)fail('ACCOUNT_INVALID_AMOUNT',`Enter a valid ${label}.`);return value;}
const cents=(value,label='price')=>integer(value,label);
const sum=(a,b)=>cents(a+b,'total'),multiply=(a,b)=>cents(a*b,'line total');
const aggregate=(a,b)=>integer(a+b,'account total',0,Number.MAX_SAFE_INTEGER);
function businessSnapshot(input={}){const origin=input.origin||{};return {name:plain(input.businessName||input.name,'store name',100),address:plain([...(Array.isArray(origin.streetLines)?origin.streetLines:[]),[origin.city,origin.state,origin.postalCode].filter(Boolean).join(' '),origin.countryCode].filter(Boolean).join(' · '),'store address',500)};}
function date(value,required=false){value=plain(value,'date',10,required);if(!value)return '';const time=Date.parse(value+'T00:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==value)fail('ACCOUNT_INVALID_DATE','Choose a valid date.');return value;}
function dayAt(time,zone){
  try {
    return storeDate(new Date(time), zone);
  } catch {
    fail('ACCOUNT_TIME_ZONE_REQUIRED','A manager must check the store time zone.');
  }
}
function contact(input){if(!object(input))fail('ACCOUNT_CUSTOMER_REQUIRED','Enter the customer details.');const value={name:plain(input.name,'customer name',100,true),company:plain(input.company,'company',100),phone:plain(input.phone,'phone',30),email:plain(input.email,'email',150),address:plain(input.address,'billing address',350)};if(value.phone&&!/^[+0-9 ()-]{7,30}$/.test(value.phone))fail('ACCOUNT_INVALID_CONTACT','Enter a valid phone number.');if(value.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email))fail('ACCOUNT_INVALID_CONTACT','Enter a valid email address.');return value;}
export function normalizeCustomerProfile(input){return contact(input);}
function rule(input){if(!object(input))fail('ACCOUNT_TAX_SETUP_REQUIRED','Finish the approved register tax settings before creating an invoice or service charge.',409);if(input.exempt===true)return {exempt:true,percent:'0',rateMillionths:0};if(typeof input.percent!=='string'||!/^\d{1,3}(?:\.\d{1,4})?$/.test(input.percent.trim()))fail('ACCOUNT_TAX_SETUP_REQUIRED','The approved register tax settings need manager review.',409);const [whole,fraction='']=input.percent.trim().split('.'),rateMillionths=Number(whole)*10000+Number(fraction.padEnd(4,'0'));integer(rateMillionths,'tax rate',0,1000000);return {exempt:false,percent:String(Number(input.percent)),rateMillionths};}
const lineTax=(subtotal,taxRule)=>Number((BigInt(subtotal)*BigInt(taxRule.rateMillionths)+500000n)/1000000n);
const share=(total,part,whole)=>Number((BigInt(total)*BigInt(part)+BigInt(Math.floor(whole/2)))/BigInt(whole));
function sameSnapshot(a,b){return JSON.stringify(a)===JSON.stringify(b);}
function taxSnapshot(subtotalCents,taxCents,taxSnapshotId){return {version:1,subtotalCents:cents(subtotalCents),taxCents:cents(taxCents),totalCents:sum(subtotalCents,taxCents),taxSnapshotId:uid(taxSnapshotId)};}
function settingsServices(input){if(!Array.isArray(input)||input.length!==COUNTER_SERVICES.length)fail('ACCOUNT_SERVICE_PRICES_REQUIRED','Review every print, copy and scan service.');const seen=new Set();return COUNTER_SERVICES.map(service=>{const row=input.find(item=>item?.id===service.id);if(!row||seen.has(row.id)||typeof row.enabled!=='boolean')fail('ACCOUNT_SERVICE_PRICES_REQUIRED','Use each service once and choose whether it is available.');seen.add(row.id);return {...service,enabled:row.enabled,unitPriceCents:row.enabled?cents(row.unitPriceCents,'price per page'):row.unitPriceCents===null||row.unitPriceCents===undefined?null:cents(row.unitPriceCents,'price per page')};});}
export function initialCustomerAccountsState(){return {version:1,settings:{revision:0,services:COUNTER_SERVICES.map(service=>({...service,enabled:false,unitPriceCents:null}))},customers:[],invoices:[],charges:[],actions:[],audit:[],imports:[]};}
function allowedKeys(value,keys){return object(value)&&Object.keys(value).every(key=>keys.includes(key));}
export function validateCustomerAccountsSnapshot(value){
  const bad=()=>fail('ACCOUNT_STORAGE_UNAVAILABLE','The protected customer and invoice records need review. Existing records have not been replaced.',500);
  try{
    if(Buffer.byteLength(JSON.stringify(value))>MAX_CUSTOMER_ACCOUNTS_BYTES)fail('ACCOUNT_STORAGE_FULL','Customer records exceed the safe backup size. Existing records were kept. A manager must review storage capacity before adding more.',409);
    if(!allowedKeys(value,['version','settings','customers','invoices','charges','actions','audit','imports'])||value.version!==1)bad();
    if(!object(value.settings)||!Number.isSafeInteger(value.settings.revision)||value.settings.revision<0)bad();if(!sameSnapshot(settingsServices(value.settings.services),value.settings.services))bad();
    for(const[key,max]of [['customers',5000],['invoices',10000],['charges',30000],['actions',50000],['audit',100000]])if(!Array.isArray(value[key])||value[key].length>max)bad();
    const identifiers={};for(const key of ['customers','invoices','charges']){identifiers[key]=new Set();for(const row of value[key]){if(!object(row)||identifiers[key].has(uid(row.id)))bad();identifiers[key].add(row.id);}}
    const stamp=v=>integer(v,'saved time',0,8640000000000000);
    for(const customer of value.customers){if(!allowedKeys(customer,['id','revision','name','company','phone','email','address','active','consent','createdAt','updatedAt']))bad();contact(customer);integer(customer.revision,'customer revision',1);if(typeof customer.active!=='boolean'||!object(customer.consent)||typeof customer.consent.granted!=='boolean'||customer.consent.purpose!=='local-customer-records')bad();if(customer.active!==customer.consent.granted)bad();stamp(customer.consent.at);plain(customer.consent.staff,'staff',40,true);stamp(customer.createdAt);stamp(customer.updatedAt);}
    validateCustomerImportReceipts(value.imports,'accounts',value.customers);
    const invoiceNumbers=new Set();for(const invoice of value.invoices){if(!allowedKeys(invoice,['id','number','customerId','customer','business','lines','subtotalCents','taxCents','totalCents','taxSnapshotId','taxRules','optionsFingerprint','issuedDate','dueDate','note','status','createdAt','voidedAt','voidedBy','voidReason','invoiceFingerprint','catalogRevision','preparedDate','reserveRequestId','reserveStaff','inventoryProof','issuedAt','voidRequestId','voidRequestedAt']))bad();if(!identifiers.customers.has(uid(invoice.customerId))||!['issuing','issued','voiding','void'].includes(invoice.status)||invoiceNumbers.has(invoice.number))bad();invoiceNumbers.add(plain(invoice.number,'invoice number',40,true));contact(invoice.customer);if(!allowedKeys(invoice.business,['name','address']))bad();plain(invoice.business.name,'store name',100);plain(invoice.business.address,'store address',500);uid(invoice.taxSnapshotId);if(!object(invoice.taxRules)||ALL_CATEGORIES.some(category=>!sameSnapshot(rule(invoice.taxRules[category]),invoice.taxRules[category])))bad();if(!Array.isArray(invoice.lines)||!invoice.lines.length||invoice.lines.length>100)bad();let subtotal=0,tax=0;const lineIds=new Set();for(const line of invoice.lines){uid(line.id);if(lineIds.has(line.id)||!CATEGORIES.includes(line.category))bad();lineIds.add(line.id);plain(line.name,'line description',150,true);integer(line.quantity,'item quantity',1,1000000);cents(line.unitPriceCents);if(line.subtotalCents!==multiply(line.quantity,line.unitPriceCents)||!sameSnapshot(line.taxRule,invoice.taxRules[line.category])||line.taxCents!==lineTax(line.subtotalCents,line.taxRule)||line.totalCents!==sum(line.subtotalCents,line.taxCents))bad();subtotal=sum(subtotal,line.subtotalCents);tax=sum(tax,line.taxCents);}if(invoice.subtotalCents!==subtotal||invoice.taxCents!==tax||invoice.totalCents!==sum(subtotal,tax)||invoice.totalCents<=0)bad();date(invoice.issuedDate,true);date(invoice.dueDate);if(invoice.invoiceFingerprint){if(invoice.invoiceFingerprint!==customerInvoiceFingerprint(invoice))bad();integer(invoice.catalogRevision,'catalog revision');date(invoice.preparedDate,true);uid(invoice.reserveRequestId);plain(invoice.reserveStaff,'staff',40,true);if(invoice.inventoryProof)validateCustomerInvoiceStockProof(invoice,invoice.inventoryProof);if(invoice.status==='issued'&&invoice.inventoryProof?.status!=='reserved'||invoice.status==='void'&&invoice.inventoryProof?.status!=='released'||invoice.status==='issuing'&&invoice.inventoryProof)bad();if(invoice.issuedAt!==undefined)stamp(invoice.issuedAt);if(invoice.status==='issued'&&invoice.issuedAt!==invoice.inventoryProof.createdAt)bad();if(['voiding','void'].includes(invoice.status)){uid(invoice.voidRequestId);stamp(invoice.voidRequestedAt);plain(invoice.voidedBy,'staff',40,true);plain(invoice.voidReason,'void reason',300,true);}}else if(!['issued','void'].includes(invoice.status)||['catalogRevision','preparedDate','reserveRequestId','reserveStaff','inventoryProof','issuedAt','voidRequestId','voidRequestedAt'].some(key=>invoice[key]!==undefined))bad();plain(invoice.note,'invoice note',500);stamp(invoice.createdAt);if(invoice.status==='void'){stamp(invoice.voidedAt);plain(invoice.voidedBy,'staff',40,true);plain(invoice.voidReason,'void reason',300,true);}}
    for(const charge of value.charges){if(!allowedKeys(charge,['id','kind','invoiceId','customerId','name','sourceTax','revision','status','createdAt','expiresAt','pricingRevision','service','saleId','paidAt','receiptNumber','proof','completedAt','completedBy']))bad();if(!['invoice_payment','service'].includes(charge.kind)||!['pending','paid','refunded','no_charge'].includes(charge.status))bad();plain(charge.name,'charge name',100,true);if(!sameSnapshot(charge.sourceTax,taxSnapshot(charge.sourceTax.subtotalCents,charge.sourceTax.taxCents,charge.sourceTax.taxSnapshotId)))bad();integer(charge.revision,'charge revision',1);stamp(charge.createdAt);if(charge.kind==='invoice_payment'){if(!identifiers.invoices.has(uid(charge.invoiceId))||!identifiers.customers.has(uid(charge.customerId))||charge.sourceTax.totalCents<=0)bad();const invoice=value.invoices.find(row=>row.id===charge.invoiceId);if(charge.customerId!==invoice.customerId||charge.sourceTax.taxSnapshotId!==invoice.taxSnapshotId||charge.sourceTax.subtotalCents>invoice.subtotalCents||charge.sourceTax.taxCents>invoice.taxCents||charge.sourceTax.totalCents>invoice.totalCents)bad();}else{if(!object(charge.service)||!COUNTER_SERVICES.some(row=>row.id===charge.service.id))bad();integer(charge.service.pages,'page count',1,1000000);integer(charge.service.copies,'copies',1,1000000);if(charge.service.units!==multiply(charge.service.pages,charge.service.copies)||charge.sourceTax.subtotalCents!==multiply(charge.service.units,charge.service.unitPriceCents)||charge.sourceTax.taxCents!==lineTax(charge.sourceTax.subtotalCents,rule(charge.service.taxRule)))bad();stamp(charge.expiresAt);integer(charge.pricingRevision,'service price revision');if(charge.customerId&&!identifiers.customers.has(uid(charge.customerId)))bad();}if(charge.status==='no_charge'&&charge.sourceTax.totalCents!==0)bad();if(['paid','refunded'].includes(charge.status)){uid(charge.saleId);stamp(charge.paidAt);validateCustomerPaymentProof(charge,charge.saleId,charge.proof);if(charge.paidAt!==charge.proof.paidAt||charge.receiptNumber!==charge.proof.receiptNumber||charge.status!== (charge.proof.refunded?'refunded':'paid'))bad();}else if(charge.saleId!==null||charge.proof)bad();if(charge.completedAt!==undefined){stamp(charge.completedAt);plain(charge.completedBy,'staff',40,true);}}
    const requests=new Set((value.imports||[]).map(row=>row.requestId));for(const action of value.actions){uid(action.requestId);if(requests.has(action.requestId)||!['customer','invoice','payment','service','prices','archive','void','complete'].includes(action.scope)||!/^[a-f0-9]{64}$/.test(action.fingerprint))bad();requests.add(action.requestId);if(action.id!==null)uid(action.id);}
    for(const event of value.audit){uid(event.id);plain(event.action,'saved action',50,true);plain(event.staff,'staff',40,true);stamp(event.at);if(event.recordId!==null)uid(event.recordId);plain(event.note,'event note',500);}
    for(const invoice of value.invoices){const paid=value.charges.filter(charge=>charge.invoiceId===invoice.id&&charge.status==='paid');if(paid.reduce((sum,row)=>sum+row.sourceTax.subtotalCents,0)>invoice.subtotalCents||paid.reduce((sum,row)=>sum+row.sourceTax.taxCents,0)>invoice.taxCents)bad();}return value;
  }catch(error){if(error?.code==='ACCOUNT_STORAGE_FULL')throw error;bad();}
}

export function allocateInvoiceInstallment(invoice,{subtotalCents=0,taxCents=0}={},grossCents){
  cents(subtotalCents,'paid subtotal');cents(taxCents,'paid tax');const committed=sum(subtotalCents,taxCents),remaining=invoice.totalCents-committed;integer(grossCents,'payment amount',1,remaining);const availableSubtotal=invoice.subtotalCents-subtotalCents,availableTax=invoice.taxCents-taxCents;if(availableSubtotal<0||availableTax<0)fail('ACCOUNT_PAYMENT_REVIEW_REQUIRED','The saved invoice payments need manager review.',409);const target=grossCents===remaining?availableTax:share(invoice.taxCents,committed+grossCents,invoice.totalCents)-taxCents,lower=Math.max(0,grossCents-availableSubtotal),upper=Math.min(grossCents,availableTax),allocatedTax=Math.max(lower,Math.min(upper,target));return taxSnapshot(grossCents-allocatedTax,allocatedTax,invoice.taxSnapshotId);
}

// Backups may capture an as-yet-unreconciled register payment or refund. Stored
// account claims must be a truthful prefix of that immutable register evidence.
export function validateCustomerAccountsRegisterLinks(snapshot,registerState){
  validateCustomerAccountsSnapshot(snapshot);
  const bad=()=>fail('ACCOUNT_REGISTER_LINK_INVALID','The customer balances do not match their protected register receipts. Keep the existing records and review this backup.',400);
  if(!object(registerState?.sales)||!object(registerState?.refunds))bad();
  const charges=new Map(snapshot.charges.map(charge=>[charge.id,charge])),seen=new Map();
  for(const sale of Object.values(registerState.sales)){
    for(const line of sale.lines||[]){
      if(line.sourceType!==ACCOUNT_SOURCE_TYPE)continue;
      const charge=charges.get(line.sourceId);if(!charge||seen.has(line.sourceId)||sale.status!=='paid'||charge.status==='no_charge')bad();
      const expected=charge.sourceTax;
      if(line.quantity!==1||line.unitPriceCents!==expected.subtotalCents||line.subtotalCents!==expected.subtotalCents||line.taxCents!==expected.taxCents||line.totalCents!==expected.totalCents||line.sourceRevision!==charge.revision||line.sourceInvoiceId!==(charge.invoiceId||undefined)||(charge.invoiceId&&snapshot.invoices.find(row=>row.id===charge.invoiceId)?.invoiceFingerprint||undefined)!==line.sourceInvoiceFingerprint||!sameSnapshot(line.sourceTax,expected)||line.taxRule?.kind!=='source_snapshot'||line.taxRule.taxSnapshotId!==expected.taxSnapshotId)bad();
      const refunds=Object.values(registerState.refunds).filter(refund=>refund.saleId===sale.id).flatMap(refund=>{const rows=(refund.lines||[]).filter(row=>row.lineId===line.id);return rows.length?[{id:refund.id,createdAt:refund.createdAt,subtotalCents:rows.reduce((total,row)=>total+row.subtotalCents,0),taxCents:rows.reduce((total,row)=>total+row.taxCents,0),totalCents:rows.reduce((total,row)=>total+row.totalCents,0)}]:[];});
      const proof={paid:refunds.length===0,refunded:refunds.length>0,saleId:sale.id,sourceType:ACCOUNT_SOURCE_TYPE,sourceId:charge.id,amountCents:expected.subtotalCents,subtotalCents:line.subtotalCents,taxCents:line.taxCents,totalCents:line.totalCents,taxSnapshotId:line.sourceTax.taxSnapshotId,refundedSubtotalCents:refunds.reduce((total,row)=>total+row.subtotalCents,0),refundedTaxCents:refunds.reduce((total,row)=>total+row.taxCents,0),refundedTotalCents:refunds.reduce((total,row)=>total+row.totalCents,0),receiptNumber:sale.receiptNumber,paidAt:sale.createdAt,refunds};
      try{validateCustomerPaymentProof(charge,sale.id,proof);}catch{bad();}
      if(charge.proof){if(charge.saleId!==sale.id||charge.proof.receiptNumber!==sale.receiptNumber||charge.proof.paidAt!==sale.createdAt)bad();for(const recorded of charge.proof.refunds){const actual=refunds.find(row=>row.id===recorded.id);if(!actual||!sameSnapshot(actual,recorded))bad();}}
      seen.set(charge.id,sale.id);
    }
  }
  for(const charge of snapshot.charges)if(['paid','refunded'].includes(charge.status)&&seen.get(charge.id)!==charge.saleId)bad();
  try{validateCustomerInvoiceRegisterStockLinks(snapshot,registerState);}catch{bad();}
  return snapshot;
}

export function validateCustomerPaymentProof(charge,saleId,proof){const expected=charge.sourceTax;if(!allowedKeys(proof,['paid','refunded','saleId','sourceType','sourceId','amountCents','subtotalCents','taxCents','totalCents','taxSnapshotId','refundedSubtotalCents','refundedTaxCents','refundedTotalCents','receiptNumber','paidAt','refunds']))fail('ACCOUNT_PAID_RECEIPT_REQUIRED','The saved register proof has an unsupported format.',409);integer(proof.paidAt,'payment time',0,8640000000000000);if(!object(proof)||proof.saleId!==saleId||proof.sourceType!==ACCOUNT_SOURCE_TYPE||proof.sourceId!==charge.id||proof.amountCents!==expected.subtotalCents||proof.subtotalCents!==expected.subtotalCents||proof.taxCents!==expected.taxCents||proof.totalCents!==expected.totalCents||proof.taxSnapshotId!==expected.taxSnapshotId||!Number.isSafeInteger(proof.paidAt)||!Array.isArray(proof.refunds))fail('ACCOUNT_PAID_RECEIPT_REQUIRED','This payment needs the exact saved register receipt for this invoice amount.',409);const refunds=proof.refunds.map(row=>({id:uid(row.id),createdAt:integer(row.createdAt,'refund time',0,8640000000000000),subtotalCents:cents(row.subtotalCents),taxCents:cents(row.taxCents),totalCents:cents(row.totalCents)}));if(new Set(refunds.map(row=>row.id)).size!==refunds.length||refunds.some(row=>row.totalCents!==row.subtotalCents+row.taxCents))fail('ACCOUNT_PAYMENT_REVIEW_REQUIRED','The saved refund references need manager review.',409);const refunded=refunds.reduce((all,row)=>({subtotalCents:sum(all.subtotalCents,row.subtotalCents),taxCents:sum(all.taxCents,row.taxCents),totalCents:sum(all.totalCents,row.totalCents)}),{subtotalCents:0,taxCents:0,totalCents:0});if(refunded.subtotalCents!==proof.refundedSubtotalCents||refunded.taxCents!==proof.refundedTaxCents||refunded.totalCents!==proof.refundedTotalCents)fail('ACCOUNT_PAYMENT_REVIEW_REQUIRED','The saved refund amounts need manager review.',409);if(refunded.totalCents===0&&proof.paid===true&&proof.refunded===false||refunded.totalCents===expected.totalCents&&refunded.subtotalCents===expected.subtotalCents&&refunded.taxCents===expected.taxCents&&proof.paid===false&&proof.refunded===true)return {...copy(proof),receiptNumber:plain(proof.receiptNumber,'receipt number',64,true),refunds};fail('ACCOUNT_PAYMENT_REVIEW_REQUIRED','A partial or unclear refund needs manager reconciliation before taking more invoice money.',409);}

export function buildArAging(invoices=[],today=''){
  const asOf=today||new Date().toISOString().slice(0,10);
  const asOfMs=Date.parse(asOf+'T00:00:00Z');
  let totalOpenCents=0,openInvoiceCount=0,overdueCount=0;
  let currentCents=0,days1To30Cents=0,days31To60Cents=0,days61To90Cents=0,days90PlusCents=0;
  const byCustomer=new Map();

  for(const inv of invoices){
    if(!inv||inv.status!=='issued'||!Number.isSafeInteger(inv.balanceCents)||inv.balanceCents<=0)continue;
    openInvoiceCount++;
    totalOpenCents=aggregate(totalOpenCents,inv.balanceCents);
    let daysPastDue=0;
    if(inv.dueDate&&/^\d{4}-\d{2}-\d{2}$/.test(inv.dueDate)&&inv.dueDate<asOf){
      const dueMs=Date.parse(inv.dueDate+'T00:00:00Z');
      if(Number.isFinite(dueMs)&&Number.isFinite(asOfMs))daysPastDue=Math.max(1,Math.floor((asOfMs-dueMs)/86400000));
    }
    let bucketKey='currentCents';
    if(daysPastDue>0){
      overdueCount++;
      if(daysPastDue<=30)bucketKey='days1To30Cents';
      else if(daysPastDue<=60)bucketKey='days31To60Cents';
      else if(daysPastDue<=90)bucketKey='days61To90Cents';
      else bucketKey='days90PlusCents';
    }
    if(bucketKey==='currentCents')currentCents+=inv.balanceCents;
    else if(bucketKey==='days1To30Cents')days1To30Cents+=inv.balanceCents;
    else if(bucketKey==='days31To60Cents')days31To60Cents+=inv.balanceCents;
    else if(bucketKey==='days61To90Cents')days61To90Cents+=inv.balanceCents;
    else days90PlusCents+=inv.balanceCents;

    const cid=inv.customerId||'unknown';
    let cust=byCustomer.get(cid);
    if(!cust){
      cust={customerId:cid,customerName:inv.customer?.name||'Customer',company:inv.customer?.company||'',openInvoiceCount:0,totalOpenCents:0,currentCents:0,days1To30Cents:0,days31To60Cents:0,days61To90Cents:0,days90PlusCents:0};
      byCustomer.set(cid,cust);
    }
    cust.openInvoiceCount++;
    cust.totalOpenCents+=inv.balanceCents;
    cust[bucketKey]+=inv.balanceCents;
  }

  return {
    asOf,
    openInvoiceCount,
    overdueCount,
    totalOpenCents,
    currentCents,
    days1To30Cents,
    days31To60Cents,
    days61To90Cents,
    days90PlusCents,
    byCustomer:[...byCustomer.values()].sort((a,b)=>b.totalOpenCents-a.totalOpenCents||a.customerName.localeCompare(b.customerName)),
  };
}

export function createCustomerAccounts(storage,{now=Date.now,timeZone=()=> 'America/Los_Angeles',business=()=>({}),getTaxRules=async()=>({configured:false}),getCatalog=async()=>({revision:0,items:[]}),lookupSourcePayment,validatePaidSource,reserveInvoiceStock,lookupInvoiceStock,releaseInvoiceStock}={}){
  const inventorySupported=[reserveInvoiceStock,lookupInvoiceStock,releaseInvoiceStock].every(hook=>typeof hook==='function');
  const get=(state,key,id)=>{const row=state[key].find(item=>item.id===uid(id));if(!row)fail('ACCOUNT_NOT_FOUND','That saved customer or invoice was not found.',404);return row;};
  const selectedInvoice=(state,id)=>{const key=uid(id);if(originalReferenceAmbiguous(state.invoices,key))fail('ACCOUNT_REFERENCE_AMBIGUOUS','Two saved invoices share this reference. Nothing was changed. Ask the owner to review the original invoices.',409);return get(state,'invoices',key);};
  const staff=input=>plain(input?.staff,'your initials or name',40,true);
  function audit(state,action,actor,recordId=null,note=''){state.audit.push({id:randomUUID(),action,staff:actor,recordId,at:now(),note});}
  function attempt(state,scope,payload){const requestId=uid(payload.requestId),fingerprint=digest({scope,...payload,requestId}),previous=state.actions.find(row=>row.requestId===requestId);if(previous){if(previous.scope!==scope||previous.fingerprint!==fingerprint)fail('ACCOUNT_REQUEST_CHANGED','This action already saved different details. Open its saved record before trying again.',409);return {previous};}return {requestId,scope,fingerprint};}
  function remember(state,own,id){state.actions.push({requestId:own.requestId,scope:own.scope,fingerprint:own.fingerprint,id});}
  const emptyPayment=()=>({subtotalCents:0,taxCents:0});
  const addPayment=(total,charge)=>({
    subtotalCents:sum(total.subtotalCents,charge.sourceTax.subtotalCents),
    taxCents:sum(total.taxCents,charge.sourceTax.taxCents)
  });
  function paidParts(state,invoiceId){
    return state.charges.filter(charge=>charge.invoiceId===invoiceId&&charge.status==='paid').reduce(addPayment,emptyPayment());
  }
  const byNewest=(a,b)=>b.createdAt-a.createdAt;
  const normalizedQuery=query=>plain(query,'customer or invoice search',120).toLowerCase();
  function matchingCustomers(state,query){
    const digits=query.replace(/\D/g,'');
    return state.customers.filter(row=>!query||
      [row.name,row.company,row.phone,row.email].some(text=>text.toLowerCase().includes(query))||
      digits.length>=4&&row.phone.replace(/\D/g,'').includes(digits));
  }
  function serviceWorkspace(state){
    return {
      services:state.settings.services,pricingRevision:state.settings.revision,
      jobs:state.charges.filter(row=>row.kind==='service').sort(byNewest).slice(0,100).map(chargeView)
    };
  }
  // These screens do not display invoice balances. A payment under review
  // must not interrupt finding a customer or quoting a separate service.
  function readWorkspace(view,query=''){
    const asOf=dayAt(now(),timeZone());
    if(view==='access')return {asOf};
    if(view==='customers')return {asOf,customers:matchingCustomers(storage.read(),normalizedQuery(query))};
    if(view==='services')return {asOf,...serviceWorkspace(storage.read())};
    fail('ACCOUNT_INVALID_VIEW','Choose customers, invoices or services.');
  }
  function invoiceOverview(state,{query='',summaryOnly=false,paidIds}={}){
    const paid=new Map();
    for(const charge of state.charges){
      if(!charge.invoiceId||!(paidIds?paidIds.has(charge.id):charge.status==='paid'))continue;
      paid.set(charge.invoiceId,addPayment(paid.get(charge.invoiceId)||emptyPayment(),charge));
    }
    const asOf=dayAt(now(),timeZone());
    const invoices=state.invoices.map(row=>({...row,...invoiceBalance(row,paid.get(row.id)||emptyPayment(),asOf)}));
    const aging=buildArAging(invoices,asOf);
    const summary={
      customerCount:state.customers.filter(row=>row.active&&row.consent.granted).length,
      invoiceCount:invoices.length,unpaidInvoiceCount:aging.openInvoiceCount,balanceCents:aging.totalOpenCents,
      servicesConfigured:state.settings.services.some(row=>row.enabled),notificationsConnected:false
    };
    if(summaryOnly)return summary;
    query=normalizedQuery(query);
    const matches=text=>text.toLowerCase().includes(query);
    return {
      summary,aging,
      customers:matchingCustomers(state,query),
      invoices:invoices.filter(row=>!query||[row.number,row.customer.name,row.customer.company].some(matches)).sort(byNewest).slice(0,100),
      ...serviceWorkspace(state)
    };
  }
  // Only reuse the outcome IDs while both original sources still have the same
  // contents. Every request opens its own reader with the current permissions.
  let lastPayments;
  async function readInvoiceOverview({openReader,query,summaryOnly}={}){
    const guard=storage.captureReadGuard?.(),state=storage.read();
    if(!state.charges.some(charge=>charge.invoiceId))return invoiceOverview(state,{query,summaryOnly});
    if(typeof openReader!=='function')fail('ACCOUNT_REGISTER_NOT_CONNECTED','Open the local register to check current invoice balances.',503);
    const reader=financialLinkReader(await openReader());
    const key=guard?.digest&&reader.token?guard.digest+':'+reader.token:null;
    const paidIds=key&&lastPayments?.key===key?lastPayments.paidIds:
      await accountPaymentIds(state,reader,{invoicesOnly:true,bad:()=>fail('ACCOUNT_PAYMENT_REVIEW_REQUIRED','The saved invoice payments need review. Check the original register receipts.',409)});
    const result=invoiceOverview(state,{query,summaryOnly,paidIds});
    checkFinancialLinks(reader,{current:true});
    try{guard?.assertCurrent();}
    catch(error){
      if(error.code!=='SOURCE_SNAPSHOT_CHANGED')throw error;
      fail('ACCOUNT_CHANGED','Customer records changed. Reload the invoice balances.',409);
    }
    if(key)lastPayments={key,paidIds};
    return result;
  }
  function invoiceBalance(invoice,paid,asOf){
    const paidCents=sum(paid.subtotalCents,paid.taxCents);
    if(paidCents>invoice.totalCents)fail('ACCOUNT_PAYMENT_REVIEW_REQUIRED','Invoice receipts exceed the saved invoice. Ask a manager to reconcile them.',409);
    const cancelled=invoice.status==='void'||invoice.status==='issuing'||invoice.status==='voiding'&&!invoice.issuedAt;
    return {
      paidCents,balanceCents:cancelled?0:invoice.totalCents-paidCents,
      paymentStatus:['issuing','voiding','void'].includes(invoice.status)?invoice.status:paidCents===invoice.totalCents?'paid':paidCents?'part_paid':'unpaid',
      overdue:invoice.status==='issued'&&invoice.dueDate&&invoice.dueDate<asOf&&paidCents<invoice.totalCents
    };
  }
  function invoiceView(state,invoice){
    return {...copy(invoice),...invoiceBalance(invoice,paidParts(state,invoice.id),dayAt(now(),timeZone()))};
  }
  function chargeView(charge){const row=copy(charge);delete row.proof;return {...row,subtotalCents:row.sourceTax.subtotalCents,taxCents:row.sourceTax.taxCents,totalCents:row.sourceTax.totalCents};}
  async function options(){const [taxConfig,catalog]=await Promise.all([getTaxRules(),getCatalog()]);const state=storage.read(),taxRules=taxConfig?.configured?Object.fromEntries(ALL_CATEGORIES.map(category=>[category,rule(taxConfig.taxRules?.[category])])):null;const items=(catalog?.items||[]).filter(item=>item.active!==false&&CATEGORIES.includes(item.category)).map(item=>({id:uid(item.id),name:plain(item.name,'item name',100,true),category:item.category,unitPriceCents:cents(item.unitPriceCents),trackStock:item.trackStock===true}));const value={inventorySupported,taxConfigured:!!taxRules,taxRevision:taxConfig?.revision||0,taxRules,catalogRevision:catalog?.revision||0,items,pricingRevision:state.settings.revision,services:copy(state.settings.services)};return {...value,fingerprint:digest(value)};}
  function calculateService(input,current){const service=current.services.find(row=>row.id===input.serviceId&&row.enabled);if(!service)fail('ACCOUNT_SERVICE_UNAVAILABLE','A manager must set and enable this service’s price first.',409);const pages=integer(input.pages,'page count',1,1000000),copies=service.copies?integer(input.copies,'number of copies',1,1000000):1,units=integer(pages*copies,'total pages',1,1000000),subtotalCents=multiply(units,service.unitPriceCents),taxRule=current.taxRules?.services;if(!taxRule)fail('ACCOUNT_TAX_SETUP_REQUIRED','Finish the approved register tax settings first.',409);const taxCents=lineTax(subtotalCents,taxRule);return {service:{id:service.id,name:service.name,unit:service.unit,pages,copies,units,unitPriceCents:service.unitPriceCents,taxRule:copy(taxRule)},name:`${service.name} · ${pages} page${pages===1?'':'s'}${service.copies?' × '+copies+' cop'+(copies===1?'y':'ies'):''}`,subtotalCents,taxCents,totalCents:sum(subtotalCents,taxCents),pricingRevision:current.pricingRevision,taxRevision:current.taxRevision,optionsFingerprint:current.fingerprint};}
  async function previewInvoice(payload){const current=await options();if(!current.taxConfigured)fail('ACCOUNT_TAX_SETUP_REQUIRED','Finish the approved register tax settings first.',409);const state=storage.read(),customer=get(state,'customers',payload.customerId);if(!customer.active||!customer.consent.granted)fail('ACCOUNT_CUSTOMER_CONSENT_REQUIRED','Save the customer’s permission before creating new invoices.',409);if(!Array.isArray(payload.items)||!payload.items.length||payload.items.length>100)fail('ACCOUNT_ITEMS_REQUIRED','Add at least one item or service, up to 100 lines.');let subtotalCents=0,taxCents=0;const lines=payload.items.map(input=>{let name,category,unitPriceCents,quantity,source;if(input.catalogItemId){const item=current.items.find(row=>row.id===input.catalogItemId);if(!item)fail('ACCOUNT_ITEM_UNAVAILABLE','Choose a currently available product, packing item or service. Postage is collected from New shipment.',409);if(item.trackStock&&!inventorySupported)fail('ACCOUNT_TRACKED_ITEM_REGISTER_REQUIRED','Sell this stock-tracked item directly in Register so its stock is recorded.',409);({name,category,unitPriceCents}=item);quantity=integer(input.quantity,'item quantity',1,1000000);source={kind:'catalog',itemId:item.id,trackStock:item.trackStock};}else{const calculated=calculateService(input,current);name=calculated.name;category='services';unitPriceCents=calculated.service.unitPriceCents;quantity=calculated.service.units;source={kind:'counter_service',...calculated.service,pricingRevision:current.pricingRevision};}const subtotal=multiply(quantity,unitPriceCents),taxRule=current.taxRules[category],tax=lineTax(subtotal,taxRule);subtotalCents=sum(subtotalCents,subtotal);taxCents=sum(taxCents,tax);return {name,category,unitPriceCents,quantity,subtotalCents:subtotal,taxCents:tax,totalCents:sum(subtotal,tax),taxRule:copy(taxRule),source};});const totalCents=sum(subtotalCents,taxCents);if(!totalCents)fail('ACCOUNT_ZERO_INVOICE','Use a positive-priced item for an invoice. Free services do not need an invoice.');const issuedDate=dayAt(now(),timeZone()),dueDate=date(payload.dueDate);if(dueDate&&dueDate<issuedDate)fail('ACCOUNT_INVALID_DATE','The due date cannot be earlier than the invoice date.');const billTo=contact(customer);
    // Retain the existing review token contract, including exact retries of older saves.
    const optionsFingerprint=digest({options:current.fingerprint,customerId:customer.id,revision:customer.revision,billTo});
    return {customerId:customer.id,customer:billTo,customerRevision:customer.revision,lines,subtotalCents,taxCents,totalCents,issuedDate,dueDate,note:plain(payload.note,'invoice note',500),taxRules:copy(current.taxRules),optionsFingerprint,pricingRevision:current.pricingRevision,catalogRevision:current.catalogRevision};
  }
  const checkedProof=validateCustomerPaymentProof;

  async function confirmChargePayment(id,payload){id=uid(id);const actor=staff(payload),saleId=uid(payload.saleId),charge=get(storage.read(),'charges',id);if(charge.status==='no_charge')fail('ACCOUNT_ZERO_CHARGE','This saved service is free; no payment is required.');if(typeof validatePaidSource!=='function')fail('ACCOUNT_REGISTER_NOT_CONNECTED','The register receipt cannot be checked. Keep the invoice unpaid until the local register is available.',409);const expected=charge.sourceTax,proof=checkedProof(charge,saleId,await validatePaidSource({saleId,sourceType:ACCOUNT_SOURCE_TYPE,sourceId:charge.id,expectedCents:expected.subtotalCents,expectedTaxCents:expected.taxCents,expectedTotalCents:expected.totalCents,taxSnapshotId:expected.taxSnapshotId}));return storage.update(state=>{const current=get(state,'charges',id);if(current.saleId&&current.saleId!==saleId)fail('ACCOUNT_PAYMENT_REVIEW_REQUIRED','This charge is linked to another receipt. Ask a manager to review it.',409);if(!sameSnapshot(current.sourceTax,expected))fail('ACCOUNT_PAYMENT_CHANGED','The saved charge changed. Reopen its invoice.',409);const status=proof.refunded?'refunded':'paid';if(current.status===status&&sameSnapshot(current.proof,proof))return chargeView(current);current.status=status;current.saleId=saleId;current.paidAt=proof.paidAt;current.receiptNumber=proof.receiptNumber;current.proof=proof;audit(state,status==='paid'?'register_payment_confirmed':'register_refund_reconciled',actor,current.id,proof.receiptNumber);return chargeView(current);});}
  async function syncPayments({customerId,invoiceId,sourceId,staff:actor='Register reconciliation'}={}){actor=plain(actor,'staff',40,true);if(customerId)customerId=uid(customerId);if(invoiceId)invoiceId=uid(invoiceId);if(sourceId)sourceId=uid(sourceId);const charges=storage.read().charges.filter(charge=>(!customerId||charge.customerId===customerId)&&(!invoiceId||charge.invoiceId===invoiceId)&&(!sourceId||charge.id===sourceId)&&['pending','paid'].includes(charge.status));for(const charge of charges){let saleId=charge.saleId;if(!saleId){if(typeof lookupSourcePayment!=='function')fail('ACCOUNT_REGISTER_NOT_CONNECTED','The local register is needed to check existing invoice payment attempts.',409);const known=await lookupSourcePayment({sourceType:ACCOUNT_SOURCE_TYPE,sourceId:charge.id});if(!known?.saleId)continue;saleId=known.saleId;}await confirmChargePayment(charge.id,{staff:actor,saleId});}return {checked:charges.length};}
  async function applyInvoiceStockProof(id,proof){
    const original=get(storage.read(),'invoices',id);validateCustomerInvoiceStockProof(original,proof);
    return storage.update(state=>{
      const invoice=get(state,'invoices',id);validateCustomerInvoiceStockProof(invoice,proof);
      if(invoice.status==='issuing'&&proof.status==='reserved'){invoice.status='issued';invoice.inventoryProof=copy(proof);invoice.issuedAt=proof.createdAt;invoice.issuedDate=dayAt(proof.createdAt,timeZone());audit(state,'invoice_issued',invoice.reserveStaff,id,invoice.number);}
      else if(invoice.status==='voiding'&&proof.status==='released'){invoice.status='void';invoice.inventoryProof=copy(proof);invoice.voidedAt=proof.releasedAt;audit(state,'invoice_voided',invoice.voidedBy,id,invoice.voidReason);}
      return invoiceView(state,invoice);
    });
  }
  async function reconcileInvoiceStock(id){
    const invoice=get(storage.read(),'invoices',id);if(!invoice.invoiceFingerprint||!['issuing','voiding'].includes(invoice.status))return;
    if(typeof lookupInvoiceStock!=='function')return;const proof=await lookupInvoiceStock({invoiceId:id});if(proof)await applyInvoiceStockProof(id,proof);
  }
  async function resumeInvoiceOriginal(id,payload={},session,selected=false){
      id=uid(id);let invoice=selected?selectedInvoice(storage.read(),id):get(storage.read(),'invoices',id);if(!invoice.invoiceFingerprint)return invoiceView(storage.read(),invoice);
      await reconcileInvoiceStock(id);invoice=selected?selectedInvoice(storage.read(),id):get(storage.read(),'invoices',id);
      if(!['issuing','voiding'].includes(invoice.status))return invoiceView(storage.read(),invoice);
      if(!inventorySupported)fail('ACCOUNT_REGISTER_NOT_CONNECTED','The local register must finish this invoice before it can be used.',409);
      if(selected)selectedInvoice(storage.read(),id);const binding={invoiceId:id,invoiceFingerprint:invoice.invoiceFingerprint,taxSnapshotId:invoice.taxSnapshotId,items:customerInvoiceStockItems(invoice)};
      const proof=invoice.status==='issuing'?await reserveInvoiceStock({...binding,expectedCatalogRevision:invoice.catalogRevision,requestId:invoice.reserveRequestId,staff:invoice.reserveStaff},session):await releaseInvoiceStock({...binding,requestId:invoice.voidRequestId,reason:invoice.voidReason,staff:invoice.voidedBy},session);
      await applyInvoiceStockProof(id,proof);const state=storage.read();return invoiceView(state,get(state,'invoices',id));
  }
  const service={...storage,options,previewInvoice,confirmChargePayment,syncPayments,
    readWorkspace,readInvoiceOverview,
    publicState(){return invoiceOverview(storage.read(),{summaryOnly:true});},
    dashboard({query}={}){return invoiceOverview(storage.read(),{query});},
    lookupCustomers({query='',id}={}){const q=plain(query,'saved sender search',120).toLocaleLowerCase('en-US'),digits=q.replace(/\D/g,'');if(id)id=uid(id);return storage.read().customers.filter(c=>c.active!==false&&c.consent?.granted===true&&(id?c.id===id:q.length>=2&&([c.name,c.company,c.email].some(v=>String(v||'').toLocaleLowerCase('en-US').includes(q))||digits.length>=4&&String(c.phone||'').replace(/\D/g,'').includes(digits)))).sort((a,b)=>a.name.localeCompare(b.name)).slice(0,8).map(c=>Object.fromEntries(['id','revision','name','company','phone','email','address'].map(k=>[k,copy(c[k])])));},
    async saveCustomer(payload,session){let actor=staff(payload);const details=contact(payload);if(payload.consentConfirmed!==true)fail('ACCOUNT_CUSTOMER_CONSENT_REQUIRED','Ask the customer’s permission before saving their details.');return storage.update(state=>{if(session){if(typeof session.counterPermissionCheckNow==='function'){const proof=session.counterPermissionCheckNow('counter');if(proof&&typeof proof.then==='function'){proof.catch?.(()=>{});fail('STAFF_SIGN_IN_REQUIRED','Sign in again before saving customer details.',401);}if(!(proof?.kind==='disabled'||proof?.authenticated===true&&['owner','staff'].includes(proof.kind)))fail('STAFF_SIGN_IN_REQUIRED','Sign in again before saving customer details.',401);if(proof.authenticated)actor=plain(String(proof.name||'Owner').slice(0,40),'staff name',40,true);}else if(session.managerUnlocked===true)actor='Owner';else fail('STAFF_SIGN_IN_REQUIRED','Sign in again before saving customer details.',401);}const own=attempt(state,'customer',payload);if(own.previous)return copy(get(state,'customers',own.previous.id));let customer;if(payload.id){customer=get(state,'customers',payload.id);if(payload.expectedRevision!==customer.revision)fail('ACCOUNT_CHANGED','This customer changed. Reopen the record before saving.',409);Object.assign(customer,details,{revision:customer.revision+1,active:true,consent:{granted:true,purpose:'local-customer-records',at:now(),staff:actor},updatedAt:now()});}else{customer={id:randomUUID(),revision:1,...details,active:true,consent:{granted:true,purpose:'local-customer-records',at:now(),staff:actor},createdAt:now(),updatedAt:now()};state.customers.push(customer);}remember(state,own,customer.id);audit(state,'customer_saved_with_consent',actor,customer.id);return copy(customer);});},
    async archiveCustomer(id,payload,{authorizeNow}={}){
      id=uid(id);const actor=staff(payload),reason=plain(payload.reason,'reason',300,true);
      return storage.update(state=>{
        authorizeNow?.();
        const own=attempt(state,'archive',{...payload,id});
        if(own.previous)return copy(get(state,'customers',id));
        const customer=get(state,'customers',id);
        if(payload.expectedRevision!==undefined&&customer.revision!==payload.expectedRevision)fail('ACCOUNT_CHANGED','This customer changed. Reopen the record before saving.',409);
        customer.active=false;
        customer.consent={...customer.consent,granted:false,at:now(),staff:actor};
        customer.revision++;customer.updatedAt=now();
        remember(state,own,id);audit(state,'customer_new_work_stopped',actor,id,reason);
        return copy(customer);
      },{authorizeNow});
    },
    async customerDetail(id){id=uid(id);await syncPayments({customerId:id});const state=storage.read(),customer=get(state,'customers',id);return {customer:copy(customer),invoices:state.invoices.filter(row=>row.customerId===id).map(invoice=>invoiceView(state,invoice)),charges:state.charges.filter(row=>row.customerId===id).map(chargeView)};},
    async saveServicePrices(payload){const actor=staff(payload),services=settingsServices(payload.services);return storage.update(state=>{const own=attempt(state,'prices',payload);if(own.previous)return copy(state.settings);if(payload.expectedRevision!==state.settings.revision)fail('ACCOUNT_CHANGED','These service prices changed. Reopen setup before saving.',409);state.settings={revision:state.settings.revision+1,services};remember(state,own,null);audit(state,'counter_service_prices_saved',actor);return copy(state.settings);});},
    async previewService(payload){return calculateService(payload,await options());},
    async createServiceCharge(payload){const actor=staff(payload),known=attempt(storage.read(),'service',payload);if(known.previous)return chargeView(get(storage.read(),'charges',known.previous.id));const current=await options(),calculated=calculateService(payload,current);if(payload.expectedOptionsFingerprint!==current.fingerprint)fail('ACCOUNT_PRICES_CHANGED','Prices or tax settings changed. Show the service price again.',409);return storage.update(state=>{const own=attempt(state,'service',payload);if(own.previous)return chargeView(get(state,'charges',own.previous.id));if(state.settings.revision!==current.pricingRevision)fail('ACCOUNT_PRICES_CHANGED','Service prices changed. Show the price again.',409);let customerId=null;if(payload.customerId){const customer=get(state,'customers',payload.customerId);if(!customer.active||!customer.consent.granted)fail('ACCOUNT_CUSTOMER_CONSENT_REQUIRED','Choose a customer who agreed to saved details.');customerId=customer.id;}const charge={id:randomUUID(),kind:'service',customerId,name:calculated.name,sourceTax:taxSnapshot(calculated.subtotalCents,calculated.taxCents,randomUUID()),revision:1,status:calculated.totalCents?'pending':'no_charge',createdAt:now(),expiresAt:now()+20*60000,pricingRevision:current.pricingRevision,service:calculated.service,saleId:null};state.charges.push(charge);remember(state,own,charge.id);audit(state,'counter_service_charge_prepared',actor,charge.id);return chargeView(charge);});},
    async createInvoice(payload,session){
      const actor=staff(payload),known=attempt(storage.read(),'invoice',payload);
      if(known.previous)return resumeInvoiceOriginal(known.previous.id,{staff:actor},session);
      const preview=await previewInvoice(payload);if(payload.expectedOptionsFingerprint!==preview.optionsFingerprint)fail('ACCOUNT_PRICES_CHANGED','The customer, prices or tax settings changed. Review the invoice again before saving.',409);
      const saved=await storage.update(state=>{
        const own=attempt(state,'invoice',payload);if(own.previous)return invoiceView(state,get(state,'invoices',own.previous.id));
        const customer=get(state,'customers',preview.customerId);if(!customer.active||!customer.consent.granted)fail('ACCOUNT_CUSTOMER_CONSENT_REQUIRED','Customer permission changed. Reopen their details.',409);
        if(state.settings.revision!==preview.pricingRevision)fail('ACCOUNT_PRICES_CHANGED','Service prices changed. Review the invoice again.',409);
        if(customer.revision!==preview.customerRevision||!sameSnapshot(contact(customer),preview.customer))fail('ACCOUNT_CHANGED','The billing details changed. Review the invoice again before saving.',409);
        const {pricingRevision,catalogRevision,customerRevision,...details}=preview;
        const invoice={id:randomUUID(),number:`INV-${preview.issuedDate.replaceAll('-','')}-${String(state.invoices.length+1).padStart(6,'0')}`,...details,business:businessSnapshot(business()),lines:preview.lines.map(line=>({id:randomUUID(),...line})),taxSnapshotId:randomUUID(),status:inventorySupported?'issuing':'issued',createdAt:now()};
        if(inventorySupported){Object.assign(invoice,{catalogRevision,preparedDate:preview.issuedDate,reserveRequestId:randomUUID(),reserveStaff:actor});invoice.invoiceFingerprint=customerInvoiceFingerprint(invoice);}
        state.invoices.push(invoice);remember(state,own,invoice.id);audit(state,inventorySupported?'invoice_issue_prepared':'invoice_issued',actor,invoice.id,invoice.number);return invoiceView(state,invoice);
      });
      return saved.status==='issuing'?resumeInvoiceOriginal(saved.id,{staff:actor},session):saved;
    },
    async resumeInvoice(id,payload={},session){return resumeInvoiceOriginal(id,payload,session,true);},
    async invoiceDetail(id){id=uid(id);selectedInvoice(storage.read(),id);await reconcileInvoiceStock(id);await syncPayments({invoiceId:id});const state=storage.read(),invoice=selectedInvoice(state,id);return {invoice:invoiceView(state,invoice),charges:state.charges.filter(row=>row.invoiceId===id).map(chargeView)};},
    async prepareInvoicePayment(id,payload){id=uid(id);const actor=staff(payload),before=storage.read(),known=attempt(before,'payment',{...payload,invoiceId:id});if(known.previous){await syncPayments({sourceId:known.previous.id});return chargeView(get(storage.read(),'charges',known.previous.id));}selectedInvoice(before,id);await syncPayments({invoiceId:id});return storage.update(state=>{const own=attempt(state,'payment',{...payload,invoiceId:id});if(own.previous)return chargeView(get(state,'charges',own.previous.id));const invoice=selectedInvoice(state,id);if(invoice.status!=='issued')fail('ACCOUNT_INVOICE_VOID','This invoice is not ready for payment. Finish saving or cancelling it first.',409);const sourceTax=allocateInvoiceInstallment(invoice,paidParts(state,id),payload.grossCents);const existing=state.charges.find(row=>row.invoiceId===id&&row.status==='pending'&&sameSnapshot(row.sourceTax,sourceTax));if(existing){remember(state,own,existing.id);return chargeView(existing);}const charge={id:randomUUID(),kind:'invoice_payment',invoiceId:id,customerId:invoice.customerId,name:`${invoice.number} payment`,sourceTax,revision:1,status:'pending',createdAt:now(),saleId:null};state.charges.push(charge);remember(state,own,charge.id);audit(state,'invoice_payment_prepared',actor,charge.id,invoice.number);return chargeView(charge);});},
    async voidInvoice(id,payload,session){
      id=uid(id);const actor=staff(payload),reason=plain(payload.reason,'void reason',300,true),before=storage.read(),known=attempt(before,'void',{...payload,invoiceId:id});if(!known.previous)selectedInvoice(before,id);await syncPayments({invoiceId:id});
      const saved=await storage.update(state=>{
        const own=attempt(state,'void',{...payload,invoiceId:id});if(own.previous)return invoiceView(state,get(state,'invoices',id));
        const invoice=selectedInvoice(state,id);if(invoice.status==='void')return invoiceView(state,invoice);
        if(!invoice.invoiceFingerprint&&state.charges.some(row=>row.invoiceId===id))fail('ACCOUNT_INVOICE_REVIEW_REQUIRED','This invoice has register payment attempts. Keep its records and ask a manager to reconcile those receipts first.',409);
        if(invoice.status==='voiding')fail('ACCOUNT_INVOICE_REVIEW_REQUIRED','Use Finish cancelling on this invoice to continue its original cancellation.',409);
        if(invoice.invoiceFingerprint){invoice.status='voiding';invoice.voidRequestId=randomUUID();invoice.voidRequestedAt=now();}
        else {invoice.status='void';invoice.voidedAt=now();}
        invoice.voidedBy=actor;invoice.voidReason=reason;remember(state,own,id);audit(state,invoice.invoiceFingerprint?'invoice_void_prepared':'invoice_voided',actor,id,reason);return invoiceView(state,invoice);
      });
      return saved.status==='voiding'?resumeInvoiceOriginal(id,{staff:actor},session):saved;
    },
    async getChargeForSale({sourceType,sourceId}){if(sourceType!==ACCOUNT_SOURCE_TYPE)fail('ACCOUNT_SOURCE_INVALID','Choose a supported customer or service charge.');let charge=get(storage.read(),'charges',sourceId);if(charge.invoiceId)await syncPayments({invoiceId:charge.invoiceId});else await syncPayments({sourceId:charge.id});const state=storage.read();charge=get(state,'charges',sourceId);if(charge.status!=='pending')fail('ACCOUNT_CHARGE_NOT_PAYABLE','This charge is already paid, refunded or free. Open its saved receipt instead.',409);if(charge.invoiceId){const invoice=get(state,'invoices',charge.invoiceId);if(invoice.status!=='issued')fail('ACCOUNT_INVOICE_VOID','This invoice is not ready for payment. Finish its saved recovery action first.');if(invoice.invoiceFingerprint){const proof=await lookupInvoiceStock?.({invoiceId:invoice.id});if(!proof||proof.status!=='reserved')fail('ACCOUNT_INVOICE_VOID','This invoice’s stock reservation is not available. Reopen the invoice before taking payment.',409);validateCustomerInvoiceStockProof(invoice,proof);}if(charge.sourceTax.totalCents>invoiceView(state,invoice).balanceCents)fail('ACCOUNT_PAYMENT_CHANGED','The invoice balance changed. Choose its current payment amount again.',409);const current=allocateInvoiceInstallment(invoice,paidParts(state,invoice.id),charge.sourceTax.totalCents);if(!sameSnapshot(current,charge.sourceTax))fail('ACCOUNT_PAYMENT_CHANGED','The invoice balance or tax split changed. Choose its current payment amount again.',409);}else if(charge.expiresAt<=now()||charge.pricingRevision!==state.settings.revision)fail('ACCOUNT_SERVICE_PRICE_EXPIRED','Service prices changed or this charge expired. Show a fresh service price before taking payment.',409);return {sourceType:ACCOUNT_SOURCE_TYPE,sourceId:charge.id,name:charge.name,amountCents:charge.sourceTax.subtotalCents,taxCategory:'services',revision:charge.revision,...(charge.invoiceId?{invoiceId:charge.invoiceId,...(get(state,'invoices',charge.invoiceId).invoiceFingerprint?{invoiceFingerprint:get(state,'invoices',charge.invoiceId).invoiceFingerprint}:{})}:{}),sourceTax:copy(charge.sourceTax)};},
    async completeService(id,payload){id=uid(id);const actor=staff(payload);await syncPayments({sourceId:id});return storage.update(state=>{const own=attempt(state,'complete',{...payload,sourceId:id});if(own.previous)return chargeView(get(state,'charges',id));const charge=get(state,'charges',id);if(charge.kind!=='service'||!['paid','no_charge'].includes(charge.status))fail('ACCOUNT_SERVICE_PAYMENT_REQUIRED','Record the service payment before completing this job.',409);if(payload.completedConfirmed!==true)fail('ACCOUNT_SERVICE_CONFIRMATION_REQUIRED','Confirm that staff actually finished this print, copy or scan job.');if(charge.status==='no_charge'&&(charge.expiresAt<=now()||charge.pricingRevision!==state.settings.revision))fail('ACCOUNT_SERVICE_PRICE_EXPIRED','Show the current free-service price before completing the job.',409);charge.completedAt=now();charge.completedBy=actor;remember(state,own,id);audit(state,'counter_service_completed_by_staff',actor,id);return chargeView(charge);});},
    async serviceDetail(id){id=uid(id);await syncPayments({sourceId:id});return chargeView(get(storage.read(),'charges',id));},
    async statement(id,{from='',to=''}={}){id=uid(id);from=date(from);to=date(to);if(from&&to&&from>to)fail('ACCOUNT_INVALID_DATE','Choose the start date before the end date.');await syncPayments({customerId:id});const state=storage.read(),customer=get(state,'customers',id),entries=[];for(const invoice of state.invoices.filter(row=>row.customerId===id&&(!row.invoiceFingerprint||row.issuedAt!==undefined))){entries.push({id:invoice.id,kind:'invoice',date:invoice.issuedDate,at:invoice.issuedAt??invoice.createdAt,reference:invoice.number,description:'Invoice issued',debitCents:invoice.totalCents,creditCents:0});if(invoice.status==='void')entries.push({id:invoice.id+'-void',kind:'void',date:dayAt(invoice.voidedAt,timeZone()),at:invoice.voidedAt,reference:invoice.number,description:'Invoice voided',debitCents:0,creditCents:invoice.totalCents});}for(const charge of state.charges.filter(row=>row.customerId===id&&row.invoiceId&&row.proof)){entries.push({id:charge.id,kind:'payment',date:dayAt(charge.proof.paidAt,timeZone()),at:charge.proof.paidAt,reference:charge.proof.receiptNumber,description:'Payment saved in register',debitCents:0,creditCents:charge.sourceTax.totalCents});for(const refund of charge.proof.refunds)entries.push({id:refund.id,kind:'refund',date:dayAt(refund.createdAt,timeZone()),at:refund.createdAt,reference:charge.proof.receiptNumber,description:'Register payment refunded',debitCents:refund.totalCents,creditCents:0});}entries.sort((a,b)=>a.at-b.at||({invoice:0,payment:1,refund:2,void:3}[a.kind]-{invoice:0,payment:1,refund:2,void:3}[b.kind])||a.id.localeCompare(b.id));let openingBalanceCents=0,balance=0;const rows=[];for(const entry of entries){if(to&&entry.date>to)continue;balance+=entry.debitCents-entry.creditCents;if(from&&entry.date<from){openingBalanceCents=balance;continue;}rows.push({...entry,balanceCents:balance});}return {customer:contact(customer),customerId:id,business:copy(business()),from,to,generatedAt:now(),openingBalanceCents,closingBalanceCents:balance,entries:rows,invoices:state.invoices.filter(row=>row.customerId===id).map(invoice=>invoiceView(state,invoice)),notice:'Payments and refunds are matched to saved register receipts. This statement does not charge a card, send a message or buy postage.'};}
  };return service;
}

// One immutable pass over each relevant family. Only source lines belonging
// to the bounded account snapshot are retained. In particular a retail refund
// on a mixed sale must never reopen an unrelated invoice.
async function accountPaymentIds(snapshot,reader,{invoicesOnly=false,bad}){
  if(!await reader.has('sales')||!await reader.has('refunds'))bad();
  checkFinancialLinks(reader);
  const charges=new Map(snapshot.charges.filter(row=>!invoicesOnly||row.invoiceId).map(row=>[row.id,row]));
  const invoiceKeys=new Map(snapshot.invoices.map(row=>[row.id,row.invoiceFingerprint]));
  const proofs=new Map(),bySale=new Map(),cardSales=new Map(),paidIds=new Set();
  const selected=line=>line.sourceType===ACCOUNT_SOURCE_TYPE&&(!invoicesOnly||charges.has(line.sourceId)||line.sourceInvoiceId);
  const filterSale=invoicesOnly?sale=>sale.lines?.some(selected):undefined;
  for await(const page of financialLinkPages(reader,'sales',filterSale)){
    for(const sale of page){
      const lines=new Map();
      for(const line of sale.lines||[]){
        if(!selected(line))continue;
        const charge=charges.get(line.sourceId);
        if(!charge||proofs.has(charge.id)||sale.status!=='paid'||charge.status==='no_charge')bad();
        const expected=charge.sourceTax;
        if(line.quantity!==1||line.unitPriceCents!==expected.subtotalCents||
           line.subtotalCents!==expected.subtotalCents||line.taxCents!==expected.taxCents||line.totalCents!==expected.totalCents||
           line.sourceRevision!==charge.revision||line.sourceInvoiceId!==(charge.invoiceId||undefined)||
           invoiceKeys.get(charge.invoiceId)!==line.sourceInvoiceFingerprint||
           !sameSnapshot(line.sourceTax,expected)||line.taxRule?.kind!=='source_snapshot'||line.taxRule.taxSnapshotId!==expected.taxSnapshotId)bad();
        proofs.set(charge.id,{
          saleId:sale.id,sourceType:ACCOUNT_SOURCE_TYPE,sourceId:charge.id,amountCents:expected.subtotalCents,
          subtotalCents:line.subtotalCents,taxCents:line.taxCents,totalCents:line.totalCents,
          taxSnapshotId:line.sourceTax.taxSnapshotId,receiptNumber:sale.receiptNumber,paidAt:sale.createdAt,refunds:[]
        });
        lines.set(line.id,charge.id);
      }
      if(!lines.size)continue;
      bySale.set(sale.id,lines);
      if(invoicesOnly&&sale.payment?.provider&&sale.cartId)cardSales.set(sale.cartId,lines);
    }
  }
  if(cardSales.size){
    for await(const page of financialLinkPages(reader,'carts',cart=>cardSales.has(cart.id)&&!!activeCardRefund(cart))){
      for(const cart of page){
        const lines=cardSales.get(cart.id);
        if(activeCardRefund(cart).record.lines.some(line=>lines.has(line.lineId)))
          fail('REGISTER_CARD_REFUND_ACTIVE','Check the original card refund before applying this invoice payment.',409);
      }
    }
  }
  if(bySale.size){
    for await(const page of financialLinkPages(reader,'refunds',refund=>bySale.has(refund.saleId))){
      for(const refund of page){
        const grouped=new Map();
        for(const line of refund.lines||[]){
          const id=bySale.get(refund.saleId).get(line.lineId);
          if(!id)continue;
          const total=grouped.get(id)||{id:refund.id,createdAt:refund.createdAt,subtotalCents:0,taxCents:0,totalCents:0};
          for(const key of ['subtotalCents','taxCents','totalCents']){
            total[key]+=line[key];
            if(!Number.isSafeInteger(total[key]))bad();
          }
          grouped.set(id,total);
        }
        for(const [id,total]of grouped){
          const proof=proofs.get(id);
          proof.refunds.push(total);
          if(Buffer.byteLength(JSON.stringify(proof))>2*1024*1024)
            fail('ACCOUNT_REGISTER_PROOF_TOO_LARGE','An original account payment proof exceeds its supported review size. Keep the original records.',413);
        }
      }
    }
  }
  for(const charge of charges.values()){
    const proof=proofs.get(charge.id);
    if(!proof){
      if(['paid','refunded'].includes(charge.status))bad();
      continue;
    }
    proof.paid=proof.refunds.length===0;
    proof.refunded=!proof.paid;
    proof.refundedSubtotalCents=proof.refunds.reduce((n,row)=>n+row.subtotalCents,0);
    proof.refundedTaxCents=proof.refunds.reduce((n,row)=>n+row.taxCents,0);
    proof.refundedTotalCents=proof.refunds.reduce((n,row)=>n+row.totalCents,0);
    try{validateCustomerPaymentProof(charge,proof.saleId,proof);}catch{bad();}
    if(charge.proof){
      if(charge.saleId!==proof.saleId||charge.proof.receiptNumber!==proof.receiptNumber||charge.proof.paidAt!==proof.paidAt)bad();
      for(const saved of charge.proof.refunds){
        const actual=proof.refunds.find(row=>row.id===saved.id);
        if(!actual||!sameSnapshot(actual,saved))bad();
      }
    }
    if(['paid','refunded'].includes(charge.status)&&charge.saleId!==proof.saleId)bad();
    if(proof.paid)paidIds.add(charge.id);
  }
  return paidIds;
}

export async function validateCustomerAccountsRegisterLinksReader({snapshot,registerReader}={}){
  validateCustomerAccountsSnapshot(snapshot);
  const reader=financialLinkReader(registerReader);
  const bad=()=>fail('ACCOUNT_REGISTER_LINK_INVALID','The customer balances do not match their protected register receipts. Keep the existing records and review this backup.',400);
  await accountPaymentIds(snapshot,reader,{bad});
  try{await validateCustomerInvoiceRegisterStockLinksReader({snapshot,registerReader:reader});}catch(error){if(error?.name==='RegisterError')throw error;bad();}checkFinancialLinks(reader,{current:true});return snapshot;
}
