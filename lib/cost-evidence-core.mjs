// Pure A07 foundation only. Nothing imports this module from a running writer,
// receipt, report or API. Its caller must provide already validated canonical
// financial sources; the catalog is a trusted current transaction snapshot.
import {createHash,randomUUID} from 'node:crypto';

export const COST_EVIDENCE_FORMAT='shipsimple-recorded-catalog-cost-v1';
export const COST_EVIDENCE_LIMITS=Object.freeze({lines:100,quantity:1000000,unitCostCents:100000000,recordBytes:128*1024,sourceBytes:2*1024*1024,catalogItems:500});
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const SHA=/^[a-f0-9]{64}$/;
const uuid=value=>typeof value==='string'&&UUID.test(value),sha=value=>typeof value==='string'&&SHA.test(value);
const UNKNOWN=new Set(['catalog_cost_missing','catalog_item_unavailable','unsupported_source','invoice_recognition_deferred']);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const copy=v=>structuredClone(v);
export class CostEvidenceError extends Error{
 constructor(message='The original recorded cost evidence needs review.'){super(message);this.name='CostEvidenceError';this.code='COST_EVIDENCE_INVALID';this.status=409;}
}
const requireValue=(v,message)=>{if(!v)throw new CostEvidenceError(message);};
const exact=(v,keys)=>object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const qty=v=>integer(v,1,COST_EVIDENCE_LIMITS.quantity);
function json(value,max){
 let text;try{text=JSON.stringify(value);}catch{throw new CostEvidenceError();}
 requireValue(typeof text==='string'&&Buffer.byteLength(text)<=max,'The original cost source exceeds its safe evidence limit.');return text;
}
export function costEvidenceFingerprint(value){return createHash('sha256').update(json(value,COST_EVIDENCE_LIMITS.sourceBytes)).digest('hex');}
function sourceLines(kind,source){
 requireValue(['sale','invoice_reservation'].includes(kind)&&object(source)&&uuid(source.id)&&integer(source.createdAt,0,Number.MAX_SAFE_INTEGER));
 if(kind==='invoice_reservation')requireValue(source.invoiceId===source.id,'The invoice cost source must retain its original reservation identity.');
 const rows=kind==='sale'?source.lines:source.items;
 requireValue(Array.isArray(rows)&&rows.length<=(COST_EVIDENCE_LIMITS.lines)&& (kind!=='sale'||rows.length>0));
 const seen=new Set();
 for(const row of rows){const id=kind==='sale'?row?.id:row?.itemId;requireValue(object(row)&&uuid(id)&&!seen.has(id)&&qty(row.quantity));seen.add(id);}
 json(source,COST_EVIDENCE_LIMITS.sourceBytes);return rows;
}
function itemReference(kind,row){
 if(kind==='invoice_reservation')return row.itemId;
 if(row.sourceType||row.shipping&&row.shippingPart!=='packing')return null;
 const itemId=row.itemId??row.packingStockItemId??null;
 requireValue(itemId===null||uuid(itemId));return itemId;
}
function unknown(reason){return {status:'unknown',reason};}
function costFor(kind,row,itemId,items){
 if(kind==='sale'&&row.sourceInvoiceId)return unknown('invoice_recognition_deferred');
 if(kind==='sale'&&!['products','packing'].includes(row.category))return unknown('unsupported_source');
 if(!itemId)return unknown('unsupported_source');
 const item=items.get(itemId);
 if(!item||item.active===false)return unknown('catalog_item_unavailable');
 if(!['products','packing'].includes(item.category))return unknown('unsupported_source');
 if(!Object.hasOwn(item,'unitCostCents'))return unknown('catalog_cost_missing');
 requireValue(integer(item.unitCostCents,0,COST_EVIDENCE_LIMITS.unitCostCents),'A saved catalog cost must be whole nonnegative cents; blank is unknown.');
 const totalCostCents=Number(BigInt(item.unitCostCents)*BigInt(row.quantity));
 requireValue(Number.isSafeInteger(totalCostCents));
 return {status:'known',basis:'catalog_estimate',unitCostCents:item.unitCostCents,totalCostCents};
}

// Call only while creating the corresponding new canonical financial event.
// A historical reader must use readRecordedCostEvidence, never this constructor.
export function snapshotNewCatalogCosts({kind,source,catalog,evidenceId=randomUUID()}={}){
 const rows=sourceLines(kind,source);
 requireValue(uuid(evidenceId)&&evidenceId!==source.id,'Cost evidence needs its own UUID, distinct from the financial source.');
 requireValue(object(catalog)&&integer(catalog.revision,0,Number.MAX_SAFE_INTEGER)&&Array.isArray(catalog.items)&&catalog.items.length<=COST_EVIDENCE_LIMITS.catalogItems);
 const items=new Map();for(const item of catalog.items){requireValue(object(item)&&uuid(item.id)&&!items.has(item.id));items.set(item.id,item);}
 const value={format:COST_EVIDENCE_FORMAT,id:evidenceId,kind,sourceId:source.id,sourceFingerprint:costEvidenceFingerprint(source),recordedAt:source.createdAt,catalogRevision:catalog.revision,lines:rows.map(row=>{
  const itemId=itemReference(kind,row);
  return {sourceLineId:kind==='sale'?row.id:row.itemId,sourceLineFingerprint:costEvidenceFingerprint(row),itemId,quantity:row.quantity,cost:costFor(kind,row,itemId,items)};
 })};
 validateCostEvidence(value);return value;
}

function validateCost(cost,quantity){
 if(cost?.status==='unknown'){requireValue(exact(cost,['status','reason'])&&UNKNOWN.has(cost.reason));return;}
 requireValue(exact(cost,['status','basis','unitCostCents','totalCostCents'])&&cost.status==='known'&&cost.basis==='catalog_estimate'&&integer(cost.unitCostCents,0,COST_EVIDENCE_LIMITS.unitCostCents)&&Number.isSafeInteger(cost.totalCostCents)&&BigInt(cost.totalCostCents)===BigInt(cost.unitCostCents)*BigInt(quantity));
}
export function validateCostEvidence(value){
 requireValue(exact(value,['format','id','kind','sourceId','sourceFingerprint','recordedAt','catalogRevision','lines'])&&value.format===COST_EVIDENCE_FORMAT&&uuid(value.id)&&uuid(value.sourceId)&&value.id!==value.sourceId&&sha(value.sourceFingerprint)&&['sale','invoice_reservation'].includes(value.kind)&&integer(value.recordedAt,0,Number.MAX_SAFE_INTEGER)&&integer(value.catalogRevision,0,Number.MAX_SAFE_INTEGER));
 requireValue(Array.isArray(value.lines)&&value.lines.length<=COST_EVIDENCE_LIMITS.lines&&(value.kind!=='sale'||value.lines.length>0));
 const seen=new Set();for(const line of value.lines){
  requireValue(exact(line,['sourceLineId','sourceLineFingerprint','itemId','quantity','cost'])&&uuid(line.sourceLineId)&&!seen.has(line.sourceLineId)&&sha(line.sourceLineFingerprint)&&(line.itemId===null||uuid(line.itemId))&&qty(line.quantity));seen.add(line.sourceLineId);validateCost(line.cost,line.quantity);
  if(line.cost.status==='known')requireValue(line.itemId!==null);
 }
 json(value,COST_EVIDENCE_LIMITS.recordBytes);return true;
}
export function validateCostEvidenceSource(value,{kind,source}={}){
 validateCostEvidence(value);const rows=sourceLines(kind,source);
 requireValue(value.kind===kind&&value.sourceId===source.id&&value.recordedAt===source.createdAt&&value.sourceFingerprint===costEvidenceFingerprint(source)&&value.lines.length===rows.length,'The cost evidence does not match this exact original financial record.');
 for(let i=0;i<rows.length;i++){
  const row=rows[i],line=value.lines[i];requireValue(line.sourceLineId===(kind==='sale'?row.id:row.itemId)&&line.itemId===itemReference(kind,row)&&line.quantity===row.quantity&&line.sourceLineFingerprint===costEvidenceFingerprint(row));
  if(kind==='sale'&&row.sourceInvoiceId)requireValue(line.cost.status==='unknown'&&line.cost.reason==='invoice_recognition_deferred');
  else if(line.itemId===null||kind==='sale'&&!['products','packing'].includes(row.category))requireValue(line.cost.status==='unknown'&&line.cost.reason==='unsupported_source');
 }
 return true;
}

// Deliberately accepts no current catalog. An absent original is unknown forever.
export function readRecordedCostEvidence(input={}){
 requireValue(exact(input,['kind','source','evidence']));const {kind,source,evidence}=input;sourceLines(kind,source);
 if(evidence===undefined||evidence===null)return {recorded:false,reason:'legacy_record_has_no_cost_evidence',evidence:null};
 validateCostEvidenceSource(evidence,{kind,source});return {recorded:true,evidence:copy(evidence)};
}

// Cumulative rounded shares conserve the original total, including the last
// penny, without multiplying in floating point. This is not a valuation policy.
export function allocateOriginalCostShare({totalCostCents,quantity,alreadyReturnedQuantity,returnedQuantity}={}){
 requireValue(integer(totalCostCents,0,Number.MAX_SAFE_INTEGER)&&qty(quantity)&&integer(alreadyReturnedQuantity,0,quantity)&&qty(returnedQuantity)&&alreadyReturnedQuantity+returnedQuantity<=quantity);
 const share=n=>(BigInt(totalCostCents)*BigInt(n)+BigInt(Math.floor(quantity/2)))/BigInt(quantity);
 return Number(share(alreadyReturnedQuantity+returnedQuantity)-share(alreadyReturnedQuantity));
}

// restocked must be the final canonical refund result, never an unchecked UI
// request. Damaged/not-restocked units do not reverse the original estimated cost.
export function recordedRefundCost({line,alreadyReturnedQuantity,returnedQuantity,restocked}={}){
 requireValue(object(line)&&qty(line.quantity)&&typeof restocked==='boolean');validateCost(line.cost,line.quantity);
 requireValue(integer(alreadyReturnedQuantity,0,line.quantity)&&qty(returnedQuantity)&&alreadyReturnedQuantity+returnedQuantity<=line.quantity);
 if(line.cost.status==='unknown')return {status:'unknown',reason:'original_cost_unknown',disposition:restocked?'restocked':'not_restocked'};
 const allocatedCostCents=allocateOriginalCostShare({totalCostCents:line.cost.totalCostCents,quantity:line.quantity,alreadyReturnedQuantity,returnedQuantity});
 return {status:'known',basis:'catalog_estimate',allocatedCostCents,restockCreditCents:restocked?allocatedCostCents:0,disposition:restocked?'restocked':'not_restocked'};
}
