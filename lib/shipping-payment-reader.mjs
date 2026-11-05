import {RegisterError,MAX_REGISTER_EVENT_BYTES,paidShipmentEvidenceFromSnapshot} from './register.mjs';
import {paymentAccessOptions} from './payment-access-context.mjs';

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const fail=(code,message,status=503)=>{throw new RegisterError(code,message,status);};
const incomplete=()=>fail('REGISTER_SHIPPING_PAYMENT_INCOMPLETE','The original shipping payment could not be fully checked. Review its saved receipt before collecting payment again.');
export function assertShippingPaymentRead(check){
 if(typeof check!=='function')incomplete();
 const result=check();if(result?.then){Promise.resolve(result).catch(()=>{});fail('REGISTER_READER_ACCESS_CHANGED','The original payment check must finish synchronously.',401);}if(result===false)fail('REGISTER_READER_ACCESS_CHANGED','The original payment access ended.',401);return true;
}
const originalId=id=>{if(typeof id!=='string'||!UUID.test(id))incomplete();return id;};
const rowBytes=row=>Buffer.byteLength(JSON.stringify(row));
function pageRows(page){if(!Array.isArray(page)||page.length>500)incomplete();return page;}

/** Only the status GET uses this adapter. Its source must already represent a
 * complete validated original graph. It never falls back to register.read(). */
export async function readShippingPaymentStatus(register,job,options={}){
 const access=paymentAccessOptions(options),checkAccess=()=>assertShippingPaymentRead(access.authorizeNow);
 let reader;
 const check=()=>{checkAccess();if(reader){assertShippingPaymentRead(()=>reader.checkAccess());assertShippingPaymentRead(()=>reader.checkCurrent());}return true;};
 try{
  checkAccess();
  if(!options.reader&&typeof register?.financialSnapshot!=='function')fail('REGISTER_COLD_READER_REQUIRED','This payment lookup needs its supported original financial reader. Review saved receipts; do not collect payment again.');
  reader=options.reader||await register.financialSnapshot(access);checkAccess();
  if(reader?.protocol!==1||!['get','scan','has','checkAccess','checkCurrent'].every(key=>typeof reader[key]==='function'))incomplete();
  check();
  for(const name of ['sales','refunds','fulfillments']){const present=await reader.has(name);check();if(present!==true)incomplete();}
  // get()/where normalize IDs. Only original uppercase IDs need the bounded
  // exact scan; a differently spelled peer must never substitute for a row.
  const exact=async(map,id)=>{
   originalId(id);if(id===id.toLowerCase()){const row=await reader.get(map,id);check();if(row!==null&&row!==undefined&&row.id!==id)incomplete();return row??null;}
   let found=null;for await(const page of reader.scan(map,{predicate:row=>row.id===id})){
    check();for(const row of pageRows(page)){if(row?.id!==id||found)incomplete();if(rowBytes(row)>MAX_REGISTER_EVENT_BYTES)fail('REGISTER_SOURCE_PROOF_TOO_LARGE','This original payment exceeds its supported review size.',413);found=row;}
   }check();return found;
  };
  const jobId=originalId(job?.id),fulfillment=await exact('fulfillments',jobId);check();
  let payment;
  if(!fulfillment)payment={paid:false};
  else{
   const saleId=originalId(fulfillment.saleId),sale=await exact('sales',saleId);check();if(!sale||!Array.isArray(sale.lines))incomplete();
   const ids=new Set(sale.lines.filter(line=>line.shipping?.shipmentId===jobId).map(line=>line.id)),refunds={};
   let used=rowBytes(sale)+rowBytes(fulfillment);if(used>MAX_REGISTER_EVENT_BYTES)fail('REGISTER_SOURCE_PROOF_TOO_LARGE','This original payment exceeds its supported review size.',413);
   for await(const page of reader.scan('refunds',{...(saleId===saleId.toLowerCase()?{where:{saleId}}:{}),predicate:row=>row.saleId===saleId&&row.lines.some(line=>ids.has(line.lineId))})){
    check();for(const row of pageRows(page)){
     if(!row||!UUID.test(row.id||'')||row.saleId!==saleId||!Array.isArray(row.lines)||!row.lines.some(line=>ids.has(line.lineId))||Object.hasOwn(refunds,row.id))incomplete();
     used+=rowBytes(row);if(used>MAX_REGISTER_EVENT_BYTES)fail('REGISTER_SOURCE_PROOF_TOO_LARGE','This original payment group exceeds its supported review size. Keep its original receipt for owner review.',413);refunds[row.id]=row;
    }
   }check();
   const state={sales:{[sale.id]:sale},fulfillments:{[jobId]:fulfillment},refunds};
   try{
    const original=paidShipmentEvidenceFromSnapshot(state,job,saleId).sale;
    payment={paid:true,saleId:original.id,receiptNumber:original.receiptNumber,shippingSubtotalCents:job.customerTotalCents,paymentSource:'shipsimple_register',fulfillmentStatus:fulfillment.status};
   }catch{
    // Compatibility is limited to this synchronous pure evaluator, after the
    // required exact originals and complete relevant refund stream were read.
    // This preserves uppercase/unsupported legacy shapes. Reader, native,
    // authorization, missing-original and budget failures stay outside it.
    payment={paid:false,saleId:fulfillment.saleId,fulfillmentStatus:fulfillment.status};
   }
  }
  check();return Object.freeze({payment,assertCurrent:check});
 }catch(error){checkAccess();if(reader&&typeof reader.checkAccess==='function')assertShippingPaymentRead(()=>reader.checkAccess());if(reader&&typeof reader.checkCurrent==='function')assertShippingPaymentRead(()=>reader.checkCurrent());throw error;}
}
