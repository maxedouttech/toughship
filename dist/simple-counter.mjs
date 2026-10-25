import {getContext} from './connected.mjs';
import {getCarrierComparisonQuotes,getManualSelection,clearQuotes,copyText,announce} from './app.mjs';
import {formatMoney} from './quote-core.mjs';
import {initSenderSection} from './sender-ui.mjs';
import {COUNTER_PROFILE,isCounterCarrierActive,carrierPortal} from './counter-profile.mjs';

const $=id=>document.getElementById(id);
const node=(tag,text,css)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(css)el.className=css;return el;};
let initialized=false,prices,manual,tools,lowest;
const activeNames=()=>COUNTER_PROFILE.activeCarriers.map(id=>id==='fedex'?'FedEx':id==='ups'?'UPS':id);
function move(el,parent){if(el&&el.parentElement!==parent)parent.append(el);}

// The hosted preview shares the intake layout, without local address-book or
// record APIs. Existing inputs and validation remain the single quote model.
function previewIntake(){
  if(getContext().state||document.querySelector('.counter-recipient'))return;
  const route=document.querySelector('.route-fields'),destination=$('destination-details');
  if(!route||!destination)return;
  const recipient=node('section',undefined,'counter-recipient');recipient.setAttribute('aria-labelledby','counter-recipient-title');
  recipient.append(node('div',undefined,'counter-section-heading'));
  const contacts=node('div',undefined,'counter-contact-grid');
  for(const[key,label,type,max]of [['name','Recipient name','text',70],['phone','Recipient phone','tel',25]]){
    const wrap=node('label',label),input=node('input');input.id='counter-recipient-'+key;input.type=type;input.maxLength=max;input.autocomplete='off';input.disabled=$('weightLb').disabled;wrap.append(input);contacts.append(wrap);
  }
  recipient.append(contacts);route.before(recipient);
  const save=node('div',undefined,'customer-save-row');save.hidden=true;destination.after(save);destination.hidden=false;
  initSenderSection({onChange:clearQuotes,copy:copyText,announce});
  if($('weightLb').disabled)for(const input of document.querySelectorAll('.shipping-people input,.shipping-people select'))input.disabled=true;
}
function updateHelp(){
  const guide=$('help-dialog')?.querySelector('.guide-list');if(!guide)return;guide.replaceChildren();
  for(const[title,description]of [
    ['Enter the shipment','Enter the customer, delivery address and every packed box.'],
    ['Get the carrier cost',`Open ${activeNames().join(' or ')} using the button on its card. Enter the service and what the carrier charges the store, before your markup.`],
    ['Charge and finish','Use the customer total in Silver. After payment, complete labels in the store’s usual shipping system. The Windows app can save the finished shipment and tracking.']
  ]){const li=node('li'),body=node('div');body.append(node('strong',title),node('p',description));li.append(node('b',String(guide.children.length+1)),body);guide.append(li);}
}
function refresh(){
  if(!initialized)return;
  const context=getContext(),website=!context.state||!context.automatic;
  document.body.classList.toggle('simple-website-counter',website);
  const valid=getCarrierComparisonQuotes().filter(quote=>isCounterCarrierActive(quote.carrier)&&quote.valid);
  for(const card of document.querySelectorAll('.carrier-card')){
    const carrier=card.id.replace(/^card-/,''),active=isCounterCarrierActive(carrier);card.hidden=!active;
    move(card,active?prices:manual);
    const portal=carrierPortal(carrier),link=card.querySelector('.carrier-link');
    if(active&&portal&&link){link.href=portal.url;link.textContent=portal.label+' ↗';link.setAttribute('aria-label',portal.label+' in a new tab');}
    const serviceHint=card.querySelector('.service-picker-hint');if(active&&serviceHint)serviceHint.textContent='Choose the service shown by your shipping system.';
    const label=card.querySelector('.group-total-label');if(label)label.textContent='Carrier cost before store markup (USD)';
    const amount=$('amount-'+carrier);if(amount)amount.setAttribute('aria-label',`${carrier==='fedex'?'FedEx':carrier==='ups'?'UPS':carrier} carrier cost before store markup`);
    const basis=card.querySelector('.quote-basis');
    if(basis&&!basis.closest('.simple-rate-details')){const details=node('details',undefined,'simple-rate-details');details.append(node('summary','Rate type (optional)'));basis.before(details);details.append(basis);}
  }
  prices.hidden=false;
  const selection=getManualSelection()||context.selected;
  const amounts=valid.map(quote=>quote.customerTotalCents).filter(Number.isSafeInteger);
  lowest.hidden=!!selection||!website||!amounts.length;
  if(!lowest.hidden){lowest.querySelector('strong').textContent=formatMoney(Math.min(...amounts));lowest.querySelector('p').textContent='Store markup is included. Choose the service the customer wants.';}
  $('price-empty').classList.toggle('simple-has-prices',!lowest.hidden);
  $('price-empty').querySelector('p').textContent='Enter the carrier cost below, then choose Use this price.';
  $('carrier-instructions').textContent='Open a carrier, enter its service and carrier cost, then choose Use this price.';
  document.querySelector('.carriers-panel h2').textContent='Shipping prices';
  document.querySelector('.intro-copy').textContent=`${activeNames().join(' and ')}. Enter the carrier cost to see the customer price.`;
  if($('price-content').querySelector('.pos-note'))$('price-content').querySelector('.pos-note').textContent=selection?.carrier==='fedex'?'Collect this total in Silver. Complete labels in the store’s usual FedEx shipping system, then save the finished shipment here.':'Collect this total in Silver, then finish the shipping labels.';
  const start=$('website-begin-button');if(start)start.hidden=!!selection&&!COUNTER_PROFILE.guidedLabelCarriers.includes(selection.carrier);
  const autoStart=$('website-auto-begin-button');if(autoStart&&selection&&!COUNTER_PROFILE.guidedLabelCarriers.includes(selection.carrier))autoStart.hidden=true;
  const submit=document.querySelector('#package-form .form-actions');if(submit)submit.hidden=website;
  for(const el of [document.querySelector('.carrier-section-actions'),$('quote-entry'),$('dhl-auto-sync'),document.querySelector('.counter-connection-details'),$('search-mode')])move(el,tools);
  if(!document.querySelector('.carrier-section-actions'))move($('copy-package'),tools);
  if($('dhl-auto-sync'))$('dhl-auto-sync').hidden=true;
  for(const label of document.querySelectorAll('.package-box .box-value')){
    if(label.firstChild?.nodeType===Node.TEXT_NODE)label.firstChild.textContent='Contents value ($) ';
    const input=label.querySelector('input');if(input)input.placeholder='Value of items inside';
  }
  updateHelp();
}

export function initSimpleCounter(){
  if(initialized)return;initialized=true;
  document.body.classList.add('simple-counter','simple-launch-profile');previewIntake();
  const panel=document.querySelector('.carriers-panel');
  prices=node('div',undefined,'simple-price-options');prices.id='simple-price-options';
  manual=node('div');manual.id='simple-manual-options';manual.hidden=true;
  tools=node('details',undefined,'simple-counter-tools');tools.id='simple-counter-tools';tools.append(node('summary','More options & manager setup'));
  const costNote=node('p','Enter what the carrier charges the store, before your markup. If a price already includes your markup, do not add it again.','simple-cost-note');costNote.id='simple-cost-note';
  panel.append(costNote,prices,manual,tools);
  lowest=node('div',undefined,'simple-lowest-price');lowest.id='simple-lowest-price';lowest.hidden=true;lowest.append(node('span','Customer prices from'),node('strong',''),node('p',''));
  $('price-empty').before(lowest);$('price-empty').querySelector('strong').textContent='Your customer price';
  document.querySelector('#package-title').textContent='Customer, address & boxes';
  document.querySelector('#package-title').nextElementSibling.textContent='Fill in each section below.';
  document.querySelector('.price-panel .receipt-subtitle').textContent='Store markup is included.';
  for(const[parentId,beginId,completeId,copyId]of [['price-content','website-begin-button','manual-complete-button','copy-total'],['auto-price-content','website-auto-begin-button','auto-manual-complete-button','auto-copy-total']]){
    const parent=$(parentId),begin=$(beginId),complete=$(completeId);
    if(begin)$(copyId).after(begin);
    if(complete){const already=node('details',undefined,'simple-already-shipped');already.append(node('summary','Save a finished shipment'));const note=complete.previousElementSibling;if(note?.textContent.startsWith('Already bought and printed'))note.remove();already.append(complete);parent.append(already);}
  }
  const recipient=document.querySelector('.people-recipient'),search=document.querySelector('.recipient-search-wrap');
  if(recipient&&search){const saved=node('details',undefined,'simple-customer-options');saved.append(node('summary','Saved recipients'));for(const el of [search,document.querySelector('.customer-save-row')])move(el,saved);recipient.append(saved);}
  for(const el of [document.querySelector('.counter-manager-tools'),document.querySelector('.counter-tools'),document.querySelector('.shipment-history-strip'),document.querySelector('.connection-note')])move(el,tools);
  const ticket=document.querySelector('.counter-ticket');if(ticket){ticket.querySelector('p').textContent='Add the Silver receipt number after payment.';$('price-content').append(ticket);}
  for(const event of ['shipsimple:quote-entry-ready','shipsimple:state','shipsimple:carrier-price-status','shipsimple:carrier-quotes-changed','shipsimple:selection','shipsimple:manual-selection','shipsimple:boxes-changed','shipsimple:invalidate'])document.addEventListener(event,refresh);
  const mode=$('mode-select');if(getContext().state&&!COUNTER_PROFILE.automaticQuotes&&mode&&mode.value!=='manual'){mode.value='manual';mode.dispatchEvent(new Event('change',{bubbles:true}));}
  refresh();document.dispatchEvent(new CustomEvent('shipsimple:simple-ready'));updateHelp();
}
