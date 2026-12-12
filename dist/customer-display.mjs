const $=id=>document.getElementById(id);
const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
const qty=value=>new Intl.NumberFormat('en-US',{maximumFractionDigits:3}).format(value);
let idleTimer=null;
let activeConfirmId=null;
let activeRatesId=null;
let hasSignatureStroke=false;
let channel=null;

function clearSignature(){
  const canvas=$('display-signature');
  if(!canvas)return;
  const ctx=canvas.getContext('2d');
  if(ctx)ctx.clearRect(0,0,canvas.width,canvas.height);
  hasSignatureStroke=false;
}

function resetToIdle(){
  clearTimeout(idleTimer);idleTimer=null;
  activeConfirmId=null;
  activeRatesId=null;
  $('display-idle').hidden=false;
  $('display-sale').hidden=true;
  if($('display-confirm'))$('display-confirm').hidden=true;
  if($('display-rates'))$('display-rates').hidden=true;
  $('display-lines').replaceChildren();
  clearSignature();
}

function setField(id,text){
  const node=$(id);
  if(!node)return;
  const clean=typeof text==='string'?text.trim():'';
  node.textContent=clean;
  node.hidden=!clean;
}

function renderAddressConfirm(value){
  if(typeof value.requestId!=='string'||!value.requestId.trim())return;
  clearTimeout(idleTimer);idleTimer=null;
  activeConfirmId=value.requestId.slice(0,80);
  $('display-business').textContent=typeof value.businessName==='string'&&value.businessName.trim()?value.businessName.slice(0,100):'Welcome';
  $('display-idle').hidden=true;
  $('display-sale').hidden=true;
  $('display-confirm').hidden=false;
  $('confirm-recipient-name').textContent=(typeof value.recipientName==='string'&&value.recipientName.trim()?value.recipientName:'Recipient').slice(0,100);
  setField('confirm-recipient-company',typeof value.recipientCompany==='string'?value.recipientCompany.slice(0,100):'');
  const lines=Array.isArray(value.streetLines)?value.streetLines.filter(l=>typeof l==='string'&&l.trim()):[];
  $('confirm-street').textContent=(lines[0]||'').slice(0,140);
  setField('confirm-street2',lines.slice(1).join(', ').slice(0,140));
  $('confirm-city-state-zip').textContent=(typeof value.cityStateZip==='string'?value.cityStateZip:'').slice(0,140);
  $('confirm-country').textContent=(typeof value.country==='string'?value.country:'United States').slice(0,80);
  setField('confirm-phone',typeof value.phone==='string'&&value.phone.trim()?`Phone: ${value.phone.trim().slice(0,30)}`:'');
  const metaParts=[];
  if(typeof value.senderName==='string'&&value.senderName.trim())metaParts.push(`From: ${value.senderName.trim().slice(0,80)}`);
  if(typeof value.packageSummary==='string'&&value.packageSummary.trim())metaParts.push(value.packageSummary.trim().slice(0,120));
  if(typeof value.serviceSummary==='string'&&value.serviceSummary.trim())metaParts.push(value.serviceSummary.trim().slice(0,120));
  setField('confirm-meta',metaParts.join(' · '));
  const detailParts=[];
  if(typeof value.declaredValueSummary==='string'&&value.declaredValueSummary.trim())detailParts.push(value.declaredValueSummary.trim().slice(0,120));
  if(typeof value.packingLabel==='string'&&value.packingLabel.trim())detailParts.push(value.packingLabel.trim().slice(0,80));
  const termsDetail=$('confirm-terms-detail');
  if(termsDetail)termsDetail.textContent=detailParts.length?`(${detailParts.join(' · ')})`:'';
  if($('confirm-hazmat'))$('confirm-hazmat').checked=false;
  if($('confirm-terms'))$('confirm-terms').checked=false;
  clearSignature();
  const resultEl=$('confirm-result');
  if(resultEl){resultEl.hidden=true;resultEl.textContent='';resultEl.classList.remove('is-declined');}
  if($('confirm-approve'))$('confirm-approve').disabled=false;
  if($('confirm-decline'))$('confirm-decline').disabled=false;
}

function renderRateOptions(value){
  if(typeof value.requestId!=='string'||!value.requestId.trim()||!Array.isArray(value.options)||!value.options.length)return;
  const requestId=value.requestId.slice(0,80);
  const expiresAt=Number.isFinite(value.expiresAt)?value.expiresAt:null;
  if(expiresAt!==null&&expiresAt<=Date.now())return;
  clearTimeout(idleTimer);idleTimer=null;
  if(expiresAt!==null)idleTimer=setTimeout(resetToIdle,expiresAt-Date.now());
  activeConfirmId=null;
  activeRatesId=requestId;
  $('display-business').textContent=typeof value.businessName==='string'&&value.businessName.trim()?value.businessName.slice(0,100):'Welcome';
  $('display-idle').hidden=true;
  $('display-sale').hidden=true;
  if($('display-confirm'))$('display-confirm').hidden=true;
  const ratesSection=$('display-rates');
  if(!ratesSection)return;
  ratesSection.hidden=false;
  if($('rates-sub')){
    const dest=typeof value.destinationSummary==='string'&&value.destinationSummary.trim()?`Shipping to ${value.destinationSummary.trim().slice(0,120)} · `:'';
    $('rates-sub').textContent=`${dest}Prices shown before any applicable sales tax.`;
  }
  const grid=$('rates-grid');
  const resultEl=$('rates-result');
  if(resultEl){resultEl.hidden=true;resultEl.textContent='';}
  grid.replaceChildren();
  for(const opt of value.options.slice(0,6)){
    if(!opt||!Number.isSafeInteger(opt.totalCents)||opt.totalCents<=0)continue;
    const card=document.createElement('button');
    card.type='button';
    card.className='rate-choice-card'+(opt.badge==='Best Value'?' is-best':'');
    if(opt.badge){
      const b=document.createElement('span');
      b.className='rate-choice-badge';
      b.textContent=String(opt.badge).slice(0,30);
      card.append(b);
    }
    const carrier=document.createElement('span');
    carrier.className='rate-choice-carrier';
    carrier.textContent=String(opt.carrierName||opt.carrier||'Carrier').slice(0,40);
    const service=document.createElement('strong');
    service.className='rate-choice-service';
    service.textContent=String(opt.serviceName||'Shipping').slice(0,90);
    const eta=document.createElement('span');
    eta.className='rate-choice-eta';
    eta.textContent=String(opt.deliveryText||'').slice(0,80);
    const price=document.createElement('div');
    price.className='rate-choice-price';
    price.textContent=money(opt.totalCents);
    card.append(carrier,service,eta,price);
    card.addEventListener('click',()=>{
      if(activeRatesId!==requestId)return;
      if(expiresAt!==null&&expiresAt<=Date.now()){resetToIdle();return;}
      for(const btn of grid.querySelectorAll('.rate-choice-card')){
        btn.classList.toggle('is-selected',btn===card);
        btn.disabled=true;
      }
      const reply={
        schema:'shipsimple-display-rate-chosen-v1',
        requestId:activeRatesId,
        optionId:String(opt.optionId||''),
        carrier:String(opt.carrier||''),
        carrierName:String(opt.carrierName||''),
        serviceName:String(opt.serviceName||''),
        totalCents:opt.totalCents,
        chosenAt:Date.now()
      };
      try{channel?.postMessage(reply);}catch{}
      if(resultEl){
        resultEl.hidden=false;
        resultEl.textContent=`Selected ${reply.carrierName} ${reply.serviceName} (${money(reply.totalCents)}) — letting the clerk know!`;
      }
      clearTimeout(idleTimer);
      idleTimer=setTimeout(resetToIdle,expiresAt===null?25000:Math.min(25000,expiresAt-Date.now()));
    });
    grid.append(card);
  }
}

function render(value){
  if(value?.schema==='shipsimple-display-rates-cancel-v1'){
    if(activeRatesId&&value.requestId===activeRatesId)resetToIdle();
    return;
  }
  if(value?.schema==='shipsimple-display-idle'){resetToIdle();return;}
  if(value?.schema==='shipsimple-display-address-confirm-v1'){renderAddressConfirm(value);return;}
  if(value?.schema==='shipsimple-display-rates-v1'){renderRateOptions(value);return;}
  if(value?.schema!=='shipsimple-display-v1'||value.currency!=='USD'||!Array.isArray(value.lines)||value.lines.length>200||!['subtotalCents','taxCents','totalCents'].every(key=>Number.isSafeInteger(value[key])&&value[key]>=0))return;
  clearTimeout(idleTimer);idleTimer=null;
  activeConfirmId=null;
  activeRatesId=null;
  $('display-business').textContent=typeof value.businessName==='string'?value.businessName.slice(0,100):'Welcome';
  if($('display-confirm'))$('display-confirm').hidden=true;
  if($('display-rates'))$('display-rates').hidden=true;
  $('display-idle').hidden=value.lines.length>0;$('display-sale').hidden=value.lines.length===0;$('display-lines').replaceChildren();
  for(const line of value.lines){if(typeof line.name!=='string'||typeof line.quantity!=='number'||!Number.isFinite(line.quantity)||line.quantity<=0||line.quantity>1000000||!Number.isSafeInteger(line.subtotalCents)||line.subtotalCents<0)continue;const row=document.createElement('div');row.className='display-line';const name=document.createElement('div'),title=document.createElement('strong'),quantity=document.createElement('small'),amount=document.createElement('strong');title.textContent=line.name.slice(0,150);quantity.textContent=`Quantity: ${qty(line.quantity)}`;name.append(title,quantity);if(Number.isSafeInteger(line.discountCents)&&line.discountCents>0){const saved=document.createElement('small');saved.className='display-line-discount';saved.textContent=`You saved ${money(line.discountCents)}`;name.append(saved);}amount.textContent=money(line.subtotalCents);row.append(name,amount);$('display-lines').append(row);}
  $('display-lines').scrollTop=$('display-lines').scrollHeight;
  for(const key of ['subtotal','tax','total'])$('display-'+key).textContent=money(value[key+'Cents']);
  const totalDiscount=Number.isSafeInteger(value.totalDiscountCents)&&value.totalDiscountCents>0?value.totalDiscountCents:0;
  if($('display-discount-row')){$('display-discount-row').hidden=!totalDiscount;$('display-discount').textContent='-'+money(totalDiscount);}
  const showTendered=value.paid===true&&Number.isSafeInteger(value.tenderedCents)&&value.tenderedCents>0;
  if($('display-tendered-row')){$('display-tendered-row').hidden=!showTendered;$('display-tendered').textContent=showTendered?money(value.tenderedCents):'';}
  const showChange=value.paid===true&&Number.isSafeInteger(value.changeCents)&&value.changeCents>0;
  if($('display-change-row')){$('display-change-row').hidden=!showChange;$('display-change').textContent=showChange?money(value.changeCents):'';}
  $('display-title').textContent=value.paid===true?'Thank you':'Your items';$('display-total-label').textContent=value.paid===true?'Paid total':'Total';$('display-paid').hidden=value.paid!==true;$('display-receipt').textContent=typeof value.receiptNumber==='string'?value.receiptNumber.slice(0,100):'';
  if(value.paid===true&&value.lines.length>0)idleTimer=setTimeout(resetToIdle,180000);
}

function setupSignaturePad(){
  const canvas=$('display-signature');
  if(!canvas)return;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  let drawing=false;
  const pos=e=>{
    const rect=canvas.getBoundingClientRect();
    return {
      x:(e.clientX-rect.left)*(canvas.width/Math.max(1,rect.width)),
      y:(e.clientY-rect.top)*(canvas.height/Math.max(1,rect.height))
    };
  };
  canvas.addEventListener('pointerdown',e=>{
    drawing=true;
    canvas.setPointerCapture?.(e.pointerId);
    const p=pos(e);
    ctx.beginPath();
    ctx.moveTo(p.x,p.y);
    ctx.lineWidth=3.2;
    ctx.lineCap='round';
    ctx.lineJoin='round';
    ctx.strokeStyle='#0f172a';
  });
  canvas.addEventListener('pointermove',e=>{
    if(!drawing)return;
    const p=pos(e);
    ctx.lineTo(p.x,p.y);
    ctx.stroke();
    hasSignatureStroke=true;
  });
  const end=()=>{drawing=false;};
  canvas.addEventListener('pointerup',end);
  canvas.addEventListener('pointercancel',end);
  $('confirm-sig-clear')?.addEventListener('click',clearSignature);

  const sendResponse=confirmed=>{
    if(!activeConfirmId)return;
    const hazmatOk=$('confirm-hazmat')?$('confirm-hazmat').checked===true:true;
    const termsOk=$('confirm-terms')?$('confirm-terms').checked===true:true;
    if(confirmed&&(!hazmatOk||!termsOk)){
      const resultEl=$('confirm-result');
      if(resultEl){
        resultEl.hidden=false;
        resultEl.classList.add('is-declined');
        resultEl.textContent='Please check both boxes above to confirm hazmat and shipping terms.';
      }
      return;
    }
    let signatureDataUrl='';
    if(confirmed&&hasSignatureStroke){
      try{signatureDataUrl=canvas.toDataURL('image/png');}catch{}
    }
    const payload={
      schema:'shipsimple-display-address-confirmed-v1',
      requestId:activeConfirmId,
      confirmed:Boolean(confirmed),
      signed:Boolean(confirmed&&hasSignatureStroke),
      hazmatConfirmed:Boolean(confirmed&&hazmatOk),
      termsAccepted:Boolean(confirmed&&termsOk),
      signatureDataUrl,
      confirmedAt:Date.now()
    };
    try{channel?.postMessage(payload);}catch{}
    const resultEl=$('confirm-result');
    if(resultEl){
      resultEl.hidden=false;
      resultEl.classList.toggle('is-declined',!confirmed);
      resultEl.textContent=confirmed
        ?(hasSignatureStroke?'Thank you! Address, hazmat & terms confirmed and signed.':'Thank you! Address, hazmat & terms confirmed.')
        :'Letting the counter staff know to update the address.';
    }
    if($('confirm-approve'))$('confirm-approve').disabled=true;
    if($('confirm-decline'))$('confirm-decline').disabled=true;
    clearTimeout(idleTimer);
    idleTimer=setTimeout(resetToIdle,confirmed?20000:12000);
  };
  $('confirm-approve')?.addEventListener('click',()=>sendResponse(true));
  $('confirm-decline')?.addEventListener('click',()=>sendResponse(false));
}

setupSignaturePad();
if(typeof BroadcastChannel==='function'){
  channel=new BroadcastChannel('shipsimple-customer-display');
  channel.addEventListener('message',event=>render(event.data));
  channel.postMessage({schema:'shipsimple-display-ready'});
}
