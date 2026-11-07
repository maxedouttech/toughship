import {createHash} from 'node:crypto';
import {accountingFail,accountingLocalDate} from './accounting-export-format.mjs';

export const ACCOUNTING_READER_FINGERPRINT_LIMIT=128*1024*1024;
export const ACCOUNTING_FINANCIAL_MAPS=Object.freeze(['sales','refunds','fulfillments','settlements','stockAdjustments','tillShifts','tillClosures','cashMovements','invoiceStockReservations','invoiceStockReleases','inventoryReceipts']);
const sorted=rows=>[...rows].sort((a,b)=>String(a.id).localeCompare(String(b.id)));
function* stablePieces(value,parents=new Set()){
 if(value===null||typeof value!=='object'){yield JSON.stringify(value)??'null';return;}
 if(parents.has(value))accountingFail('ACCOUNTING_SOURCE_INCONSISTENT','The saved export source contains a cyclic reference. Reopen the original records.',409);parents.add(value);
 if(Array.isArray(value)){yield '[';for(let i=0;i<value.length;i++){if(i)yield ',';yield*stablePieces(value[i],parents);}yield ']';}
 else{yield '{';let first=true;for(const key of Object.keys(value).sort())if(value[key]!==undefined){if(!first)yield ',';first=false;yield JSON.stringify(key)+':';yield*stablePieces(value[key],parents);}yield '}';}parents.delete(value);
}

/** Unused by the active exporter until the remaining CSV/control/source closure
 * is converted. The caller supplies one validated captured reader and bounded
 * private-family snapshots, never a reconstructed registerState. */
export async function accountingReaderFingerprint(source,{includeStaff=false}={}){
 const reader=source?.registerReader;if(Object.hasOwn(source||{},'registerState')||reader?.protocol!==1||!['scan','catalogItems','checkAccess','checkCurrent'].every(key=>typeof reader[key]==='function'))accountingFail('ACCOUNTING_READER_REQUIRED','This export needs its supported original-record reader. No full financial snapshot was substituted.',503);
 if(typeof source.timeZone!=='string'||typeof source.businessName!=='string'||source.businessName.length>100)accountingFail('ACCOUNTING_SOURCE_INCONSISTENT','The store name or time zone needs owner review before export.',409);accountingLocalDate(0,source.timeZone);reader.checkAccess();const hash=createHash('sha256');let bytes=0;
 const append=text=>{bytes+=Buffer.byteLength(text);if(bytes>ACCOUNTING_READER_FINGERPRINT_LIMIT)accountingFail('ACCOUNTING_TOO_LARGE','The local source fingerprint exceeds its supported size. Ask the owner to review export capacity. Original records were kept.',413);hash.update(text);},value=input=>{for(const part of stablePieces(input))append(part);};
 const accounts=source.customerAccounts,purchasing=source.inventoryPurchasing;
 // This key order is the original accountingHash(stable(...)) order, including
 // every financial family even if an optional original family is absent.
 append('{"accounts":');value(accounts?{invoices:sorted(accounts.invoices||[]),charges:sorted(accounts.charges||[]),customerIds:sorted((accounts.customers||[]).map(customer=>({id:customer.id})))}:null);
 append(',"businessName":');value(source.businessName);
 if(source.carrierBilling?.bills?.length){append(',"carrierBilling":');value(source.carrierBilling);}
 append(',"catalog":[');let first=true;
 for await(const page of reader.catalogItems({order:'id:asc'}))for(const item of page){reader.checkAccess();if(!first)append(',');first=false;value({id:item.id,name:item.name,category:item.category,active:item.active,trackStock:item.trackStock,stockQuantity:item.stockQuantity,unitCostCents:item.unitCostCents});}
 append('],"purchasing":');value(purchasing?{orders:sorted(purchasing.orders||[]),receipts:sorted(purchasing.receipts||[]),suppliers:sorted((purchasing.suppliers||[]).map(supplier=>({id:supplier.id,name:supplier.name})))}:null);
 if(await reader.has('recordedCatalogCosts')){
  let firstCost=true;
  for await(const page of reader.scan('recordedCatalogCosts',{order:'id:asc'}))for(const original of page){
   reader.checkAccess();append(firstCost?',"recordedCatalogCosts":{':',');firstCost=false;append(JSON.stringify(original.id)+':');value(original);
  }
  if(!firstCost)append('}');
 }
 append(',"registerState":{');first=true;
 for(const map of [...ACCOUNTING_FINANCIAL_MAPS].sort()){reader.checkAccess();if(!first)append(',');first=false;append(JSON.stringify(map)+':{');let firstRecord=true;for await(const page of reader.scan(map,{order:'id:asc'}))for(const original of page){reader.checkAccess();if(!firstRecord)append(',');firstRecord=false;append(JSON.stringify(original.id)+':');value(original);}append('}');}
 append('},"shipments":');value(sorted(source.shipments||[]));append(',"staff":');value(includeStaff?(source.staffTime?.shifts||[]).map(shift=>({id:shift.id,staffId:shift.staffId,staffName:shift.staffName,startedAt:shift.startedAt,endedAt:shift.endedAt,breaks:shift.breaks,revision:shift.revision})).sort((a,b)=>a.id.localeCompare(b.id)):null);append(',"timeZone":');value(source.timeZone);append('}');reader.checkCurrent();return hash.digest('hex');
}
