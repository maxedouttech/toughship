const $=id=>document.getElementById(id);
const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
function render(value){
  if(value?.schema!=='shipsimple-display-v1'||value.currency!=='USD'||!Array.isArray(value.lines)||value.lines.length>200||!['subtotalCents','taxCents','totalCents'].every(key=>Number.isSafeInteger(value[key])&&value[key]>=0))return;
  $('display-business').textContent=typeof value.businessName==='string'?value.businessName.slice(0,100):'Welcome';
  $('display-idle').hidden=value.lines.length>0;$('display-sale').hidden=value.lines.length===0;$('display-lines').replaceChildren();
  for(const line of value.lines){if(typeof line.name!=='string'||!Number.isSafeInteger(line.quantity)||line.quantity<1||!Number.isSafeInteger(line.subtotalCents)||line.subtotalCents<0)continue;const row=document.createElement('div');row.className='display-line';const name=document.createElement('div'),title=document.createElement('strong'),quantity=document.createElement('small'),amount=document.createElement('strong');title.textContent=line.name.slice(0,150);quantity.textContent=`Quantity: ${line.quantity}`;name.append(title,quantity);amount.textContent=money(line.subtotalCents);row.append(name,amount);$('display-lines').append(row);}
  for(const key of ['subtotal','tax','total'])$('display-'+key).textContent=money(value[key+'Cents']);
  $('display-title').textContent=value.paid===true?'Thank you':'Your items';$('display-total-label').textContent=value.paid===true?'Paid total':'Total';$('display-paid').hidden=value.paid!==true;$('display-receipt').textContent=typeof value.receiptNumber==='string'?value.receiptNumber.slice(0,100):'';
}
if(typeof BroadcastChannel==='function'){const channel=new BroadcastChannel('shipsimple-customer-display');channel.addEventListener('message',event=>render(event.data));channel.postMessage({schema:'shipsimple-display-ready'});}
