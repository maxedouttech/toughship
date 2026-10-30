import {getContext,openManager} from './connected.mjs';
import {getCarrierComparisonQuotes,getManualSelection,clearQuotes,copyText,announce,validateCounterFields,manualCarrierPackagingCompatible} from './app.mjs';
import {formatMoney} from './quote-core.mjs';
import {initSenderSection,validateSenderFields} from './sender-ui.mjs';
import {packageLabel,packageDetailsLines} from './packages-ui.mjs';
import {COUNTER_PROFILE,isCounterCarrierActive,carrierPortal} from './counter-profile.mjs';
import {displayServiceName} from './service-label.mjs';
import {deliveryAddressNeedsReview} from './shipping-assistance-ui.mjs';
import {validateCustomsEntry} from './customs-entry.mjs';
import {validatePackagingEntry} from './packaging-ui.mjs';

const $=id=>document.getElementById(id);
const node=(tag,text,css)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(css)el.className=css;return el;};
const move=(el,parent)=>{if(el&&parent&&el.parentElement!==parent)parent.append(el);};
let initialized=false,activeStep=0,prices,manual,tools,lowest,addresses,boxes,payment,stepNav,next,back,status,selectionKey='',helpMode,manualPackagingNote;
const STEPS=['Addresses','Boxes','Shipping options','Checkout'];
const DETAILS=['Who is sending it, and where is it going?','Weigh and measure every packed box.','Choose the service the customer wants.','Check the shipment, collect payment, then finish the labels.'];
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
  if(deliveryAddressNeedsReview()){setStep(0);document.getElementById('delivery-address-check')?.scrollIntoView({block:'center'});announce('Review the delivery address suggestion, then continue.');return false;}
  if(!validateSenderFields({show:true,focus:false}).valid){setStep(0);const field=addresses.querySelector('[aria-invalid=true]');field?.focus();announce('Finish the customer’s name, phone and return address.');return false;}
  const required=[['counter-sender-name','Enter the customer’s full name.'],['counter-sender-phone','Enter the customer’s phone number.'],['counter-sender-street','Enter the return street address.'],['counter-sender-city','Enter the return city.'],['counter-sender-state','Enter the return state.'],['counter-sender-zip','Enter the return ZIP code.'],['counter-recipient-name','Enter the recipient’s full name.'],['counter-recipient-phone','Enter the recipient’s phone number.'],['destinationStreet','Enter the delivery street address.'],['destinationCity','Enter the delivery city.'],['destination','Enter the destination postal code.']];
  if(!['US','CA'].includes($('country').value))required.splice(required.findIndex(([id])=>id==='destination'),1);
  if(['US','CA'].includes($('country').value))required.push(['destinationState','Enter the destination state or province.']);
  let missing=null;for(const[id,message]of required){const input=$(id);if(input&&!input.value.trim()){fieldError(input,message);missing??=input;}}
  if(missing){setStep(0);missing.focus();announce('Finish the highlighted address fields.');return false;}return true;
}
function checkBoxes(){const result=validateCounterFields();if(result.valid){setStep(1,{focus:false});if(!validatePackagingEntry())return false;if(validateCustomsEntry())return true;document.getElementById('itemized-customs-error')?.focus();return false;}const first=document.querySelector('#package-form [aria-invalid=true]');if(first){setStep(addresses.contains(first)?0:1);first.focus();}else setStep(1);announce('Check the highlighted box or shipping details.');return false;}
function goToStep(index){
  if(index<activeStep){setStep(index);return;}
  if(index>0&&!checkAddresses())return;
  if(index>1&&!checkBoxes())return;
  if(index===3&&!selectedQuote()){setStep(2);announce('Choose a shipping option first.');return;}
  setStep(index);if(index===2&&getContext().automatic&&getContext().state&&!$('rate-options').children.length)$('package-form').requestSubmit();
}
function setStep(index,{focus=false}={}){
  activeStep=index;document.body.dataset.counterStep=String(index+1);
  // Section IDs remain compatible; the operator never has to unlock another pane.
  addresses.hidden=false;boxes.hidden=false;document.querySelector('.package-panel').hidden=false;
  const automatic=!!getContext().state&&getContext().automatic;
  document.querySelector('.carriers-panel').hidden=automatic;$('automatic-results').hidden=!automatic;payment.hidden=false;
  stepNav.hidden=true;back.hidden=true;next.hidden=true;
  $('station-step-title').textContent='Ship a package';$('station-step-description').textContent='Enter the addresses and packed box. Choose a price, then check out.';$('station-step-count').hidden=true;
  $('package-title').textContent='Shipment details';$('package-title').nextElementSibling.textContent='Check the customer, delivery address and every packed box.';
  if(focus){const target=[addresses,boxes,automatic?$('automatic-results'):document.querySelector('.carriers-panel'),payment][index];target?.scrollIntoView({block:'nearest'});}
}
function updateHelp(){
  const guide=$('help-dialog')?.querySelector('.guide-list');if(!guide)return;guide.replaceChildren();const automatic=!!getContext().state&&getContext().automatic;
  for(const[title,description]of [['Addresses','Enter the customer and their return address on the left. Enter the person receiving the package on the right.'],['Boxes','Weigh and measure each packed box. Add another box when needed. Add packing charges if you supplied packing.'],['Shipping options',automatic?'Choose a returned carrier service. The customer price includes store markup and packing.':'Open the matching carrier website. Enter the service and carrier cost before store markup, then choose the price.'],['Payment & labels',automatic?'Review the shipment. Collect the shown total in the register. Only confirm buying labels after payment. Check every printed label.':'Collect the shown total in the register. Finish every label in the store’s shipping system, then save the tracking and finished shipment.']]){const li=node('li'),body=node('div');body.append(node('strong',title),node('p',description));li.append(node('b',String(guide.children.length+1)),body);guide.append(li);}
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
  const provider=ctx.state?.easypost;status.dataset.mode=automatic?(provider?.environment==='sandbox'?'test':'live'):'manual';
  const connectedNames=COUNTER_PROFILE.activeCarriers.filter(id=>provider?.carrierAccounts?.[id]).map(id=>({fedex:'FedEx',ups:'UPS',usps:'USPS',dhl:'DHL Express'}[id])).join(' & ');
  status.querySelector('strong').textContent=!ctx.state?'Windows setup required':automatic?(provider?.environment==='sandbox'?'Test connection — no customer charges':`Automatic ${connectedNames||'carrier'} shipping`):'Carrier website prices';
  status.querySelector('span').textContent=!ctx.state?'Web preview. Open the Windows app for saved records and printing.':automatic?'Prices use the store’s connected accounts. Payment is required before labels.':'Use your existing carrier logins and enter their final cost below. Automatic rates need a connection.';
  $('carrier-instructions').textContent='Enter the carrier’s final cost for all boxes. Markup and selected packing are added once.';
  const ownerCanSetup=ctx.state?.manager?.unlocked===true&&ctx.state?.staff?.ownerUnlocked!==false&&(!Number.isFinite(ctx.state.manager.expiresAt)||ctx.state.manager.expiresAt>Date.now());$('station-open-setup').hidden=!ctx.state||!automatic&&!provider?.configured&&!ownerCanSetup;$('station-open-setup').textContent=automatic?'Use carrier website prices':provider?.configured?'Use automatic prices':'Set up automatic shipping';$('station-history').disabled=!ctx.state;$('station-history').title=ctx.state?'Open saved shipments':'Saved shipments are available in the Windows app';
  $('settings-button').disabled=!ctx.state;
  document.querySelector('.station-nav-caption').textContent=`${ctx.state?.shippingPricing?.rules?.some(rule=>rule.enabled)?'Default ':''}${ctx.state?.settings?.markupPercent||'20'}% markup · USD`;
  $('station-payment-summary').replaceChildren();$('station-payment-summary').hidden=!selection;if(selection){const carrier=typeof selection.carrier==='object'?selection.carrier.id:selection.carrier,total=selection.customerTotalCents??selection.totalCents;$('station-payment-summary').append(node('strong',`${{fedex:'FedEx',ups:'UPS',usps:'USPS',dhl:'DHL Express'}[carrier]||carrier} · ${displayServiceName(selection.serviceName)}`),node('p',`${packageLabel(selection.packageCount)} · ${formatMoney(total)} before register tax`));}
  $('station-auto-payment').hidden=!automatic;$('station-manual-payment').hidden=automatic;$('station-test-note').hidden=!(automatic&&selection?.environment==='sandbox');
  const portal=carrierPortal(typeof selection?.carrier==='object'?selection.carrier.id:selection?.carrier);$('station-carrier-link').href=portal?.url||'#';$('station-carrier-link').textContent=portal?.label||'Open selected carrier';$('station-carrier-link').hidden=!selection;
  const manualBegin=$('website-begin-button');if(manualBegin)manualBegin.hidden=true;
  if($('website-auto-begin-button'))$('website-auto-begin-button').hidden=true;
  $('station-manual-local-note').hidden=!!ctx.state;$('station-checkout-empty').hidden=!!selection;const manualPay=$('station-manual-register');if(manualPay)manualPay.disabled=!ctx.state||!selection;$('station-find-prices').hidden=!automatic;$('station-find-prices').disabled=$('automatic-results').getAttribute('aria-busy')==='true';
  $('station-return-name').textContent=$('counter-sender-name')?.value.trim()||'Not entered';$('station-delivery-name').textContent=$('counter-recipient-name')?.value.trim()||'Not entered';$('station-box-summary').textContent=packageLabel();
  const originSummary=$('fast-origin-summary');if(originSummary)originSummary.textContent=`Ships from the store · ZIP ${$('origin').value.trim()||'not entered'}`;
  setStep(activeStep,{focus:false});reflectFastNavigation();if(helpMode!==automatic){helpMode=automatic;updateHelp();}
}
function buildShell(){
  const nav=node('aside',undefined,'station-navigation');nav.setAttribute('aria-label','Counter navigation');move(document.querySelector('.brand'),nav);nav.append(node('p','SHIPPING COUNTER','station-nav-label'));
  const newButton=node('button','New shipment','station-nav-button is-current');newButton.type='button';newButton.id='station-new-shipment';newButton.addEventListener('click',()=>{const hasWork=[...$('package-form').querySelectorAll('input:not([readonly])')].some(input=>input.type!=='date'&&input.type!=='checkbox'&&input.value.trim());if(hasWork)$('new-package').click();else setStep(0);});
  const history=node('button','Shipment history','station-nav-button');history.type='button';history.id='station-history';history.addEventListener('click',()=>$('shipment-history')?.click());nav.append(newButton,history);
  const bottom=node('div',undefined,'station-nav-bottom');move($('settings-button'),bottom);move($('help-button'),bottom);bottom.append(node('p','20% markup · USD','station-nav-caption'));nav.append(bottom);document.body.prepend(nav);
  const intro=document.querySelector('.intro');intro.replaceChildren();const title=node('div');title.append(node('p','NEW SHIPMENT','station-kicker'));const heading=node('h1','Ship a package');heading.id='station-step-title';heading.tabIndex=-1;const description=node('p',DETAILS[0],'intro-copy');description.id='station-step-description';title.append(heading,description);const count=node('span','','station-step-count');count.id='station-step-count';intro.append(title,count);
  status=node('section',undefined,'station-connection');status.setAttribute('aria-label','Shipping connection');const statusCopy=node('div');statusCopy.append(node('strong',''),node('span',''));const setup=node('button','Set up automatic shipping','secondary-button');setup.type='button';setup.id='station-open-setup';setup.addEventListener('click',()=>{const ctx=getContext();if(ctx.automatic){$('mode-select').value='manual';$('mode-select').dispatchEvent(new Event('change',{bubbles:true}));setStep(2,{focus:false});announce('Enter the carrier website cost for every box. Store markup and packing are added once.');}else if(ctx.state?.easypost?.configured){$('mode-select').value='automatic';$('mode-select').dispatchEvent(new Event('change',{bubbles:true}));setStep(2,{focus:false});}else openManager();});status.append(statusCopy,setup);intro.after(status);
  stepNav=node('nav',undefined,'station-step-navigation');stepNav.setAttribute('aria-label','Shipment sections');stepNav.hidden=true;STEPS.forEach((name,index)=>{const button=node('button');button.type='button';button.dataset.step=String(index);button.id='station-step-'+(index+1);button.append(node('b',String(index+1)),node('span',name));button.addEventListener('click',()=>goToStep(index));stepNav.append(button);});status.after(stepNav);
  const summary=node('div',undefined,'station-mini-summary');summary.append(node('h3','This shipment'));for(const[id,label]of [['station-return-name','Customer'],['station-delivery-name','Deliver to'],['station-box-summary','Boxes']]){const row=node('div');row.append(node('span',label));const value=node('strong','Not entered');value.id=id;row.append(value);summary.append(row);}document.querySelector('.quote-sidebar').prepend(summary);
  const form=$('package-form'),children=[...form.children];addresses=node('section',undefined,'station-addresses');addresses.id='station-addresses';addresses.setAttribute('aria-label','Customer and delivery addresses');boxes=node('section',undefined,'station-boxes');boxes.id='station-boxes';boxes.setAttribute('aria-label','Boxes and shipping details');
  for(const child of children){if(child.matches('.shipping-people,.people-store-origin'))move(child,addresses);else if(child.id!=='search-mode'&&child.id!=='setup-needed'&&!child.matches('.form-actions,.counter-ticket'))move(child,boxes);}
  form.append(addresses,boxes);const actions=form.querySelector('.form-actions');if(actions){actions.hidden=true;actions.classList.add('station-original-submit');form.append(actions);}
  payment=node('section',undefined,'panel station-payment');payment.id='station-payment';payment.append(node('h2','Checkout'));
  const empty=node('p','Choose a shipping price to continue.','station-checkout-empty');empty.id='station-checkout-empty';payment.append(empty);
  const paymentSummary=node('div',undefined,'station-payment-summary');paymentSummary.id='station-payment-summary';payment.append(paymentSummary);
  const auto=node('div',undefined,'station-auto-payment');auto.id='station-auto-payment';auto.append(node('h3','Review and pay'),node('p','Payment is saved before this shipment can buy and print labels.'));move($('review-label'),auto);const test=node('p','Test prices only. Customer payment and label purchases are disabled.','notice amber');test.id='station-test-note';auto.append(test);payment.append(auto);
  const manualPayment=node('div',undefined,'station-manual-payment');manualPayment.id='station-manual-payment';manualPayment.append(node('h3','Take payment'),node('p','Record this shipment payment once in ShipSimple.'));move($('copy-total'),manualPayment);
  const finish=node('details',undefined,'station-manual-finish');finish.id='station-manual-finish';finish.append(node('summary','After payment: finish carrier labels'));
  finish.append(node('p','Buy and print the labels on the carrier site, then save the finished shipment here. Check every box’s label.'));
  const portal=node('a','Open selected carrier','secondary-button station-carrier-link');portal.id='station-carrier-link';portal.target='_blank';portal.rel='noopener noreferrer';finish.append(portal);move($('website-begin-button'),finish);move($('manual-complete-button'),finish);move(document.querySelector('.counter-ticket'),finish);manualPayment.append(finish);
  const localNote=node('p','Saving shipments and receipts requires the Windows app.','field-hint');localNote.id='station-manual-local-note';manualPayment.append(localNote);payment.append(manualPayment);document.querySelector('.quote-sidebar').append(payment);
  const footer=node('div',undefined,'station-step-actions');back=node('button','Back','secondary-button');back.id='station-back';back.type='button';back.hidden=true;next=node('button','Next','secondary-button');next.type='button';next.id='station-next';next.hidden=true;next.addEventListener('click',()=>goToStep(Math.min(3,activeStep+1)));const find=node('button','Find prices','primary-button');find.type='button';find.id='station-find-prices';find.addEventListener('click',()=>form.requestSubmit());footer.append(back,next,find);boxes.append(footer);
  document.addEventListener('shipsimple:manual-sale-paid',()=>{finish.open=true;});
  const fallback=node('div',undefined,'station-rate-fallback');fallback.id='station-rate-fallback';fallback.hidden=true;const retry=node('button','Try prices again','secondary-button');retry.type='button';retry.addEventListener('click',()=>$('package-form').requestSubmit());const websites=node('button','Use carrier websites instead','secondary-button');websites.id='station-use-websites';websites.type='button';websites.addEventListener('click',()=>{$('mode-select').value='manual';$('mode-select').dispatchEvent(new Event('change',{bubbles:true}));setStep(2);announce('Enter a final carrier website cost for every box. Store markup is added once.');});fallback.append(retry,websites);$('rate-options').after(fallback);new MutationObserver(()=>{if(fallback.hidden!==$('rates-error').hidden)fallback.hidden=$('rates-error').hidden;retry.disabled=$('automatic-results').getAttribute('aria-busy')==='true';}).observe($('automatic-results'),{subtree:true,attributes:true,attributeFilter:['hidden','aria-busy']});
  document.addEventListener('submit',event=>{if(event.target!==form)return;if(!checkAddresses()||!checkBoxes()){event.preventDefault();event.stopImmediatePropagation();return;}setStep(2);},true);
  form.addEventListener('input',event=>{const input=event.target;if(input.matches('input,select')){input.removeAttribute('aria-invalid');const error=$(input.id+'-error');if(error)error.textContent='';}refresh();});
  document.querySelector('.price-panel h2').textContent='Customer total';document.querySelector('.receipt-subtitle').textContent='Markup and selected packing are included.';
  const preview=document.querySelector('.preview-notice');if(preview)preview.textContent='Web preview · Automatic prices, saved shipments and Zebra printing need the local Windows app and one-time store setup.';
}
export function initSimpleCounter(){
  if(initialized)return;initialized=true;document.body.classList.add('simple-counter','simple-launch-profile','counter-station','fast-counter');previewIntake();
  const panel=document.querySelector('.carriers-panel');prices=node('div',undefined,'simple-price-options');prices.id='simple-price-options';manual=node('div');manual.id='simple-manual-options';manual.hidden=true;tools=node('details',undefined,'station-support-tools');tools.id='simple-counter-tools';tools.append(node('summary','Reports, backups & other tools'));
  const note=node('p','Enter what the carrier charges the store, before your markup. If a price already includes store markup, do not add it again.','simple-cost-note');note.id='simple-cost-note';manualPackagingNote=node('p','These packages do not match one enabled carrier. Use separate shipments for different carriers, or check the actual packaging.','notice');manualPackagingNote.id='manual-packaging-note';manualPackagingNote.hidden=true;panel.append(note,manualPackagingNote,prices,manual);
  lowest=node('div',undefined,'simple-lowest-price');lowest.id='simple-lowest-price';lowest.hidden=true;lowest.append(node('span','Customer prices from'),node('strong',''));$('price-empty').before(lowest);
  const recipient=document.querySelector('.people-recipient'),search=document.querySelector('.recipient-search-wrap');if(recipient&&search){const contact=recipient.querySelector('.counter-contact-grid');contact?.before(search);const save=node('details',undefined,'simple-customer-options');save.append(node('summary','Save this recipient for next time'));move(document.querySelector('.customer-save-row'),save);recipient.append(save);}
  for(const el of [document.querySelector('.carrier-section-actions'),$('quote-entry'),$('dhl-auto-sync'),document.querySelector('.counter-connection-details'),$('search-mode'),document.querySelector('.counter-manager-tools'),document.querySelector('.counter-tools'),document.querySelector('.shipment-history-strip'),document.querySelector('.connection-note'),document.querySelector('.counter-primary-nav')])move(el,tools);
  move(tools,$('manager-settings'));buildShell();compactFastAddresses();buildFastNavigation();initEntryShortcuts();
  $('checkout-dialog')?.addEventListener('close',()=>{if(activeStep===3&&!selectedQuote())setStep(2);});
  for(const event of ['shipsimple:state','shipsimple:selection','shipsimple:manual-selection','shipsimple:boxes-changed','shipsimple:invalidate','shipsimple:packing-changed','shipsimple:packaging-changed','shipsimple:rates'])document.addEventListener(event,()=>{refresh();const quote=selectedQuote(),key=quote?`${quote.id||quote.carrier}|${quote.serviceName}|${quote.totalCents||quote.customerTotalCents}`:'';selectionKey=key;});
  document.addEventListener('shipsimple:address-review',event=>{if(event.detail?.requiresReview&&activeStep>0){setStep(0);announce('Check the delivery address suggestion before continuing.');}});
  $('confirm-reset').addEventListener('click',()=>{selectionKey='';setStep(0);refresh();});
  const observer=new MutationObserver(()=>{const error=document.querySelector('#package-form [aria-invalid=true]');if(error&&getContext().automatic){const step=addresses.contains(error)?0:1;if(activeStep===2){setStep(step);error.focus();}}});observer.observe($('package-form'),{subtree:true,attributes:true,attributeFilter:['aria-invalid']});
  refresh();setStep(0,{focus:false});document.dispatchEvent(new CustomEvent('shipsimple:simple-ready'));document.dispatchEvent(new CustomEvent('shipsimple:fast-counter-ready'));updateHelp();
}

function compactFastAddresses(){
  const recipient=document.querySelector('.people-recipient');if(!recipient)return;
  const street=node('div',undefined,'fast-delivery-street'),town=node('div',undefined,'fast-delivery-town');
  for(const id of ['destinationStreet','destinationStreet2'])move($(id)?.closest('label'),street);
  for(const id of ['destination','destinationCity','destinationState','country'])move($(id)?.closest('label'),town);
  const choices=$('destination-city-choice')?.closest('label');if(choices)town.append(choices);
  const contact=recipient.querySelector('.counter-contact-grid');contact?.after(street,town);
  const sender=$('customer-sender'),senderTown=sender?.querySelector('.people-town-grid'),senderStreet=sender?.querySelector('.people-street-grid');if(senderTown&&senderStreet)senderTown.before(senderStreet);
  // A full-width status stays readable without making the ZIP column several lines tall.
  for(const[id,parent]of [['destination-postal-status',town],['counter-sender-postal-status',senderTown]]){const status=$(id);if(status&&parent){status.classList.add('fast-postal-status');parent.append(status);}}
  for(const[inputId,parent]of [['destinationStreet',street],['counter-sender-street',senderStreet]]){const hint=$(inputId)?.closest('label')?.querySelector('.counter-status');if(hint&&parent){hint.classList.add('fast-postal-status');parent.append(hint);}}
  for(const[id,label]of [['destinationStreet','Delivery street address'],['destinationStreet2','Apartment / suite (if any)'],['destinationCity','City'],['destinationState','State / province'],['country','Country']]){const wrap=$(id)?.closest('label'),text=[...(wrap?.childNodes||[])].find(child=>child.nodeType===Node.TEXT_NODE&&child.textContent.trim());if(text)text.textContent=label;}
  for(const[id,label]of [['counter-sender-zip','ZIP code'],['counter-sender-city','City'],['counter-sender-state','State']]){const wrap=$(id)?.closest('label'),text=[...(wrap?.childNodes||[])].find(child=>child.nodeType===Node.TEXT_NODE&&child.textContent.trim());if(text)text.textContent=label;}
  const extras=recipient.querySelector('.counter-contact-extras');if(extras)town.after(extras);
  const generic=/^(Enter the full street address, including the building number\.|Enter the ZIP code first, then the street address\. Choose a matching address below\.|Enter the postal code or city first, then choose a matching street address\.|Enter ZIP code first to fill city and state from this PC\.|Enter the full postal code to fill city and province from this PC\.|Enter the postal code, city and state \/ province from the address\.)$/;
  for(const card of [sender,recipient]){if(!card)continue;const hints=[...card.querySelectorAll('.fast-postal-status')],reflect=()=>{for(const hint of hints)hint.classList.toggle('fast-default-guidance',generic.test(hint.textContent.trim()));};for(const hint of hints)new MutationObserver(reflect).observe(hint,{childList:true,subtree:true,characterData:true});reflect();}
  const origin=document.querySelector('.people-store-origin');if(origin){const details=node('details',undefined,'fast-store-origin'),summary=node('summary');summary.id='fast-origin-summary';origin.before(details);details.append(summary,origin);}
  for(const id of ['customer-sender-title','counter-recipient-title'])if($(id))$(id).textContent=id==='customer-sender-title'?'Sender / return address':'Recipient / deliver to';
}
function buildFastNavigation(){
  const nav=document.querySelector('.station-navigation');if(!nav)return;const more=node('details',undefined,'fast-more-tools');more.id='fast-more-tools';const summary=node('summary','More tools'),content=node('div',undefined,'fast-more-content');summary.id='fast-more-summary';more.append(summary,content);nav.append(more);move(nav.querySelector('.station-nav-bottom'),content);more.addEventListener('click',event=>{if(event.target.closest('button'))more.open=false;});more.addEventListener('keydown',event=>{if(event.key==='Escape'){more.open=false;summary.focus();}});
  const update=()=>{for(const id of ['station-customers','station-mail-services','station-mailboxes','station-inventory','station-utilities']){const button=$(id);if(button)move(button,content);}const staff=$('station-staff');if(staff&&staff.parentElement!==nav)more.before(staff);reflectFastNavigation();};
  const observer=new MutationObserver(()=>queueMicrotask(update));observer.observe(nav,{childList:true,subtree:true});queueMicrotask(update);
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
  const help=node('p','Press Enter for the next field. Tab works too.','fast-entry-key-hint');addresses.prepend(help);
  const addressIds=['counter-sender-name','counter-sender-phone','counter-sender-street','counter-sender-street2','counter-sender-zip','counter-sender-city','counter-sender-state','counter-recipient-name','counter-recipient-phone','counter-recipient-company','counter-recipient-email','destinationStreet','destinationStreet2','destination','destinationCity','destinationState'];
  const form=$('package-form');form.addEventListener('keydown',event=>{
    if(event.key!=='Enter'||event.defaultPrevented||event.isComposing||event.ctrlKey||event.altKey||event.metaKey||event.shiftKey)return;
    const input=event.target,isAddress=addressIds.includes(input.id),boxField=input.dataset?.boxField||input.id,isBox=input.closest?.('#package-boxes')&&['weightLb','weightOz','length','width','height','declaredValue'].includes(boxField);
    if(!isAddress&&!isBox||input.disabled||input.getAttribute('aria-expanded')==='true')return;
    event.preventDefault();
    if(event.repeat)return;
    const fields=[...addressIds.map(id=>$(id)),...[...document.querySelectorAll('#package-boxes > .package-box')].flatMap(row=>['weightLb','weightOz','length','width','height','declaredValue'].map(name=>row.querySelector(row.id==='box-1'?'#'+name:'[data-box-field="'+name+'"]')))];
    const visible=fields.filter(field=>field&&!field.disabled&&!field.closest('details:not([open])')&&field.getClientRects().length),index=visible.indexOf(input),next=visible[index+1];
    if(next)next.focus();else $('station-find-prices')?.focus();
  });
  refreshBoxShortcuts();
}
