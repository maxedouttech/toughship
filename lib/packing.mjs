import {calculatePackingTotals as retailTotals,PackingError} from '../dist/packing-core.mjs';
export {PackingError};
const STARTER_ITEMS=[['box-small','Small box'],['box-medium','Medium box'],['box-large','Large box'],['padding','Padding / bubble wrap'],['tape','Tape'],['packing-labor','Packing labor']];
const DEFAULT_CATALOG={revision:0,items:STARTER_ITEMS.map(([id,name])=>({id,name,unitPriceCents:null,unitCostCents:null,enabled:true}))};
const fail=(code,message,status=400)=>{throw new PackingError(code,message,status);};
const inventoryLink=value=>{if(value===undefined||value===null||value==='')return undefined;if(typeof value!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value))fail('INVALID_PACKING_STOCK_LINK','Choose a saved stock item, or choose Do not count stock.');return value.toLowerCase();};
const amount=(value,label)=>{if(value===null||value===undefined||value==='')return null;if(!Number.isSafeInteger(value)||value<0||value>100000000)fail('INVALID_PACKING_PRICE',`Use ${label} in whole cents from zero to $1,000,000, or leave it unset.`);return value;};
export function validatePackingCatalog(input,{revision}={}){
  if(!input||!Array.isArray(input.items)||input.items.length>100)fail('INVALID_PACKING_CATALOG','Use up to 100 packing items.');
  const seen=new Set();
  const items=input.items.map(item=>{
    if(!item||typeof item!=='object'||Array.isArray(item)||typeof item.id!=='string'||!/^[a-z][a-z0-9-]{0,49}$/.test(item.id)||seen.has(item.id)||typeof item.name!=='string'||!item.name.trim()||item.name.length>80||/[\u0000-\u001f\u007f<>]/.test(item.name)||typeof item.enabled!=='boolean')fail('INVALID_PACKING_CATALOG','Each packing item needs a unique item ID, a name of 80 characters or fewer and an enabled setting.');
    const inventoryItemId=inventoryLink(item.inventoryItemId);seen.add(item.id);return {id:item.id,name:item.name.trim(),unitPriceCents:amount(item.unitPriceCents,'the retail price'),unitCostCents:amount(item.unitCostCents,'the optional store cost'),enabled:item.enabled,...(inventoryItemId?{inventoryItemId}:{})};
  });
  const version=revision??input.revision;
  if(!Number.isSafeInteger(version)||version<0)fail('INVALID_PACKING_CATALOG','The packing catalog revision is invalid.');
  return {revision:version,items};
}
export function getPackingCatalog(store,{includeCosts=false}={}){
  const source=typeof store?.read==='function'?store.read().packingCatalog:store?.packingCatalog??(Array.isArray(store?.items)?store:null);
  const catalog=validatePackingCatalog(source??DEFAULT_CATALOG);
  return includeCosts?catalog:{revision:catalog.revision,items:catalog.items.map(({unitCostCents,...item})=>item)};
}
export async function savePackingCatalog(store,payload,{inventoryCatalog,authorizeNow}={}){
  let result;
  await store.update(data=>{
    authorizeNow?.();
    if(data.shippingHold)fail('PURCHASE_ON_HOLD','Finish the carrier-account check before changing packing prices.',409);
    const current=getPackingCatalog(data,{includeCosts:true});
    const expected=payload?.expectedRevision??payload?.revision;
    if(expected!==current.revision)fail('PACKING_CATALOG_CHANGED','Packing prices changed in another window. Reload setup before saving.',409);
    result=validatePackingCatalog(payload,{revision:current.revision+1});
    for(const item of result.items)if(item.inventoryItemId){const linked=inventoryCatalog?.items?.find(row=>row.id===item.inventoryItemId);if(!linked||!linked.active||linked.trackStock!==true||!['products','packing'].includes(linked.category))fail('PACKING_STOCK_ITEM_UNAVAILABLE','Choose an active, stock-tracked item from Items & stock, or choose Do not count stock.',409);}
    data.packingCatalog=result;
  });
  authorizeNow?.();
  return structuredClone(result);
}
export function calculatePackingTotals(inputLines,catalog){
  const result=retailTotals(inputLines??[],catalog);let total=0,known=true;
  result.lines=result.lines.map(line=>{
    const item=catalog.items.find(item=>item.id===line.itemId),unitCostCents=item.unitCostCents??null;
    const lineCostCents=unitCostCents===null?null:unitCostCents*line.quantity;
    if(lineCostCents===null)known=false;else {total+=lineCostCents;if(!Number.isSafeInteger(total))fail('PACKING_TOTAL_TOO_LARGE','The packing cost total is too large.');}
    return {...line,unitCostCents,lineCostCents};
  });
  return {...result,packingCostCents:known?total:null};
}
export function publicPackingLines(lines=[]){return lines.map(({itemId,name,quantity,unitPriceCents,lineTotalCents,inventoryItemId})=>({itemId,name,quantity,unitPriceCents,lineTotalCents,...(inventoryItemId?{inventoryItemId}:{})}));}
export function packingPriceSnapshot(inputLines,store){return calculatePackingTotals(inputLines,getPackingCatalog(store,{includeCosts:true}));}
export function assertPackingSnapshotCurrent(job,store){
  if(!job.packingLines?.length)return;
  const current=packingPriceSnapshot(job.packingLines.map(({itemId,quantity})=>({itemId,quantity})),store);
  // A retail change must be reviewed before payment/purchase. Store cost edits do not change a customer quote.
  if(current.packingTotalCents!==job.packingTotalCents||JSON.stringify(publicPackingLines(current.lines))!==JSON.stringify(publicPackingLines(job.packingLines)))fail('PACKING_PRICE_CHANGED','Packing prices changed. Start a fresh quote and review the full customer total before buying postage.',409);
}
