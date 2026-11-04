import {purchasingCount} from '../dist/purchasing-quantity-core.mjs';
import {resolveCatalogIdentifier} from '../dist/catalog-identifiers-core.mjs';
import {purchasingFail} from './inventory-purchasing.mjs';
export function normalizePurchasingCount(value,{itemId,catalog,revalidate=true,ordering=false}={}){
 let count;try{count=purchasingCount(value);}catch(error){purchasingFail('PURCHASING_COUNT_REVIEW_REQUIRED',error.message,409);}
 if(ordering&&count.damagedUnits!==0)purchasingFail('PURCHASING_ORDER_QUANTITY','Order the total individual items needed. Damage is counted only when a delivery arrives.',409);
 if(count.mode==='cases'&&revalidate){const resolved=resolveCatalogIdentifier(catalog,count.caseCode);if(resolved.status!=='matched'||resolved.itemId!==itemId||resolved.kind!=='case'||resolved.aliasId!==count.aliasId||resolved.unitsPerScan!==count.unitsPerCase||resolved.resolutionFingerprint!==count.resolutionFingerprint)purchasingFail('PURCHASING_CASE_CHANGED','This case barcode or its approved quantity changed. Reopen the latest item and review the case count before saving.',409);}
 return count;
}
export function canonicalPurchasingLine(value,{catalog,ordering=false}={}){
 if(value.quantityEvidence===undefined)return value;const quantityEvidence=normalizePurchasingCount(value.quantityEvidence,{itemId:value.itemId,catalog,ordering}),quantity=quantityEvidence.usableUnits,damagedQuantity=quantityEvidence.damagedUnits;
 if(value.quantity!==undefined&&value.quantity!==quantity||value.damagedQuantity!==undefined&&value.damagedQuantity!==damagedQuantity)purchasingFail('PURCHASING_COUNT_REVIEW_REQUIRED','The typed total does not match the reviewed cases and damage. Review the count again.',409);
 return {...value,quantity,...(ordering?{}:{damagedQuantity}),quantityEvidence};
}
