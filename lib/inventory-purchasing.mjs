import {deliveryStockResult} from '../dist/purchasing-quantity-core.mjs';
import {PREFERRED_SUPPLIER_LIMIT} from './purchasing-preferences.mjs';
import {canonicalPurchasingLine,normalizePurchasingCount} from './purchasing-quantity.mjs';
import {catalogItemById} from './catalog-lifecycle.mjs';
import {createHash} from 'node:crypto';
import {normalizeInventoryReceipt,validateRegisterState} from './register.mjs';

export const INVENTORY_PURCHASING_FORMAT='shipsimple-inventory-purchasing-v1';
export const MAX_INVENTORY_PURCHASING_BYTES=8*1024*1024;
export const MAX_INVENTORY_PURCHASING_PROTECTED_BYTES=12*1024*1024;
export class InventoryPurchasingError extends Error{constructor(code,message,status=400){super(message);this.name='InventoryPurchasingError';this.code=code;this.status=status;}}
export const purchasingFail=(code,message,status)=>{throw new InventoryPurchasingError(code,message,status);};
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
export const purchasingDigest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const purchasingId=value=>{if(typeof value!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value))purchasingFail('PURCHASING_INVALID','Use a valid saved record reference.');return value.toLowerCase();};
export const purchasingText=(value,label,max=300,required=false)=>{if(value===undefined||value===null)value='';if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f-\u009f<>]/.test(value)||required&&!value.trim())purchasingFail('PURCHASING_INVALID',`Enter ${label} using plain text.`);return value.trim().normalize('NFC');};
export const purchasingQuantity=(value,zero=false)=>{if(!Number.isSafeInteger(value)||value<(zero?0:1)||value>1000000)purchasingFail('PURCHASING_QUANTITY','Enter a whole quantity from '+(zero?'0':'1')+' to 1,000,000.');return value;};
export const purchasingMoney=value=>{if(!Number.isSafeInteger(value)||value<0||value>100000000)purchasingFail('PURCHASING_COST_REQUIRED','Enter the actual unit cost in dollars and cents. Blank costs are not free.');return value;};
export function purchasingTotal(lines){const total=lines.reduce((sum,line)=>sum+BigInt(line.quantity)*BigInt(purchasingMoney(line.unitCostCents)),0n);if(total>1000000000n)purchasingFail('PURCHASING_TOTAL_TOO_LARGE','The order exceeds the saved cost limit. Split it into smaller orders.');return Number(total);}
export function normalizeSupplier(value){return {name:purchasingText(value.name,'the supplier name',100,true),contact:purchasingText(value.contact,'the supplier contact',100),phone:purchasingText(value.phone,'the supplier phone',40),email:purchasingText(value.email,'the supplier email',150),address:purchasingText(value.address,'the supplier address',300),reference:purchasingText(value.reference,'the store’s supplier reference',100),active:value.active!==false};}
export function normalizeOrderLines(values,{catalog,oldLines=[],owner=false}={}){
  if(!Array.isArray(values)||!values.length||values.length>100)purchasingFail('PURCHASING_LINES','Add 1–100 stock items.');const seen=new Set();
  return values.map(value=>{if(!object(value)||Object.keys(value).some(key=>!['itemId','quantity','unitCostCents','quantityEvidence'].includes(key)))purchasingFail('PURCHASING_LINES','Review the stock items and quantities.');value=canonicalPurchasingLine(value,{catalog,ordering:true});const itemId=purchasingId(value.itemId),item=catalog.items.find(row=>row.id===itemId);if(seen.has(itemId))purchasingFail('PURCHASING_LINES','Use one row for each stock item.');seen.add(itemId);if(!item?.active||!item.trackStock||!['products','packing'].includes(item.category))purchasingFail('PURCHASING_ITEM_UNAVAILABLE','Choose an active product or packing item with stock tracking turned on.',409);const previous=oldLines.find(line=>line.itemId===itemId);if(!owner&&value.unitCostCents!==undefined&&value.unitCostCents!==null)purchasingFail('PURCHASING_OWNER_REQUIRED','Only the owner can set supplier costs.',403);return {itemId,name:item.name,quantity:purchasingQuantity(value.quantity),unitCostCents:owner?(value.unitCostCents===null||value.unitCostCents===undefined?null:purchasingMoney(value.unitCostCents)):(previous?.unitCostCents??null),...(value.quantityEvidence?{quantityEvidence:value.quantityEvidence}:{})};}).sort((a,b)=>a.itemId.localeCompare(b.itemId));
}
export const initialInventoryPurchasingState=()=>({version:1,suppliers:[],orders:[],receipts:[],requests:[],audit:[]});
export function orderReceived(state, orderId) {
  const counts = new Map();
  for (const receipt of state.receipts) {
    if (receipt.orderId !== orderId) continue;
    for (const line of receipt.items) {
      const result = deliveryStockResult(receipt.status, line.quantity);
      if (result.confirmation === 'posted') counts.set(line.itemId, (counts.get(line.itemId) || 0) + result.addedUnits);
    }
  }
  return counts;
}
export function orderProgress(state,order){const counts=orderReceived(state,order.id);return order.lines.map(line=>({...line,receivedQuantity:counts.get(line.itemId)||0,remainingQuantity:line.quantity-(counts.get(line.itemId)||0)}));}
export function receivingBinding(receipt){return normalizeInventoryReceipt({receiptId:receipt.id,orderId:receipt.orderId,supplierId:receipt.supplierId,orderFingerprint:receipt.orderFingerprint,receiptFingerprint:receipt.fingerprint,items:receipt.items.map(({quantityEvidence,...line})=>line)});}
export function receiptContent(receipt){return {orderId:receipt.orderId,supplierId:receipt.supplierId,orderFingerprint:receipt.orderFingerprint,items:receipt.items,note:receipt.note,receivedAt:receipt.receivedAt,staff:receipt.staff};}
export function verifyInventoryProof(receipt,proof){if(!proof||JSON.stringify(receivingBinding(receipt))!==JSON.stringify(normalizeInventoryReceipt(proof))||proof.id!==receipt.id||!['posted','cancelled'].includes(proof.status)||proof.status==='posted'&&proof.requestId!==receipt.id||proof.status==='cancelled'&&(!receipt.voidRequest||proof.requestId!==receipt.voidRequest.id||proof.reason!==receipt.voidRequest.reason))purchasingFail('PURCHASING_RECEIPT_MISMATCH','This delivery does not match the protected inventory receipt. Ask the owner to review it.',409);return proof;}
const keys=(value,allowed)=>{if(!object(value)||Object.keys(value).some(key=>!allowed.includes(key)))throw Error('Unsupported record fields.');};
const instant=value=>{if(!Number.isSafeInteger(value)||value<0)throw Error('Invalid saved date.');};
const revision=value=>{if(!Number.isSafeInteger(value)||value<0)throw Error('Invalid revision.');};
const hash=value=>{if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))throw Error('Invalid saved fingerprint.');};
const unique=values=>new Set(values).size===values.length;
export function validateInventoryPurchasingSnapshot(state){
  try{
    keys(state,['version','suppliers','orders','receipts','requests','audit','preferredSupplierItems']);if(state.version!==1)throw Error();
    for(const [key,max]of [['suppliers',500],['orders',5000],['receipts',10000],['requests',20000],['audit',20000]])if(!Array.isArray(state[key])||state[key].length>max||!unique(state[key].map(row=>purchasingId(row.id))))throw Error();
    if(state.preferredSupplierItems!==undefined&&(!Array.isArray(state.preferredSupplierItems)||state.preferredSupplierItems.length>PREFERRED_SUPPLIER_LIMIT||!unique(state.preferredSupplierItems.map(row=>row.id))))throw Error();
    const suppliers=new Map(),orders=new Map();
    for(const row of state.suppliers){keys(row,['id','revision','name','contact','phone','email','address','reference','active','createdAt','updatedAt']);revision(row.revision);instant(row.createdAt);instant(row.updatedAt);if(row.updatedAt<row.createdAt||typeof row.active!=='boolean'||JSON.stringify(normalizeSupplier(row))!==JSON.stringify(Object.fromEntries(['name','contact','phone','email','address','reference','active'].map(key=>[key,row[key]]))))throw Error();suppliers.set(row.id,row);}
    for(const row of state.preferredSupplierItems||[]){keys(row,['id','itemId','supplierId','reference','active','revision','staff','createdAt','updatedAt']);if(purchasingId(row.id)!==purchasingId(row.itemId)||!suppliers.has(purchasingId(row.supplierId))||typeof row.active!=='boolean')throw Error();revision(row.revision);instant(row.createdAt);instant(row.updatedAt);if(row.updatedAt<row.createdAt)throw Error();purchasingText(row.reference,'preferred supplier reference',80);purchasingText(row.staff,'approving staff',100,true);}
    for(const row of state.orders){keys(row,['id','revision','number','supplierId','lines','note','status','createdAt','updatedAt','staff','approval','pendingReceiptId','cancellation']);revision(row.revision);instant(row.createdAt);instant(row.updatedAt);if(row.updatedAt<row.createdAt||!Number.isSafeInteger(row.number)||row.number<1||!suppliers.has(purchasingId(row.supplierId))||!['draft','approved','partially_received','received','cancelled'].includes(row.status)||!Array.isArray(row.lines)||!row.lines.length||row.lines.length>100||!unique(row.lines.map(line=>line.itemId)))throw Error();purchasingText(row.note,'order note',500);purchasingText(row.staff,'staff name',100,true);
      for(const line of row.lines){keys(line,['itemId','name','quantity','unitCostCents','quantityEvidence','supplierReference']);purchasingId(line.itemId);purchasingText(line.name,'stock item name',100,true);purchasingQuantity(line.quantity);if(line.unitCostCents!==null)purchasingMoney(line.unitCostCents);if(line.supplierReference!==undefined)purchasingText(line.supplierReference,'saved supplier SKU',80);if(line.quantityEvidence!==undefined){const evidence=normalizePurchasingCount(line.quantityEvidence,{itemId:line.itemId,revalidate:false,ordering:true});if(JSON.stringify(evidence)!==JSON.stringify(line.quantityEvidence)||evidence.usableUnits!==line.quantity)throw Error();}}
      if(row.approval){keys(row.approval,['at','staff','supplier','lines','note','fingerprint','totalCostCents']);instant(row.approval.at);purchasingText(row.approval.staff,'approving staff',100,true);if(row.approval.at<row.createdAt||JSON.stringify(row.approval.lines)!==JSON.stringify(row.lines)||row.approval.note!==row.note||JSON.stringify(normalizeSupplier(row.approval.supplier))!==JSON.stringify(row.approval.supplier)||row.approval.totalCostCents!==purchasingTotal(row.lines)||row.approval.fingerprint!==purchasingDigest({orderId:row.id,supplierId:row.supplierId,supplier:row.approval.supplier,lines:row.lines,note:row.note}))throw Error();}
      if(!row.approval&&!['draft','cancelled'].includes(row.status)||row.approval&&row.status==='draft')throw Error();if(row.pendingReceiptId)purchasingId(row.pendingReceiptId);if(row.cancellation){keys(row.cancellation,['at','staff','reason']);instant(row.cancellation.at);purchasingText(row.cancellation.staff,'staff name',100,true);purchasingText(row.cancellation.reason,'cancellation reason',300,true);}if((row.status==='cancelled')!==!!row.cancellation)throw Error();orders.set(row.id,row);
    }
    if(!unique(state.orders.map(row=>row.number)))throw Error();
    const pending=new Map(),posted=new Map();
    for(const receipt of state.receipts){keys(receipt,['id','orderId','supplierId','orderFingerprint','items','note','receivedAt','staff','fingerprint','status','proof','voidRequest']);const order=orders.get(receipt.orderId);if(!order?.approval||receipt.supplierId!==order.supplierId||receipt.orderFingerprint!==order.approval.fingerprint||!['posting','voiding','posted','cancelled'].includes(receipt.status))throw Error();instant(receipt.receivedAt);if(receipt.receivedAt<order.approval.at)throw Error();purchasingText(receipt.note,'delivery note',500);purchasingText(receipt.staff,'staff name',100,true);if(receipt.fingerprint!==purchasingDigest(receiptContent(receipt)))throw Error();receivingBinding(receipt);
      if(receipt.status==='posting'||receipt.status==='voiding'){if(pending.has(order.id))throw Error();pending.set(order.id,receipt.id);}
      if(receipt.voidRequest){keys(receipt.voidRequest,['id','reason','at','staff']);purchasingId(receipt.voidRequest.id);purchasingText(receipt.voidRequest.reason,'cancellation reason',300,true);purchasingText(receipt.voidRequest.staff,'staff name',100,true);instant(receipt.voidRequest.at);}if(receipt.status==='voiding'&&!receipt.voidRequest)throw Error();
      if(receipt.proof){verifyInventoryProof(receipt,receipt.proof);if(receipt.status!==receipt.proof.status)throw Error();}else if(['posted','cancelled'].includes(receipt.status))throw Error();
      for(const line of receipt.items){if(line.quantityEvidence!==undefined){const evidence=normalizePurchasingCount(line.quantityEvidence,{itemId:line.itemId,revalidate:false});if(JSON.stringify(evidence)!==JSON.stringify(line.quantityEvidence)||evidence.usableUnits!==line.quantity||evidence.damagedUnits!==line.damagedQuantity)throw Error();}const original=order.lines.find(row=>row.itemId===line.itemId);if(!original||original.unitCostCents!==line.unitCostCents)throw Error();const key=order.id+':'+line.itemId,received=posted.get(key)||0;if(line.quantity+line.damagedQuantity>original.quantity-received)throw Error();if(receipt.status==='posted')posted.set(key,received+line.quantity);}
    }
    for(const order of state.orders){if((order.pendingReceiptId||undefined)!==pending.get(order.id))throw Error();if(order.approval&&order.status!=='cancelled'){const lines=orderProgress(state,order),delivered=state.receipts.some(row=>row.orderId===order.id&&row.status==='posted'),expected=lines.every(line=>line.remainingQuantity===0)?'received':delivered?'partially_received':'approved';if(order.status!==expected)throw Error();}if(order.status==='cancelled'&&order.pendingReceiptId)throw Error();}
    const targets={supplier_item_saved:state.preferredSupplierItems||[],supplier_saved:state.suppliers,order_saved:state.orders,order_approved:state.orders,order_cancelled:state.orders,delivery_counted:state.receipts,delivery_cancel_requested:state.receipts,delivery_posted:state.receipts,delivery_cancelled:state.receipts};
    for(const request of state.requests){keys(request,['id','fingerprint','kind','targetId','at']);hash(request.fingerprint);purchasingId(request.targetId);if(!targets[request.kind]?.some(row=>row.id===request.targetId)||['delivery_posted','delivery_cancelled'].includes(request.kind))throw Error();instant(request.at);}
    for(const row of state.audit){keys(row,['id','kind','targetId','at','staff','fingerprint']);if(!targets[row.kind]?.some(value=>value.id===row.targetId))throw Error();purchasingId(row.targetId);instant(row.at);purchasingText(row.staff,'staff name',100,true);hash(row.fingerprint);}
    if(Buffer.byteLength(JSON.stringify(state))>MAX_INVENTORY_PURCHASING_BYTES)throw Error();return state;
  }catch(error){if(error instanceof InventoryPurchasingError&&error.code==='PURCHASING_STORAGE_UNAVAILABLE')throw error;purchasingFail('PURCHASING_STORAGE_UNAVAILABLE','The protected supplier and stock-order records need review. Saved inventory has not been replaced.',500);}
}
export function validateInventoryPurchasingLinks({inventoryPurchasing,purchasing,registerState}){
  const state=validateInventoryPurchasingSnapshot(inventoryPurchasing??purchasing);validateRegisterState(registerState);const receipts=new Map(state.receipts.map(row=>[row.id,row]));
  for(const receipt of state.receipts){const proof=registerState.inventoryReceipts?.[receipt.id];if(proof)verifyInventoryProof(receipt,proof);if(receipt.proof&&JSON.stringify(receipt.proof)!==JSON.stringify(proof))purchasingFail('PURCHASING_BACKUP_MISMATCH','A delivery does not match its original inventory journal receipt.',409);}
  for(const proof of Object.values(registerState.inventoryReceipts||{})){const receipt=receipts.get(proof.id);if(!receipt)purchasingFail('PURCHASING_BACKUP_MISMATCH','An inventory delivery is missing its protected order record.',409);verifyInventoryProof(receipt,proof);}
  for(const preference of state.preferredSupplierItems||[])if(!catalogItemById(registerState,preference.itemId))purchasingFail('PURCHASING_BACKUP_MISMATCH','A preferred supplier reference lost its original product.',409);
  for(const order of state.orders)for(const line of order.lines)if(!catalogItemById(registerState,line.itemId))purchasingFail('PURCHASING_BACKUP_MISMATCH','A stock order references a missing catalog item.',409);return true;
}
/** The reader must resolve validated originals from one captured financial head.
 * Keep this distinct from the synchronous v3 snapshot validator: no partial hot
 * projection may be passed to that validator after cold storage is activated. */
export async function validateInventoryPurchasingLinksReader({inventoryPurchasing,purchasing,registerReader}){
  const state=validateInventoryPurchasingSnapshot(inventoryPurchasing??purchasing),receipts=new Map(state.receipts.map(row=>[row.id,row]));
  for(const receipt of state.receipts){const proof=await registerReader.get('inventoryReceipts',receipt.id);if(proof)verifyInventoryProof(receipt,proof);if(receipt.proof&&JSON.stringify(receipt.proof)!==JSON.stringify(proof))purchasingFail('PURCHASING_BACKUP_MISMATCH','A delivery does not match its original inventory journal receipt.',409);}
  for await(const page of registerReader.scan('inventoryReceipts'))for(const proof of page){const receipt=receipts.get(proof.id);if(!receipt)purchasingFail('PURCHASING_BACKUP_MISMATCH','An inventory delivery is missing its protected order record.',409);verifyInventoryProof(receipt,proof);}
  const {catalog}=await registerReader.working(),current=new Set(catalog.items.map(item=>item.id)),required=new Set([...(state.preferredSupplierItems||[]).map(row=>row.itemId),...state.orders.flatMap(order=>order.lines.map(line=>line.itemId))]);
  for(const itemId of required)if(!current.has(itemId)){const archived=await registerReader.get('retiredCatalogItems',itemId);if(!archived||archived.status!=='retired')purchasingFail('PURCHASING_BACKUP_MISMATCH','A stock order or preferred supplier references a missing catalog item.',409);}
  registerReader.checkAccess();return true;
}
export function purchasingWithoutCosts(value){if(Array.isArray(value))return value.map(purchasingWithoutCosts);if(!object(value))return value;return Object.fromEntries(Object.entries(value).filter(([key])=>!['unitCostCents','totalCostCents','totalAcceptedCostCents','proof','fingerprint','orderFingerprint','receiptFingerprint'].includes(key)).map(([key,item])=>[key,purchasingWithoutCosts(item)]));}
const cell=value=>{let text=String(value??'');if(/^[\s]*[=+@-]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';};
// The supplier and product names belong to the approved order, even when
// the current catalog or supplier directory has since changed.
export function createDeliveryExportLookup(state) {
  const orders = new Map((state?.orders || []).map(order => [order.id, order]));
  return (receipt, line) => {
    const order = orders.get(receipt.orderId);
    const {addedUnits, confirmation} = deliveryStockResult(receipt.status, line.quantity);
    return {
      orderNumber: order.number,
      supplierName: order.approval.supplier.name,
      itemName: order.approval.lines.find(item => item.itemId === line.itemId).name,
      confirmation,
      addedUnits,
      acceptedCostCents: addedUnits === null ? null : addedUnits * line.unitCostCents,
    };
  };
}

function receiptCsvRows(state) {
  const lookup = createDeliveryExportLookup(state);
  const withEvidence = state.receipts.some(receipt => receipt.items.some(line => line.quantityEvidence));
  const columns = ['Delivery ID', 'Order', 'Supplier', 'Status', 'Counted date', 'Item', 'Usable added',
    'Damaged not added', 'Unit cost cents', 'Accepted cost cents', 'Note', 'Staff', 'Usable counted', 'Stock confirmation'];
  if (withEvidence) columns.push('All individual units arrived', 'Counted cases', 'Individual units per case', 'Loose individual units');
  const rows = [columns];
  for (const receipt of state.receipts) {
    const countedAt = new Date(receipt.receivedAt).toISOString();
    for (const line of receipt.items) {
      const result = lookup(receipt, line);
      const row = [receipt.id, result.orderNumber, result.supplierName, receipt.status, countedAt, result.itemName,
        result.addedUnits, line.damagedQuantity, line.unitCostCents, result.acceptedCostCents,
        receipt.note, receipt.staff, line.quantity, result.confirmation];
      if (withEvidence) {
        const evidence = line.quantityEvidence;
        const cases = evidence?.mode === 'cases' ? evidence : null;
        row.push(evidence?.arrivedUnits, cases?.caseCount, cases?.unitsPerCase, cases?.looseUnits);
      }
      rows.push(row);
    }
  }
  return rows;
}

export function purchasingCsv(state,kind){validateInventoryPurchasingSnapshot(state);let rows;
  if(kind==='suppliers')rows=[['Supplier','Contact','Phone','Email','Address','Reference','Active'],...state.suppliers.map(row=>[row.name,row.contact,row.phone,row.email,row.address,row.reference,row.active?'yes':'no'])];
  else if(kind==='orders')rows=[['Order','Status','Supplier','Created','Approved','Item','Ordered quantity','Received usable','Remaining','Unit cost cents','Planned cost cents','Note'],...state.orders.flatMap(row=>orderProgress(state,row).map(line=>[row.number,row.status,row.approval?.supplier.name||state.suppliers.find(s=>s.id===row.supplierId)?.name,new Date(row.createdAt).toISOString(),row.approval?new Date(row.approval.at).toISOString():'',line.name,line.quantity,line.receivedQuantity,line.remainingQuantity,line.unitCostCents??'',line.unitCostCents===null?'':line.quantity*line.unitCostCents,row.note]))];
  else if(kind==='receipts')rows=receiptCsvRows(state);
  else purchasingFail('PURCHASING_EXPORT_NOT_FOUND','Choose suppliers, orders or deliveries to export.',404);

  if(kind==='orders'&&state.orders.some(order=>order.lines.some(line=>line.quantityEvidence||line.supplierReference))){rows[0].push('Ordered cases','Individual units per case','Extra individual units','Supplier SKU / reference');let index=1;for(const order of state.orders)for(const line of orderProgress(state,order)){const e=line.quantityEvidence;rows[index++].push(e?.mode==='cases'?e.caseCount:'',e?.mode==='cases'?e.unitsPerCase:'',e?.mode==='cases'?e.looseUnits:'',line.supplierReference||'');}}
  return {filename:'ShipSimple-'+kind+'.csv',csvText:'\uFEFF'+rows.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n'};
}
