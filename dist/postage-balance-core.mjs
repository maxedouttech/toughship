// Arithmetic only. No rate table, account price, payment or postage purchase.
export const POSTAGE_REVIEW_SOURCES=Object.freeze([{id:'usps-retail-website',label:'USPS retail website'},{id:'postal-clerk',label:'USPS postal clerk'},{id:'dated-official-chart',label:'Current official USPS chart'}]);
export const MAX_POSTAGE_ROWS=25;
export class PostageBalanceError extends Error{constructor(code,message){super(message);this.name='PostageBalanceError';this.code=code;}}
const fail=(code,message)=>{throw new PostageBalanceError(code,message);};
export function parsePostageCents(value){if(typeof value!=='string'||!/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(value.trim()))fail('POSTAGE_AMOUNT_INVALID','Enter a dollar amount such as 0.75, using no more than two decimal places.');const [whole,fraction='']=value.trim().split('.'),cents=BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));if(cents>100000000n)fail('POSTAGE_AMOUNT_INVALID','Check the amount. Use no more than $1,000,000.00.');return Number(cents);}
export function formatPostageMoney(value){if(!Number.isSafeInteger(value)||value<0)fail('POSTAGE_AMOUNT_INVALID','This amount must be in whole nonnegative cents.');const n=BigInt(value);return '$'+n/100n+'.'+String(n%100n).padStart(2,'0');}
export function postageLocalToday(date=new Date()){return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');}
function todayDate(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value+'T00:00:00Z'))||new Date(value+'T00:00:00Z').toISOString().slice(0,10)!==value)fail('POSTAGE_REVIEW_DATE_INVALID','Use today’s date for the manual price review.');return value;}
const source=value=>POSTAGE_REVIEW_SOURCES.some(row=>row.id===value);
const keys=(value,allowed)=>{if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!allowed.includes(key)))fail('POSTAGE_FIELDS_INVALID','Use only the entered retail postage and attached stamp values.');};
// The editor can show a line subtotal even before the piece price is confirmed.
// Use the same validation as the final balance, without inventing a retail price.
function stampLine(row,index,today){
  keys(row,['kind','value','count','reviewedDate','valueSource','valueConfirmed']);
  if(!['denomination','forever','nvi'].includes(row.kind))
    fail('POSTAGE_STAMP_INVALID','Choose the type for each attached stamp.');
  const valueCents=parsePostageCents(row.value);
  if(!valueCents) fail('POSTAGE_STAMP_INVALID','Enter a positive current value for stamp type '+(index+1)+'.');
  const count=typeof row.count==='string' && /^\d{1,5}$/.test(row.count.trim()) ? Number(row.count) : 0;
  if(count<1||count>10000)
    fail('POSTAGE_COUNT_INVALID','Enter a whole attached-stamp count from 1 to 10,000, or remove that stamp type.');
  if(row.kind!=='denomination'&&(
    (!source(row.valueSource)&&row.valueSource!=='same-reviewed-source')||
    row.valueConfirmed!==true||todayDate(row.reviewedDate)!==today
  )) fail('POSTAGE_CURRENT_VALUE_REVIEW_REQUIRED','For Forever or unpriced stamps, enter the current value checked today and confirm its source. No value is assumed.');
  // The validated limits keep each product and all 25 lines below MAX_SAFE_INTEGER.
  const totalCents=valueCents*count;
  checkTotal(totalCents);
  return {kind:row.kind,valueCents,count,totalCents};
}

function checkTotal(cents){
  if(cents>1000000000) fail('POSTAGE_TOTAL_TOO_LARGE','Check the stamp values and counts. The entered total exceeds this calculator’s limit.');
}

export function calculateStampLine(row,{today=postageLocalToday(),index=0}={}){
  return stampLine(row,index,todayDate(today));
}

export function calculatePostageBalance(input,{today=postageLocalToday()}={}){
  today=todayDate(today);
  keys(input,['requiredPostage','requiredSource','requiredReviewedDate','requiredSourceConfirmed','stamps']);
  if(!source(input.requiredSource)||input.requiredSourceConfirmed!==true)
    fail('POSTAGE_RETAIL_REVIEW_REQUIRED','Confirm the current USPS retail postage for this piece. Use the retail amount before subtracting attached stamps.');
  if(todayDate(input.requiredReviewedDate)!==today)
    fail('POSTAGE_RETAIL_REVIEW_REQUIRED','Check today’s USPS retail postage again and record today’s review date.');
  const requiredCents=parsePostageCents(input.requiredPostage);
  if(requiredCents===0) fail('POSTAGE_AMOUNT_INVALID','Enter the full USPS retail postage for this piece.');
  if(!Array.isArray(input.stamps)||input.stamps.length>MAX_POSTAGE_ROWS)
    fail('POSTAGE_ROWS_INVALID','Use up to 25 different stamp values.');
  let attachedCents=0;
  const lines=input.stamps.map((row,index)=>{
    const line=stampLine(row,index,today);
    attachedCents+=line.totalCents;
    checkTotal(attachedCents);
    return line;
  });
  const remainingCents=Math.max(0,requiredCents-attachedCents);
  const overageCents=Math.max(0,attachedCents-requiredCents);
  return {requiredCents,attachedCents,remainingCents,overageCents,status:remainingCents?'short':overageCents?'over':'exact',lines};
}
