import {financialLinkReader,financialLinkPages,checkFinancialLinks} from './financial-link-reader.mjs';
import {catalogItemById} from './catalog-lifecycle.mjs';
import {createHash} from 'node:crypto';

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const invalid=()=>{throw Error('The invoice stock proof does not match its saved invoice.');};

export function customerInvoiceStockItems(invoice){
  const grouped=new Map();
  for(const line of invoice.lines){
    if(line.source?.kind!=='catalog')continue;
    const row={itemId:line.source.itemId,quantity:line.quantity,unitPriceCents:line.unitPriceCents,trackStock:line.source.trackStock===true};
    if(!uuid.test(row.itemId)||!Number.isSafeInteger(row.quantity)||row.quantity<1||!Number.isSafeInteger(row.unitPriceCents)||row.unitPriceCents<0)invalid();
    const prior=grouped.get(row.itemId);
    if(prior){if(prior.unitPriceCents!==row.unitPriceCents||prior.trackStock!==row.trackStock)invalid();prior.quantity+=row.quantity;if(!Number.isSafeInteger(prior.quantity)||prior.quantity>1000000)invalid();}
    else grouped.set(row.itemId,row);
  }
  return [...grouped.values()].sort((a,b)=>a.itemId.localeCompare(b.itemId));
}

export function customerInvoiceFingerprint(invoice){
  const keys=['id','number','customerId','customer','business','lines','subtotalCents','taxCents','totalCents','taxSnapshotId','taxRules','optionsFingerprint','catalogRevision','preparedDate','dueDate','note','createdAt'];
  return createHash('sha256').update(JSON.stringify(Object.fromEntries(keys.map(key=>[key,invoice[key]])))).digest('hex');
}

export function validateCustomerInvoiceStockProof(invoice,proof){
  const keys=['invoiceId','invoiceFingerprint','taxSnapshotId','status','items','createdAt','stockReserved',...(proof?.status==='released'?['releasedAt']:[])];
  if(!proof||typeof proof!=='object'||Object.keys(proof).some(key=>!keys.includes(key))||Object.keys(proof).length!==keys.length||proof.invoiceId!==invoice.id||proof.invoiceFingerprint!==invoice.invoiceFingerprint||proof.invoiceFingerprint!==customerInvoiceFingerprint(invoice)||proof.taxSnapshotId!==invoice.taxSnapshotId||!['reserved','released'].includes(proof.status)||typeof proof.stockReserved!=='boolean'||proof.status==='reserved'&&!proof.stockReserved||!Number.isSafeInteger(proof.createdAt)||proof.createdAt<invoice.createdAt||!same(proof.items,customerInvoiceStockItems(invoice))||proof.status==='released'&&(!Number.isSafeInteger(proof.releasedAt)||proof.releasedAt<proof.createdAt))invalid();
  return structuredClone(proof);
}

export function validateCustomerInvoiceRegisterStockLinks(snapshot,registerState){
  const invoices=new Map(snapshot.invoices.map(row=>[row.id,row]));
  for(const name of ['invoiceStockReservations','invoiceStockReleases'])for(const record of Object.values(registerState[name]||{})){
    const invoice=invoices.get(record.invoiceId);
    if(!invoice?.invoiceFingerprint||record.invoiceFingerprint!==invoice.invoiceFingerprint||record.taxSnapshotId!==invoice.taxSnapshotId||!same(record.items,customerInvoiceStockItems(invoice)))invalid();
  }
  for(const invoice of snapshot.invoices){
    for(const line of invoice.lines||[])if(line.source?.kind==='catalog'&&!catalogItemById(registerState,line.source.itemId))invalid();
    if(!invoice.invoiceFingerprint)continue;
    if(invoice.invoiceFingerprint!==customerInvoiceFingerprint(invoice))invalid();
    const reserve=registerState.invoiceStockReservations?.[invoice.id],release=registerState.invoiceStockReleases?.[invoice.id];
    if(invoice.status==='issued'&&!reserve||invoice.status==='void'&&!release)invalid();
    if(release&&!['voiding','void'].includes(invoice.status))invalid();
    if(invoice.inventoryProof){
      const expected={invoiceId:invoice.id,invoiceFingerprint:invoice.invoiceFingerprint,taxSnapshotId:invoice.taxSnapshotId,status:invoice.inventoryProof.status,items:customerInvoiceStockItems(invoice),createdAt:reserve?.createdAt??release?.createdAt,stockReserved:!!reserve,...(invoice.inventoryProof.status==='released'?{releasedAt:release?.createdAt}:{})};
      if(!same(expected,invoice.inventoryProof)||invoice.inventoryProof.status==='reserved'&&!reserve)invalid();
    }
  }
  return snapshot;
}

/** Same links as the v3 validator, read from one immutable head in bounded pages. */
export async function validateCustomerInvoiceRegisterStockLinksReader({snapshot,registerReader}={}){
  const reader=financialLinkReader(registerReader),invoices=new Map(snapshot.invoices.map(row=>[row.id,row]));
  for(const name of ['invoiceStockReservations','invoiceStockReleases'])for await(const page of financialLinkPages(reader,name))for(const record of page){const invoice=invoices.get(record.invoiceId);if(!invoice?.invoiceFingerprint||record.invoiceFingerprint!==invoice.invoiceFingerprint||record.taxSnapshotId!==invoice.taxSnapshotId||!same(record.items,customerInvoiceStockItems(invoice)))invalid();}
  const working=await reader.working();checkFinancialLinks(reader);const active=new Set(working.catalog.items.map(row=>row.id)),retired=new Set();
  for(const invoice of snapshot.invoices){
    for(const line of invoice.lines||[])if(line.source?.kind==='catalog'&&!active.has(line.source.itemId)&&!retired.has(line.source.itemId)){const record=await reader.get('retiredCatalogItems',line.source.itemId);checkFinancialLinks(reader);if(!record||record.status!=='retired')invalid();retired.add(line.source.itemId);}
    if(!invoice.invoiceFingerprint)continue;if(invoice.invoiceFingerprint!==customerInvoiceFingerprint(invoice))invalid();
    const reserve=await reader.get('invoiceStockReservations',invoice.id),release=await reader.get('invoiceStockReleases',invoice.id);checkFinancialLinks(reader);
    if(invoice.status==='issued'&&!reserve||invoice.status==='void'&&!release||release&&!['voiding','void'].includes(invoice.status))invalid();
    if(invoice.inventoryProof){const expected={invoiceId:invoice.id,invoiceFingerprint:invoice.invoiceFingerprint,taxSnapshotId:invoice.taxSnapshotId,status:invoice.inventoryProof.status,items:customerInvoiceStockItems(invoice),createdAt:reserve?.createdAt??release?.createdAt,stockReserved:!!reserve,...(invoice.inventoryProof.status==='released'?{releasedAt:release?.createdAt}:{})};if(!same(expected,invoice.inventoryProof)||invoice.inventoryProof.status==='reserved'&&!reserve)invalid();}
  }
  checkFinancialLinks(reader,{current:true});return snapshot;
}
