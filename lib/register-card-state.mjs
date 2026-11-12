import {activeSquareAttempt,activeSquareRefund,publicSquarePayment,squareUuid,validateFrozenCardAttempt} from './square-register-state.mjs';

const FINAL=new Set(['paid','canceled']);
const ACTIVE=new Set(['starting','pending','in_progress','cancel_requested','review']);
const EFFECTS=['create','process','cancel'];
export const stripeReviewReason=value=>value==='card_declined'||value==='customer_canceled';
const stripeId=(prefix,value)=>typeof value==='string'&&value.length<=128&&value.startsWith(prefix+'_')&&/^[a-z]+_[A-Za-z0-9]+$/.test(value);
export const stripeIntentId=value=>stripeId('pi',value);
export const stripeReaderId=value=>stripeId('tmr',value);
export const stripeLocationId=value=>stripeId('tml',value);

export function activeStripeAttempt(cart){
 const row=cart?.stripeAttempt;
 return row&&!FINAL.has(row.status)?row:null;
}

export function activeCardAttempt(cart){
 return activeSquareAttempt(cart)||activeStripeAttempt(cart);
}
export const activeStripeRefund=cart=>cart?.stripeRefund?.status==='pending'?cart.stripeRefund:null;
export const activeCardRefund=cart=>activeSquareRefund(cart)||activeStripeRefund(cart);

export function publicStripePayment(attempt){
 if(!attempt)return null;
 const {id,requestId,status,amountCents,reviewReason}=attempt;
 return {id,requestId,status,amountCents,...(reviewReason?{reviewReason}:{})};
}

export function cardCartFields(cart){
 const {squareAttempt,squareRefund,failedSquareRefunds,squareRecoveryHistory,stripeAttempt,stripeRefund,failedStripeRefunds,...visible}=cart;
 return {...structuredClone(visible),
  ...(squareAttempt?{squarePayment:publicSquarePayment(squareAttempt)}:{}),
  ...(stripeAttempt?{stripePayment:publicStripePayment(stripeAttempt)}:{})};
}

export function cardStockReservations(state){
 const reservations=new Map();
 for(const cart of Object.values(state.carts)){
  const pending=activeCardAttempt(cart);
  if(!pending)continue;
  for(const line of pending.frozen.lines){
   if(!line.inventoryTracked)continue;
   const itemId=line.itemId||line.packingStockItemId;
   reservations.set(itemId,(reservations.get(itemId)||0)+line.quantity);
  }
 }
 return reservations;
}

export function validateStripeAttempt(cart,invalid,lineValid){
 const row=cart.stripeAttempt;
 if(row===undefined)return;
 if(!row||!squareUuid(row.id)||!squareUuid(row.requestId)||!squareUuid(row.connectionId)||
    !stripeReaderId(row.deviceId)||!stripeLocationId(row.locationId)||!Number.isSafeInteger(row.startedAt)||row.startedAt<0||
    !Number.isSafeInteger(row.amountCents)||row.amountCents<50||row.amountCents>99_999_999||
    !/^[a-f0-9]{64}$/.test(row.reservationFingerprint||'')||
    (!ACTIVE.has(row.status)&&!FINAL.has(row.status))||!row.effects||
    Object.keys(row.effects).some(key=>!EFFECTS.includes(key))||
    EFFECTS.some(key=>!Number.isSafeInteger(row.effects[key])||row.effects[key]<0||key!=='cancel'&&row.effects[key]>2)||
    (row.reviewReason!==undefined&&(row.status!=='review'||!stripeReviewReason(row.reviewReason)))||
    (row.intentId!==undefined&&(!stripeIntentId(row.intentId)||!row.effects.create))||
    (!row.intentId&&(row.effects.process||row.effects.cancel)))return invalid();
 if(FINAL.has(row.status)){
  if(row.frozen!==undefined||row.status==='paid'&&(cart.status!=='paid'||!row.intentId||!row.effects.process))invalid();
  return;
 }
 if(activeSquareAttempt(cart))return invalid();
 validateFrozenCardAttempt(cart,row,invalid,lineValid);
}
