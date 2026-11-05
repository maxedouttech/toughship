import {createHash} from 'node:crypto';
import {resolveAccountHistorySource} from './account-history-capture.mjs';
import {originalReferenceCandidates} from './original-reference-selection.mjs';
import {CustomerAccountsError} from './customer-accounts.mjs';

export const ACCOUNT_HISTORY_LIMITS=Object.freeze({days:366,pageRows:100,pageBytes:1024*1024,selected:10000,inputBytes:128*1024*1024});
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const fail=(code,message,status=409)=>{throw new CustomerAccountsError(code,message,status);};
const unavailable=()=>fail('ACCOUNT_HISTORY_READER_REQUIRED','This history needs its complete original account and receipt readers. Nothing was substituted.',503);
const changed=()=>fail('ACCOUNT_HISTORY_CHANGED','Saved records changed. Show the latest history before opening an original record.');
const large=()=>fail('ACCOUNT_HISTORY_LIMIT','This history exceeds the supported view. Choose a shorter date range or ask the owner to review supported history capacity.',413);
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const bytes=value=>Buffer.byteLength(JSON.stringify(value));
const checkSync=fn=>{const result=fn();if(result===false||result?.then){result?.catch?.(()=>{});changed();}};
const id=value=>{if(typeof value!=='string'||!UUID.test(value))fail('ACCOUNT_HISTORY_ID','Choose a saved original record.',400);return value;};
const money=value=>{if(!Number.isSafeInteger(value)||value<0)fail('ACCOUNT_HISTORY_LINK_REVIEW','An original payment amount needs review.');return value;};
const add=(a,b)=>money(a+b);
function day(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value+'T00:00:00Z'))||new Date(value+'T00:00:00Z').toISOString().slice(0,10)!==value)fail('ACCOUNT_HISTORY_RANGE','Choose valid start and end dates.',400);return value;}
function localDay(at,timeZone){try{const parts=new Intl.DateTimeFormat('en-US',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(at);return ['year','month','day'].map(key=>parts.find(p=>p.type===key).value).join('-');}catch{fail('ACCOUNT_HISTORY_TIME_ZONE','The original store time zone needs review.',503);}}
export function accountHistoryRange(input={},timeZone,now=Date.now()){
 const to=day(input.to||localDay(now,timeZone)),from=day(input.from||new Date(Date.parse(to+'T00:00:00Z')-89*86400000).toISOString().slice(0,10));
 if(from>to||(Date.parse(to)-Date.parse(from))/86400000+1>ACCOUNT_HISTORY_LIMITS.days)fail('ACCOUNT_HISTORY_RANGE','Choose a date range of 366 days or fewer.',400);
 const offset=input.offset===undefined?0:Number(input.offset);if(!/^(?:0|[1-9]\d*)$/.test(String(input.offset??0))||!Number.isSafeInteger(offset)||offset>ACCOUNT_HISTORY_LIMITS.selected)fail('ACCOUNT_HISTORY_PAGE','Choose a valid history page.',400);
 if((input.originalKind===undefined)!==(input.originalId===undefined)||input.originalKind!==undefined&&!['invoice','service','receipt'].includes(input.originalKind))fail('ACCOUNT_HISTORY_ORIGINAL','Choose an original invoice, service or receipt.',400);
 if(input.originalId!==undefined)id(input.originalId);
 return {from,to,timeZone,offset,...(input.source?{source:input.source}:{}),...(input.originalKind?{originalKind:input.originalKind,originalId:input.originalId}:{})};
}
const original=(rows,value,label)=>{const candidates=originalReferenceCandidates(rows,id(value).toLowerCase());if(candidates.length>1)fail('ACCOUNT_HISTORY_REFERENCE_AMBIGUOUS',`Two original ${label} share this reference. Nothing was selected. Ask the owner to review the originals.`);if(!candidates.length)fail('ACCOUNT_HISTORY_NOT_FOUND','That linked original record was not found.',404);return candidates[0];};
const publicLine=line=>Object.fromEntries(['id','name','quantity','unitPriceCents','subtotalCents','taxCents','totalCents'].map(key=>[key,line[key]]));
const amountView=row=>({subtotalCents:row.subtotalCents,taxCents:row.taxCents,totalCents:row.totalCents});

/** This is a purpose-specific read DTO, never a canonical Register snapshot. */
export async function readAccountCustomerHistory({accountSource,registerReader:reader,customerId,range,authorizeNow,limits={}}={}){
 if(!accountSource||typeof authorizeNow!=='function'||reader?.protocol!==1||!['scan','has','checkAccess','checkCurrent'].every(k=>typeof reader[k]==='function'))unavailable();
 const bound={...ACCOUNT_HISTORY_LIMITS};for(const[key,value]of Object.entries(limits)){if(!(key in bound)||!Number.isSafeInteger(value)||value<1||value>bound[key])throw TypeError('History test bounds may only reduce existing request limits.');bound[key]=value;}
 if((Date.parse(range.to)-Date.parse(range.from))/86400000+1>bound.days)large();
 const check=()=>{checkSync(authorizeNow);accountSource.assertCurrent();reader.checkAccess();return true;},current=()=>{check();reader.checkCurrent();return check();};check();
 const snapshot=resolveAccountHistorySource(accountSource),customer=original(snapshot.customers,customerId,'customers'),invoices=snapshot.invoices.filter(row=>row.customerId===customer.id),invoiceMap=new Map(invoices.map(row=>[row.id,row]));
 const charges=snapshot.charges.filter(row=>row.customerId===customer.id&&(row.kind==='service'||invoiceMap.has(row.invoiceId))),chargeMap=new Map(charges.map(row=>[row.id,row]));
 let inputBytes=0,selected=0;const rows=[],payments=new Map(),saleFolds=new Map(),refundTotals=new Map();
 const inRange=at=>{const d=localDay(at,range.timeZone);return d>=range.from&&d<=range.to;};
 const retain=()=>{if(++selected>bound.selected)large();};
 const append=row=>{if(inRange(row.at)){retain();rows.push(row);}};
 async function* scan(map){check();if(!await reader.has(map))unavailable();check();for await(const page of reader.scan(map,{pageSize:100})){check();for(const row of page){inputBytes+=bytes(row)+1;if(inputBytes>bound.inputBytes)large();yield row;}check();}check();}
 for(const invoice of invoices){check();append({id:'invoice:'+invoice.id,kind:'invoice',at:invoice.issuedAt??invoice.createdAt,reference:invoice.number,amountCents:invoice.totalCents,status:invoice.status,original:{kind:'invoice',id:invoice.id}});if(invoice.voidedAt!==undefined)append({id:'void:'+invoice.id,kind:'invoice_void',at:invoice.voidedAt,reference:invoice.number,amountCents:invoice.totalCents,status:'void',original:{kind:'invoice',id:invoice.id}});}
 for(const charge of charges){check();append({id:'charge:'+charge.id,kind:charge.kind==='service'?'service':'charge',at:charge.createdAt,reference:charge.name,amountCents:charge.sourceTax.totalCents,status:charge.status,original:{kind:charge.invoiceId?'invoice':'service',id:charge.invoiceId||charge.id}});}
 let receipt=null;
 for await(const sale of scan('sales')){
  const matches=[];for(const line of sale.lines){const charge=chargeMap.get(line.sourceId);if(line.sourceType!=='customer-accounts'||!charge)continue;
   // Match the existing cross-family validator's exact selected-source line
   // invariant, including absent metadata. Saved confirmation/refund proofs may
   // legitimately lag; refunds below still come from the original Reader.
   const expected=charge.sourceTax,invoiceFingerprint=charge.invoiceId&&invoiceMap.get(charge.invoiceId)?.invoiceFingerprint||undefined;
   if(sale.status!=='paid'||charge.status==='no_charge'||charge.saleId&&charge.saleId!==sale.id||line.quantity!==1||line.unitPriceCents!==expected.subtotalCents||line.subtotalCents!==expected.subtotalCents||line.taxCents!==expected.taxCents||line.totalCents!==expected.totalCents||line.sourceRevision!==charge.revision||line.sourceInvoiceId!==(charge.invoiceId||undefined)||line.sourceInvoiceFingerprint!==invoiceFingerprint||JSON.stringify(line.sourceTax)!==JSON.stringify(expected)||line.taxRule?.kind!=='source_snapshot'||line.taxRule.taxSnapshotId!==expected.taxSnapshotId)fail('ACCOUNT_HISTORY_LINK_REVIEW','An original charge and its receipt need review. No payment was repeated.');
   if(payments.has(charge.id))fail('ACCOUNT_HISTORY_LINK_REVIEW','More than one original receipt uses this account charge. Ask the owner to review its original receipts.');
   retain();const proof={saleId:sale.id,lineId:line.id,chargeId:charge.id,invoiceId:charge.invoiceId||null,quantity:line.quantity,...amountView(line)};payments.set(charge.id,proof);matches.push(proof);saleFolds.set(sale.id.toLowerCase(),{count:0,id:sale.id});refundTotals.set(sale.id+':'+line.id,{quantity:0,subtotalCents:0,taxCents:0,totalCents:0});
   append({id:'payment:'+sale.id+':'+line.id,kind:'payment',at:sale.createdAt,reference:sale.receiptNumber,amountCents:line.totalCents,status:charge.saleId===sale.id?'recorded':'confirmation_pending',saleId:sale.id,lineId:line.id,sourceId:charge.id,original:{kind:'receipt',id:sale.id}});
  }
  if(matches.length&&range.originalKind==='receipt'&&sale.id.toLowerCase()===range.originalId.toLowerCase())receipt={id:sale.id,receiptNumber:sale.receiptNumber,createdAt:sale.createdAt,currency:sale.currency,...amountView(sale),stationName:sale.stationName||'Before register setup',lines:sale.lines.map(publicLine),linkedCharges:matches.map(row=>({...row})),refunds:[]};
 }
 // Count only selected folded identities, but inspect every original. A second
 // bounded pass avoids retaining a global ID index or normalizing original FKs.
 for await(const sale of scan('sales')){const selected=saleFolds.get(sale.id.toLowerCase());if(selected)selected.count++;}
 if([...saleFolds.values()].some(row=>row.count!==1))fail('ACCOUNT_HISTORY_REFERENCE_AMBIGUOUS','Two original receipts share a selected reference. Ask the owner to review the originals.');
 for(const charge of charges)if(charge.saleId&&!payments.has(charge.id))fail('ACCOUNT_HISTORY_LINK_REVIEW','A saved account payment lost its exact original receipt. Ask the owner to review its source; no payment was repeated.');
 const bySaleLine=new Map([...payments.values()].map(row=>[row.saleId+':'+row.lineId,row]));
 for await(const refund of scan('refunds')){
  let own=0;const originalLines=[];for(const line of refund.lines){const key=refund.saleId+':'+line.lineId,paid=bySaleLine.get(key);if(!paid)continue;const total=refundTotals.get(key);for(const field of ['quantity','subtotalCents','taxCents','totalCents']){total[field]=add(total[field],line[field]);if(total[field]>paid[field])fail('ACCOUNT_HISTORY_LINK_REVIEW','Original refunds exceed their linked charge. Ask the owner to review its receipt.');}own=add(own,line.totalCents);originalLines.push({lineId:line.lineId,...amountView(line)});}
  if(originalLines.length){append({id:'refund:'+refund.id,kind:'refund',at:refund.createdAt,reference:refund.id,amountCents:own,status:'recorded',saleId:refund.saleId,refundId:refund.id,original:{kind:'receipt',id:refund.saleId}});if(receipt?.id===refund.saleId){retain();receipt.refunds.push({id:refund.id,createdAt:refund.createdAt,linkedAmountCents:own,lines:originalLines});}}
 }
 const compare=(a,b)=>a<b?-1:a>b?1:0;rows.sort((a,b)=>b.at-a.at||compare(a.kind,b.kind)||compare(a.id,b.id));
 const source=hash({account:accountSource.digest,financial:reader.token,customerId:customer.id,from:range.from,to:range.to,timeZone:range.timeZone});if(range.source&&range.source!==source)changed();
 let detail=null;if(range.originalKind==='invoice'){const value=original(snapshot.invoices,range.originalId,'invoices');if(value.customerId!==customer.id)fail('ACCOUNT_HISTORY_ORIGINAL_FORBIDDEN','This original invoice is not linked to the selected customer.',403);detail={kind:'invoice',id:value.id,number:value.number,status:value.status,createdAt:value.createdAt,issuedDate:value.issuedDate,dueDate:value.dueDate,customerName:value.customer.name,businessName:value.business.name,...amountView(value),lines:value.lines.map(publicLine)};}
 else if(range.originalKind==='service'){const value=original(snapshot.charges,range.originalId,'service records');if(value.kind!=='service'||value.customerId!==customer.id)fail('ACCOUNT_HISTORY_ORIGINAL_FORBIDDEN','This service record is not linked to the selected customer.',403);detail={kind:'service',id:value.id,name:value.name,status:value.status,createdAt:value.createdAt,...amountView(value.sourceTax)};}
 else if(range.originalKind==='receipt'){if(!receipt)fail('ACCOUNT_HISTORY_ORIGINAL_FORBIDDEN','This receipt has no explicit charge linked to the selected customer.',403);detail={kind:'receipt',...receipt};}
 const visible=rows.slice(range.offset,range.offset+bound.pageRows),next=range.offset+visible.length;
 const result={customer:{id:customer.id,name:customer.name,company:customer.company,active:customer.active},range:{from:range.from,to:range.to,timeZone:range.timeZone},source,coverage:{kind:'explicit_account_links',completeForRange:true,description:'Account invoices and linked payments only. Other sales, recipients and mailbox records are kept separately.'},rows:visible,page:{offset:range.offset,total:rows.length,hasMore:next<rows.length,nextOffset:next<rows.length?next:null},detail};
 if(bytes(result)>bound.pageBytes)large();current();return result;
}
