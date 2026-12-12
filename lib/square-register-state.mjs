export const squareId=value=>typeof value==='string'&&/^[A-Za-z0-9_:-]{1,255}$/.test(value);
export const squareUuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
const FINAL=new Set(['paid','canceled']);
const ACTIVE=new Set(['starting','pending','in_progress','cancel_requested','review']);

export function activeSquareAttempt(cart){
 return cart?.squareAttempt&&!FINAL.has(cart.squareAttempt.status)?cart.squareAttempt:null;
}

export function publicSquarePayment(attempt){
 if(!attempt)return null;
 const {id,requestId,status,amountCents}=attempt;
 return {id,requestId,status,amountCents};
}

export function activeSquareRefund(cart){
 return cart?.squareRefund?.status==='pending'?cart.squareRefund:null;
}

const stripeObject=(prefix,value)=>typeof value==='string'&&value.length<=128&&value.startsWith(prefix+'_')&&/^[a-z]+_[A-Za-z0-9]+$/.test(value);
export const cardRefundFields=Object.freeze({
 square:Object.freeze({current:'squareRefund',failed:'failedSquareRefunds',saved:'squareRefundId',validId:squareId}),
 stripe:Object.freeze({current:'stripeRefund',failed:'failedStripeRefunds',saved:'stripeRefundId',validId:value=>stripeObject('re',value)})
});
export const stripeChargeId=value=>stripeObject('ch',value);

export function validateCardRefund(cart,sale,invalid,provider){
 const fields=cardRefundFields[provider],row=cart[fields.current],history=cart[fields.failed];
 if(history!==undefined){
  if(sale?.payment?.provider!==provider||!Array.isArray(history)||history.length>20||
     new Set(history.map(value=>value?.requestId)).size!==history.length||
     history.some(value=>!squareUuid(value?.requestId)||typeof value.requestFingerprint!=='string'||
       !/^[a-f0-9]{64}$/.test(value.requestFingerprint)||value.refundId!==undefined&&!fields.validId(value.refundId)))return invalid();
 }
 if(row===undefined)return;
 const r=row?.record;
 if(!r||!['pending','failed'].includes(row.status)||!sale||cart.status!=='paid'||sale.payment.provider!==provider||r.saleId!==sale.id||
    r.method!=='card'||!squareUuid(r.id)||!squareUuid(r.requestId)||!squareUuid(r.stationId)||typeof r.stationName!=='string'||r.shiftId||
    !Number.isSafeInteger(r.createdAt)||r.createdAt<0||!Number.isSafeInteger(r.totalCents)||r.totalCents<=0||r.totalCents>sale.totalCents||
    r.totalCents!==r.subtotalCents+r.taxCents||!Array.isArray(r.lines)||!r.lines.length||r.lines.length>sale.lines.length||
    !Number.isInteger(row.dispatches)||row.dispatches<0||row.dispatches>2||row.refundId!==undefined&&(!row.dispatches||!fields.validId(row.refundId))||
    row.version!=null&&(typeof row.version!=='string'||row.version.length>512)||
    row.squareReasonVersion!==undefined&&(provider!=='square'||!row.dispatches||row.squareReasonVersion!==2)||
    (provider==='stripe'?(row.version!==undefined||(!row.dispatches?row.chargeId!==undefined:!stripeChargeId(row.chargeId))):row.chargeId!==undefined)||
    row.review!==undefined&&row.review!==true)return invalid();
 const seen=new Set();
 let sub=0,tax=0;
 for(const line of r.lines){
  const original=sale.lines.find(value=>value.id===line.lineId);
  if(!original||seen.has(line.lineId)||!Number.isSafeInteger(line.quantity)||line.quantity<1||line.quantity>original.quantity||
     line.subtotalCents!==original.unitPriceCents*line.quantity||!Number.isSafeInteger(line.taxCents)||line.taxCents<0||
     line.taxCents>original.taxCents||line.totalCents!==line.subtotalCents+line.taxCents||typeof line.restocked!=='boolean')return invalid();
  seen.add(line.lineId);sub+=line.subtotalCents;tax+=line.taxCents;
 }
 if(sub!==r.subtotalCents||tax!==r.taxCents)invalid();
}

export function validateSquareAttempt(cart,invalid,lineValid){
 const history=cart.squareRecoveryHistory;
 if(history!==undefined&&(!Array.isArray(history)||history.length<1||history.length>100||
   new Set(history.map(entry=>entry?.attemptId)).size!==history.length||
   history.some(entry=>!squareUuid(entry?.attemptId)||!squareUuid(entry.stationId)||!squareId(entry.checkoutId)||!squareId(entry.paymentId)||!squareId(entry.locationId)||
    !['COMPLETED','CANCELED','FAILED'].includes(entry.providerStatus)||!Number.isSafeInteger(entry.amountCents)||entry.amountCents<=0||
    !Number.isSafeInteger(entry.checkedAt)||entry.checkedAt<0||typeof entry.stationName!=='string'||!entry.stationName.trim()||entry.stationName.length>40||
    !['owner','staff'].includes(entry.actor?.kind))))return invalid();
 const row=cart.squareAttempt;
 if(row===undefined)return;
 if(!row||!squareUuid(row.id)||!squareUuid(row.requestId)||!squareId(row.deviceId)||!squareId(row.locationId)||!squareUuid(row.connectionId)||!Number.isSafeInteger(row.dispatchCount)||row.dispatchCount<0||row.dispatchCount>2||row.checkoutId&&row.dispatchCount===0||!Number.isSafeInteger(row.startedAt)||row.startedAt<0||!Number.isSafeInteger(row.amountCents)||row.amountCents<=0||row.checkoutId!==undefined&&!squareId(row.checkoutId)||!ACTIVE.has(row.status)&&!FINAL.has(row.status))return invalid();
 if(row.reservationFingerprint!==undefined&&(typeof row.reservationFingerprint!=='string'||!/^[a-f0-9]{64}$/.test(row.reservationFingerprint)))return invalid();
 if(FINAL.has(row.status)){
  if(row.frozen!==undefined||row.status==='paid'&&(cart.status!=='paid'||!row.checkoutId||!squareId(row.paymentId)))invalid();
  return;
 }
 validateFrozenCardAttempt(cart,row,invalid,lineValid);
}

export function validateFrozenCardAttempt(cart,row,invalid,lineValid){
 const frozen=row.frozen;
 if(cart.status!=='open'||!cart.stationId||!frozen||!Array.isArray(frozen.lines)||!frozen.lines.length||frozen.lines.length!==cart.lines.length||!Array.isArray(frozen.groups)||frozen.totalCents!==row.amountCents||frozen.totalCents!==frozen.subtotalCents+frozen.taxCents||frozen.lines.some((line,index)=>line.id!==cart.lines[index].id||line.sourceType!==cart.lines[index].sourceType||line.sourceId!==cart.lines[index].sourceId||line.sourceInvoiceId!==cart.lines[index].sourceInvoiceId))return invalid();
 frozen.lines.forEach(line=>lineValid(line,true));
 if(frozen.lines.reduce((total,line)=>total+line.totalCents,0)!==row.amountCents)invalid();
}
