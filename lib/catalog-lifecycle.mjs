import {createHash} from 'node:crypto';

const copy=value=>structuredClone(value);
export function retiredCatalogItem(state,id){
 const record=state?.retiredCatalogItems?.[id];
 if(!record||record.status!=='retired')return null;
 return {...copy(record.item),stockQuantity:record.stockQuantity,active:false,retired:true,retiredAt:record.retiredAt,retirementId:record.currentRetirementId};
}
export function catalogItemById(state,id){
 return state?.catalog?.items?.find(item=>item.id===id)||retiredCatalogItem(state,id);
}
export function allCatalogItems(state){
 const working=state?.catalog?.items||[],present=new Set(working.map(item=>item.id));
 return [...working,...Object.keys(state?.retiredCatalogItems||{}).filter(id=>!present.has(id)).map(id=>retiredCatalogItem(state,id)).filter(Boolean)];
}
// The immutable retirement snapshot stays unchanged. A returned unit belongs to
// this separate current stock balance until the owner explicitly restores it.
export function catalogStockTarget(state,id){
 return state?.catalog?.items?.find(item=>item.id===id)||(state?.retiredCatalogItems?.[id]?.status==='retired'?state.retiredCatalogItems[id]:null);
}
export function catalogRetirementFingerprint(state){
 const rows=state?.retiredCatalogItems||{};
 return Object.keys(rows).length?createHash('sha256').update(JSON.stringify(rows)).digest('hex'):null;
}
export function catalogArchiveReservations(state){
 const itemIds=new Set(),barcodes=new Map();
 for(const record of Object.values(state?.catalogRetirements||{})){
  itemIds.add(record.itemId);
  const barcode=record.itemSnapshot?.barcode;
  if(barcode)barcodes.set(barcode,record.itemId);
 }
 return {itemIds:[...itemIds],barcodes:Object.fromEntries(barcodes)};
}
export function catalogLifecycleCounts(state){
 const records=Object.values(state?.retiredCatalogItems||{}),retired=records.filter(item=>item.status==='retired');
 return {retiredCount:retired.length,retiredWithStock:retired.filter(item=>item.stockQuantity>0).length,retiredUnits:retired.reduce((n,item)=>n+item.stockQuantity,0),retirementCount:Object.keys(state?.catalogRetirements||{}).length,archivedIdentityCount:records.length,retiredStateBytes:Buffer.byteLength(JSON.stringify(state?.retiredCatalogItems||{}))};
}
