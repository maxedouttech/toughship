import {calculatePackingTotals} from './packing-core.mjs';
let catalog={revision:0,items:[]},lines=[];
const changed=()=>document.dispatchEvent(new CustomEvent('shipsimple:packing-changed'));
export function setPackingCatalog(value){const previous=catalog.revision;catalog=structuredClone(value);if(previous!==catalog.revision&&lines.length)lines=[];changed();}
export function getPackingCatalog(){return structuredClone(catalog);}
export function getPackingSelection(){const result=calculatePackingTotals(lines,catalog);return {...result,packingLines:structuredClone(lines),fingerprint:JSON.stringify([catalog.revision,lines])};}
export function packingTotal(){return getPackingSelection().packingTotalCents;}
export function setPackingQuantity(itemId,quantity){if(!Number.isInteger(quantity)||quantity<0||quantity>1000)throw Error('Use a packing quantity from 0 to 1,000.');const next=lines.filter(line=>line.itemId!==itemId);if(quantity)next.push({itemId,quantity});const total=calculatePackingTotals(next,catalog);if(total.packingTotalCents>1000000000)throw Error('The packing total is too large. Reduce the quantity.');lines=next;changed();}
export function resetPacking(){lines=[];changed();}
export function retailQuote(quote){if(!quote)return quote;const packing=getPackingSelection(),shippingCustomerTotalCents=quote.shippingCustomerTotalCents??quote.totalCents,totalCents=shippingCustomerTotalCents+packing.packingTotalCents;if(!Number.isSafeInteger(totalCents)||totalCents>1000000000)throw Error('The customer total is too large.');return {...quote,shippingCustomerTotalCents,packingTotalCents:packing.packingTotalCents,packingLines:packing.packingLines,totalCents,copyAmount:(totalCents/100).toFixed(2)};}
