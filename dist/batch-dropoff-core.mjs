import {escapeHtml} from './print-text.mjs';
import {receiptPaperFormat} from './receipt-paper.mjs';

const VALID_CARRIERS=Object.freeze(['ups','fedex','usps','dhl']);
const CARRIER_LABELS=Object.freeze({ups:'UPS',fedex:'FedEx',usps:'USPS',dhl:'DHL Express'});
export const MAX_BATCH_DROPOFF_BOXES=25;
export const MAX_BOXES_PER_CARRIER=20;

/** Groups scanned mixed-carrier drop-offs into canonical per-carrier payloads. */
export function groupBatchDropoffs(items=[]){
  if(!Array.isArray(items)||!items.length)throw new Error('Scan at least one box before receiving.');
  if(items.length>MAX_BATCH_DROPOFF_BOXES)throw new Error(`Batch drop-off accepts up to ${MAX_BATCH_DROPOFF_BOXES} boxes at a time.`);
  const seen=new Set();
  const byCarrier=new Map();
  for(const item of items){
    const carrier=String(item?.carrier||'').toLowerCase();
    const tracking=String(item?.trackingNumber||'').trim().toUpperCase();
    if(!VALID_CARRIERS.includes(carrier))throw new Error('Choose UPS, FedEx, USPS, or DHL for every scanned box.');
    if(!tracking)throw new Error('Every scanned box needs a tracking number.');
    const key=tracking.replace(/[ -]/g,'');
    if(seen.has(key))throw new Error(`Duplicate tracking number: ${tracking}`);
    seen.add(key);
    let list=byCarrier.get(carrier);
    if(!list){list=[];byCarrier.set(carrier,list);}
    if(list.length>=MAX_BOXES_PER_CARRIER)throw new Error(`At most ${MAX_BOXES_PER_CARRIER} ${CARRIER_LABELS[carrier]} boxes fit in one batch. Finish this batch and start another for the next box.`);
    list.push(tracking);
  }
  return VALID_CARRIERS.filter(c=>byCarrier.has(c)).map(carrier=>({
    carrier,
    carrierLabel:CARRIER_LABELS[carrier],
    trackingNumbers:byCarrier.get(carrier),
    packageCount:byCarrier.get(carrier).length,
  }));
}

// Once reception starts, every carrier has its own immutable request. The
// status and saved record travel with that request across a lock or retry.
export function prepareBatchDropoffs(items,{customerName,note,staff}){
  return groupBatchDropoffs(items).map(({carrier,trackingNumbers,packageCount})=>({
    request:{
      requestKey:crypto.randomUUID(),retailer:'other',carrier,trackingNumbers,packageCount,
      customerName:customerName.trim(),note:note.trim(),staff:staff.trim(),returnLabelConfirmed:true,
    },
    status:'ready',record:null,
  }));
}

export async function receiveBatchDropoffs(groups,{api,current,onSaved}){
  for(const group of groups){
    if(!current())return;
    if(group.record)continue;
    const {request}=group;
    let record;
    if(group.status==='unknown'){
      const result=await api('/api/operations/returns/requests/'+request.requestKey,undefined,'GET');
      if(!current())return;
      // Only an explicit "not found" permits another send. A failed or
      // malformed lookup says nothing about the outcome of the first write.
      if(result?.record!==null&&!result?.record?.id)throw Error('Could not check the saved drop-off.');
      record=result.record;
    }
    if(!record){
      // A suspend during the write snapshots this state before the reply.
      group.status='unknown';
      try{
        const result=await api('/api/operations/returns',request);
        if(!current())return;
        record=result?.record;
      }catch(error){
        if(!current())return;
        if(error.status>=400&&error.status<500)group.status='rejected';
        throw error;
      }
    }
    if(!record?.id)throw Error('Could not confirm the saved drop-off.');
    group.record=record;
    group.status='saved';
    onSaved(group);
  }
}

export function renderConsolidatedDropoffReceiptHtml({businessName='ToughShip',businessAddress='',receivedAt,staffName='',customerName='',note='',records=[],paper='thermal'}={}){
  const {thermal,size,margin,width}=receiptPaperFormat(paper==='thermal'?'80mm':paper);
  const totalBoxes=records.reduce((n,r)=>n+(r.packageCount||r.trackingNumbers?.length||0),0);
  const stamps=records.map(r=>{
    const at=r.createdAt??receivedAt;
    return Number.isFinite(at)?new Date(at).toLocaleString():'Time unavailable';
  });
  const commonTime=new Set(stamps).size===1;
  const groupsHtml=records.map((r,index)=>{
    const label=CARRIER_LABELS[r.carrier]||String(r.carrier||'Carrier').toUpperCase();
    const rows=(r.trackingNumbers||[]).map((t,i)=>`<li><span class="idx">${i+1}.</span> <code>${escapeHtml(t)}</code></li>`).join('');
    const time=commonTime?'':`<p><strong>Received:</strong> ${escapeHtml(stamps[index])}</p>`;
    return `<section class="group"><h2>${escapeHtml(label)} (${r.trackingNumbers?.length||0})</h2>${time}<ol>${rows}</ol></section>`;
  }).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Drop-Off Custody Receipt</title>
<style>
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;padding:${thermal?'2mm':'0'};font-family:'Segoe UI',system-ui,Arial,sans-serif;color:#0f172a;background:#fff;width:${width||'auto'};font-size:${thermal?'11px':'13px'};line-height:1.45;overflow-wrap:anywhere}
.head{border-bottom:2px solid #0f172a;padding-bottom:6px;margin-bottom:8px}
h1{font-size:${thermal?'15px':'20px'};font-weight:850;letter-spacing:-.02em;margin:0 0 2px}
.badge{display:inline-block;margin-top:4px;padding:2px 7px;background:#0f172a;color:#fff;font-size:${thermal?'9.5px':'11px'};font-weight:800;letter-spacing:.06em;text-transform:uppercase;border-radius:3px}
.meta{margin:0 0 10px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:4px;background:#f8fafc}
.meta p{margin:2px 0}
.group{margin:10px 0;break-inside:avoid}
.group h2{font-size:${thermal?'11.5px':'14px'};margin:0 0 4px;padding:3px 6px;background:#f1f5f9;border-left:3px solid #0f172a;text-transform:uppercase;letter-spacing:.04em}
ol{margin:0;padding-left:0;list-style:none}
li{margin:3px 0;padding:2px 4px;border-bottom:1px dotted #cbd5e1;word-break:break-all}
.idx{display:inline-block;min-width:18px;font-weight:700;color:#475569}
code{font-family:Consolas,'Courier New',monospace;font-size:${thermal?'10.5px':'12.5px'};font-weight:600}
.total{margin:10px 0;padding:7px 9px;border:1.5px solid #0f172a;border-radius:4px;background:#f8fafc;font-weight:800;font-size:${thermal?'12px':'14px'}}
.disclaimer{margin-top:10px;padding:7px 8px;border:1px dashed #64748b;border-radius:4px;font-size:${thermal?'9.5px':'11px'};color:#334155;line-height:1.4}
@page{size:${size};margin:${margin}}
</style></head><body>
<div class="head"><h1>${escapeHtml(businessName)}</h1>${businessAddress?`<div>${escapeHtml(businessAddress)}</div>`:''}<span class="badge">Prepaid Drop-Off Custody Receipt</span></div>
<div class="meta">
${commonTime?`<p><strong>Received:</strong> ${escapeHtml(stamps[0])}</p>`:''}
${customerName?`<p><strong>Customer:</strong> ${escapeHtml(customerName)}</p>`:''}
${staffName?`<p><strong>Received by:</strong> ${escapeHtml(staffName)}</p>`:''}
${note?`<p><strong>Note:</strong> ${escapeHtml(note)}</p>`:''}
</div>
<div class="total">Total packages received: ${totalBoxes} (${records.length} carrier group${records.length===1?'':'s'})</div>
${groupsHtml}
<p class="disclaimer">This receipt confirms store custody of the scanned prepaid packages above. Carrier acceptance occurs when the carrier scans the parcel; any retailer refund is decided by the retailer.</p>
</body></html>`;
}
