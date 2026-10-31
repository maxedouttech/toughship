/** Retail packing prices. Money remains integer cents; no carrier markup is applied. */
export const MAX_PACKING_LINES=100;
export class PackingError extends Error{
  constructor(code,message,status=400){super(message);this.name='PackingError';this.code=code;this.status=status;}
}
const fail=(code,message,status)=>{throw new PackingError(code,message,status);};
export function calculatePackingTotals(inputLines=[],catalog={revision:0,items:[]}){
  if(!Array.isArray(inputLines)||inputLines.length>MAX_PACKING_LINES)fail('INVALID_PACKING_LINES','Choose up to 100 packing items.');
  if(!catalog||!Array.isArray(catalog.items))fail('INVALID_PACKING_CATALOG','Packing prices are unavailable. Ask a manager to review packing setup.',409);
  const seen=new Set();let packingTotalCents=0;
  const lines=inputLines.map(input=>{
    if(!input||typeof input!=='object'||Array.isArray(input)||typeof input.itemId!=='string'||!Number.isInteger(input.quantity)||input.quantity<1||input.quantity>1000)fail('INVALID_PACKING_LINES','Each packing item needs a quantity from 1 to 1,000.');
    if(seen.has(input.itemId))fail('INVALID_PACKING_LINES','Use one quantity for each packing item.');seen.add(input.itemId);
    const item=catalog.items.find(item=>item.id===input.itemId);
    if(!item||item.enabled!==true)fail('PACKING_ITEM_UNAVAILABLE','A selected packing item is unavailable. Review the packing choices.',409);
    if(!Number.isSafeInteger(item.unitPriceCents)||item.unitPriceCents<0)fail('PACKING_PRICE_UNSET',`A manager must set the price for ${item.name} before it can be charged.`,409);
    const lineTotalCents=item.unitPriceCents*input.quantity;packingTotalCents+=lineTotalCents;
    if(!Number.isSafeInteger(lineTotalCents)||!Number.isSafeInteger(packingTotalCents))fail('PACKING_TOTAL_TOO_LARGE','The packing total is too large. Review quantities.');
    return {itemId:item.id,name:item.name,quantity:input.quantity,unitPriceCents:item.unitPriceCents,lineTotalCents,...(item.inventoryItemId?{inventoryItemId:item.inventoryItemId}:{})};
  });
  return {catalogRevision:catalog.revision??0,packingTotalCents,lines};
}
