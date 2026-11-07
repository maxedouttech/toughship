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
 const {squareAttempt,...visible}=cart;
 return {...structuredClone(visible),...(squareAttempt?{squarePayment:publicSquarePayment(squareAttempt)}:{})};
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
 if(FINAL.has(row.status)){
  if(row.frozen!==undefined||row.status==='paid'&&(cart.status!=='paid'||!row.checkoutId||!squareId(row.paymentId)))invalid();
  return;
 }
 const frozen=row.frozen;
 if(cart.status!=='open'||!cart.stationId||!frozen||!Array.isArray(frozen.lines)||!frozen.lines.length||frozen.lines.length!==cart.lines.length||!Array.isArray(frozen.groups)||frozen.totalCents!==row.amountCents||frozen.totalCents!==frozen.subtotalCents+frozen.taxCents||frozen.lines.some((line,index)=>line.id!==cart.lines[index].id||line.sourceType))return invalid();
 frozen.lines.forEach(line=>lineValid(line,true));
 if(frozen.lines.reduce((total,line)=>total+line.totalCents,0)!==row.amountCents)invalid();
}
