const VALID_CARRIERS=Object.freeze(['ups','fedex','usps','dhl']);
const CARRIER_LABELS=Object.freeze({ups:'UPS',fedex:'FedEx',usps:'USPS',dhl:'DHL Express'});
export const MAX_BATCH_DROPOFF_BOXES=25;

function escapeHtml(value){
  return String(value??'')
    .replaceAll('&','&amp;')
    .replaceAll('<','&lt;')
    .replaceAll('>','&gt;')
    .replaceAll('"','&quot;')
    .replaceAll("'",'&#39;');
}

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
    if(list.length>=20)throw new Error(`At most 20 ${CARRIER_LABELS[carrier]} boxes can be saved in one drop-off group.`);
    list.push(tracking);
  }
  return VALID_CARRIERS.filter(c=>byCarrier.has(c)).map(carrier=>({
    carrier,
    carrierLabel:CARRIER_LABELS[carrier],
    trackingNumbers:byCarrier.get(carrier),
    packageCount:byCarrier.get(carrier).length,
  }));
}

export function renderConsolidatedDropoffReceiptHtml({businessName='ShipSimple',businessAddress='',receivedAt=Date.now(),staffName='',customerName='',note='',records=[],paper='thermal'}={}){
  const thermal=paper==='thermal'||paper==='80mm';
  const totalBoxes=records.reduce((n,r)=>n+(r.packageCount||r.trackingNumbers?.length||0),0);
  const stamp=new Date(receivedAt).toLocaleString();
  const groupsHtml=records.map(r=>{
    const label=CARRIER_LABELS[r.carrier]||String(r.carrier||'Carrier').toUpperCase();
    const rows=(r.trackingNumbers||[]).map((t,i)=>`<li><span class="idx">${i+1}.</span> <code>${escapeHtml(t)}</code></li>`).join('');
    return `<section class="group"><h2>${escapeHtml(label)} (${r.trackingNumbers?.length||0})</h2><ol>${rows}</ol></section>`;
  }).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Drop-Off Custody Receipt</title>
<style>
*{box-sizing:border-box}
body{margin:0;padding:${thermal?'6mm 4mm':'16mm'};font-family:'Segoe UI',Arial,sans-serif;color:#111;background:#fff;width:${thermal?'80mm':'auto'};font-size:${thermal?'11px':'13px'};line-height:1.45}
h1{font-size:${thermal?'15px':'20px'};margin:0 0 4px}
.meta{margin:0 0 10px;padding-bottom:8px;border-bottom:1px dashed #666}
.meta p{margin:2px 0}
.group{margin:10px 0}
.group h2{font-size:${thermal?'12px':'15px'};margin:0 0 4px;border-bottom:1px solid #ccc;padding-bottom:2px}
ol{margin:0;padding-left:0;list-style:none}
li{margin:3px 0;word-break:break-all}
.idx{display:inline-block;min-width:18px;font-weight:700}
code{font-family:Consolas,monospace;font-size:${thermal?'10.5px':'12.5px'}}
.total{margin:12px 0 8px;padding:6px 8px;border:1px solid #222;font-weight:700;font-size:${thermal?'12px':'14px'}}
.disclaimer{margin-top:10px;padding-top:8px;border-top:1px dashed #666;font-size:${thermal?'9.5px':'11px'};color:#333}
@page{size:${thermal?'80mm auto':'letter'};margin:${thermal?'2mm':'12mm'}}
</style></head><body>
<h1>${escapeHtml(businessName)}</h1>
<div class="meta">
${businessAddress?`<p>${escapeHtml(businessAddress)}</p>`:''}
<p><strong>Prepaid Drop-Off Custody Receipt</strong></p>
<p>Received: ${escapeHtml(stamp)}</p>
${customerName?`<p>Customer: ${escapeHtml(customerName)}</p>`:''}
${staffName?`<p>Received by: ${escapeHtml(staffName)}</p>`:''}
${note?`<p>Note: ${escapeHtml(note)}</p>`:''}
</div>
<div class="total">Total packages received: ${totalBoxes} (${records.length} carrier group${records.length===1?'':'s'})</div>
${groupsHtml}
<p class="disclaimer">This receipt confirms store custody of the scanned prepaid packages above. Carrier acceptance occurs when the carrier scans the parcel; any retailer refund is decided by the retailer.</p>
</body></html>`;
}
