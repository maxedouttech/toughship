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

export function squareCartFields(cart){
 const {squareAttempt,squareRefund,failedSquareRefunds,...visible}=cart;
 return {...structuredClone(visible),...(squareAttempt?{squarePayment:publicSquarePayment(squareAttempt)}:{})};
}

export function activeSquareRefund(cart){
 return cart?.squareRefund?.status==='pending'?cart.squareRefund:null;
}

export function validateSquareRefund(cart,sale,invalid){
 const row=cart.squareRefund;
 if(cart.failedSquareRefunds!==undefined){
  const history=cart.failedSquareRefunds;
  if(sale?.payment?.provider!=='square'||!Array.isArray(history)||history.length>20||
     new Set(history.map(value=>value?.requestId)).size!==history.length||
     history.some(value=>!squareUuid(value?.requestId)||typeof value.requestFingerprint!=='string'||
       !/^[a-f0-9]{64}$/.test(value.requestFingerprint)||value.refundId!==undefined&&!squareId(value.refundId)))return invalid();
 }
 if(row===undefined)return;
 const r=row.record;
 if(!['pending','failed'].includes(row.status)||!sale||cart.status!=='paid'||sale.payment.provider!=='square'||!r||r.saleId!==sale.id||
    r.method!=='card'||!squareUuid(r.id)||!squareUuid(r.requestId)||!squareUuid(r.stationId)||typeof r.stationName!=='string'||r.shiftId||
    !Number.isSafeInteger(r.createdAt)||r.createdAt<0||!Number.isSafeInteger(r.totalCents)||r.totalCents<=0||r.totalCents>sale.totalCents||
    r.totalCents!==r.subtotalCents+r.taxCents||!Array.isArray(r.lines)||!r.lines.length||r.lines.length>sale.lines.length||
    !Number.isInteger(row.dispatches)||row.dispatches<0||row.dispatches>2||row.refundId!==undefined&&(!row.dispatches||!squareId(row.refundId))||
    row.version!=null&&(typeof row.version!=='string'||row.version.length>512)||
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

export function squareStockReservations(state){
 const reservations=new Map();
 for(const cart of Object.values(state.carts)){
  const pending=activeSquareAttempt(cart);
  if(!pending)continue;
  for(const line of pending.frozen.lines){
   if(!line.inventoryTracked)continue;
   const itemId=line.itemId||line.packingStockItemId;
   reservations.set(itemId,(reservations.get(itemId)||0)+line.quantity);
  }
 }
 return reservations;
}

export function validateSquareAttempt(cart,invalid,lineValid){
 const row=cart.squareAttempt;
 if(row===undefined)return;
 if(!row||!squareUuid(row.id)||!squareUuid(row.requestId)||!squareId(row.deviceId)||!squareId(row.locationId)||!squareUuid(row.connectionId)||!Number.isSafeInteger(row.dispatchCount)||row.dispatchCount<0||row.dispatchCount>2||row.checkoutId&&row.dispatchCount===0||!Number.isSafeInteger(row.startedAt)||row.startedAt<0||!Number.isSafeInteger(row.amountCents)||row.amountCents<=0||row.checkoutId!==undefined&&!squareId(row.checkoutId)||!ACTIVE.has(row.status)&&!FINAL.has(row.status))return invalid();
 if(row.reservationFingerprint!==undefined&&(typeof row.reservationFingerprint!=='string'||!/^[a-f0-9]{64}$/.test(row.reservationFingerprint)))return invalid();
 if(FINAL.has(row.status)){
  if(row.frozen!==undefined||row.status==='paid'&&(cart.status!=='paid'||!row.checkoutId||!squareId(row.paymentId)))invalid();
  return;
 }
 const frozen=row.frozen;
 if(cart.status!=='open'||!cart.stationId||!frozen||!Array.isArray(frozen.lines)||!frozen.lines.length||frozen.lines.length!==cart.lines.length||!Array.isArray(frozen.groups)||frozen.totalCents!==row.amountCents||frozen.totalCents!==frozen.subtotalCents+frozen.taxCents||frozen.lines.some((line,index)=>line.id!==cart.lines[index].id||line.sourceType!==cart.lines[index].sourceType||line.sourceId!==cart.lines[index].sourceId||line.sourceInvoiceId!==cart.lines[index].sourceInvoiceId))return invalid();
 frozen.lines.forEach(line=>lineValid(line,true));
 if(frozen.lines.reduce((total,line)=>total+line.totalCents,0)!==row.amountCents)invalid();
}
