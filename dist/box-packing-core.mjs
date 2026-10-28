// Optional own-stock link. Current packing prices remain the only price authority.
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const fail=()=>{throw Error('Review this exact store box, barcode and packing item before linking its box charge. Carrier packaging cannot have a saved box charge.');};
export function normalizePresetPackingItem(value){
 if(value===undefined||value===null)return undefined;
 if(!object(value)||Object.keys(value).some(key=>!['version','itemId','quantity','boxChargeConfirmed'].includes(key))||value.version!==1||value.quantity!==1||value.boxChargeConfirmed!==true||typeof value.itemId!=='string'||!/^[a-z][a-z0-9-]{0,49}$/.test(value.itemId))fail();
 return {version:1,itemId:value.itemId,quantity:1,boxChargeConfirmed:true};
}
export function validatePresetPackingItem(preset){
 const mapping=normalizePresetPackingItem(preset.packingItem),review=preset.packingItemReview;
 if(!mapping){if(review!==undefined||preset.packingItem!==undefined)fail();return undefined;}
 if(preset.carrierPackaging!==undefined||JSON.stringify(mapping)!==JSON.stringify(preset.packingItem)||!preset.barcode||preset.unit!=='IN'||!['length','width','height'].every(key=>Number.isFinite(preset[key])&&preset[key]>0&&preset[key]<=1000)||!object(review)||Object.keys(review).some(key=>!['version','itemId','quantity','presetName','barcode','length','width','height','unit','approvedAt'].includes(key))||review.version!==1||review.itemId!==mapping.itemId||review.quantity!==1||review.presetName!==preset.name||review.barcode!==preset.barcode||review.length!==preset.length||review.width!==preset.width||review.height!==preset.height||review.unit!=='IN'||!Number.isSafeInteger(review.approvedAt)||review.approvedAt<0)fail();
 return mapping;
}
export function resolvePresetPackingCharge(preset,catalog){
 const mapping=validatePresetPackingItem(preset);if(!mapping)return undefined;
 const item=catalog?.items?.find(item=>item.id===mapping.itemId);
 if(!Number.isSafeInteger(catalog?.revision)||catalog.revision<0||!item||item.enabled!==true||!Number.isSafeInteger(item.unitPriceCents)||item.unitPriceCents<0)throw Error('This saved box charge is unavailable or unpriced. Ask the owner to review its packing item. No box details or charge were changed.');
 return {version:1,boxPresetId:preset.id,itemId:item.id,quantity:1,catalogRevision:catalog.revision,name:item.name,unitPriceCents:item.unitPriceCents};
}
export const presetPackingSnapshot=preset=>({packingItem:preset.packingItem||null,packingItemReview:preset.packingItemReview||null});
