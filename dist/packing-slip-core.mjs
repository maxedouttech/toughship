import {calculateBoxDimWeight} from './dim-weight-core.mjs';

function escapeHtml(value){
  return String(value??'')
    .replaceAll('&','&amp;')
    .replaceAll('<','&lt;')
    .replaceAll('>','&gt;')
    .replaceAll('"','&quot;')
    .replaceAll("'",'&#39;');
}

export function renderPackingBenchSlipHtml({businessName='ShipSimple',recipient={},packages=[],packingLines=[],serviceName='',notes='',createdAt=Date.now()}={}){
  const stamp=new Date(createdAt).toLocaleString();
  const destLine=[recipient.name,recipient.city,recipient.state,recipient.postalCode,recipient.country&&recipient.country!=='US'?recipient.country:''].filter(Boolean).join(' · ');
  const boxRows=(packages.length?packages:[{}]).map((box,index)=>{
    const dim=calculateBoxDimWeight(box);
    const lb=Number(box.weightLb||0),oz=Number(box.weightOz||0);
    const weightText=lb||oz?`${lb} lb${oz?` ${oz} oz`:''}`:'Weigh after packing';
    const sizeText=box.length&&box.width&&box.height?`${box.length} × ${box.width} × ${box.height} in`:'Measure after packing';
    const dimText=dim?`DIM: ${dim.upsFedexDimLb} lb (UPS/FedEx)${dim.uspsDimLb?` · ${dim.uspsDimLb} lb (USPS)`:''} · L+Girth ${dim.lengthPlusGirth}"`:'';
    const warns=(dim?.warnings||[]).map(w=>`<div class="warn">! ${escapeHtml(w.text)}</div>`).join('');
    return `<div class="box">
      <div class="box-title">Box ${index+1}</div>
      <div><strong>Dimensions:</strong> ${escapeHtml(sizeText)}</div>
      <div><strong>Weight:</strong> ${escapeHtml(weightText)}</div>
      ${dimText?`<div class="dim">${escapeHtml(dimText)}</div>`:''}
      ${warns}
    </div>`;
  }).join('');

  const materialsHtml=packingLines.length
    ? `<ul>${packingLines.map(l=>`<li><strong>${escapeHtml(l.quantity)} ×</strong> ${escapeHtml(l.name)}</li>`).join('')}</ul>`
    : `<p class="muted">No specific packing materials pre-selected — choose at packing bench.</p>`;

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Packing Bench Work Slip</title>
<style>
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;padding:5mm 5mm;font-family:'Segoe UI',system-ui,Arial,sans-serif;color:#0f172a;background:#fff;max-width:105mm;font-size:11.5px;line-height:1.38}
.banner{background:#0f172a;color:#fff;padding:6px 8px;border-radius:4px;margin-bottom:6px}
h1{font-size:14.5px;margin:0;letter-spacing:.05em;text-transform:uppercase;font-weight:800}
.sub{font-size:10.5px;color:#e2e8f0;margin:2px 0 0}
.meta{border:1px solid #cbd5e1;border-radius:4px;padding:5px 7px;background:#f8fafc;margin-bottom:6px}
.meta p{margin:2px 0}
h2{font-size:11px;text-transform:uppercase;letter-spacing:.06em;margin:8px 0 4px;border-bottom:1.5px solid #0f172a;padding-bottom:2px;font-weight:800}
.box{border:1px solid #334155;border-radius:4px;padding:6px 8px;margin-bottom:5px;break-inside:avoid}
.box-title{font-weight:800;font-size:12px;margin-bottom:2px;display:flex;justify-content:space-between}
.dim{font-size:10.5px;color:#1e293b;margin-top:2px;font-family:Consolas,monospace}
.warn{font-size:10.5px;font-weight:700;margin-top:3px;padding:2px 5px;border-left:3px solid #0f172a;background:#f1f5f9}
ul{margin:4px 0;padding-left:16px}
li{margin:2px 0}
.muted{color:#475569;font-style:italic;margin:4px 0}
.checks{display:grid;grid-template-columns:1fr 1fr;gap:4px 8px;margin-top:5px;font-size:11px}
.finish-grid{display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-top:8px;padding:6px 7px;border:1px solid #64748b;border-radius:4px;background:#f8fafc;font-size:10.5px;font-weight:600}
.footer{margin-top:8px;padding-top:5px;border-top:1px dashed #64748b;font-size:9.5px;color:#475569}
@page{size:4in 6in;margin:3mm}
</style></head><body>
<div class="banner"><h1>Packing Bench Work Slip</h1><p class="sub">${escapeHtml(businessName)} · ${escapeHtml(stamp)}</p></div>
<div class="meta">
  ${destLine?`<p><strong>Destination:</strong> ${escapeHtml(destLine)}</p>`:''}
  ${serviceName?`<p><strong>Target service:</strong> ${escapeHtml(serviceName)}</p>`:''}
  ${notes?`<p><strong>Notes:</strong> ${escapeHtml(notes)}</p>`:''}
</div>
<h2>Boxes (${packages.length||1})</h2>
${boxRows}
<h2>Packing materials</h2>
${materialsHtml}
<h2>Bench checklist</h2>
<div class="checks">
  <span>&#9744; 2" cushioning all sides</span>
  <span>&#9744; Double-boxed / fragile</span>
  <span>&#9744; H-taped top &amp; bottom</span>
  <span>&#9744; Final weight &amp; size verified</span>
</div>
<div class="finish-grid">
  <span>Packed by: ____________</span>
  <span>Final Wt: _______ lb</span>
  <span>Final L×W×H: ____×____×____</span>
  <span>Box SKU: ____________</span>
</div>
<p class="footer">Internal packing slip — not a shipping label or receipt. Return finished box to counter for final rate &amp; payment.</p>
</body></html>`;
}
