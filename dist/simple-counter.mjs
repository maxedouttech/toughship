import {getContext} from './connected.mjs';
import {getCarrierComparisonQuotes,getManualSelection,getPackageSnapshot} from './app.mjs';
import {formatMoney} from './quote-core.mjs';

const $=id=>document.getElementById(id);
const node=(tag,text,css)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(css)el.className=css;return el;};
let initialized=false,prices,manual,tools,lowest;

function move(el,parent){if(el&&el.parentElement!==parent)parent.append(el);}
function simplifyQuoteCard(card){
  if(card.querySelector('.simple-manual-fields'))return;
  const fields=card.querySelector('.carrier-fieldset');if(!fields)return;
  const details=node('details',undefined,'simple-manual-fields');details.append(node('summary','Edit this price by hand'));
  for(const el of [...fields.children])if(el.tagName!=='LEGEND'&&!el.classList.contains('carrier-bottom'))details.append(el);
  fields.prepend(details);
}
function refresh(){
  if(!initialized)return;
  const context=getContext(),website=!context.automatic;
  document.body.classList.toggle('simple-website-counter',website);
  const quotes=getCarrierComparisonQuotes(),valid=quotes.filter(quote=>quote.valid);
  const shipmentReady=getPackageSnapshot().ready;let shown=0;
  for(const card of document.querySelectorAll('.carrier-card')){
    simplifyQuoteCard(card);
    const quote=valid.find(item=>card.id==='card-'+item.carrier);
    const automaticPanel=card.querySelector('[data-auto-carrier][data-matched="true"]');
    const offered=shipmentReady&&automaticPanel&&!automaticPanel.hidden,displayReady=!!quote||!!offered;if(displayReady)shown++;
    const quoteStatus=card.querySelector('[data-auto-carrier]>p:first-of-type');if(quote&&quoteStatus)quoteStatus.textContent=`All ${quote.packageCount} ${quote.packageCount===1?'box':'boxes'} · store markup included`;
    const edit=card.querySelector('.simple-manual-fields');
    // Reparenting a field while someone types can interrupt their keystrokes.
    if(!card.contains(document.activeElement)&&!(card.parentElement===prices&&edit?.open)){
      if((offered||quote?.source.endsWith('_auto'))&&card.parentElement!==prices&&edit)edit.open=false;
      move(card,displayReady?prices:manual);
    }
    if(edit){edit.querySelector('summary').textContent=displayReady?'Edit this price by hand':'Enter service and carrier price';if(!displayReady&&card.parentElement===manual&&manual.open)edit.open=true;}
  }
  prices.hidden=!shown&&!prices.contains(document.activeElement)&&!prices.querySelector('.simple-manual-fields[open]');
  const selection=getManualSelection()||context.selected;
  const amounts=valid.map(quote=>quote.customerTotalCents).filter(Number.isSafeInteger);
  lowest.hidden=!!selection||!website||!amounts.length;
  if(!lowest.hidden){lowest.querySelector('strong').textContent=formatMoney(Math.min(...amounts));lowest.querySelector('p').textContent=valid.length===1?'Price includes your store markup. Choose this service below.':'Includes your store markup. Choose the service the customer wants.';}
  $('price-empty').classList.toggle('simple-has-prices',!lowest.hidden);
  $('price-empty').querySelector('p').textContent=shown?'Choose a shipping service below to see the customer total.':'Enter the package details. Shipping prices load automatically.';
  const instruction=$('carrier-instructions');if(website&&instruction)instruction.textContent='Prices load automatically. Choose the service the customer wants.';
  document.querySelector('.carriers-panel h2').textContent='Shipping prices';
  if(website)document.querySelector('.intro-copy').textContent='Enter the addresses and boxes. Prices appear automatically.';
  if(website)$('price-content').querySelector('.pos-note').textContent='Collect this total in Silver, then choose Buy & print labels.';
  const submit=document.querySelector('#package-form .form-actions');if(submit)submit.hidden=website;
  if($('quote-entry'))move($('quote-entry'),prices.parentElement);
  // Keep the quiet status above results, including when the helper loads later.
  if($('quote-entry')&&$('quote-entry').nextElementSibling!==prices)prices.before($('quote-entry'));
  for(const el of [document.querySelector('.carrier-section-actions'),$('dhl-auto-sync'),document.querySelector('.counter-connection-details'),$('search-mode')])move(el,tools);
  for(const label of document.querySelectorAll('.package-box .box-value')){
    if(label.firstChild?.nodeType===Node.TEXT_NODE)label.firstChild.textContent='Contents value ($) ';
    const input=label.querySelector('input');if(input)input.placeholder='Value of items inside';
  }
}

export function initSimpleCounter(){
  if(initialized||!getContext().state)return;initialized=true;
  document.body.classList.add('simple-counter');
  const panel=document.querySelector('.carriers-panel');
  prices=node('div',undefined,'simple-price-options');prices.id='simple-price-options';
  manual=node('details',undefined,'simple-manual-options');manual.id='simple-manual-options';manual.append(node('summary','Enter a carrier price by hand'));
  const manualHelp=node('p','Use this only when an automatic price is unavailable. Enter the carrier’s final total for every box.','field-hint');manual.append(manualHelp);
  tools=node('details',undefined,'simple-counter-tools');tools.id='simple-counter-tools';tools.append(node('summary','More options & manager setup'));
  panel.append(prices,manual,tools);
  manual.addEventListener('toggle',()=>{if(manual.open)for(const edit of manual.querySelectorAll('.simple-manual-fields'))edit.open=true;});
  panel.addEventListener('focusout',()=>queueMicrotask(refresh));
  panel.addEventListener('toggle',refresh,true);
  $('confirm-reset').addEventListener('click',()=>{manual.open=false;tools.open=false;for(const edit of panel.querySelectorAll('.simple-manual-fields'))edit.open=false;refresh();});
  lowest=node('div',undefined,'simple-lowest-price');lowest.id='simple-lowest-price';lowest.hidden=true;lowest.append(node('span','Customer prices from'),node('strong',''),node('p',''));
  $('price-empty').before(lowest);
  $('price-empty').querySelector('strong').textContent='Your price will appear here.';
  $('price-empty').querySelector('p').textContent='Enter the package details. Shipping prices load automatically.';
  document.querySelector('#package-title').textContent='Customer, address & boxes';
  document.querySelector('#package-title').nextElementSibling.textContent='Fill in each section below.';
  document.querySelector('.price-panel .receipt-subtitle').textContent='Store markup is included.';
  for(const [parentId,beginId,completeId,copyId]of [['price-content','website-begin-button','manual-complete-button','copy-total'],['auto-price-content','website-auto-begin-button','auto-manual-complete-button','auto-copy-total']]){
    const parent=$(parentId),begin=$(beginId),complete=$(completeId);
    if(begin)$(copyId).after(begin);
    if(complete){
      const already=node('details',undefined,'simple-already-shipped');already.append(node('summary','Already bought and printed the labels?'));
      const note=complete.previousElementSibling;if(note?.textContent.startsWith('Already bought and printed'))note.remove();
      already.append(complete);parent.append(already);
    }
  }
  const recipient=document.querySelector('.people-recipient');
  if(recipient){const saved=node('details',undefined,'simple-customer-options');saved.append(node('summary','Saved recipients'));for(const el of [document.querySelector('.recipient-search-wrap'),document.querySelector('.customer-save-row')])move(el,saved);recipient.append(saved);}
  for(const el of [document.querySelector('.counter-manager-tools'),document.querySelector('.counter-tools'),document.querySelector('.shipment-history-strip')])move(el,tools);
  const ticket=document.querySelector('.counter-ticket');if(ticket){ticket.querySelector('p').textContent='Add the Silver receipt number after payment.';$('price-content').append(ticket);}
  for(const event of ['shipsimple:quote-entry-ready','shipsimple:state','shipsimple:carrier-price-status','shipsimple:carrier-quotes-changed','shipsimple:selection','shipsimple:manual-selection','shipsimple:boxes-changed'])document.addEventListener(event,refresh);
  refresh();
  document.dispatchEvent(new CustomEvent('shipsimple:simple-ready'));
}
