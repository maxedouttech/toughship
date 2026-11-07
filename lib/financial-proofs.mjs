import {openFinancialReader,financialRecordId} from './financial-reader.mjs';
import {paidSourceFromSnapshot,RegisterError,MAX_REGISTER_EVENT_BYTES,stockItemFingerprint} from './register.mjs';
import {createHash} from 'node:crypto';
import {activeSquareRefund} from './square-register-state.mjs';
const fail=(code,message,status=409)=>{throw new RegisterError(code,message,status);};
const copy=value=>structuredClone(value),size=value=>Buffer.byteLength(JSON.stringify(value));
export async function financialPoint(register,map,id,options={}){
 id=financialRecordId(id);
 if(!options.reader&&typeof register?.financialSnapshot!=='function'&&typeof register?.read!=='function'&&register?.financialColdStateAvailable!==true){
  const legacy={inventoryReceipts:['lookupInventoryReceipt','receiptId'],stocktakeReceipts:['stocktakeReceipt','requestId'],catalogImportReceipts:['catalogImportReceipt','requestId'],catalogIdentifierEvents:['identifierReceipt','requestId']}[map];
  if(legacy&&typeof register?.[legacy[0]]==='function'){const check=()=>{const result=options.authorizeNow?.();if(result===false||result?.then){result?.catch?.(()=>{});fail('REGISTER_READER_ACCESS_CHANGED','Access changed while the original receipt was being read.',401);}};check();const record=await register[legacy[0]]({[legacy[1]]:id});check();if(record&&(record.id??record.requestId)!==id)fail('REGISTER_READER_ORIGINAL_CHANGED','The saved result has a different original request.',503);return record?copy(record):null;}
 }
 const reader=options.reader||await openFinancialReader(register,options),record=await reader.get(map,id);reader.checkAccess();return record;
}
/** Service-source lines have quantity one. Only a refund of that original line
 * belongs in its payment proof; unrelated retail refunds are never materialized. */
export async function readPaidSource(register,payload,options={}){
 const reader=options.reader||await openFinancialReader(register,options),sale=await reader.get('sales',payload.saleId);if(!sale)fail('REGISTER_SALE_NOT_FOUND','This saved receipt was not found.',404);
 const lines=sale.lines.filter(line=>line.sourceType===payload.sourceType&&line.sourceId===payload.sourceId),lineIds=new Set(lines.map(line=>line.id)),refunds={};let used=size(sale);
 if(sale.payment?.provider==='square'&&sale.cartId){
  const pending=activeSquareRefund(await reader.get('carts',sale.cartId));
  if(pending?.record.lines.some(line=>lineIds.has(line.lineId)))fail('REGISTER_SQUARE_REFUND_ACTIVE','Check the original card refund before applying this service payment.');
 }
 for await(const page of reader.scan('refunds',{where:{saleId:sale.id},predicate:row=>row.saleId===sale.id&&row.lines.some(line=>lineIds.has(line.lineId))}))for(const record of page){used+=size(record);if(used>MAX_REGISTER_EVENT_BYTES)fail('REGISTER_SOURCE_PROOF_TOO_LARGE','This original source proof exceeds its supported review size. Keep the original receipt and ask the owner to review it.',413);refunds[record.id]=record;}
 const result=paidSourceFromSnapshot({sales:{[sale.id]:sale},refunds},payload);reader.checkAccess();return result;
}
export async function readPaidSources(register,payloads,options={}){if(!Array.isArray(payloads)||payloads.length>10000)fail('REGISTER_INVALID_SOURCE','Choose up to 10,000 saved service sources.');const reader=options.reader||await openFinancialReader(register,options),result=[];for(const payload of payloads){try{result.push(await readPaidSource(register,payload,{...options,reader}));}catch(error){if(!(error instanceof RegisterError)||!['REGISTER_SALE_NOT_FOUND','REGISTER_PAID_SOURCE_REQUIRED','REGISTER_INVALID','REGISTER_READER_ID'].includes(error.code))throw error;result.push(null);}}reader.checkAccess();return result;}
export async function readSourcePayment(register,{sourceType,sourceId},options={}){
 if(!['mail-services','customer-accounts'].includes(sourceType))fail('REGISTER_INVALID_SOURCE','Choose a supported local service charge.');sourceId=financialRecordId(sourceId);const reader=options.reader||await openFinancialReader(register,options),matches=[];
 for await(const page of reader.scan('sales',{predicate:sale=>sale.status==='paid'&&sale.lines.some(line=>line.sourceType===sourceType&&line.sourceId===sourceId)}))for(const sale of page){const lines=sale.lines.filter(line=>line.sourceType===sourceType&&line.sourceId===sourceId);if(lines.length!==1||matches.length)fail('REGISTER_SOURCE_PAYMENT_REVIEW_REQUIRED','This service charge has an unclear or repeated saved payment. Ask the owner to review its original receipt before collecting payment again.',409);const refund=await reader.find('refunds',row=>row.saleId===sale.id&&row.lines.some(line=>line.lineId===lines[0].id),{where:{saleId:sale.id}});matches.push({paid:!refund,...(refund?{requiresReview:true}:{}),saleId:sale.id,receiptNumber:sale.receiptNumber});}
 reader.checkAccess();return matches[0]||{paid:false};
}
export async function readInventoryReceipt(register,{receiptId},options={}){return financialPoint(register,'inventoryReceipts',receiptId,options);}
export async function readStocktakeReceipt(register,{requestId},options={}){return financialPoint(register,'stocktakeReceipts',requestId,options);}
export async function readCatalogImportReceipt(register,{requestId},options={}){return financialPoint(register,'catalogImportReceipts',requestId,options);}
export async function readIdentifierReceipt(register,{requestId},options={}){return financialPoint(register,'catalogIdentifierEvents',requestId,options);}
export async function readStocktakeItemProof(register,itemId,options={}){
 itemId=financialRecordId(itemId);
 const reader=options.reader||await openFinancialReader(register,options),working=await reader.working(),item=working.catalog.items.find(row=>row.id===itemId&&row.active&&row.trackStock&&['products','packing'].includes(row.category));if(!item)return null;
 // Match JSON.stringify({item:stockItemFingerprint(item),movements:sortedIds})
 // byte-for-byte while allowing a future ordered index to stream original IDs.
 const digest=createHash('sha256').update('{"item":'+JSON.stringify(stockItemFingerprint(item))+',"movements":[');let first=true;for await(const page of reader.stockMovementIds(itemId))for(const id of page){if(!first)digest.update(',');digest.update(JSON.stringify(id));first=false;}digest.update(']}');reader.checkCurrent();const result={id:item.id,name:item.name,barcode:item.barcode,stockQuantity:item.stockQuantity,stockFingerprint:digest.digest('hex')};Object.defineProperty(result,'assertCurrent',{value:()=>reader.checkCurrent()});return result;
}
export async function readInvoiceStock(register,{invoiceId},options={}){
 const reader=options.reader||await openFinancialReader(register,options),{reservation,release}=await reader.invoiceStock(invoiceId),original=reservation||release;if(!original)return null;reader.checkAccess();return {invoiceId:original.invoiceId,invoiceFingerprint:original.invoiceFingerprint,taxSnapshotId:original.taxSnapshotId,status:release?'released':'reserved',items:copy(original.items),createdAt:original.createdAt,stockReserved:!!reservation,...(release?{releasedAt:release.createdAt}:{})};
}
