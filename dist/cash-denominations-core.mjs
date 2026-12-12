// Local entry aid only. It never saves a count or changes drawer money.
export const CASH_COUNT_MAX_CENTS=100000000;
export const USD_CASH_DENOMINATIONS=Object.freeze([
  ['bill-1','bill',100],['bill-2','bill',200],['bill-5','bill',500],
  ['bill-10','bill',1000],['bill-20','bill',2000],['bill-50','bill',5000],['bill-100','bill',10000],
  ['coin-1','coin',1],['coin-5','coin',5],['coin-10','coin',10],
  ['coin-25','coin',25],['coin-50','coin',50],['coin-100','coin',100]
].map(([id,kind,cents])=>Object.freeze({id,kind,cents})));

export class CashDenominationError extends Error{
  constructor(message,index=null){super(message);this.name='CashDenominationError';this.code='CASH_DENOMINATION_INVALID';this.index=index;}
}

export function cashDenominationBreakdown(values){
  if(!Array.isArray(values)||values.length!==USD_CASH_DENOMINATIONS.length)throw new CashDenominationError('Use the bills and coins listed in this calculator.');
  let total=0,billCents=0;
  for(let index=0;index<values.length;index++){
    const property=Object.getOwnPropertyDescriptor(values,String(index));
    if(!property||!Object.hasOwn(property,'value')||typeof property.value!=='string')throw new CashDenominationError('Enter a whole number of bills or coins.',index);
    const text=property.value.trim();
    if(text&&!/^\d{1,9}$/.test(text))throw new CashDenominationError('Use whole numbers, such as 0, 1 or 12.',index);
    const quantity=text?Number(text):0,line=quantity*USD_CASH_DENOMINATIONS[index].cents;
    if(!Number.isSafeInteger(line)||line>CASH_COUNT_MAX_CENTS||!Number.isSafeInteger(total+line)||total+line>CASH_COUNT_MAX_CENTS)throw new CashDenominationError('This total is above the cash-count limit. Check the quantities.',index);
    total+=line;
    if(USD_CASH_DENOMINATIONS[index].kind==='bill')billCents+=line;
  }
  return {billCents,coinCents:total-billCents,totalCents:total};
}

export function cashDenominationTotal(values){
  return cashDenominationBreakdown(values).totalCents;
}

export function cashCountInputText(cents){
  if(!Number.isSafeInteger(cents)||cents<0||cents>CASH_COUNT_MAX_CENTS)throw new CashDenominationError('Use a valid cash-count total.');
  return String(Math.floor(cents/100))+'.'+String(cents%100).padStart(2,'0');
}
