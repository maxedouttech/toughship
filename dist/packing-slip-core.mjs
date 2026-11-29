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
*{box-sizing:border-box}
body{margin:0;padding:8mm 6mm;font-family:'Segoe UI',Arial,sans-serif;color:#111;background:#fff;max-width:110mm;font-size:12px;line-height:1.4}
h1{font-size:16px;margin:0 0 2px;letter-spacing:.03em;text-transform:uppercase}
.sub{font-size:11px;color:#444;margin:0 0 8px;border-bottom:2px solid #111;padding-bottom:6px}
.meta p{margin:2px 0}
h2{font-size:12.5px;text-transform:uppercase;letter-spacing:.04em;margin:10px 0 5px;border-bottom:1px solid #999;padding-bottom:2px}
.box{border:1px solid #444;border-radius:4px;padding:6px 8px;margin-bottom:6px}
.box-title{font-weight:800;font-size:13px;margin-bottom:2px}
.dim{font-size:11px;color:#222;margin-top:2px}
.warn{font-size:11px;font-weight:700;margin-top:3px;padding:2px 4px;border-left:3px solid #111;background:#f2f2f2}
ul{margin:4px 0;padding-left:18px}
li{margin:2px 0}
.muted{color:#555;font-style:italic;margin:4px 0}
.checks{display:grid;grid-template-columns:1fr 1fr;gap:4px 8px;margin-top:6px;font-size:11.5px}
.footer{margin-top:10px;padding-top:6px;border-top:1px dashed #666;font-size:10px;color:#444}
@page{size:4in 6in;margin:4mm}
</style></head><body>
<h1>Packing Bench Work Slip</h1>
<p class="sub">${escapeHtml(businessName)} · ${escapeHtml(stamp)}</p>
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
<p class="footer">Internal packing slip — not a shipping label or receipt. Return finished box to counter for final rate &amp; payment.</p>
</body></html>`;
}
