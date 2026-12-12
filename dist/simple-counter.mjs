import {getContext,openManager} from './connected.mjs';
import {getCarrierComparisonQuotes,getManualSelection,clearQuotes,copyText,announce,validateCounterFields,manualCarrierPackagingCompatible} from './app.mjs';
import {formatMoney} from './quote-core.mjs';
import {initSenderSection,validateSenderFields} from './sender-ui.mjs';
import {packageLabel,packageDetailsLines,getPackageInputs,packageField} from './packages-ui.mjs';
import {computeNextCounterStep} from './easy-mode-core.mjs';
import {COUNTER_PROFILE,isCounterCarrierActive,carrierPortal} from './counter-profile.mjs';
import {displayServiceName} from './service-label.mjs';
import {deliveryAddressNeedsReview} from './shipping-assistance-ui.mjs';
import {validateCustomsEntry} from './customs-entry.mjs';
import {validatePackagingEntry} from './packaging-ui.mjs';

const $=id=>document.getElementById(id);
const node=(tag,text,css)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(css)el.className=css;return el;};
const move=(el,parent)=>{if(el&&parent&&el.parentElement!==parent)parent.append(el);};
let initialized=false,activeStep=0,prices,manual,tools,lowest,addresses,boxes,stepNav,next,back,status,manualPackagingNote;
const STEPS=['Addresses','Boxes','Prices & payment'];
const DETAILS=['Enter both addresses. ZIP codes can fill in the city and state.','Enter the weight and outside measurements for each packed box.','Choose a shipping service, then take payment.'];
function previewIntake(){
  if(getContext().state||document.querySelector('.counter-recipient'))return;
  const route=document.querySelector('.route-fields'),destination=$('destination-details');if(!route||!destination)return;
  const recipient=node('section',undefined,'counter-recipient');recipient.setAttribute('aria-labelledby','counter-recipient-title');recipient.append(node('div',undefined,'counter-section-heading'));
  const contacts=node('div',undefined,'counter-contact-grid');
  for(const[key,label,type,max]of [['name','Recipient name','text',70],['phone','Recipient phone','tel',25]]){const wrap=node('label',label),input=node('input');input.id='counter-recipient-'+key;input.type=type;input.maxLength=max;input.autocomplete='off';input.disabled=$('weightLb').disabled;wrap.append(input);contacts.append(wrap);}
  recipient.append(contacts);route.before(recipient);const save=node('div',undefined,'customer-save-row');save.hidden=true;destination.after(save);destination.hidden=false;initSenderSection({onChange:clearQuotes,copy:copyText,announce});
  if($('weightLb').disabled)for(const input of document.querySelectorAll('.shipping-people input,.shipping-people select'))input.disabled=true;
}
function selectedQuote(){const ctx=getContext();return ctx.state&&ctx.automatic?ctx.selected:getManualSelection();}
const manualCarrierAllowed=manualCarrierPackagingCompatible;
function fieldError(input,message){input.setAttribute('aria-invalid','true');let error=$(input.id+'-error');if(!error){error=node('span',undefined,'field-error');error.id=input.id+'-error';input.after(error);input.setAttribute('aria-describedby',error.id);}error.textContent=message;error.dataset.counterRequiredMessage=message;}
function checkAddresses(){
  if(deliveryAddressNeedsReview()){
    setStep(0);
    const review=$('delivery-address-check');review?.querySelector('button:not([disabled])')?.focus();
    review?.scrollIntoView({block:'center'});announce('Review the delivery address suggestion, then continue.');return false;
  }
  const sender=validateSenderFields({show:true,focus:false});
  if(!sender.valid){
    const field=Object.keys(sender.errors)[0];
    setStep(0);
    ($(`${field}-review-keep`)?.getClientRects().length?$(`${field}-review-keep`):$(field))?.focus();
    announce(sender.message||'Finish the customer’s name, phone and return address.');return false;
  }
  let missing=null;for(const[id,message]of requiredAddressFields()){const input=$(id);if(input&&!input.value.trim()){fieldError(input,message);missing??=input;}}
  if(missing){setStep(0);missing.focus();announce('Finish the highlighted address fields.');return false;}return true;
}
function requiredAddressFields(){
  const northAmerican=['US','CA'].includes($('country').value);
  return [
    ['counter-sender-name','Enter the customer’s full name.'],['counter-sender-phone','Enter the customer’s phone number.'],
    ['counter-sender-zip','Enter the return ZIP code.'],['counter-sender-city','Enter the return city.'],
    ['counter-sender-state','Enter the return state.'],['counter-sender-street','Enter the return street address.'],
    ['counter-recipient-name','Enter the recipient’s full name.'],['counter-recipient-phone','Enter the recipient’s phone number.'],
    ...(northAmerican?[['destination','Enter the destination postal code.']]:[]),['destinationCity','Enter the delivery city.'],
    ...(northAmerican?[['destinationState','Enter the destination state or province.']]:[]),['destinationStreet','Enter the delivery street address.'],
  ];
}

function readGuide(){
  const ctx=getContext();
  const missing=activeStep===0 && requiredAddressFields().find(([id])=>$(id) && !$(id).value.trim());
  return computeNextCounterStep({
    step:activeStep+1,
    missingAddress:missing && {id:missing[0],message:missing[1]},
    boxes:activeStep===1 ? getPackageInputs() : [],
    automatic:Boolean(ctx.state && ctx.automatic),
    hasSelectedQuote:Boolean(selectedQuote()),
  });
}

function focusGuideTarget(guide){
  const automatic=Boolean(getContext().state && getContext().automatic);
  const candidates=activeStep===0 ? [$(guide.focusId),$('counter-sender-name')] :
    activeStep===1 ? [guide.focusId && packageField(guide.focusId),$('weightLb')] :
    [guide.action==='payment' && $(automatic?'review-label':'station-manual-register'),
     $('station-payment-summary'),$('station-retry-prices'),$(automatic?'rates-title':'carriers-title')];
  const target=candidates.find(field=>field && !field.disabled && field.getClientRects().length) || $('station-step-'+(activeStep+1));
  if(target.tabIndex<0)target.tabIndex=-1;
  target.focus({preventScroll:true});
  // Leave the instruction above the first field, clear of the sticky dock.
  const coach=$('ss3-next-step-bar');
  if(target.id==='counter-sender-name' && coach?.getClientRects().length){
    const margin=parseFloat(getComputedStyle(coach).scrollMarginTop)||0;
    const bottom=target.getBoundingClientRect().bottom-coach.getBoundingClientRect().top+margin;
    if(bottom<window.innerHeight-12){coach.scrollIntoView({block:'start'});return;}
  }
  target.scrollIntoView({block:'center'});
}

export const shipmentGuide={
  read:readGuide,
  focus(){focusGuideTarget(readGuide());},
  advance(){
    const guide=readGuide();
    if(guide.action==='boxes'){
      if(checkAddresses()){setStep(1);focusGuideTarget(readGuide());}
    }else if(guide.action==='prices'){
      if(!$('station-find-prices').hidden)$('station-find-prices').click();
      else if(checkAddresses() && checkBoxes())next.click();
    }else focusGuideTarget(guide);
  },
};
function focusInvalid(field){
  if(!field)return;
  setStep(addresses.contains(field)?0:1);
  for(let details=field.closest('details');details;details=details.parentElement.closest('details'))details.open=true;
  field.focus();
}
function checkBoxes(){
  setStep(1);
  const result=validateCounterFields();
  if(result.valid){
    if(!validatePackagingEntry())return false;
    if(validateCustomsEntry())return true;
    focusInvalid($('itemized-customs-error'));return false;
  }
  focusInvalid(document.querySelector('#package-form [aria-invalid=true]'));
  announce('Check the highlighted box or shipping details.');return false;
}
function setStep(index,{focus=false}={}){
  const automatic=!!getContext().state&&getContext().automatic;
  activeStep=index;document.body.dataset.counterStep=String(index+1);
  addresses.hidden=index!==0;boxes.hidden=index!==1;
  const pricing=$('station-prices');if(pricing)pricing.hidden=index!==2;
  document.querySelector('.carriers-panel').hidden=automatic;$('automatic-results').hidden=!automatic;
  $('station-step-description').textContent=DETAILS[index];
  for(const [position,button]of [...stepNav.children].entries()){
    if(position===index)button.setAttribute('aria-current','step');else button.removeAttribute('aria-current');
  }
  const actions=next.parentElement;
  if(index===0)move(actions,addresses);
  if(index===1)move(actions,boxes);
  back.hidden=index!==1;next.hidden=index===2||index===1&&automatic;
  next.textContent=index===0?'Continue to boxes':'Continue to prices';
  $('station-find-prices').hidden=index!==1||!automatic;
  document.dispatchEvent(new CustomEvent('shipsimple:shipment-step'));
  if(focus){
    const target=$(index===0?'customer-sender-title':index===1?'cs-box-title':automatic?'rates-title':'carriers-title');
    if(target){target.tabIndex=-1;target.focus({preventScroll:true});}
    $('station-step-title').scrollIntoView({block:'start'});
  }
}
function refresh(){
  if(!initialized)return;const ctx=getContext(),automatic=!!ctx.state&&ctx.automatic,selection=selectedQuote();
  refreshBoxShortcuts();
  // Saved contacts fill fields together; clear only this module's resolved empty-field prompts.
  for(const error of addresses.querySelectorAll('[data-counter-required-message]')){const input=$(error.id.replace(/-error$/,''));if(input?.value.trim()&&error.textContent===error.dataset.counterRequiredMessage){error.textContent='';input.removeAttribute('aria-invalid');delete error.dataset.counterRequiredMessage;}}
  document.body.classList.toggle('station-automatic',automatic);document.body.classList.toggle('station-has-selection',!!selection);
  for(const card of document.querySelectorAll('.carrier-card')){const carrier=card.id.replace(/^card-/,''),active=isCounterCarrierActive(carrier);card.hidden=!active||!automatic&&!manualCarrierAllowed(carrier);move(card,active?prices:manual);const portal=carrierPortal(carrier),link=card.querySelector('.carrier-link');if(active&&portal&&link){link.href=portal.url;link.textContent=portal.label+' ↗';link.setAttribute('aria-label',portal.label+' in a new tab');}const label=card.querySelector('.group-total-label');if(label)label.textContent='Carrier cost before markup ($)';const hint=card.querySelector('.service-picker-hint');if(hint)hint.textContent='Choose the service shown on the carrier website.';const basis=card.querySelector('.quote-basis');if(basis&&!basis.closest('.simple-rate-details')){const details=node('details',undefined,'simple-rate-details');details.append(node('summary','Rate type (optional)'));basis.before(details);details.append(basis);}}
  if(manualPackagingNote)manualPackagingNote.hidden=automatic||COUNTER_PROFILE.activeCarriers.some(manualCarrierAllowed);
  const valid=getCarrierComparisonQuotes().filter(q=>isCounterCarrierActive(q.carrier)&&manualCarrierAllowed(q.carrier)&&q.valid),amounts=valid.map(q=>q.customerTotalCents).filter(Number.isSafeInteger);lowest.hidden=!!selection||automatic||!amounts.length;if(!lowest.hidden){lowest.querySelector('strong').textContent=formatMoney(Math.min(...amounts));}
  $('price-empty').classList.toggle('simple-has-prices',!lowest.hidden);$('price-empty').querySelector('strong').textContent='Choose a shipping option';$('price-empty').querySelector('p').textContent='Your customer total will appear here, with markup and packing included.';
  const provider=ctx.state?.easypost;status.dataset.mode=automatic?(provider?.environment==='sandbox'?'test':'live'):'manual';status.dataset.connection=ctx.state?'ready':'unavailable';
  const connectedNames=COUNTER_PROFILE.activeCarriers.filter(id=>provider?.carrierAccounts?.[id]).map(id=>({fedex:'FedEx',ups:'UPS',usps:'USPS',dhl:'DHL Express'}[id])).join(' & ');
  status.querySelector('strong').textContent=!ctx.state?(location.hostname==='127.0.0.1'?'Store connection unavailable':'Windows setup required'):automatic?(provider?.environment==='sandbox'?'Test connection — no customer charges':`Automatic ${connectedNames||'carrier'} shipping`):'Carrier website prices';
  status.querySelector('span').textContent=!ctx.state?(location.hostname==='127.0.0.1'?'Choose Try connection again. Your saved records stay on this PC.':'Web preview. Open the Windows app for saved records and printing.'):automatic?'Prices use the store’s connected accounts. Payment is required before labels.':'Look up the price on the carrier website, then enter it below.';
  $('carrier-instructions').textContent='Enter the carrier’s final cost for all boxes. Markup and selected packing are added once.';
  const ownerCanSetup=ctx.state?.manager?.unlocked===true&&ctx.state?.staff?.ownerUnlocked!==false&&(!Number.isFinite(ctx.state.manager.expiresAt)||ctx.state.manager.expiresAt>Date.now());$('station-open-setup').hidden=!ctx.state||!automatic&&!provider?.configured&&!ownerCanSetup;$('station-open-setup').textContent=automatic?'Use carrier website prices':provider?.configured?'Use automatic prices':'Set up automatic shipping';$('station-history').disabled=!ctx.state;$('station-history').title=ctx.state?'Open saved shipments':'Saved shipments are available in the Windows app';
  $('settings-button').disabled=!ctx.state;
  document.querySelector('.station-nav-caption').textContent=`${ctx.state?.shippingPricing?.rules?.some(rule=>rule.enabled)?'Default ':''}${ctx.state?.settings?.markupPercent||'20'}% markup · USD`;
  $('station-payment-summary').replaceChildren();$('station-payment-summary').hidden=!selection;if(selection){const carrier=typeof selection.carrier==='object'?selection.carrier.id:selection.carrier,total=selection.customerTotalCents??selection.totalCents;$('station-payment-summary').append(node('strong',`${{fedex:'FedEx',ups:'UPS',usps:'USPS',dhl:'DHL Express'}[carrier]||carrier} · ${displayServiceName(selection.serviceName)}`),node('p',`${packageLabel(selection.packageCount)} · ${formatMoney(total)} before register tax`));}
  $('station-auto-payment').hidden=!automatic;$('station-manual-payment').hidden=automatic;$('station-test-note').hidden=!(automatic&&selection?.environment==='sandbox');
  const portal=carrierPortal(typeof selection?.carrier==='object'?selection.carrier.id:selection?.carrier);$('station-carrier-link').href=portal?.url||'#';$('station-carrier-link').textContent=portal?.label||'Open selected carrier';$('station-carrier-link').hidden=!selection;
  const manualBegin=$('website-begin-button');if(manualBegin)manualBegin.hidden=true;
  if($('website-auto-begin-button'))$('website-auto-begin-button').hidden=true;
  $('station-manual-local-note').hidden=!!ctx.state;$('station-checkout-empty').hidden=!!selection;const manualPay=$('station-manual-register');if(manualPay)manualPay.disabled=!ctx.state||!selection;
  $('station-return-name').textContent=$('counter-sender-name')?.value.trim()||'Not entered';$('station-delivery-name').textContent=$('counter-recipient-name')?.value.trim()||'Not entered';$('station-box-summary').textContent=packageLabel();
  const originSummary=$('fast-origin-summary');if(originSummary)originSummary.textContent=`Ships from the store · ZIP ${$('origin').value.trim()||'not entered'}`;
  setStep(activeStep,{focus:false});reflectFastNavigation();
}
function buildShell(){
  const nav=node('aside',undefined,'station-navigation');nav.setAttribute('aria-label','Counter navigation');move(document.querySelector('.brand'),nav);nav.append(node('p','SHIPPING COUNTER','station-nav-label'));
  const newButton=node('button','New shipment','station-nav-button is-current');newButton.type='button';newButton.id='station-new-shipment';newButton.addEventListener('click',()=>{
    const fields=document.querySelectorAll('#package-form input:not([readonly],[type=date],[type=checkbox]),.carrier-entry input');
    if([...fields].some(input=>input.value.trim()))$('new-package').click();
    else{setStep(0,{focus:true});closeAddressTools();}
  });
  const history=node('button','Shipment history','station-nav-button');history.type='button';history.id='station-history';history.addEventListener('click',()=>$('shipment-history')?.click());nav.append(newButton,history);
  const bottom=node('div',undefined,'station-nav-bottom');move($('settings-button'),bottom);move($('help-button'),bottom);bottom.append(node('p','20% markup · USD','station-nav-caption'));nav.append(bottom);document.body.prepend(nav);
  const intro=document.querySelector('.intro');intro.replaceChildren();const title=node('div');const heading=node('h1','Ship a package');heading.id='station-step-title';heading.tabIndex=-1;const description=node('p',DETAILS[0],'intro-copy');description.id='station-step-description';title.append(heading,description);intro.append(title);
  status=node('section',undefined,'station-connection');status.setAttribute('aria-label','Shipping connection');const statusCopy=node('div');statusCopy.append(node('strong',''),node('span',''));const setup=node('button','Set up automatic shipping','secondary-button');setup.type='button';setup.id='station-open-setup';setup.addEventListener('click',()=>{const ctx=getContext();if(ctx.automatic){$('mode-select').value='manual';$('mode-select').dispatchEvent(new Event('change',{bubbles:true}));setStep(2,{focus:false});announce('Enter the carrier website cost for every box. Store markup and packing are added once.');}else if(ctx.state?.easypost?.configured){$('mode-select').value='automatic';$('mode-select').dispatchEvent(new Event('change',{bubbles:true}));setStep(2,{focus:false});}else openManager();});status.append(statusCopy,setup);intro.after(status);
  stepNav=node('nav',undefined,'station-step-navigation');stepNav.setAttribute('aria-label','Shipment steps');STEPS.forEach((name,index)=>{const button=node('button');button.type='button';button.id='station-step-'+(index+1);button.setAttribute('aria-controls',['station-addresses','station-boxes','station-prices'][index]);const number=node('b',String(index+1));number.setAttribute('aria-hidden','true');button.append(number,node('span',name));button.addEventListener('click',()=>setStep(index,{focus:true}));stepNav.append(button);});intro.append(stepNav);
  const summary=node('div',undefined,'station-mini-summary');summary.append(node('h3','This shipment'));for(const[id,label]of [['station-return-name','Customer'],['station-delivery-name','Deliver to'],['station-box-summary','Boxes']]){const row=node('div');row.append(node('span',label));const value=node('strong','Not entered');value.id=id;row.append(value);summary.append(row);}document.querySelector('.quote-sidebar').prepend(summary);
  const form=$('package-form'),children=[...form.children];addresses=node('section',undefined,'station-addresses');addresses.id='station-addresses';addresses.setAttribute('aria-label','Customer and delivery addresses');boxes=node('section',undefined,'station-boxes');boxes.id='station-boxes';boxes.setAttribute('aria-label','Boxes and shipping details');
  for(const child of children){if(child.matches('.shipping-people,.people-store-origin'))move(child,addresses);else if(child.id!=='search-mode'&&child.id!=='setup-needed'&&!child.matches('.form-actions,.counter-ticket'))move(child,boxes);}
  form.append(addresses,boxes);const actions=form.querySelector('.form-actions');if(actions){actions.hidden=true;actions.classList.add('station-original-submit');form.append(actions);}
  const payment=node('section',undefined,'panel station-payment');payment.id='station-payment';payment.append(node('h2','Checkout'));
  const empty=node('p','Choose a shipping price to continue.','station-checkout-empty');empty.id='station-checkout-empty';payment.append(empty);
  const paymentSummary=node('div',undefined,'station-payment-summary');paymentSummary.id='station-payment-summary';payment.append(paymentSummary);
  const auto=node('div',undefined,'station-auto-payment');auto.id='station-auto-payment';auto.append(node('h3','Review and pay'),node('p','Payment is saved before this shipment can buy and print labels.'));move($('review-label'),auto);const test=node('p','Test prices only. Customer payment and label purchases are disabled.','notice amber');test.id='station-test-note';auto.append(test);payment.append(auto);
  const manualPayment=node('div',undefined,'station-manual-payment');manualPayment.id='station-manual-payment';manualPayment.append(node('h3','Take payment'),node('p','Record this shipment payment once in ToughShip.'));move($('copy-total'),manualPayment);
  const finish=node('details',undefined,'station-manual-finish');finish.id='station-manual-finish';finish.append(node('summary','After payment: finish carrier labels'));
  finish.append(node('p','Buy and print the labels on the carrier site, then save the finished shipment here. Check every box’s label.'));
  const portal=node('a','Open selected carrier','secondary-button station-carrier-link');portal.id='station-carrier-link';portal.target='_blank';portal.rel='noopener noreferrer';finish.append(portal);move($('website-begin-button'),finish);move($('manual-complete-button'),finish);move(document.querySelector('.counter-ticket'),finish);manualPayment.append(finish);
  const localNote=node('p','Saving shipments and receipts requires the Windows app.','field-hint');localNote.id='station-manual-local-note';manualPayment.append(localNote);payment.append(manualPayment);document.querySelector('.quote-sidebar').append(payment);
  const footer=node('div',undefined,'station-step-actions');back=node('button','Back to addresses','secondary-button');back.id='station-back';back.type='button';back.addEventListener('click',()=>setStep(0,{focus:true}));next=node('button','Continue to boxes','primary-button');next.type='button';next.id='station-next';next.addEventListener('click',()=>setStep(activeStep+1,{focus:true}));const find=node('button','Find prices','primary-button');find.type='button';find.id='station-find-prices';find.addEventListener('click',()=>form.requestSubmit());footer.append(back,next,find);addresses.append(footer);
  document.addEventListener('shipsimple:manual-sale-paid',()=>{finish.open=true;});
  const fallback=node('div',undefined,'station-rate-fallback');fallback.id='station-rate-fallback';fallback.hidden=true;
  const retry=node('button','Try prices again','secondary-button');
  retry.id='station-retry-prices';retry.type='submit';retry.setAttribute('form',form.id);
  const websites=node('button','Use carrier websites instead','secondary-button');websites.id='station-use-websites';websites.type='button';websites.addEventListener('click',()=>{$('mode-select').value='manual';$('mode-select').dispatchEvent(new Event('change',{bubbles:true}));setStep(2);announce('Enter a final carrier website cost for every box. Store markup is added once.');});fallback.append(retry,websites);$('rate-options').after(fallback);
  const results=$('automatic-results');
  const reflectRateActions=()=>{
    if(fallback.hidden!==$('rates-error').hidden)fallback.hidden=$('rates-error').hidden;
    retry.disabled=find.disabled=results.getAttribute('aria-busy')==='true';
  };
  new MutationObserver(reflectRateActions).observe(results,{subtree:true,attributes:true,attributeFilter:['hidden','aria-busy']});
  reflectRateActions();
  document.addEventListener('submit',event=>{if(event.target!==form)return;if(!checkAddresses()||!checkBoxes()){event.preventDefault();event.stopImmediatePropagation();return;}setStep(2,{focus:true});},true);
  form.addEventListener('input',event=>{const input=event.target;if(input.matches('input,select')){input.removeAttribute('aria-invalid');const error=$(input.id+'-error');if(error)error.textContent='';}refresh();});
  document.querySelector('.price-panel h2').textContent='Shipping & packing';document.querySelector('.receipt-subtitle').textContent='Markup and selected packing included. Before sales tax.';
  const preview=document.querySelector('.preview-notice');if(preview&&location.hostname!=='127.0.0.1')preview.textContent='Web preview · Automatic prices, saved shipments and Zebra printing need the local Windows app and one-time store setup.';
}
export function initSimpleCounter(){
  if(initialized)return;initialized=true;document.body.classList.add('simple-counter','simple-launch-profile','counter-station','fast-counter');previewIntake();
  const panel=document.querySelector('.carriers-panel');prices=node('div',undefined,'simple-price-options');prices.id='simple-price-options';manual=node('div');manual.id='simple-manual-options';manual.hidden=true;tools=node('details',undefined,'station-support-tools');tools.id='simple-counter-tools';tools.append(node('summary','Reports, backups & other tools'));
  const note=node('p','Enter what the carrier charges the store, before your markup. If a price already includes store markup, do not add it again.','simple-cost-note');note.id='simple-cost-note';manualPackagingNote=node('p','These packages do not match one enabled carrier. Use separate shipments for different carriers, or check the actual packaging.','notice');manualPackagingNote.id='manual-packaging-note';manualPackagingNote.hidden=true;panel.append(note,manualPackagingNote,prices,manual);
  lowest=node('div',undefined,'simple-lowest-price');lowest.id='simple-lowest-price';lowest.hidden=true;lowest.append(node('span','Customer prices from'),node('strong',''));$('price-empty').before(lowest);
  const recipient=document.querySelector('.people-recipient'),search=document.querySelector('.recipient-search-wrap');if(recipient&&search){const contact=recipient.querySelector('.counter-contact-grid');contact?.before(search);move(document.querySelector('.customer-save-row'),recipient);}
  for(const el of [document.querySelector('.carrier-section-actions'),$('quote-entry'),$('dhl-auto-sync'),document.querySelector('.counter-connection-details'),$('search-mode'),document.querySelector('.counter-manager-tools'),document.querySelector('.counter-tools'),document.querySelector('.shipment-history-strip'),document.querySelector('.connection-note'),document.querySelector('.counter-primary-nav')])move(el,tools);
  move(tools,$('manager-settings'));buildShell();compactFastAddresses();buildFastNavigation();initEntryShortcuts();
  for(const event of ['shipsimple:carrier-programs','shipsimple:state','shipsimple:selection','shipsimple:manual-selection','shipsimple:boxes-changed','shipsimple:invalidate','shipsimple:packing-changed','shipsimple:packaging-changed','shipsimple:rates'])document.addEventListener(event,refresh);
  document.addEventListener('shipsimple:address-review',event=>{if(event.detail?.requiresReview&&activeStep>0){setStep(0);announce('Check the delivery address suggestion before continuing.');}});
  document.addEventListener('shipsimple:sender-intake',()=>setStep(0),true);
  document.addEventListener('shipsimple:shipment-draft-restored',()=>{setStep(0);closeAddressTools();});
  $('confirm-reset').addEventListener('click',()=>{setStep(0,{focus:true});closeAddressTools();refresh();});
  const observer=new MutationObserver(()=>{const error=document.querySelector('#package-form [aria-invalid=true]');if(error&&getContext().automatic&&activeStep===2)focusInvalid(error);});observer.observe($('package-form'),{subtree:true,attributes:true,attributeFilter:['aria-invalid']});
  refresh();setStep(0,{focus:false});document.dispatchEvent(new CustomEvent('shipsimple:simple-ready'));document.dispatchEvent(new CustomEvent('shipsimple:fast-counter-ready'));
}

function closeAddressTools(){
  for(const details of addresses.querySelectorAll('.cs-address-lookup,.counter-contact-extras'))details.open=false;
}

function compactFastAddresses(){
  const recipient=document.querySelector('.people-recipient');if(!recipient)return;
  const street=node('div',undefined,'fast-delivery-street'),town=node('div',undefined,'fast-delivery-town');
  for(const id of ['destinationStreet','destinationStreet2'])move($(id)?.closest('.address-unit-field')||$(id)?.closest('label'),street);
  for(const id of ['destination','destinationCity','destinationState'])move($(id)?.closest('label'),town);
  const choices=$('destination-city-choice')?.closest('label');if(choices)town.append(choices);
  const deliveryCountry=$('country')?.closest('label');deliveryCountry?.classList.add('fast-delivery-country');
  const contact=recipient.querySelector('.counter-contact-grid');contact?.after(town,street);
  if(deliveryCountry)street.after(deliveryCountry);
  const sender=$('customer-sender'),senderTown=sender?.querySelector('.people-town-grid'),senderStreet=sender?.querySelector('.people-street-grid');if(senderTown&&senderStreet)senderStreet.before(senderTown);
  // A full-width status stays readable without making the ZIP column several lines tall.
  for(const[id,parent]of [['destination-postal-status',town],['counter-sender-postal-status',senderTown]]){const status=$(id);if(status&&parent){status.classList.add('fast-postal-status');parent.append(status);}}
  for(const[inputId,parent]of [['destinationStreet',street],['counter-sender-street',senderStreet]]){const hint=$(inputId)?.closest('label')?.querySelector('.counter-status');if(hint&&parent){hint.classList.add('fast-postal-status');parent.append(hint);}}
  for(const[id,label]of [['destinationStreet','Delivery street address'],['destinationStreet2','Apartment / suite '],['destinationCity','City'],['destinationState','State / province'],['country','Country']]){const wrap=$(id)?.closest('label'),text=[...(wrap?.childNodes||[])].find(child=>child.nodeType===Node.TEXT_NODE&&child.textContent.trim());if(text)text.textContent=label;}
  for(const[id,label]of [['counter-sender-zip','ZIP code'],['counter-sender-city','City'],['counter-sender-state','State']]){const wrap=$(id)?.closest('label'),text=[...(wrap?.childNodes||[])].find(child=>child.nodeType===Node.TEXT_NODE&&child.textContent.trim());if(text)text.textContent=label;}
  const extras=recipient.querySelector('.counter-contact-extras');if(extras)(deliveryCountry||street).after(extras);
  const generic=/^(Enter the full street address, including the building number\.|Enter the ZIP code first, then the street (?:address|number and name)\. Choose a matching address below\.|Enter the postal code or city first, then choose a matching street address\.|Enter ZIP code first to fill city and state from this PC\.|Enter the full postal code to fill city and province from this PC\.|Enter the postal code, city and state \/ province from the address\.)$/;
  for(const card of [sender,recipient]){if(!card)continue;const hints=[...card.querySelectorAll('.fast-postal-status')],reflect=()=>{for(const hint of hints)hint.classList.toggle('fast-default-guidance',generic.test(hint.textContent.trim()));};for(const hint of hints)new MutationObserver(reflect).observe(hint,{childList:true,subtree:true,characterData:true});reflect();}
  const origin=document.querySelector('.people-store-origin');if(origin){const details=node('details',undefined,'fast-store-origin'),summary=node('summary');summary.id='fast-origin-summary';origin.before(details);details.append(summary,origin);}
  for(const id of ['customer-sender-title','counter-recipient-title'])if($(id))$(id).textContent=id==='customer-sender-title'?'Sender / return address':'Recipient / deliver to';
}
function buildFastNavigation(){
  const nav=document.querySelector('.station-navigation');if(!nav)return;const more=node('details',undefined,'fast-more-tools');more.id='fast-more-tools';const summary=node('summary','More tools'),content=node('div',undefined,'fast-more-content');summary.id='fast-more-summary';more.append(summary,content);nav.append(more);move(nav.querySelector('.station-nav-bottom'),content);more.addEventListener('click',event=>{if(event.target.closest('button'))more.open=false;});more.addEventListener('keydown',event=>{if(event.key==='Escape'){more.open=false;summary.focus();}});
  let ownsLayout=true;const update=()=>{if(!ownsLayout)return;for(const id of ['station-customers','station-mail-services','station-mailboxes','station-inventory','station-stocktake','station-utilities']){const button=$(id);if(button)move(button,content);}const staff=$('station-staff');if(staff&&staff.parentElement!==nav)more.before(staff);reflectFastNavigation();};
  const observer=new MutationObserver(()=>queueMicrotask(update));observer.observe(nav,{childList:true,subtree:true});queueMicrotask(update);
  // The full shell deliberately takes over once all original task controls exist.
  // Already queued legacy callbacks must stop too, without replacing a handler.
  nav.releaseFastNavigationLayout=()=>{ownsLayout=false;observer.disconnect();};
}
function reflectFastNavigation(){const state=getContext().state;for(const button of document.querySelectorAll('.station-navigation .station-nav-button'))button.disabled=!state||state.staff?.signInRequired===true||document.body.dataset.hubOffline==='true';}

// These buttons use the same reviewed stock selection as the full saved-size list.
let boxShortcuts,boxShortcutKey='';
function refreshBoxShortcuts(){
  const select=$('saved-box-size');if(!boxShortcuts||!select)return;
  const options=[...select.options].filter(option=>option.value),key=JSON.stringify(options.map(option=>[option.value,option.textContent]));
  boxShortcuts.hidden=!options.length;select.closest('label').classList.toggle('fast-box-quick-only',options.length>0&&options.length<=3);
  if(key!==boxShortcutKey){boxShortcutKey=key;boxShortcuts.replaceChildren(node('span','Choose your box size','fast-box-shortcuts-label'));for(const option of options.slice(0,3)){const button=node('button',undefined,'secondary-button fast-box-shortcut');button.type='button';button.dataset.presetId=option.value;const [name,...size]=option.textContent.split(' · ');button.append(node('strong',name),node('span',size.join(' · ')));button.addEventListener('click',()=>{if(button.disabled)return;select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}));if(select.value===option.value)$('weightLb')?.focus();refreshBoxShortcuts();});boxShortcuts.append(button);}}
  for(const button of boxShortcuts.querySelectorAll('button')){button.disabled=select.disabled||getContext().state?.staff?.signInRequired===true;button.setAttribute('aria-pressed',String(button.dataset.presetId===select.value));}
}
function initEntryShortcuts(){
  const select=$('saved-box-size');if(select){boxShortcuts=node('div',undefined,'fast-box-shortcuts');boxShortcuts.id='fast-box-shortcuts';boxShortcuts.setAttribute('role','group');boxShortcuts.setAttribute('aria-label','Saved sizes for Box 1');select.closest('label').before(boxShortcuts);select.addEventListener('change',refreshBoxShortcuts);}
  const addressIds=['counter-sender-name','counter-sender-phone','counter-sender-zip','counter-sender-city','counter-sender-state','counter-sender-street','counter-sender-street2','counter-recipient-name','counter-recipient-phone','destination','destinationCity','destinationState','destinationStreet','destinationStreet2','counter-recipient-company','counter-recipient-email'];
  const form=$('package-form');form.addEventListener('keydown',event=>{
    if(event.key!=='Enter'||event.defaultPrevented||event.isComposing||event.ctrlKey||event.altKey||event.metaKey||event.shiftKey)return;
    const input=event.target,isAddress=addressIds.includes(input.id),boxField=input.dataset?.boxField||input.id,isBox=input.closest?.('#package-boxes')&&['weightLb','weightOz','length','width','height','declaredValue'].includes(boxField);
    if(!isAddress&&!isBox||input.disabled||input.getAttribute('aria-expanded')==='true')return;
    event.preventDefault();
    if(event.repeat)return;
    const fields=[...addressIds.map(id=>$(id)),...[...document.querySelectorAll('#package-boxes > .package-box')].flatMap(row=>['weightLb','weightOz','length','width','height','declaredValue'].map(name=>row.querySelector(row.id==='box-1'?'#'+name:'[data-box-field="'+name+'"]')))];
    const visible=fields.filter(field=>field&&!field.disabled&&!field.closest('details:not([open])')&&field.getClientRects().length),index=visible.indexOf(input),following=visible[index+1];
    if(following)following.focus();
    else if(!next.hidden)next.focus();
    else $('station-find-prices').focus();
  });
  refreshBoxShortcuts();
}
