import {RegisterError} from './register.mjs';

const fail=(code,message)=>{throw new RegisterError(code,message,409);};
const unavailable=()=>fail('REGISTER_RETIRE_REFERENCE_CHECK_REQUIRED','Open Items & stock again so ShipSimple can check current stock orders, invoices and packing links before retiring this item.');

// Only fresh, preloaded canonical snapshots belong here. This function must stay
// synchronous: the register runs it again immediately before its protected save.
export function assertCatalogRetirementReferences(itemId,{purchasing,accounts,packing}={}){
  if(typeof itemId!=='string'||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(itemId)||!Array.isArray(purchasing?.orders)||!Array.isArray(purchasing?.receipts)||!Array.isArray(accounts?.invoices)||!Array.isArray(accounts?.charges)||!Array.isArray(packing?.items))unavailable();
  for(const receipt of purchasing.receipts){
    if(!Array.isArray(receipt.items)||!['posting','voiding','posted','cancelled'].includes(receipt.status))unavailable();
    if(['posting','voiding'].includes(receipt.status)&&receipt.items.some(line=>line.itemId===itemId))fail('REGISTER_RETIRE_PENDING_DELIVERY','Finish or cancel the pending delivery in Orders & stock before retiring this item. Its delivery history will be kept.');
  }
  for(const order of purchasing.orders){
    if(!Array.isArray(order.lines)||!['draft','approved','partially_received','received','cancelled'].includes(order.status))unavailable();
    if(order.lines.some(line=>line.itemId===itemId)&&(order.pendingReceiptId||!['received','cancelled'].includes(order.status)))fail('REGISTER_RETIRE_OPEN_ORDER','Finish or cancel the open stock order in Orders & stock before retiring this item. Completed orders and supplier history will be kept.');
  }
  for(const invoice of accounts.invoices){
    if(!Array.isArray(invoice.lines)||!['issuing','issued','voiding','void'].includes(invoice.status))unavailable();
    if(!invoice.lines.some(line=>line.source?.kind==='catalog'&&line.source.itemId===itemId)||invoice.status==='void')continue;
    if(['issuing','voiding'].includes(invoice.status))fail('REGISTER_RETIRE_PENDING_INVOICE','Finish saving or cancelling this item’s invoice in Customers & invoices before retiring it.');
    const paid=accounts.charges.filter(charge=>charge.invoiceId===invoice.id&&charge.status==='paid').reduce((sum,charge)=>sum+charge.sourceTax?.totalCents,0);
    if(!Number.isSafeInteger(paid)||!Number.isSafeInteger(invoice.totalCents)||paid<0||paid>invoice.totalCents)unavailable();
    if(paid<invoice.totalCents||accounts.charges.some(charge=>charge.invoiceId===invoice.id&&charge.status==='pending'))fail('REGISTER_RETIRE_UNPAID_INVOICE','Finish payment or cancel this item’s unpaid invoice in Customers & invoices before retiring it. Saved invoices and receipts will be kept.');
  }
  for(const item of packing.items){
    if(typeof item.enabled!=='boolean')unavailable();
    if(item.enabled&&item.inventoryItemId===itemId)fail('REGISTER_RETIRE_PACKING_LINK','Open Packing items & prices and remove this stock link or stop using that packing option before retiring this item.');
  }
  return true;
}
