import {applyStoreSettings,packageData,copyText,announce,clearQuotes} from './app.mjs';
import {packageCount,packageLabel,packageDetailsLines,packageField,showPackageErrors} from './packages-ui.mjs';
import {formatMoney,parseMoneyToCents} from './quote-core.mjs';
import {retailQuote,getPackingSelection} from './packing-state.mjs';
import {getSenderInput,validateSenderFields} from './sender-ui.mjs';

const $=id=>document.getElementById(id);
const NAMES={dhl:'DHL Express',fedex:'FedEx',ups:'UPS',usps:'USPS'};
const LINKS={dhl:'https://mydhl.express.dhl/us/en/home.html',fedex:'https://www.fedex.com/en-us/online/rating.html',ups:'https://www.ups.com/us/en/shipping/quote',usps:'https://cns.usps.com/'};
const DOCS={dhl:'https://developer.dhl.com/api-reference/mydhl-api-dhl-express',fedex:'https://developer.fedex.com/api/en-us/get-started.html',ups:'https://developer.ups.com/get-started?loc=en_US',usps:'https://developers.usps.com/getting-started'};
let state=null,automatic=true,modeChosen=false,selected=null,search=null,generation=0,controller=null,managerBusy=false,selectionSequence=0,appliedStoreFingerprint='';
const newFields=['destinationCity','destinationState','destinationStreet','destinationStreet2','contentsKind','customsValue','manufactureCountry'];

function fragment(markup){const template=document.createElement('template');template.innerHTML=markup;return template.content;}
function text(tag,content,className){const node=document.createElement(tag);node.textContent=content;if(className)node.className=className;return node;}
function alertError(error){announce(error?.message||'That action could not be completed. Please try again.');}

async function api(path,payload,method='POST',options={}){
  const response=await fetch(path,{method,credentials:'same-origin',cache:'no-store',headers:payload!==undefined?{'Content-Type':'application/json','X-CSRF-Token':state?.csrfToken||''}:{},body:payload!==undefined?JSON.stringify(payload):undefined,signal:AbortSignal.timeout(Math.min(options.timeoutMs||45000,path.startsWith('/api/backups/')?600000:120000))});
  const body=await response.json();
  if(!response.ok){const error=new Error(body.error||'ShipSimple could not complete this action.');error.fields=body.fields;error.code=body.code;error.status=response.status;throw error;}
  return body;
}

// All interpolated content in these templates is fixed application copy. Carrier/user values use textContent.
document.querySelector('.route-fields').after(fragment(`<div class="destination-details" id="destination-details" hidden><label>Destination city<input id="destinationCity" name="destinationCity" maxlength="80" autocomplete="off" aria-describedby="destinationCity-error"><span class="field-error" id="destinationCity-error"></span></label><label>State / province<input id="destinationState" name="destinationState" maxlength="30" placeholder="e.g. NY or ON" autocomplete="off" aria-describedby="destinationState-error"><span class="field-error" id="destinationState-error"></span></label><label>Street address <span class="optional-label">needed for a shipping label</span><input id="destinationStreet" name="destinationStreet" maxlength="100" autocomplete="off" aria-describedby="destinationStreet-error"><span class="field-error" id="destinationStreet-error"></span></label></div>`));
$('destination-details').append(fragment(`<label>Apartment, suite, unit <span class="optional-label">if applicable</span><input id="destinationStreet2" name="destinationStreet2" maxlength="100" autocomplete="off" aria-describedby="destinationStreet2-error"><span class="field-error" id="destinationStreet2-error"></span></label>`));
$('international-note').prepend(fragment(`<div class="customs-fields" id="customs-fields" hidden><label>Contents type<select id="contentsKind"><option value="goods">Goods / merchandise</option><option value="documents">Documents only</option></select></label><label>Customs value for all boxes (USD)<input id="customsValue" inputmode="decimal" maxlength="12" placeholder="Actual goods value" aria-describedby="customsValue-error"><span class="field-error" id="customsValue-error"></span></label><label>Country of manufacture<select id="manufactureCountry"><option value="">Choose a country</option></select><span class="field-error" id="manufactureCountry-error"></span></label></div>`));
for(const option of $('country').options){const copy=option.cloneNode(true);copy.selected=false;$('manufactureCountry').append(copy);}
$('package-form').prepend(fragment(`<div class="search-mode" id="search-mode" hidden><label for="mode-select">Where shipping prices come from</label><select id="mode-select"><option value="automatic">Connected carrier prices</option><option value="manual">Carrier websites — use existing logins</option></select></div><div class="setup-needed notice" id="setup-needed" hidden><strong>Set up the store to get started.</strong><p>Save the store address, markup and manager PIN once. Carrier website quotes work without API connections; a manager can add optional API access later.</p><button type="button" class="primary-button" id="setup-start">Set up this store →</button></div>`));
const resultSection=document.createElement('section');resultSection.id='automatic-results';resultSection.className='panel automatic-results';resultSection.hidden=true;
resultSection.append(fragment(`<div class="section-heading"><div class="heading-with-number"><span class="step-number">02</span><div><h2 id="rates-title" tabindex="-1">Shipping options</h2><p id="rate-message">Your connected carriers will appear here.</p></div></div><span class="live-pill">Connected prices · US dollars</span></div><div id="carrier-health" class="carrier-health" aria-live="polite"></div><div id="rates-error" class="notice amber" role="alert" hidden></div><div id="rate-options" class="rate-options"></div><p class="quotes-footnote">Carrier estimates include the fees and extras returned by that carrier. Compare pickup basis, packaging and services. Final billing can change after carrier inspection.</p>`));
document.querySelector('.carriers-panel').before(resultSection);
document.querySelector('.price-panel .markup-setting').before(fragment(`<div id="auto-price-content" hidden><div class="selected-service"><span id="auto-carrier"></span><strong id="auto-service"></strong><small id="auto-time"></small><span id="auto-box-summary" class="all-boxes-price"></span></div><dl class="price-breakdown"><div><dt>Carrier estimate</dt><dd id="auto-base"></dd></div><div><dt id="auto-markup-label">Store markup</dt><dd id="auto-markup"></dd></div><div id="auto-flat-row" hidden><dt>Handling fee</dt><dd id="auto-flat"></dd></div></dl><div class="total-line"><span>Charge customer</span><strong id="auto-total"></strong><small>US dollars · Silver adds any tax</small></div><div class="quote-warnings" id="auto-warnings"></div><button type="button" class="primary-button copy-total" id="auto-copy-total">Copy price for Silver <span aria-hidden="true">⧉</span></button><button type="button" class="text-button copy-summary" id="auto-copy-note">Copy shipping note</button><button type="button" class="text-button copy-summary" id="print-quote">Print price quote</button><p class="pos-note">Enter this total in Silver. Label purchase is a separate step after payment.</p></div>`));

const managerDialog=document.createElement('dialog');managerDialog.id='manager-dialog';managerDialog.className='manager-dialog';managerDialog.setAttribute('aria-labelledby','manager-title');
managerDialog.append(fragment(`<div class="dialog-heading"><div><p class="eyebrow">ONE-TIME STORE SETUP</p><h2 id="manager-title">Ready for the counter.</h2></div><button type="button" class="close-button" id="manager-close" aria-label="Close manager settings">×</button></div><p id="manager-message" class="dialog-intro"></p><div id="manager-error" class="field-error" role="alert"></div><form id="unlock-form" hidden><label>Manager PIN or passphrase<input type="password" id="unlock-pin" autocomplete="current-password" maxlength="128" required></label><button class="primary-button full-width" type="submit">Unlock settings</button></form><div id="manager-settings" hidden><form id="store-form" novalidate><div class="settings-grid"><label class="span-two">Store name <span class="optional-label">optional</span><input id="store-name" maxlength="100" autocomplete="organization"></label><label class="span-two">Store street address<input id="store-street" maxlength="100" autocomplete="street-address" required></label><label>City<input id="store-city" maxlength="80" required></label><label>State<input id="store-state" maxlength="2" placeholder="CA" required></label><label>ZIP code<input id="store-zip" maxlength="10" inputmode="numeric" required></label><label>Store time zone<select id="store-timezone"><option value="America/Los_Angeles">Pacific</option><option value="America/Denver">Mountain</option><option value="America/Phoenix">Arizona</option><option value="America/Chicago">Central</option><option value="America/New_York">Eastern</option><option value="America/Anchorage">Alaska</option><option value="Pacific/Honolulu">Hawaii</option></select></label><label>Markup on cost (%)<input id="store-percent" inputmode="decimal" maxlength="7" required></label><label>Handling fee (USD)<input id="store-flat" inputmode="decimal" maxlength="12" required></label><label class="span-two">How packages reach the carrier<select id="store-pickup"><option value="dropoff">We drop packages off at the carrier</option><option value="scheduled">We have an existing scheduled pickup</option></select></label></div><p class="calculation-example" id="store-example">A $10 carrier quote + 20% = $12 customer price.</p><p class="field-hint">Rates use your own box. New pickup bookings and pickup fees are not arranged here. POS tax is separate.</p><div id="new-manager-fields"><label>Create a manager PIN or passphrase<input id="new-manager-pin" type="password" autocomplete="new-password" maxlength="128" placeholder="At least 6 digits or a 10-character passphrase"></label><label class="confirm-pin">Enter it again<input id="confirm-manager-pin" type="password" autocomplete="new-password" maxlength="128"></label><p class="field-hint">Store this securely. Only a manager can change markup or carrier connections.</p></div><button class="primary-button full-width" type="submit" id="save-store">Save store settings</button></form><section class="connection-settings" aria-labelledby="carrier-setup-title"><h3 id="carrier-setup-title">Connect your carriers</h3><p class="field-hint">Use API credentials issued through each developer portal. A carrier website password is not an API credential. Values are encrypted for this Windows user and are never sent to the preview host.</p><div id="connection-forms"></div></section><button type="button" class="secondary-button full-width" id="manager-lock">Lock settings & return to counter</button></div>`));
document.body.append(managerDialog);

const connectionFields={dhl:[['username','MyDHL API username'],['password','MyDHL API password'],['accountNumber','DHL account number']],fedex:[['clientId','FedEx API key / client ID'],['clientSecret','FedEx secret key'],['accountNumber','Linked shipping account number']],ups:[['clientId','UPS client ID'],['clientSecret','UPS client secret'],['accountNumber','UPS shipping account number']],usps:[['clientId','USPS consumer key / client ID'],['clientSecret','USPS consumer secret'],['accountNumber','EPS account number (contract pricing only)']]};
connectionFields.usps.push(['crid','USPS CRID (label enrollment)'],['mid','USPS MID (label enrollment)'],['manifestMid','USPS manifest MID (label enrollment)']);
document.querySelector('.settings-grid').append(fragment(`<label class="span-two">Sender contact name <span class="optional-label">required for labels</span><input id="store-contact-name" maxlength="70" autocomplete="name"></label><label>Sender phone<input id="store-contact-phone" type="tel" maxlength="25" autocomplete="tel"></label><label>Sender email<input id="store-contact-email" type="email" maxlength="100" autocomplete="email"></label>`));
for(const id of Object.keys(NAMES)){
  const details=document.createElement('details');details.className='connection-form';
  const summary=document.createElement('summary');summary.append(text('strong',NAMES[id]),text('span','Not connected'));details.append(summary);
  const form=document.createElement('form');form.dataset.carrier=id;form.autocomplete='off';
  const link=document.createElement('a');link.href=DOCS[id];link.target='_blank';link.rel='noopener noreferrer';link.textContent='Open the official developer portal ↗';link.className='developer-link';form.append(link);
  for(const [key,label]of connectionFields[id]){const l=text('label',label);const input=document.createElement('input');input.name=key;input.type='password';input.autocomplete='off';input.maxLength=4096;input.setAttribute('aria-label',`${NAMES[id]} ${label}`);l.append(input);form.append(l);}
  const envLabel=text('label','Connection environment');const env=document.createElement('select');env.name='environment';env.append(new Option('Production — real account rates','production'),new Option('Sandbox — testing only; no customer charges','sandbox'));envLabel.append(env);form.append(envLabel);
  if(id==='usps'){const label=text('label','USPS pricing basis');const select=document.createElement('select');select.name='pricingType';select.append(new Option('Commercial — requires eligibility','COMMERCIAL'),new Option('Retail / public','RETAIL'),new Option('Contract — EPS authorization required','CONTRACT'));label.append(select);form.append(label);const billing=text('label','USPS approved billing account type');const accountType=document.createElement('select');accountType.name='accountType';accountType.append(new Option('No EPS approval configured',''),new Option('Approved EPS payment account','EPS'));billing.append(accountType);form.append(billing);}
  const hint=text('p','Save the credentials, then search a package to confirm this account can return rates. Saving alone does not verify carrier access.','field-hint');form.append(hint);
  const actions=document.createElement('div');actions.className='connection-actions';const save=text('button','Save connection','primary-button');save.type='submit';const remove=text('button','Remove connection','text-button');remove.type='button';remove.dataset.remove=id;remove.hidden=true;actions.append(save,remove);form.append(actions);details.append(form);$('connection-forms').append(details);
  form.addEventListener('submit',async event=>{event.preventDefault();if(managerBusy)return;managerBusy=true;save.disabled=true;$('manager-error').textContent='';try{const payload=Object.fromEntries(new FormData(form));state=await api(`/api/carriers/${id}`,payload);form.reset();invalidate();refreshState();renderManager();announce(`${NAMES[id]} credentials saved. Search a package to verify rate access.`);}catch(error){$('manager-error').textContent=error.message;}finally{managerBusy=false;save.disabled=false;}});
  remove.addEventListener('click',async()=>{if(!confirm(`Remove the saved ${NAMES[id]} API connection from this Windows user?`))return;try{state=await api(`/api/carriers/${id}`,{},'DELETE');form.reset();invalidate();refreshState();renderManager();announce(`${NAMES[id]} connection removed.`);}catch(error){$('manager-error').textContent=error.message;}});
}

function showErrors(errors={}){
  for(const [id,message]of Object.entries(errors)){
    const field=packageField(id),error=field?document.getElementById(field.getAttribute('aria-describedby')?.split(' ')[0]):$(id+'-error');if(error)error.textContent=message;if(field){field.setAttribute('aria-invalid','true');if(!field.getAttribute('aria-label'))field.setAttribute('aria-label',field.closest('label')?.childNodes[0]?.textContent?.trim()||id);}
  }
  showPackageErrors(errors);const first=Object.keys(errors)[0];
  if(first==='setup')openManager();else if(first==='customs')$('customs-check').focus();else packageField(first)?.focus();
}
function clearErrors(){document.querySelectorAll('#package-form .field-error').forEach(error=>error.textContent='');document.querySelectorAll('#package-form [aria-invalid]').forEach(field=>field.removeAttribute('aria-invalid'));}
function shipmentPayload(){return {...packageData(),...Object.fromEntries(newFields.map(id=>[id,$(id).value.trim()])),customsConfirmed:$('customs-check').checked,...(getSenderInput()?{sender:getSenderInput()}:{})};}
function fingerprint(){return JSON.stringify(shipmentPayload());}
function invalidate(){generation++;controller?.abort();controller=null;search=null;selected=null;document.body.classList.remove('auto-selected');$('auto-price-content').hidden=true;$('rate-options').replaceChildren();$('carrier-health').replaceChildren();$('rates-error').hidden=true;$('rate-message').textContent='Your connected carriers will appear here.';setSearching(false);document.dispatchEvent(new CustomEvent('shipsimple:invalidate'));}
function setSearching(busy){const button=$('package-form').querySelector('[type=submit]');button.disabled=busy;button.textContent=busy?'Checking carriers…':state&&automatic?'Find shipping prices →':'Continue to shipping prices →';$('automatic-results').setAttribute('aria-busy',String(busy));}

function refreshState(){
  if(!state)return;
  const configured=state.carriers.filter(c=>c.configured).length;
  if((!modeChosen||configured===0)&&automatic!==(configured>0)){automatic=configured>0;invalidate();clearQuotes();}
  $('mode-select').value=automatic?'automatic':'manual';
  const settingsKey=JSON.stringify(state.settings);if(settingsKey!==appliedStoreFingerprint){applyStoreSettings(state);appliedStoreFingerprint=settingsKey;}
  document.body.classList.toggle('connected-auto',automatic);
  $('origin').readOnly=true;$('origin').setAttribute('aria-description','Store ZIP code. A manager can change the shipping address in Store setup.');
  $('search-mode').hidden=false;$('destination-details').hidden=false;$('customs-fields').hidden=$('country').value==='US';
  $('automatic-results').hidden=!automatic;document.querySelector('.carriers-panel').hidden=automatic;
  $('setup-needed').hidden=!!state.settings.configured;
  if($('local-connection-status'))$('local-connection-status').textContent=configured?`${configured} carrier connection${configured===1?'':'s'} configured. Search a package to confirm rate access.`:'Use the store’s existing carrier website logins.';
  const mode=document.querySelector('.mode-label div');mode.querySelector('strong').textContent='Windows counter';mode.querySelector('span').textContent=`${configured}/4 carriers configured · USD`;
  document.querySelector('.intro-copy').textContent=automatic?'Enter the package once. Compare prices. Confirm payment in Silver, then buy and print.':'Compare carrier website quotes with the store’s saved markup.';
  $('step-three').lastChild.textContent=automatic?' Payment & labels':' Pay & save';
  document.querySelector('.privacy-note').lastChild.textContent=' Online address help shares address searches when enabled. Saved customer records stay on this PC.';
  setSearching(false);
  document.dispatchEvent(new CustomEvent('shipsimple:state'));
}

function renderHealth(statuses){$('carrier-health').replaceChildren();for(const item of statuses){const box=document.createElement('div');box.className=`carrier-health-item ${item.status}`;box.append(text('strong',NAMES[item.id]),text('span',item.message));const link=document.createElement('a');link.href=LINKS[item.id];link.target='_blank';link.rel='noopener noreferrer';link.textContent='Carrier website ↗';box.append(link);$('carrier-health').append(box);}}
function renderRates(data){
  renderHealth(data.carriers);$('rate-options').replaceChildren();
  $('rate-message').textContent=data.quotes.length?`${data.quotes.length} option${data.quotes.length===1?'':'s'} for all ${packageLabel(data.packageCount||packageCount())} · sorted by customer price · valid for 15 minutes`:'No automatic prices returned. Check the carrier messages below.';
  if(!data.quotes.length){$('rates-error').hidden=false;$('rates-error').textContent='No supported rate was returned. Check the shipment and API access, or switch to carrier websites. No payment or booking was made.';}
  data.quotes.forEach((rawQuote,index)=>{
    const quote=retailQuote(rawQuote),card=document.createElement('article');card.className='rate-option';card.dataset.quote=quote.id;card.classList.toggle('chosen',selected?.id===quote.id);
    const info=document.createElement('div');info.className='rate-description';info.append(text('span',NAMES[quote.carrier],'rate-carrier'),text('strong',quote.serviceName),text('small',`${quote.pricingBasis==='account'?'Account rate':quote.pricingBasis==='commercial'?'Commercial rate':quote.pricingBasis==='contract'?'Contract rate':'Retail rate'}${quote.deliveryText?' · '+quote.deliveryText:quote.deliveryDate?' · carrier date '+quote.deliveryDate:''}`));
    if(quote.environment==='sandbox')info.append(text('span','SANDBOX TEST · do not charge','sandbox-label'));else if(index===0)info.append(text('span','Lowest returned customer price','lowest-tag'));
    const price=document.createElement('div');price.className='rate-price';price.append(text('small',`${formatMoney(quote.baseCents)} carrier estimate`),text('strong',formatMoney(quote.totalCents)),text('small',`all ${packageLabel(quote.packageCount||packageCount())} · with markup${quote.packingTotalCents?' + packing':''} · before POS tax`));
    const button=text('button',quote.environment==='sandbox'?'View test result':'Select quote →','select-quote');button.type='button';button.setAttribute('aria-label',`${quote.environment==='sandbox'?'View test':'Select'} ${NAMES[quote.carrier]} ${quote.serviceName}, customer price ${formatMoney(quote.totalCents)}`);button.addEventListener('click',()=>selectRate(quote,button));
    card.append(info,price,button);$('rate-options').append(card);
  });
}

async function selectRate(quote,button){
  if(!search||search.fingerprint!==fingerprint()||Date.now()>=quote.expiresAt){invalidate();announce('Find fresh rates for this package before selecting a price.');return;}
  button.disabled=true;const requestGeneration=generation,requestFingerprint=fingerprint(),requestId=search.requestId,sequence=++selectionSequence,packing=getPackingSelection();
  try{const verified=quote.environment==='sandbox'?quote:await api('/api/quote',{id:quote.id,packingLines:packing.packingLines,packingCatalogRevision:packing.catalogRevision});if(generation!==requestGeneration||fingerprint()!==requestFingerprint||search?.requestId!==requestId||selectionSequence!==sequence||packing.fingerprint!==getPackingSelection().fingerprint||!automatic)return;selected=verified;renderSelected();document.querySelectorAll('.rate-option').forEach(card=>card.classList.toggle('chosen',card.dataset.quote===quote.id));$('step-three').classList.add('active');announce(quote.environment==='sandbox'?'Sandbox test rate selected. Customer charging is disabled.':`${NAMES[quote.carrier]} selected. Customer price ${formatMoney(retailQuote(verified).totalCents)}, before POS tax.`);if(matchMedia('(max-width:650px)').matches)$('price-title').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});}catch(error){if(generation!==requestGeneration||selectionSequence!==sequence)return;alertError(error);if(error.code==='STALE_QUOTE')invalidate();}finally{button.disabled=false;}
}
function renderSelected(){
  if(!selected)return;const q=retailQuote(selected);
  document.body.classList.add('auto-selected');$('auto-price-content').hidden=false;
  $('auto-carrier').textContent=`${NAMES[q.carrier]} · ${q.pricingBasis} rate`;$('auto-service').textContent=q.serviceName;$('auto-box-summary').textContent=`Total for ${packageLabel(q.packageCount||packageCount())}`;$('auto-time').textContent=`Quoted ${new Date(q.createdAt).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})} · valid for 15 minutes`;
  $('auto-base').textContent=formatMoney(q.baseCents);$('auto-markup-label').textContent=`Store markup (${state.settings.markupPercent}%)`;
  const flat=parseMoneyToCents(state.settings.flatFee)||0;$('auto-markup').textContent=formatMoney(q.markupCents-flat);$('auto-flat').textContent=formatMoney(flat);$('auto-flat-row').hidden=!flat;$('auto-total').textContent=formatMoney(q.totalCents);
  if($('auto-packing-row')){$('auto-packing-row').hidden=!q.packingTotalCents;$('auto-packing-total').textContent=formatMoney(q.packingTotalCents);}
  $('auto-warnings').replaceChildren();for(const warning of q.warnings||[])$('auto-warnings').append(text('p',warning));if(q.purchaseSupported===false){const help=text('p',`Complete all ${packageLabel(q.packageCount||packageCount())} and their labels on the carrier website. After payment in Silver, save the completed shipment below.`);const link=document.createElement('a');link.href=LINKS[q.carrier];link.target='_blank';link.rel='noopener noreferrer';link.textContent='Open carrier website ↗';help.append(document.createTextNode(' '),link);$('auto-warnings').append(help);}
  for(const id of ['auto-copy-total','auto-copy-note','print-quote'])$(id).disabled=q.environment==='sandbox';
  document.dispatchEvent(new CustomEvent('shipsimple:selection'));
}

$('package-form').addEventListener('submit',async event=>{
  if(!state||!automatic)return;event.preventDefault();event.stopImmediatePropagation();
  if(!validateSenderFields({show:true,focus:true}).valid){announce('Finish the highlighted customer and return-address fields first.');return;}
  clearErrors();const payload=shipmentPayload();invalidate();const requestGeneration=generation;const key=fingerprint();
  if(!state.settings.configured){openManager();return;}
  setSearching(true);$('automatic-results').hidden=false;$('rates-error').hidden=true;$('rate-message').textContent='Checking connected carriers. This usually takes a few seconds…';
  $('rates-title').focus({preventScroll:true});$('automatic-results').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'start'});
  try{
    const data=await api('/api/rates',payload);
    if(generation!==requestGeneration||key!==fingerprint())return;
    search={...data,fingerprint:key};renderRates(data);$('step-two').classList.add('active');announce(`${data.quotes.length} shipping options returned. Review the carrier messages and choose a service.`);
  }catch(error){if(generation!==requestGeneration)return;$('rates-error').hidden=false;$('rates-error').textContent=error.name==='TimeoutError'?'The rate search took too long. Check your connection and try again.':error.message;showErrors(error.fields);if(error.code==='NO_CARRIERS')openManager();}
  finally{if(generation===requestGeneration)setSearching(false);}
},true);
document.addEventListener('shipsimple:boxes-changed',()=>{if(state&&automatic)invalidate();});
for(const input of $('package-form').querySelectorAll('input,select'))input.addEventListener('input',()=>{if(state&&automatic&&input.id!=='mode-select')invalidate();});
$('mode-select').addEventListener('change',()=>{modeChosen=true;automatic=$('mode-select').value==='automatic';invalidate();clearQuotes();refreshState();});
function updateCustomsVisibility(){$('manufactureCountry').closest('label').hidden=$('contentsKind').value==='documents';}
$('contentsKind').addEventListener('change',updateCustomsVisibility);
$('country').addEventListener('change',()=>{if(!state)return;const international=$('country').value!=='US';$('customs-fields').hidden=!international;const details=$('contents').closest('details');if(international){details.open=true;$('contents').placeholder='Describe the actual goods or documents';}const summary=details.querySelector('summary');summary.childNodes[0].textContent=international?'Contents & customs ':'Contents & extra services ';const optional=summary.querySelector('.optional-label');if(optional)optional.textContent=international?'required for international':'optional';});
$('confirm-reset').addEventListener('click',()=>{invalidate();clearErrors();updateCustomsVisibility();if(state)refreshState();});

async function verifiedSelection(){if(!selected||!search||search.fingerprint!==fingerprint())throw new Error('Find and select a fresh rate first.');const requestGeneration=generation,id=selected.id,key=fingerprint(),packing=getPackingSelection();const verified=await api('/api/quote',{id,packingLines:packing.packingLines,packingCatalogRevision:packing.catalogRevision});if(generation!==requestGeneration||selected?.id!==id||key!==fingerprint()||packing.fingerprint!==getPackingSelection().fingerprint)throw new Error('The package, packing or selected service changed. Review a fresh price before copying.');return verified;}
$('auto-copy-total').addEventListener('click',async()=>{try{const q=await verifiedSelection();await copyText(q.copyAmount,'Customer price copied. Enter it in the Silver shipping item.');}catch(error){alertError(error);invalidate();}});
$('auto-copy-note').addEventListener('click',async()=>{try{const q=await verifiedSelection();await copyText(q.shippingNote,'Shipping note copied.');}catch(error){alertError(error);invalidate();}});
$('print-quote').addEventListener('click',async()=>{try{await verifiedSelection();window.print();}catch(error){alertError(error);invalidate();}});

function renderManager(){
  const initial=!state.manager.configured,unlocked=initial||state.manager.unlocked;
  $('unlock-form').hidden=unlocked;$('manager-settings').hidden=!unlocked;$('new-manager-fields').hidden=!initial;
  $('manager-message').textContent=initial?'A manager sets the shipping address, markup, and PIN once. API credentials can be connected after this step.':unlocked?'Manager settings are open for five minutes. Close this window to lock them. Saved API secrets are never displayed.':'Enter the manager PIN or passphrase to change the store address, markup, or carrier connections.';
  const s=state.settings,o=s.origin||{};
  const fields={'store-name':s.businessName||'','store-street':o.streetLines?.[0]||'','store-city':o.city||'','store-state':o.state||'','store-zip':o.postalCode||'','store-timezone':o.timeZone||Intl.DateTimeFormat().resolvedOptions().timeZone,'store-percent':s.markupPercent||'20','store-flat':s.flatFee||'0.00','store-pickup':s.pickupMethod||'dropoff','store-contact-name':o.contact?.name||'','store-contact-phone':o.contact?.phone||'','store-contact-email':o.contact?.email||''};
  for(const [id,value]of Object.entries(fields))$(id).value=value;
  $('new-manager-pin').value='';$('confirm-manager-pin').value='';$('unlock-pin').value='';
  document.querySelector('.connection-settings').hidden=initial;
  for(const carrier of state.carriers){const form=document.querySelector(`[data-carrier="${carrier.id}"]`);form.reset();form.elements.environment.value=carrier.environment;if(form.elements.pricingType)form.elements.pricingType.value=carrier.pricingType||'COMMERCIAL';if(form.elements.accountType)form.elements.accountType.value=carrier.accountType||'';form.closest('details').querySelector('summary span').textContent=carrier.configured?`${carrier.environment==='sandbox'?'Sandbox':'Production'} credentials saved`:'Not connected';for(const [key]of connectionFields[carrier.id])form.elements[key].placeholder=carrier.configured?'Saved — leave blank to keep':'Not saved';form.querySelector('[data-remove]').hidden=!carrier.configured;}
  updateExample();
  document.dispatchEvent(new CustomEvent('shipsimple:manager'));
}
function updateExample(){const percent=Number($('store-percent').value),flat=Number($('store-flat').value);$('store-example').textContent=Number.isFinite(percent)&&Number.isFinite(flat)?`A $10.00 carrier quote → ${formatMoney(1000+Math.round(1000*percent/100)+Math.round(flat*100))} customer price.`:'Enter valid markup and handling amounts.';}
$('store-percent').addEventListener('input',updateExample);$('store-flat').addEventListener('input',updateExample);
async function openManager(){
  if(!state)return;try{state=await api('/api/session',undefined,'GET');$('manager-error').textContent='';renderManager();if(!managerDialog.open)managerDialog.showModal();if(state.manager.configured&&!state.manager.unlocked)$('unlock-pin').focus();}catch(error){alertError(error);}
}
async function closeManager(){
  if(managerBusy){announce('Finishing the settings change. Please wait a moment.');return;}
  managerBusy=true;$('manager-close').disabled=$('manager-lock').disabled=true;$('manager-error').textContent='';
  try{if(state?.manager.unlocked){const locked=await api('/api/lock',{});if(locked.manager?.unlocked)throw new Error('Manager access is still unlocked.');state=locked;}managerDialog.close();}
  catch{$('manager-error').textContent='Manager access could not be locked. Keep this window open and retry Lock settings & return to counter.';}
  finally{document.querySelectorAll('#manager-dialog input[type=password]').forEach(input=>input.value='');managerBusy=false;$('manager-close').disabled=$('manager-lock').disabled=false;document.dispatchEvent(new CustomEvent('shipsimple:manager'));}
}
for(const id of ['settings-button','markup-button','setup-start'])$(id).addEventListener('click',event=>{if(!state)return;event.preventDefault();event.stopImmediatePropagation();openManager();},true);
$('manager-close').addEventListener('click',closeManager);$('manager-lock').addEventListener('click',closeManager);
managerDialog.addEventListener('cancel',event=>{event.preventDefault();closeManager();});
$('unlock-form').addEventListener('submit',async event=>{event.preventDefault();if(managerBusy)return;managerBusy=true;const button=event.submitter;button.disabled=true;$('manager-error').textContent='';try{state=await api('/api/unlock',{pin:$('unlock-pin').value});$('unlock-pin').value='';renderManager();}catch(error){$('manager-error').textContent=error.message;$('unlock-pin').value='';$('unlock-pin').focus();}finally{managerBusy=false;button.disabled=false;}});
$('store-form').addEventListener('submit',async event=>{
  event.preventDefault();if(managerBusy)return;managerBusy=true;$('save-store').disabled=true;$('manager-error').textContent='';
  const settings={businessName:$('store-name').value.trim(),origin:{streetLines:[$('store-street').value.trim()],city:$('store-city').value.trim(),state:$('store-state').value.trim(),postalCode:$('store-zip').value.trim(),timeZone:$('store-timezone').value,countryCode:'US',contact:{name:$('store-contact-name').value.trim(),company:$('store-name').value.trim(),phone:$('store-contact-phone').value.trim(),email:$('store-contact-email').value.trim()}},markupPercent:$('store-percent').value.trim(),flatFee:$('store-flat').value.trim(),pickupMethod:$('store-pickup').value};
  try{const initial=!state.manager.configured;if(initial&&$('new-manager-pin').value!==$('confirm-manager-pin').value)throw new Error('The manager PINs do not match. Enter them again.');state=await api(initial?'/api/setup':'/api/settings',initial?{settings,pin:$('new-manager-pin').value}:settings);$('new-manager-pin').value='';$('confirm-manager-pin').value='';invalidate();refreshState();renderManager();announce('Store settings saved securely on this Windows PC.');}catch(error){$('manager-error').textContent=error.fields?Object.values(error.fields).join(' '):error.message;}
  finally{managerBusy=false;$('save-store').disabled=false;}
});

setInterval(()=>{if(search){const parts=new Intl.DateTimeFormat('en-US',{timeZone:state.settings.origin.timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const get=type=>parts.find(p=>p.type===type).value;const today=`${get('year')}-${get('month')}-${get('day')}`;if(Date.now()>=search.expiresAt||$('shipDate').value<today){invalidate();announce('These carrier rates expired or the ship date passed. Find fresh rates before charging.');}}},5000);
try{if(location.hostname==='127.0.0.1'){
  const response=await fetch('/api/session',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(5000)});
  if(response.ok){const data=await response.json();if(data.app==='shipsimple'){state=data;refreshState();
    $('help-dialog').querySelector('.guide-list').replaceChildren(fragment(`<li><b>1</b><div><strong>Enter the package once.</strong><p>Use packed weight, outside size, destination and ship date. For international goods, include actual customs value and manufacture country.</p></div></li><li><b>2</b><div><strong>Find shipping prices.</strong><p>Connected carriers return their supported services in parallel. Review carrier messages and pricing basis. Sandbox results are marked and cannot be copied for a customer charge.</p></div></li><li><b>3</b><div><strong>Select. Copy. Charge.</strong><p>Choose a service. Your saved markup is included. Copy the price into Silver, then complete the label purchase on the carrier’s site.</p></div></li>`));
    const connectionButton=$('connections-button');connectionButton.textContent='Carrier connection settings';connectionButton.addEventListener('click',event=>{event.stopImmediatePropagation();openManager();},true);const connectionStatus=text('p','Use the store’s existing carrier website logins.');connectionStatus.id='local-connection-status';
    document.querySelector('.connection-note').replaceChildren(connectionStatus,connectionButton,text('p','API credentials are protected for this Windows user. Staff can search rates while manager settings are locked.'));refreshState();
    document.querySelector('footer').lastElementChild.textContent='Shipment details stay in memory. Carrier API requests go directly to official carrier endpoints.';
  }}}
}catch{/* Hosted static previews retain the clearly labelled website/manual workflow. */}
if(!state){const local=location.hostname==='127.0.0.1';const notice=text('p',local?'The local counter connection is unavailable. Reload the page or reopen Start ShipSimple before quoting.':'ShipSimple 1.10.0 web preview. Packing charges, customer receipts, counter records and encrypted backups run in the local Windows app. Website quote comparison is available here.','preview-notice');if(!local){const link=text('a','Open installed Windows counter ↗');link.href='http://127.0.0.1:4173';link.target='_blank';link.rel='noopener noreferrer';notice.append(document.createTextNode(' '),link);}document.querySelector('.intro').after(notice);if(local){document.querySelectorAll('#package-form input,#package-form select,#package-form button,#carrier-cards input,#carrier-cards select,#carrier-cards button').forEach(field=>field.disabled=true);$('settings-button').disabled=true;$('markup-button').disabled=true;}}

export function getContext(){return {state,automatic,selected:retailQuote(selected),shipment:state?shipmentPayload():null,generation};}
export async function refreshConnectedState({invalidateQuotes=true}={}){state=await api('/api/session',undefined,'GET');if(invalidateQuotes)invalidate();refreshState();renderManager();return state;}
export function invalidatePackage(){invalidate();clearQuotes();}
export {api,openManager};
document.addEventListener('shipsimple:packing-changed',()=>{if(state&&search)renderRates(search);if(state&&selected)renderSelected();});
