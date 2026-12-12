// Presentation only. The original input, value parser and payment checks stay in place.
const MONEY_SELECTORS=[
 '#declaredValue','#customsValue','#setting-flat','#store-flat','#fast-cash-received',
 '#amount-ups','#amount-fedex','#amount-dhl','#amount-usps',
 '[data-box-field="declaredValue"]',
 '#register-service-price','#register-cash-received','#register-split-check','#register-split-cash',
 '#register-till-opening','#register-till-amount','#register-till-counted','#register-opening-cash','#register-counted-cash',
 'input[id^="register-discount-"]:not([id^="register-discount-reason-"])',
 '#ri-item-price','#ri-item-cost','input[id^="ip-line-cost-"]',
 '.packing-catalog-item input[data-field="price"]','.packing-catalog-item input[data-field="cost"]',
 '#ca-invoice-payment-amount','input[id^="ca-price-"]',
 '#ms-plan-amount','#ms-storage-initial','#ms-storage-daily','#ms-correct-initial','#ms-correct-daily',
 '#pb-required','input[id^="pb-value-"]:not([type="date"]):not([type="checkbox"])',
 '#website-review-cost','#website-actual-cost','#website-recovered-cost','#website-recovered-box-cost',
 'input[id^="website-box-cost-"]',
 '#ops-actualInvoiceCostCents','#ops-carrierRefundCents','#ops-customerRefundCents','#ops-packingCostCents',
 'input[data-money="usd"]'
].join(',');
const APP_SCOPES='#package-form,#carrier-cards,#settings-dialog,#manager-dialog,#checkout-dialog,#register-dialog,#retail-inventory-dialog,#packing-manager-dialog,#ms-dialog,#ca-dialog,#ip-dialog,#pricing-dialog,#postage-balance-dialog,#operations-dialog,#website-guide-dialog,#mail-services-extras-dialog';
const UNIT=/(?:\(\$\)|\(USD\)|(?:^|\s)·\s*USD(?:\s|$))/;

/** Pad a valid dollar entry without rounding, adding separators or changing blank/invalid text. */
export function usdEntryText(value,{maxLength=-1}={}){
 const raw=String(value??''),text=raw.trim();
 if(!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(text))return raw;
 const [whole,fraction='']=text.split('.'),next=whole+'.'+fraction.padEnd(2,'0');
 if(maxLength>=0&&next.length>maxLength)return raw;
 return next;
}

export function initMoneyFields({root=document}={}){
 if(root.__shipSimpleMoneyFields)return root.__shipSimpleMoneyFields;
 const doc=root.ownerDocument||root,host=root.documentElement||root;
 if(!doc.getElementById('money-field-styles')){const css=doc.createElement('link');css.id='money-field-styles';css.rel='stylesheet';css.href=new URL('./money-fields.css',import.meta.url).href;doc.head.append(css);}
 const decorated=new WeakSet();let queued=false,stopped=false;
 function align(input){const prefix=input.closest('.usd-amount-field')?.querySelector(':scope > .usd-symbol');if(prefix&&input.offsetHeight>0)prefix.style.top=(input.offsetTop+input.offsetHeight/2)+'px';}
 const sizes=new ResizeObserver(entries=>{for(const entry of entries)align(entry.target);});
 function declaredCurrency(input){
  if(!input.closest(APP_SCOPES))return false;
  return [...(input.labels||[])].some(label=>{const copy=label.cloneNode(true);for(const child of copy.querySelectorAll('input,select,textarea,button,.field-error,.usd-symbol'))child.remove();return UNIT.test(copy.textContent||'');});
 }
 function eligible(input){return input instanceof HTMLInputElement&&['text','number'].includes(input.type)&&input.dataset.money!=='none'&&(input.matches(MONEY_SELECTORS)||declaredCurrency(input));}
 function decorate(input){
  if(!eligible(input)||decorated.has(input)||input.closest('.usd-amount-field,[data-money-wrapper]'))return;
  const wrapper=doc.createElement('span'),prefix=doc.createElement('span');wrapper.className='usd-amount-field';prefix.className='usd-symbol';prefix.textContent='$';prefix.setAttribute('aria-hidden','true');input.before(wrapper);wrapper.append(prefix);
  // An editor can already have restored its caret before this observer runs.
  // Moving the input atomically keeps focus and avoids triggering blur formatting.
  if (wrapper.moveBefore && input.isConnected) wrapper.moveBefore(input, null);
  else {
   const focused = doc.activeElement === input, start = input.selectionStart, end = input.selectionEnd;
   wrapper.append(input);
   if (focused && doc.activeElement !== input) {
    input.focus({preventScroll:true});
    if (Number.isInteger(start)) input.setSelectionRange(start, end);
   }
  }
  input.classList.add('usd-amount');
  // This does not become part of the input value or its accessible name.
  decorated.add(input);sizes.observe(input);align(input);
 }
 function refresh(){queued=false;if(stopped)return;for(const input of host.querySelectorAll('input'))decorate(input);}
 function queue(){if(!queued&&!stopped){queued=true;queueMicrotask(refresh);}}
 function onBlur(event){const input=event.target;if(!eligible(input)||input.disabled||input.readOnly)return;const next=usdEntryText(input.value,{maxLength:input.maxLength});if(next!==input.value)input.value=next;}
 root.addEventListener('focusout',onBlur);
 const observer=new MutationObserver(queue);observer.observe(host,{childList:true,subtree:true,attributes:true,attributeFilter:['id','type','data-money']});refresh();
 const controller={refresh,destroy(){stopped=true;observer.disconnect();sizes.disconnect();root.removeEventListener('focusout',onBlur);delete root.__shipSimpleMoneyFields;}};
 Object.defineProperty(root,'__shipSimpleMoneyFields',{value:controller,configurable:true});return controller;
}
