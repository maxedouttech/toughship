import {calculatePackingTotals} from './packing-core.mjs';
/** Manual extras and one slot per physical box aggregate to the unchanged canonical wire format. */
export function createPackingState({onChange=()=>{}}={}){
 let catalog={revision:0,items:[]},manual=[],boxes=new Map();
 const aggregate=(extra=manual,slots=boxes)=>{const quantities=new Map(extra.map(line=>[line.itemId,line.quantity]));for(const itemId of slots.values())quantities.set(itemId,(quantities.get(itemId)||0)+1);return [...quantities].sort(([a],[b])=>a.localeCompare(b)).map(([itemId,quantity])=>({itemId,quantity}));};
 const checked=lines=>{const value=calculatePackingTotals(lines,catalog);if(value.packingTotalCents>1000000000)throw Error('The packing total is too large. Reduce the quantity.');return value;};
 const getSelection=()=>{const lines=aggregate(),result=checked(lines);return {...result,packingLines:lines,fingerprint:JSON.stringify([catalog.revision,lines])};};
 const mappedQuantity=itemId=>[...boxes.values()].filter(id=>id===itemId).length;
 return {
  setCatalog(value){const next=structuredClone(value);calculatePackingTotals([],next);if(catalog.revision!==next.revision){manual=[];boxes.clear();}catalog=next;onChange();},
  getCatalog:()=>structuredClone(catalog),getSelection,
  previewBox(boxId,itemId){if(typeof boxId!=='string'||!/^box-[1-9]\d*$/.test(boxId))throw Error('Choose an existing physical box.');const next=new Map(boxes);next.set(boxId,itemId);if(next.size>20)throw Error('Use up to 20 physical boxes.');return checked(aggregate(manual,next));},
  setQuantity(itemId,quantity){if(!Number.isInteger(quantity)||quantity<0||quantity>1000)throw Error('Use a packing quantity from 0 to 1,000.');const included=mappedQuantity(itemId);if(quantity<included)throw Error('This quantity includes '+included+' saved box charge'+(included===1?'':'s')+'. Use Remove box charge on the matching box first.');const next=manual.filter(line=>line.itemId!==itemId);if(quantity>included)next.push({itemId,quantity:quantity-included});checked(aggregate(next));manual=next;onChange();},
  setBox(boxId,itemId){if(typeof boxId!=='string'||!/^box-[1-9]\d*$/.test(boxId))throw Error('Choose an existing physical box.');if(boxes.get(boxId)===itemId)return getSelection();const next=new Map(boxes);next.set(boxId,itemId);if(next.size>20)throw Error('Use up to 20 physical boxes.');checked(aggregate(manual,next));boxes=next;onChange();return getSelection();},
  clearBox(boxId){if(!boxes.has(boxId))return false;boxes.delete(boxId);onChange();return true;},
  pruneBoxes(boxIds){const allowed=new Set(boxIds);let changed=false;for(const key of boxes.keys())if(!allowed.has(key)){boxes.delete(key);changed=true;}if(changed)onChange();return changed;},
  getBoxes:()=>[...boxes].map(([boxId,itemId])=>({boxId,itemId})),mappedQuantity,
  reset(){manual=[];boxes.clear();onChange();}
 };
}
const state=createPackingState({onChange:()=>globalThis.document?.dispatchEvent(new CustomEvent('shipsimple:packing-changed'))});
export const setPackingCatalog=value=>state.setCatalog(value);
export const getPackingCatalog=()=>state.getCatalog();
export const getPackingSelection=()=>state.getSelection();
export const packingTotal=()=>state.getSelection().packingTotalCents;
export const setPackingQuantity=(itemId,quantity)=>state.setQuantity(itemId,quantity);
export const setBoxPackingItem=(boxId,itemId)=>state.setBox(boxId,itemId);
export const previewBoxPackingItem=(boxId,itemId)=>state.previewBox(boxId,itemId);
export const clearBoxPackingItem=boxId=>state.clearBox(boxId);
export const pruneBoxPackingItems=boxIds=>state.pruneBoxes(boxIds);
export const getBoxPackingItems=()=>state.getBoxes();
export const getMappedPackingQuantity=itemId=>state.mappedQuantity(itemId);
export const resetPacking=()=>state.reset();
export function retailQuote(quote){if(!quote)return quote;const packing=getPackingSelection(),shippingCustomerTotalCents=quote.shippingCustomerTotalCents??quote.totalCents,totalCents=shippingCustomerTotalCents+packing.packingTotalCents;if(!Number.isSafeInteger(totalCents)||totalCents>1000000000)throw Error('The customer total is too large.');return {...quote,shippingCustomerTotalCents,packingTotalCents:packing.packingTotalCents,packingLines:packing.packingLines,totalCents,copyAmount:(totalCents/100).toFixed(2)};}
