const $=id=>document.getElementById(id);
const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
const qty=value=>new Intl.NumberFormat('en-US',{maximumFractionDigits:3}).format(value);
let idleTimer=null;
function resetToIdle(){clearTimeout(idleTimer);idleTimer=null;$('display-idle').hidden=false;$('display-sale').hidden=true;$('display-lines').replaceChildren();}
function render(value){
  if(value?.schema==='shipsimple-display-idle'){resetToIdle();return;}
  if(value?.schema!=='shipsimple-display-v1'||value.currency!=='USD'||!Array.isArray(value.lines)||value.lines.length>200||!['subtotalCents','taxCents','totalCents'].every(key=>Number.isSafeInteger(value[key])&&value[key]>=0))return;
  clearTimeout(idleTimer);idleTimer=null;
  $('display-business').textContent=typeof value.businessName==='string'?value.businessName.slice(0,100):'Welcome';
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
if(typeof BroadcastChannel==='function'){const channel=new BroadcastChannel('shipsimple-customer-display');channel.addEventListener('message',event=>render(event.data));channel.postMessage({schema:'shipsimple-display-ready'});}
