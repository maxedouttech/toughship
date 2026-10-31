// Preview helpers for one original sale line. The register still checks every
// amount, catalog/tax revision and approval before saving fixed cents per item.
export class RegisterDiscountError extends Error{
 constructor(code,message){super(message);this.name='RegisterDiscountError';this.code=code;}
}
const fail=(code,message)=>{throw new RegisterDiscountError(code,message);};
const cents=(value,label,max=1000000000)=>{
 if(!Number.isSafeInteger(value)||value<0||value>max)fail('REGISTER_INVALID_AMOUNT','Enter a valid '+label+'.');
 return value;
};
const total=(value,label)=>cents(value,label);
export function parseDiscountPercent(value){
 if(typeof value!=='string'||!/^\d{1,3}(?:\.\d{1,2})?$/.test(value.trim()))return null;
 const [whole,fraction='']=value.trim().split('.'),amount=Number(whole)*100+Number(fraction.padEnd(2,'0'));
 return Number.isSafeInteger(amount)&&amount<=10000?amount:null;
}
export function isDiscountableLine(line){return !!line&&typeof line==='object'&&!line.shipping&&!line.sourceType&&line.category!=='postage'&&(!line.unavailable||line.discountInvalid===true);}
export function calculateUnitDiscount({originalUnitPriceCents,unitDiscountCents,percentBasisPoints}={}){
 const price=cents(originalUnitPriceCents,'item price',100000000),dollars=unitDiscountCents!==undefined,percent=percentBasisPoints!==undefined;
 if(dollars===percent)fail('REGISTER_DISCOUNT_INPUT','Choose dollars off or percent off for this item.');
 let amount;
 if(percent){
  if(!Number.isSafeInteger(percentBasisPoints)||percentBasisPoints<0||percentBasisPoints>10000)fail('REGISTER_DISCOUNT_PERCENT_INVALID','Enter a percentage from 0 to 100, with no more than two decimal places.');
  amount=Number((BigInt(price)*BigInt(percentBasisPoints)+5000n)/10000n);
 }else amount=cents(unitDiscountCents,'discount per item',100000000);
 if(amount>price)fail('REGISTER_DISCOUNT_TOO_LARGE','The discount cannot be more than the item’s selling price.');
 return amount;
}
export function previewLineDiscount(cart,lineId,input={}){
 const line=cart?.lines?.find(value=>value.id===lineId);
 if(!line)fail('REGISTER_LINE_NOT_FOUND','Choose an item in this sale.');
 if(!isDiscountableLine(line))fail('REGISTER_DISCOUNT_NOT_ALLOWED','Choose a separate product or service. Shipping, postage and linked charges keep their required payment.');
 if(!Number.isSafeInteger(line.quantity)||line.quantity<1||line.quantity>1000000)fail('REGISTER_INVALID_QUANTITY','Check the item quantity.');
 const rule=line.taxRule;
 if(!rule||!Number.isSafeInteger(rule.rateMillionths)||rule.rateMillionths<0||rule.rateMillionths>1000000)fail('REGISTER_TAX_SETUP_REQUIRED','Finish register tax setup before applying a discount.');
 const unitDiscountCents=calculateUnitDiscount({originalUnitPriceCents:line.originalUnitPriceCents,unitDiscountCents:input.unitDiscountCents,percentBasisPoints:input.percentBasisPoints}),unitPriceCents=line.originalUnitPriceCents-unitDiscountCents;
 const lineSubtotalCents=total(unitPriceCents*line.quantity,'discounted item total'),lineTaxCents=total(Number((BigInt(lineSubtotalCents)*BigInt(rule.rateMillionths)+500000n)/1000000n),'discounted tax'),lineTotalCents=total(lineSubtotalCents+lineTaxCents,'discounted item total');
 const subtotalCents=total(cents(cart.subtotalCents,'sale subtotal')-cents(line.subtotalCents,'item subtotal')+lineSubtotalCents,'new sale subtotal'),taxCents=total(cents(cart.taxCents,'sale tax')-cents(line.taxCents,'item tax')+lineTaxCents,'new sale tax'),totalCents=total(subtotalCents+taxCents,'new sale total');
 return {unitDiscountCents,unitPriceCents,quantity:line.quantity,lineSubtotalCents,lineTaxCents,lineTotalCents,discountTotalCents:total(unitDiscountCents*line.quantity,'item discount total'),subtotalCents,taxCents,totalCents,zeroTotalUnsupported:totalCents===0};
}
