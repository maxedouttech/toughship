import './release-client.mjs';
import {applyStoreSettings,packageData,copyText,announce,clearQuotes,invalidateManualQuoteDrafts,setShipmentDraftReview,getCarrierComparisonQuotes} from './app.mjs';
import {customerRateOptions} from './customer-display-rates-core.mjs';
import {requestLocalJson} from './local-api-response.mjs';
import {isCounterSession,requireCounterSession,managerUnlockViewIdentity,captureManagerUnlockReply,isCurrentManagerUnlockReply,captureCounterReplyScope,counterReplyScopeCurrent,counterReplyScopeError,preserveCounterSessionActivity} from './counter-session-core.mjs';
import {initOwnerActivity} from './owner-activity.mjs';
import {packageCount,packageLabel,packageDetailsLines,packageField,showPackageErrors} from './packages-ui.mjs';
import {formatMoney,parseMoneyToCents} from './quote-core.mjs';
import {retailQuote,getPackingSelection} from './packing-state.mjs';
import {getSenderInput,validateSenderFields} from './sender-ui.mjs';
import {isCounterCarrierActive,carrierPortal,setCounterCarrierProfile} from './counter-profile.mjs';
import {displayServiceName} from './service-label.mjs';
import {getCustomsInput,getContentsScreeningInput} from './customs-entry.mjs';
import {getPackagingInput} from './packaging-ui.mjs';
import {filterCarrierRates} from './rate-filter.mjs';
import {reviewShipment} from './shipment-guards.mjs';
import {automaticShipmentReady,createAutoQuoteScheduler} from './auto-quote-core.mjs';
import {deliveryAddressNeedsReview} from './shipping-assistance-ui.mjs';
import {addressUnitReviewErrors} from './address-fields.mjs';
import {initEasyPostTest,openEasyPostTestSetting} from './easypost-test-ui.mjs';
import {isEasyPostQuoteEnabled} from './easypost-services-core.mjs';
import {getCachedEasyPostServices,recordDiscoveredEasyPostQuotes} from './easypost-services-ui.mjs';
import {initSquareTerminalSetup} from './square-terminal-setup-ui.mjs';
import {initStripeTerminalSetup} from './stripe-terminal-setup-ui.mjs';

const $=id=>document.getElementById(id);
const NAMES={dhl:'DHL Express',fedex:'FedEx',ups:'UPS',usps:'USPS'};
const LINKS={dhl:'https://mydhl.express.dhl/us/en/home.html',fedex:'https://www.fedex.com/en-us/online/rating.html',ups:'https://www.ups.com/us/en/shipping/quote',usps:'https://cns.usps.com/'};
const DOCS={dhl:'https://developer.dhl.com/api-reference/mydhl-api-dhl-express',fedex:'https://developer.fedex.com/api/en-us/get-started.html',ups:'https://developer.ups.com/get-started?loc=en_US',usps:'https://developers.usps.com/getting-started'};
let state=null,automatic=true,modeChosen=false,selected=null,search=null,generation=0,controller=null,activeRateSearch=null,activeRateFingerprint='',managerBusy=false,selectionSequence=0,appliedStoreFingerprint='';
let autoQuotes,shipmentDraftReviewRequired=false;
const managerDrafts=new Set();let managerExpiryTimer,managerLastEdited,ownerRefreshPending=false,managerUnlockViewKey=null,managerViewGeneration=0,pendingManagerUnlock=null;
function revokeOwnerAccess(){if(!state?.manager?.unlocked)return;state.manager={...state.manager,unlocked:false,expiresAt:0};if(state.staff)state.staff={...state.staff,ownerUnlocked:false,permissions:[]};managerDrafts.clear();renderManager();document.dispatchEvent(new CustomEvent('shipsimple:state'));if(!ownerRefreshPending){ownerRefreshPending=true;queueMicrotask(()=>refreshConnectedState({invalidateQuotes:false}).catch(()=>{}).finally(()=>{ownerRefreshPending=false;}));}}
const newFields=['destinationCity','destinationState','destinationStreet','destinationStreet2','contentsKind','customsValue','manufactureCountry'];
const rateFilters={carrier:'all',sort:'price',maxDays:0};

function fragment(markup){const template=document.createElement('template');template.innerHTML=markup;return template.content;}
function text(tag,content,className){const node=document.createElement(tag);node.textContent=content;if(className)node.className=className;return node;}
function alertError(error){announce(error?.message||'That action could not be completed. Please try again.');}

async function api(path,payload,method='POST',options={}){
  const replyScope=captureCounterReplyScope(state),mutating=!['GET','HEAD'].includes(method);
  const {response,body}=await requestLocalJson(()=>fetch(path,{method,credentials:'same-origin',cache:'no-store',headers:payload!==undefined?{'Content-Type':'application/json','X-CSRF-Token':state?.csrfToken||''}:{},body:payload!==undefined?JSON.stringify(payload):undefined,signal:options.signal?AbortSignal.any([options.signal,AbortSignal.timeout(Math.min(options.timeoutMs||45000,path.startsWith('/api/backups/')?600000:120000))]):AbortSignal.timeout(Math.min(options.timeoutMs||45000,path.startsWith('/api/backups/')?600000:120000))}),{mutating:!['GET','HEAD'].includes(method),signal:options.signal});
  const fullSessionReply=body.app==='shipsimple'||/^\/api\/(session|setup|settings|unlock|lock|providers\/easypost|carriers\/(fedex|ups|dhl|usps))$/.test(path);
  if(fullSessionReply&&!counterReplyScopeCurrent(replyScope,state))throw counterReplyScopeError({mutating});
  if(!response.ok){
    if(counterReplyScopeCurrent(replyScope,state,'owner')&&[401,403].includes(response.status)&&(body.code==='manager_locked'||/_OWNER_REQUIRED$/.test(body.code||'')))revokeOwnerAccess();
    const error=new Error(body.error||'ToughShip could not complete this action.');
    error.fields=body.fields;error.code=body.code;error.status=response.status;
    if(body.code==='REGISTER_CART_OTHER_STATION')for(const key of ['cartId','stationId','stationName','expectedRevision'])error[key]=body[key];
    if(body.code==='REGISTER_SHIPPING_PAYMENT_REVIEW')error.shipmentId=body.shipmentId;
    if(['STAFF_SIGN_IN_REQUIRED','STAFF_SETUP_REQUIRED'].includes(error.code))queueMicrotask(()=>{if(counterReplyScopeCurrent(replyScope,state,'staff'))document.dispatchEvent(new CustomEvent('shipsimple:staff-needed'));});
    throw error;
  }
  if(fullSessionReply)requireCounterSession(body,{mutating});
  const staffId=response.headers.get('X-ShipSimple-Staff'),expiresAt=Number(response.headers.get('X-ShipSimple-Staff-Until'));
  if(counterReplyScopeCurrent(replyScope,state,'staff')&&staffId&&state?.staff?.current?.id===staffId&&Number.isSafeInteger(expiresAt)&&expiresAt>state.staff.current.expiresAt){state.staff.current.expiresAt=expiresAt;document.dispatchEvent(new CustomEvent('shipsimple:staff-activity',{detail:{staffId,expiresAt}}));}
  return fullSessionReply?preserveCounterSessionActivity(body,state):body;
}

// All interpolated content in these templates is fixed application copy. Carrier/user values use textContent.
document.querySelector('.route-fields').after(fragment(`<div class="destination-details" id="destination-details" hidden><label>Destination city<input id="destinationCity" name="destinationCity" maxlength="80" autocomplete="off" aria-describedby="destinationCity-error"><span class="field-error" id="destinationCity-error"></span></label><label><span id="destination-region-label">State</span><input id="destinationState" name="destinationState" maxlength="30" placeholder="CA" autocomplete="off" aria-label="Destination state, province or region" aria-describedby="destinationState-error"><span class="field-error" id="destinationState-error"></span></label><label>Street address <span class="optional-label">needed for a shipping label</span><input id="destinationStreet" name="destinationStreet" maxlength="100" autocomplete="off" aria-describedby="destinationStreet-error"><span class="field-error" id="destinationStreet-error"></span></label></div>`));
$('destination-details').append(fragment(`<label>Apartment, suite, unit <span class="optional-label">if applicable</span><input id="destinationStreet2" name="destinationStreet2" maxlength="100" autocomplete="off" aria-describedby="destinationStreet2-error"><span class="field-error" id="destinationStreet2-error"></span></label>`));
$('international-note').prepend(fragment(`<div class="customs-fields" id="customs-fields" hidden><label>Contents type<select id="contentsKind"><option value="goods">Goods / merchandise</option><option value="documents">Documents only</option></select></label><label>Customs value for all boxes (USD)<input id="customsValue" inputmode="decimal" maxlength="12" placeholder="Actual goods value" aria-describedby="customsValue-error"><span class="field-error" id="customsValue-error"></span></label><label>Country of manufacture<select id="manufactureCountry"><option value="">Choose a country</option></select><span class="field-error" id="manufactureCountry-error"></span></label></div>`));
for(const option of $('country').options){const copy=option.cloneNode(true);copy.selected=false;$('manufactureCountry').append(copy);}
$('package-form').prepend(fragment(`<div class="search-mode" id="search-mode" hidden><label for="mode-select">Where shipping prices come from</label><select id="mode-select"><option value="automatic">Connected carrier prices</option><option value="manual">Carrier websites — use existing logins</option></select></div><div class="setup-needed notice" id="setup-needed" hidden><strong>Set up the store to get started.</strong><p>Save the store address, markup and manager PIN once. Carrier website quotes work without API connections; a manager can add optional API access later.</p><button type="button" class="primary-button" id="setup-start">Set up this store →</button></div>`));
const resultSection=document.createElement('section');resultSection.id='automatic-results';resultSection.className='panel automatic-results';resultSection.hidden=true;
resultSection.append(fragment(`<div class="section-heading"><div class="heading-with-number"><span class="step-number">02</span><div><h2 id="rates-title" tabindex="-1">Shipping options</h2><p id="rate-message">Your connected carriers will appear here.</p></div></div><span class="live-pill">Connected prices · US dollars</span></div><div id="carrier-health" class="carrier-health" aria-live="polite"></div><div id="rates-error" class="notice amber" role="alert" hidden></div><div id="rate-options" class="rate-options"></div><p class="quotes-footnote">Carrier estimates include the fees and extras returned by that carrier. Compare pickup basis, packaging and services. Final billing can change after carrier inspection.</p>`));
document.querySelector('.carriers-panel').before(resultSection);
const filterCss=document.createElement('link');filterCss.rel='stylesheet';filterCss.href='./rate-filter.css';document.head.append(filterCss);
$('rate-options').before(fragment(`<details class="rate-filter" id="rate-filters" hidden><summary>Filter or sort shipping options</summary><div class="rate-filter-fields"><label for="rate-filter-carrier">Carrier<select id="rate-filter-carrier"><option value="all">All carriers</option><option value="fedex">FedEx</option><option value="ups">UPS</option></select></label><label for="rate-filter-speed">Carrier’s estimated speed<select id="rate-filter-speed"><option value="0">Any speed</option><option value="1">Up to 1 business day</option><option value="2">Up to 2 business days</option><option value="3">Up to 3 business days</option></select></label><label for="rate-filter-sort">Show first<select id="rate-filter-sort"><option value="price">Lowest customer price</option><option value="fastest">Fastest carrier estimate</option></select></label></div><p>Delivery times are carrier estimates. Options without an estimated number of business days are excluded when a speed limit is chosen.</p><button type="button" class="rate-filter-reset" id="rate-filter-reset">Show all options</button></details>`));
function resetRateFilters(){rateFilters.carrier='all';rateFilters.sort='price';rateFilters.maxDays=0;$('rate-filter-carrier').value='all';$('rate-filter-speed').value='0';$('rate-filter-sort').value='price';}
for(const[id,key]of [['rate-filter-carrier','carrier'],['rate-filter-sort','sort'],['rate-filter-speed','maxDays']])$(id).addEventListener('change',()=>{rateFilters[key]=key==='maxDays'?Number($(id).value):$(id).value;if(search)renderRates(search);});
$('rate-filter-reset').addEventListener('click',()=>{resetRateFilters();if(search)renderRates(search);});
document.querySelector('.price-panel .markup-setting').before(fragment(`<div id="auto-price-content" hidden><div class="selected-service"><span id="auto-carrier"></span><strong id="auto-service"></strong><small id="auto-time"></small><span id="auto-box-summary" class="all-boxes-price"></span></div><dl class="price-breakdown"><div><dt>Carrier estimate</dt><dd id="auto-base"></dd></div><div><dt id="auto-markup-label">Store markup</dt><dd id="auto-markup"></dd></div><div id="auto-flat-row" hidden><dt>Handling fee</dt><dd id="auto-flat"></dd></div></dl><div class="total-line"><span>Charge customer</span><strong id="auto-total"></strong><small>US dollars · ToughShip register applies approved tax</small></div><div class="quote-warnings" id="auto-warnings"></div><button type="button" class="primary-button copy-total" id="auto-copy-total">Copy shipping price <span aria-hidden="true">⧉</span></button><button type="button" class="text-button copy-summary" id="auto-copy-note">Copy shipping note</button><button type="button" class="text-button copy-summary" id="print-quote">Print price quote</button><p class="pos-note">Save this shipment’s payment in the ToughShip register before buying labels.</p></div>`));

const managerDialog=document.createElement('dialog');managerDialog.id='manager-dialog';managerDialog.className='manager-dialog';managerDialog.setAttribute('aria-labelledby','manager-title');
managerDialog.append(fragment(`<div class="dialog-heading"><div><p class="eyebrow">ONE-TIME STORE SETUP</p><h2 id="manager-title">Ready for the counter.</h2></div><button type="button" class="close-button" id="manager-close" aria-label="Close manager settings">×</button></div><p id="manager-message" class="dialog-intro"></p><div id="manager-error" class="field-error" role="alert"></div><form id="unlock-form" hidden><label>Manager PIN or passphrase<input type="password" id="unlock-pin" autocomplete="current-password" maxlength="128" required></label><button class="primary-button full-width" type="submit">Unlock settings</button></form><div id="manager-settings" hidden><form id="store-form" novalidate><div class="settings-grid"><label class="span-two">Store name <span class="optional-label">optional</span><input id="store-name" maxlength="100" autocomplete="organization"></label><label class="span-two">Store street address<input id="store-street" maxlength="100" autocomplete="address-line1" required></label><label class="span-two">Suite or unit <span class="optional-label">optional</span><input id="store-street-unit" maxlength="100" autocomplete="address-line2"></label><label>City<input id="store-city" maxlength="80" required></label><label>State<input id="store-state" maxlength="2" placeholder="CA" required></label><label>ZIP code<input id="store-zip" maxlength="10" inputmode="numeric" required></label><label>Store time zone<select id="store-timezone"><option value="America/Los_Angeles">Pacific</option><option value="America/Denver">Mountain</option><option value="America/Phoenix">Arizona</option><option value="America/Chicago">Central</option><option value="America/New_York">Eastern</option><option value="America/Anchorage">Alaska</option><option value="Pacific/Honolulu">Hawaii</option></select></label><label>Markup on cost (%)<input id="store-percent" inputmode="decimal" maxlength="7" required></label><label>Handling fee (USD)<input id="store-flat" inputmode="decimal" maxlength="12" required></label><label class="span-two">How packages reach the carrier<select id="store-pickup"><option value="dropoff">We drop packages off at the carrier</option><option value="scheduled">We have an existing scheduled pickup</option></select></label></div><p class="calculation-example" id="store-example">A $10 carrier quote + 20% = $12 customer price.</p><p class="field-hint">Rates use your own box. New pickup bookings and pickup fees are not arranged here. POS tax is separate.</p><div id="new-manager-fields"><label>Create a manager PIN or passphrase<input id="new-manager-pin" type="password" autocomplete="new-password" maxlength="128" placeholder="At least 6 digits or a 10-character passphrase"></label><label class="confirm-pin">Enter it again<input id="confirm-manager-pin" type="password" autocomplete="new-password" maxlength="128"></label><p class="field-hint">Store this securely. Only a manager can change markup or carrier connections.</p></div><button class="primary-button full-width" type="submit" id="save-store">Save store settings</button></form><section class="connection-settings" aria-labelledby="carrier-setup-title"><h3 id="carrier-setup-title">Connect your carriers</h3><p class="field-hint">Use API credentials issued through each developer portal. A carrier website password is not an API credential. Values are encrypted for this Windows user and are never sent to the preview host.</p><div id="connection-forms"></div></section><button type="button" class="secondary-button full-width" id="manager-lock">Lock settings & return to counter</button></div>`));
document.body.append(managerDialog);
export function setManagerFormDraft(form, changed, field) {
  if (changed) {
    managerDrafts.add(form);
    managerLastEdited = field;
  } else {
    managerDrafts.delete(form);
    if (managerLastEdited?.form === form) managerLastEdited = null;
  }
}
for(const kind of ['input','change'])managerDialog.addEventListener(kind,event=>{
  const form=event.target.closest('form');
  if(form&&(form.id==='store-form'||form.id==='easypost-form'||form.matches('[data-carrier]')))
    setManagerFormDraft(form,true,event.target);
});
const managerLeave=document.createElement('section');managerLeave.id='manager-leave-draft';managerLeave.className='notice';managerLeave.hidden=true;managerLeave.setAttribute('role','alert');managerLeave.append(text('h3','Keep your unfinished settings?'),text('p','These changes have not been saved. Keep entering details, or leave without saving them.'));const keepManagerDraft=text('button','Keep entering details','primary-button'),discardManagerDraft=text('button','Leave without saving','text-button');keepManagerDraft.type=discardManagerDraft.type='button';keepManagerDraft.id='manager-keep-draft';discardManagerDraft.id='manager-discard-draft';keepManagerDraft.addEventListener('click',()=>{managerLeave.hidden=true;(managerLastEdited?.isConnected?managerLastEdited:$('settings-search'))?.focus();});discardManagerDraft.addEventListener('click',()=>{managerDrafts.clear();managerLeave.hidden=true;closeManager({discard:true});});managerLeave.append(keepManagerDraft,discardManagerDraft);$('manager-settings').before(managerLeave);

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
  form.addEventListener('submit',async event=>{event.preventDefault();if(managerBusy)return;managerBusy=true;save.disabled=true;$('manager-error').textContent='';try{const payload=Object.fromEntries(new FormData(form));state=await api(`/api/carriers/${id}`,payload);managerDrafts.delete(form);form.reset();invalidate();refreshState();renderManager();announce(`${NAMES[id]} credentials saved. Search a package to verify rate access.`);}catch(error){$('manager-error').textContent=error.message;}finally{managerBusy=false;save.disabled=false;}});
  remove.addEventListener('click',async()=>{if(!confirm(`Remove the saved ${NAMES[id]} API connection from this Windows user?`))return;try{state=await api(`/api/carriers/${id}`,{},'DELETE');managerDrafts.delete(form);form.reset();invalidate();refreshState();renderManager();announce(`${NAMES[id]} connection removed.`);}catch(error){$('manager-error').textContent=error.message;}});
}

const providerSection=document.createElement('section');providerSection.id='easypost-setup';providerSection.className='provider-setup';providerSection.hidden=true;
providerSection.append(fragment(`<h3>Live shipping connection</h3><p class="field-hint">Connect EasyPost to the store’s approved carrier accounts. Staff can compare prices and buy labels after recording payment in the ToughShip register.</p><p id="easypost-setup-status" role="status"></p><div class="easypost-test-shortcut"><div><strong>Trying EasyPost first?</strong><p class="field-hint">Use your EasyPost test key to compare sample prices and print a test label.</p></div><button type="button" class="secondary-button" id="easypost-open-test">Open Test mode</button></div><form id="easypost-form" autocomplete="off"><label>EasyPost Live API key<input type="password" id="easypost-key" autocomplete="off" maxlength="512" placeholder="Paste the EasyPost Live API key"></label><p class="field-hint" id="easypost-key-help">The Live key is saved securely for this Windows user.</p><div class="provider-account-grid"><label>FedEx carrier account ID<input id="easypost-fedex" maxlength="128" autocomplete="off" list="easypost-fedex-accounts" placeholder="ca_… or leave blank"><datalist id="easypost-fedex-accounts"></datalist></label><label>UPS carrier account ID<input id="easypost-ups" maxlength="128" autocomplete="off" list="easypost-ups-accounts" placeholder="ca_… or leave blank"><datalist id="easypost-ups-accounts"></datalist></label></div><button type="button" class="secondary-button" id="easypost-load-accounts">Find saved carrier accounts</button><p class="field-hint">Choose the store’s own carrier account IDs from EasyPost. Leave a carrier blank to leave it off. Account discovery uses a saved Live key.</p><label class="checkbox-label"><input type="checkbox" id="easypost-resale"><span>I confirmed that these carrier accounts may be used for this store’s resale shipping and label purchases.</span></label><p class="field-error" id="easypost-error" role="alert"></p><button class="primary-button full-width" id="easypost-save" type="submit">Save live shipping connection</button></form><p class="field-hint">Automatic shipping supports ordinary parcels in your own boxes. International shipments require checked contents for every box before prices. Extra insurance and unsupported options use the carrier website. Real labels require a completed Zebra printer test.</p>`));
$('manager-lock').before(providerSection);
initEasyPostTest({api,getState:()=>state,manager:managerDialog,anchor:$('manager-lock')});
initSquareTerminalSetup({api,getState:()=>state,manager:managerDialog,anchor:$('manager-lock'),refresh:()=>refreshConnectedState({invalidateQuotes:false})});
initStripeTerminalSetup({api,getState:()=>state,manager:managerDialog,anchor:$('manager-lock'),refresh:()=>refreshConnectedState({invalidateQuotes:false})});
$('easypost-open-test').addEventListener('click',()=>openEasyPostTestSetting('easypost-test'));
const optionalProvider=document.createElement('details');optionalProvider.className='provider-optional';optionalProvider.append(fragment(`<summary>More carriers — optional</summary><p class="field-hint">FedEx and UPS stay available. Add USPS or DHL only after their own directly billed accounts are approved. USPS automatic parcels and Certified Mail currently support one piece at a time. Plain untracked letter postage needs its dedicated mailing workflow.</p><div class="provider-account-grid"><label>USPS carrier account ID<input id="easypost-usps" maxlength="128" autocomplete="off" list="easypost-usps-accounts" placeholder="ca_…"><datalist id="easypost-usps-accounts"></datalist></label><label>DHL Express carrier account ID<input id="easypost-dhl" maxlength="128" autocomplete="off" list="easypost-dhl-accounts" placeholder="ca_…"><datalist id="easypost-dhl-accounts"></datalist></label></div><label class="checkbox-label"><input id="easypost-enable-usps" type="checkbox"><span>Enable this approved USPS account</span></label><label class="checkbox-label"><input id="easypost-enable-dhl" type="checkbox"><span>Enable this approved DHL Express account</span></label>`));$('easypost-form').querySelector('.provider-account-grid').after(optionalProvider);
const providerFees=text('p','EasyPost and carrier fees are separate from the store markup. Confirm current plan charges and the store’s carrier resale eligibility before connecting. ','field-hint');const providerDocs=document.createElement('a');providerDocs.href='https://www.easypost.com/pricing';providerDocs.target='_blank';providerDocs.rel='noopener noreferrer';providerDocs.textContent='EasyPost pricing & plan details';providerFees.append(providerDocs);providerSection.append(providerFees);
const disconnectProvider=text('button','Disconnect automatic shipping','text-button');disconnectProvider.type='button';disconnectProvider.id='easypost-disconnect';disconnectProvider.hidden=true;providerSection.append(disconnectProvider);
disconnectProvider.addEventListener('click',async()=>{if(managerBusy||!confirm('Disconnect EasyPost and return to entering carrier website prices? Saved shipments and original labels are kept.'))return;managerBusy=true;disconnectProvider.disabled=true;$('easypost-error').textContent='';try{state=await api('/api/providers/easypost',{},'DELETE');managerDrafts.delete($('easypost-form'));modeChosen=false;invalidate();clearQuotes();refreshState();renderManager();announce('Automatic shipping disconnected. Saved shipments are kept. Use carrier website prices.');}catch(error){$('easypost-error').textContent=error.message;}finally{managerBusy=false;disconnectProvider.disabled=false;}});
$('easypost-form').addEventListener('submit',async event=>{
  event.preventDefault();if(managerBusy)return;
  const apiKey=$('easypost-key').value.trim();
  if(apiKey.startsWith('EZTK')){$('easypost-key').value='';$('easypost-error').textContent='Choose Open Test mode to use an EasyPost test key.';$('easypost-open-test').focus();return;}
  if(!apiKey&&state?.easypost?.environment!=='production'){$('easypost-error').textContent='Enter your EasyPost Live API key to save a live connection.';$('easypost-key').focus();return;}
  managerBusy=true;$('easypost-save').disabled=true;$('easypost-error').textContent='';let saved=false;
  try{state=await api('/api/providers/easypost',{apiKey,environment:'production',carrierAccounts:Object.fromEntries(['fedex','ups','usps','dhl'].map(id=>[id,$('easypost-'+id).value.trim()])),optionalCarriers:{usps:$('easypost-enable-usps').checked,dhl:$('easypost-enable-dhl').checked},resaleConfirmed:$('easypost-resale').checked});managerDrafts.delete($('easypost-form'));saved=true;invalidate();clearQuotes();refreshState();renderManager();announce(state.easypost?.configured?'Live shipping connection saved. Find a price to check account access.':'Connection saved. Finish the carrier account setup to get automatic prices.');}
  catch(error){$('easypost-error').textContent=error.message;}finally{$('easypost-key').value='';managerBusy=false;$('easypost-save').disabled=false;if(saved)document.dispatchEvent(new CustomEvent('shipsimple:setup-task-saved',{detail:{key:'shipping'}}));}
});
$('easypost-load-accounts').addEventListener('click',async()=>{
  if(managerBusy)return;managerBusy=true;$('easypost-load-accounts').disabled=true;$('easypost-error').textContent='';
  try{const result=await api('/api/providers/easypost/accounts',undefined,'GET');for(const id of ['fedex','ups','usps','dhl']){const list=$('easypost-'+id+'-accounts');list.replaceChildren();for(const account of result.accounts||[]){const carrier=String(account.carrier||'').toLowerCase();if(!carrier.includes(id))continue;list.append(new Option([account.name,account.carrier].filter(Boolean).join(' · '),account.id));}}$('easypost-setup-status').textContent=`${(result.accounts||[]).length} approved directly billed accounts found. Choose the store’s account IDs below.`;}
  catch(error){$('easypost-error').textContent=error.message;}finally{managerBusy=false;$('easypost-load-accounts').hidden=state?.easypost?.environment!=='production';$('easypost-load-accounts').disabled=false;}
});
function renderEasyPostSetup(){
  const provider=state?.easypost||{};providerSection.hidden=!state?.manager?.configured||!state?.manager?.unlocked;
  const live=provider.environment==='production';
  $('easypost-open-test').closest('.easypost-test-shortcut').hidden=!!state?.practice;
  disconnectProvider.hidden=!provider.configured;
  $('easypost-load-accounts').hidden=!live;
  $('easypost-key-help').textContent=live?'The Live key is saved securely for this Windows user. Leave it blank to keep the saved key.':'The Live key is saved securely for this Windows user.';
  if(!managerDrafts.has($('easypost-form'))){$('easypost-key').value='';$('easypost-key').placeholder=live?'Saved — leave blank to keep':'Paste the EasyPost Live API key';for(const id of ['fedex','ups','usps','dhl'])$('easypost-'+id).value=provider.carrierAccounts?.[id]||'';$('easypost-resale').checked=provider.resaleConfirmed===true;for(const id of ['usps','dhl'])$('easypost-enable-'+id).checked=provider.optionalCarriers?.[id]===true;}
  $('easypost-setup-status').textContent=provider.configured?(live?'Live connection saved. Verify a real account quote before customer use.':'An earlier test connection is saved. Open Test mode to make and print a sample label.'):'No active live connection. Carrier website price entry is available.';
}

function showErrors(errors={}){
  for(const [id,message]of Object.entries(errors)){
    const field=packageField(id),error=field?document.getElementById(field.getAttribute('aria-describedby')?.split(' ')[0]):$(id+'-error');if(error)error.textContent=message;if(field){field.setAttribute('aria-invalid','true');if(!field.getAttribute('aria-label'))field.setAttribute('aria-label',field.closest('label')?.childNodes[0]?.textContent?.trim()||id);}
  }
  showPackageErrors(errors);const first=Object.keys(errors)[0];
  if(first==='setup')openManager();else if(first==='customs')$('customs-check').focus();else packageField(first)?.focus();
}
function clearErrors(){document.querySelectorAll('#package-form .field-error').forEach(error=>error.textContent='');document.querySelectorAll('#package-form [aria-invalid]').forEach(field=>field.removeAttribute('aria-invalid'));}
function shipmentPayload(){return {...packageData(),...Object.fromEntries(newFields.map(id=>[id,$(id).value.trim()])),customsConfirmed:$('customs-check').checked,...(getCustomsInput()?{customs:getCustomsInput()}:{}),...(getContentsScreeningInput()?{contentsScreening:getContentsScreeningInput()}:{}),...(getPackagingInput()?{packagingDetails:getPackagingInput()}:{}),recipientContact:Object.fromEntries(['name','phone','company','email'].map(key=>[key,$('counter-recipient-'+key)?.value.trim()||''])),...(getSenderInput()?{sender:getSenderInput()}:{})};}
function fingerprint(){return JSON.stringify(shipmentPayload());}
function invalidate(){generation++;autoQuotes?.reset();controller?.abort();controller=null;activeRateFingerprint='';const obsolete=activeRateSearch||search?.requestId;activeRateSearch=null;if(obsolete)api('/api/rate-searches/'+encodeURIComponent(obsolete),{},'DELETE').catch(()=>{});search=null;selected=null;document.body.classList.remove('auto-selected');$('auto-price-content').hidden=true;$('rate-options').replaceChildren();$('rate-filters').hidden=true;$('carrier-health').replaceChildren();$('rates-error').hidden=true;$('rate-message').textContent='Your connected carriers will appear here.';setSearching(false);document.dispatchEvent(new CustomEvent('shipsimple:invalidate'));}
function setSearching(busy){const button=$('package-form').querySelector('[type=submit]');button.disabled=busy;button.textContent=busy?'Checking carriers…':state&&automatic?'Find shipping prices →':'Continue to shipping prices →';$('automatic-results').setAttribute('aria-busy',String(busy));}

function refreshState(){
  setCounterCarrierProfile(state?.easypost);
  if(!state)return;
  for(const id of ['usps','dhl']){const option=$('rate-filter-carrier').querySelector(`option[value="${id}"]`);if(isCounterCarrierActive(id)&&!option)$('rate-filter-carrier').append(new Option(NAMES[id],id));else if(!isCounterCarrierActive(id)&&option){if(rateFilters.carrier===id){rateFilters.carrier='all';$('rate-filter-carrier').value='all';}option.remove();}}
  const configured=state.easypost?.configured?1:0;
  if((!modeChosen||configured===0)&&automatic!==(configured>0)){automatic=configured>0;invalidate();clearQuotes();}
  $('mode-select').value=automatic?'automatic':'manual';
  const settingsKey=JSON.stringify([state.settings,state.shippingPricing]);if(settingsKey!==appliedStoreFingerprint){applyStoreSettings(state);appliedStoreFingerprint=settingsKey;}
  document.body.classList.toggle('connected-auto',automatic);
  $('origin').readOnly=true;$('origin').setAttribute('aria-description','Store ZIP code. A manager can change the shipping address in Store setup.');
  $('search-mode').hidden=false;$('destination-details').hidden=false;$('customs-fields').hidden=$('country').value==='US';
  $('automatic-results').hidden=!automatic;document.querySelector('.carriers-panel').hidden=automatic;
  $('setup-needed').hidden=!!state.settings.configured;
  if($('local-connection-status'))$('local-connection-status').textContent=configured?`${configured} carrier connection${configured===1?'':'s'} configured. Search a package to confirm rate access.`:'Use the store’s existing carrier website logins.';
  const mode=document.querySelector('.mode-label div');if(mode){mode.querySelector('strong').textContent='Windows counter';mode.querySelector('span').textContent=configured?'Shipping connection saved · USD':'Carrier website quotes · USD';}
  document.querySelector('.intro-copy').textContent=automatic?'Enter the package once. Compare prices. Save payment in the ToughShip register, then buy and print.':'Compare carrier website quotes with the store’s saved markup.';
  $('step-three').lastChild.textContent=automatic?' Payment & labels':' Pay & save';
  document.querySelector('.privacy-note').lastChild.textContent=' Online address help shares address searches when enabled. Customer records are saved for this store.';
  setSearching(false);
  document.dispatchEvent(new CustomEvent('shipsimple:state'));autoQuotes?.schedule();
}

function renderHealth(statuses){$('carrier-health').replaceChildren();for(const item of (statuses||[]).filter(value=>isCounterCarrierActive(value.id))){const box=document.createElement('div');box.className=`carrier-health-item ${item.status}`;box.append(text('strong',NAMES[item.id]),text('span',item.message));const link=document.createElement('a');link.href=carrierPortal(item.id)?.url||LINKS[item.id];link.target='_blank';link.rel='noopener noreferrer';link.textContent='Carrier website ↗';box.append(link);$('carrier-health').append(box);}}
function visibleRates(data){
  const serviceConfig=getCachedEasyPostServices();
  const carrierEligible=data.quotes.filter(q=>isCounterCarrierActive(q.carrier));
  const eligible=carrierEligible.filter(q=>isEasyPostQuoteEnabled(q,serviceConfig)).map(retailQuote);
  return {eligible,hiddenByServices:carrierEligible.length-eligible.length,shown:filterCarrierRates(eligible,rateFilters)};
}

function currentCustomerOptions(){
  if(!state?.settings?.configured||shipmentDraftReviewRequired||state.staff?.signInRequired||document.body.dataset.staffEntryRequired==='true')return [];
  if(automatic&&(!search||search.fingerprint!==fingerprint()||!(search.expiresAt>Date.now())))return [];
  const quotes=automatic?visibleRates(search).shown:getCarrierComparisonQuotes().filter(q=>isCounterCarrierActive(q.carrier));
  return customerRateOptions(quotes,{automatic,selectedId:selected?.id});
}

// Keep shipment and employee identifiers local. Only options may go to a customer.
export function getCustomerRates(){
  const options=currentCustomerOptions();
  const scope=captureCounterReplyScope(state),version=generation,mode=automatic;
  const packing=getPackingSelection().fingerprint,shipment=fingerprint();
  const isCurrent=()=>version===generation&&mode===automatic&&counterReplyScopeCurrent(scope,state,'staff')
    &&shipment===fingerprint()&&packing===getPackingSelection().fingerprint
    &&JSON.stringify(options)===JSON.stringify(currentCustomerOptions());
  async function select(optionId, beginSelection){
    const option=options.find(q=>q.optionId===optionId);
    if(!option||!isCurrent())return false;
    const button=automatic
      ?Array.from($('rate-options').children).find(card=>card.dataset.quote===optionId)?.querySelector('.select-quote')
      :$('select-'+option.carrier);
    if(!button||button.matches(':disabled'))return false;
    if(automatic){
      const quote=search.quotes.find(q=>q.id===optionId);
      return selectRate(quote,button,verified=>isCurrent()&&verified.environment==='production'
        &&verified.id===optionId&&verified.carrier===option.carrier&&verified.serviceName===quote.serviceName
        &&verified.totalCents===option.totalCents&&retailQuote(verified).totalCents===option.totalCents
        &&verified.expiresAt>Date.now()&&beginSelection());
    }
    if(!beginSelection())return false;
    button.click();
    return currentCustomerOptions().some(q=>q.selected&&q.optionId===optionId&&q.totalCents===option.totalCents);
  }
  return {options,isCurrent,select};
}

function renderRates(data){
  renderHealth(data.carriers);$('rate-options').replaceChildren();
  recordDiscoveredEasyPostQuotes(data.quotes);
  const {eligible,shown,hiddenByServices}=visibleRates(data),lowest=Math.min(...shown.map(q=>q.totalCents));$('rate-filters').hidden=!eligible.length;
  const pending=data.completed===false;
  $('rates-error').hidden=true;
  $('rate-message').textContent=data.quotes.length?`${shown.length} of ${eligible.length} option${eligible.length===1?'':'s'} for all ${packageLabel(data.packageCount||packageCount())} · ${rateFilters.sort==='fastest'?'fastest available carrier estimate first':'lowest customer price first'} · valid for 15 minutes${hiddenByServices?` · ${hiddenByServices} hidden by store service list`:''}${pending?' · still checking other carriers':''}`:pending?'Checking connected carriers. Prices appear as each carrier replies…':'No automatic prices returned. Check the carrier messages below.';
  if(!data.quotes.length&&!pending){$('rates-error').hidden=false;$('rates-error').textContent='No supported rate was returned. Check the shipment and API access, or switch to carrier websites. No payment or booking was made.';}
  if(!eligible.length&&hiddenByServices>0){$('rate-options').append(text('p',`All ${hiddenByServices} returned EasyPost shipping option${hiddenByServices===1?' is':'s are'} currently turned off in your service list. Click "Add / Remove Services" above to turn them back on.`,'rate-filter-empty'));}
  if(eligible.length&&!shown.length)$('rate-options').append(text('p','No options match these filters. Choose Show all options above to see the returned prices.','rate-filter-empty'));
  shown.forEach(quote=>{
    const card=document.createElement('article');card.className='rate-option';card.dataset.quote=quote.id;card.classList.toggle('chosen',selected?.id===quote.id);
    const info=document.createElement('div');info.className='rate-description';info.append(text('span',NAMES[quote.carrier],'rate-carrier'),text('strong',displayServiceName(quote.serviceName)),text('small',`${quote.pricingBasis==='account'?'Account rate':quote.pricingBasis==='commercial'?'Commercial rate':quote.pricingBasis==='contract'?'Contract rate':'Retail rate'}${quote.deliveryText?' · '+quote.deliveryText:quote.deliveryDate?' · carrier date '+quote.deliveryDate:''}`));
    if(quote.environment==='sandbox')info.append(text('span','SANDBOX TEST · do not charge','sandbox-label'));else if(quote.totalCents===lowest)info.append(text('span','Lowest shown customer price','lowest-tag'));
    const count=quote.packageCount||packageCount(),price=document.createElement('div');price.className='rate-price';price.append(text('small',`${formatMoney(quote.baseCents)} carrier estimate`),text('strong',formatMoney(quote.totalCents)),text('small',`${count>1?'all ':''}${packageLabel(count)} · with markup${quote.packingTotalCents?' + packing':''} · before register tax`));
    const button=text('button',quote.environment==='sandbox'?'View test result':'Select quote →','select-quote');button.type='button';button.setAttribute('aria-label',`${quote.environment==='sandbox'?'View test':'Select'} ${NAMES[quote.carrier]} ${displayServiceName(quote.serviceName)}, customer price ${formatMoney(quote.totalCents)}`);button.addEventListener('click',()=>selectRate(quote,button));
    card.append(info,price,button);$('rate-options').append(card);
  });
}
document.addEventListener('shipsimple:easypost-services-updated',()=>{if(search&&automatic)renderRates(search);});

async function selectRate(quote,button,accept=()=>true){
  if(!search||search.fingerprint!==fingerprint()||Date.now()>=quote.expiresAt){invalidate();announce('Find fresh rates for this package before selecting a price.');return;}
  button.disabled=true;const requestGeneration=generation,requestFingerprint=fingerprint(),requestId=search.requestId,sequence=++selectionSequence,packing=getPackingSelection();
  try{
    const verified=quote.environment==='sandbox'?quote:await api('/api/quote',{id:quote.id,packingLines:packing.packingLines,packingCatalogRevision:packing.catalogRevision});
    if(generation!==requestGeneration||fingerprint()!==requestFingerprint||search?.requestId!==requestId
      ||selectionSequence!==sequence||packing.fingerprint!==getPackingSelection().fingerprint||!automatic||!accept(verified))return false;
    selected=verified;
    renderSelected();
    document.dispatchEvent(new CustomEvent('shipsimple:rate-picked',{detail:{quoteId:verified.id,generation:requestGeneration,sequence}}));
    document.querySelectorAll('.rate-option').forEach(card=>card.classList.toggle('chosen',card.dataset.quote===quote.id));
    $('step-three').classList.add('active');
    announce(quote.environment==='sandbox'?'Sandbox test rate selected. Customer charging is disabled.':`${NAMES[quote.carrier]} selected. Customer price ${formatMoney(retailQuote(verified).totalCents)}, before register tax.`);
    if(matchMedia('(max-width:650px)').matches)$('price-title').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});
    return true;
  }catch(error){
    if(generation!==requestGeneration||selectionSequence!==sequence)return false;
    alertError(error);
    if(error.code==='STALE_QUOTE')invalidate();
    return false;
  }finally{button.disabled=false;}
}
function renderSelected(){
  if(!selected)return;const q=retailQuote(selected);
  document.body.classList.add('auto-selected');$('auto-price-content').hidden=false;
  $('auto-carrier').textContent=`${NAMES[q.carrier]} · ${q.pricingBasis} rate`;$('auto-service').textContent=displayServiceName(q.serviceName);$('auto-box-summary').textContent=`Total for ${packageLabel(q.packageCount||packageCount())}`;$('auto-time').textContent=`Quoted ${new Date(q.createdAt).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})} · valid for 15 minutes`;
  $('auto-base').textContent=formatMoney(q.baseCents);$('auto-markup-label').textContent=q.pricingLabel||`Store markup (${state.settings.markupPercent}%)`;
  const flat=q.flatFeeCents??(parseMoneyToCents(state.settings.flatFee)||0);$('auto-markup').textContent=formatMoney(q.markupCents-flat);$('auto-flat').textContent=formatMoney(flat);$('auto-flat-row').hidden=!flat;$('auto-total').textContent=formatMoney(q.totalCents);
  if($('auto-packing-row')){$('auto-packing-row').hidden=!q.packingTotalCents;$('auto-packing-total').textContent=formatMoney(q.packingTotalCents);}
  $('auto-warnings').replaceChildren();for(const warning of q.warnings||[])$('auto-warnings').append(text('p',warning));if(q.purchaseSupported===false){const help=text('p',`Complete all ${packageLabel(q.packageCount||packageCount())} and their labels on the carrier website. After payment in the ToughShip register, save the completed shipment below.`);const link=document.createElement('a');link.href=LINKS[q.carrier];link.target='_blank';link.rel='noopener noreferrer';link.textContent='Open carrier website ↗';help.append(document.createTextNode(' '),link);$('auto-warnings').append(help);}
  for(const id of ['auto-copy-total','auto-copy-note','print-quote'])$(id).disabled=q.environment==='sandbox';
  document.dispatchEvent(new CustomEvent('shipsimple:selection'));
}

function automaticReady(){if(shipmentDraftReviewRequired||!state||!automatic||document.querySelector('dialog[open]'))return false;let today;try{const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:state.settings.origin?.timeZone||'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(part=>[part.type,part.value]));today=`${parts.year}-${parts.month}-${parts.day}`;}catch{return false;}return automaticShipmentReady(shipmentPayload(),state,{addressReviewRequired:deliveryAddressNeedsReview()||Object.keys(addressUnitReviewErrors()).length>0,today});}
function pollPause(signal){return new Promise((resolve,reject)=>{const stop=()=>{clearTimeout(timer);reject(signal.reason||new DOMException('Aborted','AbortError'));},timer=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve();},350);if(signal.aborted)stop();else signal.addEventListener('abort',stop,{once:true});});}
async function findRates({quiet=false,retry=false}={}){
  if(!state||!automatic||shipmentDraftReviewRequired||quiet&&!automaticReady())return;
  const units=addressUnitReviewErrors();if(Object.keys(units).length){if(!quiet){announce('Check the apartment / suite for the changed address first.');$(Object.keys(units)[0]+'-review-keep')?.focus();}return;}
  if(!quiet&&!validateSenderFields({show:true,focus:true}).valid){announce('Finish the highlighted customer and return-address fields first.');return;}
  const payload=shipmentPayload(),key=JSON.stringify(payload);
  if(controller&&!controller.signal.aborted&&activeRateFingerprint===key)return;
  if(!retry&&search&&Date.now()<search.expiresAt&&search.fingerprint===key)return;
  if(!state.settings.configured){if(!quiet)openManager();return;}
  if(!quiet)clearErrors();invalidate();const requestGeneration=generation,own=new AbortController();controller=own;activeRateFingerprint=key;setSearching(true);$('automatic-results').hidden=false;$('rates-error').hidden=true;$('rate-message').textContent='Checking connected carriers. Prices appear as each carrier replies…';
  if(!quiet){$('rates-title').focus({preventScroll:true});$('automatic-results').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'start'});}
  let announced=false;
  try{
    await reviewShipment(payload);if(generation!==requestGeneration||key!==fingerprint()||own.signal.aborted)return;
    let data=await api('/api/rate-searches',payload,'POST',{signal:own.signal});if(generation!==requestGeneration||key!==fingerprint()||own.signal.aborted){api('/api/rate-searches/'+encodeURIComponent(data.requestId),{},'DELETE').catch(()=>{});return;}activeRateSearch=data.requestId;
    while(true){
      if(generation!==requestGeneration||key!==fingerprint()||own.signal.aborted)return;
      if(!search)resetRateFilters();search={...data,fingerprint:key};renderRates(data);document.dispatchEvent(new CustomEvent('shipsimple:rates',{detail:{completed:data.completed,count:data.quotes.length}}));
      if(data.quotes.length&&!announced){announced=true;announce('Shipping prices are ready. Choose the service the customer wants.');}
      if(data.completed)break;
      await pollPause(own.signal);data=await api('/api/rate-searches/'+encodeURIComponent(data.requestId),undefined,'GET',{signal:own.signal});
    }
    $('step-two').classList.add('active');if(!announced&&!quiet)announce('No automatic prices returned. Check the carrier messages.');
  }catch(error){if(generation!==requestGeneration||own.signal.aborted||error.name==='AbortError')return;$('rates-error').hidden=false;$('rates-error').textContent=error.name==='TimeoutError'?'The carrier is taking longer than usual. Find prices again or use its website.':error.message;if(!quiet)showErrors(error.fields);if(error.code==='NO_CARRIERS'&&!quiet)openManager();}
  finally{if(generation===requestGeneration){controller=null;setSearching(false);}}
}
autoQuotes=createAutoQuoteScheduler({ready:automaticReady,getKey:fingerprint,run:()=>findRates({quiet:true}),delay:600});
$('package-form').addEventListener('submit',event=>{
  if(!state||!automatic)return;
  shipmentDraftReviewRequired=false;setShipmentDraftReview(false);
  event.preventDefault();event.stopImmediatePropagation();
  findRates({retry:event.submitter?.id==='station-retry-prices'});
},true);
function sourceChanged(){if(state&&automatic){const key=fingerprint();if(controller&&!controller.signal.aborted&&activeRateFingerprint===key||search?.fingerprint===key&&Date.now()<search.expiresAt)return;invalidate();autoQuotes.schedule();}}
document.addEventListener('shipsimple:boxes-changed',sourceChanged);
document.addEventListener('shipsimple:packaging-changed',sourceChanged);
$('package-form').addEventListener('input',event=>{if(event.target.matches('input,select,#itemized-customs')&&event.target.id!=='mode-select')sourceChanged();});
$('package-form').addEventListener('change',event=>{if(event.target.matches('input,select')&&event.target.id!=='mode-select')sourceChanged();});
document.addEventListener('shipsimple:address-review',event=>{if(event.detail?.requiresReview)sourceChanged();else autoQuotes.schedule();});
document.addEventListener('close',()=>autoQuotes.schedule(),true);
for(const name of ['shipsimple:staff','shipsimple:fast-counter-ready'])document.addEventListener(name,()=>autoQuotes.schedule());
$('mode-select').addEventListener('change',()=>{modeChosen=true;automatic=$('mode-select').value==='automatic';invalidate();clearQuotes();refreshState();autoQuotes.schedule();});
function updateCustomsVisibility(){$('manufactureCountry').closest('label').hidden=$('contentsKind').value==='documents';}
$('contentsKind').addEventListener('change',updateCustomsVisibility);
$('country').addEventListener('change',()=>{if(!state)return;const international=$('country').value!=='US';$('customs-fields').hidden=!international;const details=$('contents').closest('details');if(international){details.open=true;$('contents').placeholder='Describe the actual goods or documents';}const summary=details.querySelector('summary');summary.childNodes[0].textContent=international?'Contents & customs ':'Contents & extra services ';const optional=summary.querySelector('.optional-label');if(optional)optional.textContent=international?'required for international':'optional';});
$('confirm-reset').addEventListener('click',()=>{invalidate();clearErrors();updateCustomsVisibility();if(state)refreshState();});

async function verifiedSelection(){if(!selected||!search||search.fingerprint!==fingerprint())throw new Error('Find and select a fresh rate first.');const requestGeneration=generation,id=selected.id,key=fingerprint(),packing=getPackingSelection();const verified=await api('/api/quote',{id,packingLines:packing.packingLines,packingCatalogRevision:packing.catalogRevision});if(generation!==requestGeneration||selected?.id!==id||key!==fingerprint()||packing.fingerprint!==getPackingSelection().fingerprint)throw new Error('The package, packing or selected service changed. Review a fresh price before copying.');return verified;}
$('auto-copy-total').addEventListener('click',async()=>{try{const q=await verifiedSelection();await copyText(q.copyAmount,'Shipping price copied. Take payment in the ToughShip register before buying labels.');}catch(error){alertError(error);invalidate();}});
$('auto-copy-note').addEventListener('click',async()=>{try{const q=await verifiedSelection();await copyText(q.shippingNote,'Shipping note copied.');}catch(error){alertError(error);invalidate();}});
$('print-quote').addEventListener('click',async()=>{try{await verifiedSelection();window.print();}catch(error){alertError(error);invalidate();}});

function renderManager(){
  invalidateManagerUnlock();
  clearTimeout(managerExpiryTimer);if(state.manager.unlocked&&Number.isFinite(state.manager.expiresAt)&&state.manager.expiresAt<=Date.now()){revokeOwnerAccess();return;}
  const initial=!state.manager.configured,unlocked=initial||state.manager.unlocked;
  const unlockView=managerUnlockViewIdentity(state,{entryRequired:document.body.dataset.staffEntryRequired==='true'}),keepUnlock=managerDialog.open&&!unlocked&&unlockView!==null&&managerUnlockViewKey===unlockView;
  if(!unlocked){managerDrafts.clear();managerLeave.hidden=true;document.querySelectorAll('#manager-dialog input[type=password]').forEach(input=>{if(input.id!=='unlock-pin'||!keepUnlock)input.value='';});}else $('unlock-pin').value='';
  managerUnlockViewKey=unlocked?null:unlockView;
  $('unlock-form').hidden=unlocked;$('manager-settings').hidden=!unlocked;$('new-manager-fields').hidden=!initial;
  $('manager-message').textContent=initial?'A manager sets the shipping address, markup, and PIN once. API credentials can be connected after this step.':unlocked?'Settings stay open while you work and lock after 30 minutes without activity. Close this window to lock them now. Saved API secrets are never displayed.':'Enter the manager PIN or passphrase to change the store address, markup, or carrier connections.';
  const s=state.settings,o=s.origin||{};
  const fields={'store-name':s.businessName||'','store-street':o.streetLines?.[0]||'','store-street-unit':o.streetLines?.[1]||'','store-city':o.city||'','store-state':o.state||'','store-zip':o.postalCode||'','store-timezone':o.timeZone||Intl.DateTimeFormat().resolvedOptions().timeZone,'store-percent':s.markupPercent||'20','store-flat':s.flatFee||'0.00','store-pickup':s.pickupMethod||'dropoff','store-contact-name':o.contact?.name||'','store-contact-phone':o.contact?.phone||'','store-contact-email':o.contact?.email||''};
  if(!managerDrafts.has($('store-form')))for(const [id,value]of Object.entries(fields))$(id).value=value;
  if(!initial||!managerDrafts.has($('store-form'))){$('new-manager-pin').value='';$('confirm-manager-pin').value='';}
  document.querySelector('.connection-settings').hidden=initial;
  for(const carrier of state.carriers){const form=document.querySelector(`[data-carrier="${carrier.id}"]`);if(!managerDrafts.has(form)){form.reset();form.elements.environment.value=carrier.environment;if(form.elements.pricingType)form.elements.pricingType.value=carrier.pricingType||'COMMERCIAL';if(form.elements.accountType)form.elements.accountType.value=carrier.accountType||'';}form.closest('details').querySelector('summary span').textContent=carrier.configured?`${carrier.environment==='sandbox'?'Sandbox':'Production'} credentials saved`:'Not connected';for(const [key]of connectionFields[carrier.id])form.elements[key].placeholder=carrier.configured?'Saved — leave blank to keep':'Not saved';form.querySelector('[data-remove]').hidden=!carrier.configured;}
  updateExample();
  renderEasyPostSetup();
  if(unlocked&&!initial&&Number.isFinite(state.manager.expiresAt))managerExpiryTimer=setTimeout(()=>{if(state?.manager?.unlocked&&state.manager.expiresAt<=Date.now())revokeOwnerAccess();},Math.min(2147483647,Math.max(1,state.manager.expiresAt-Date.now()+5)));
  document.dispatchEvent(new CustomEvent('shipsimple:manager'));
}
function updateExample(){const percent=Number($('store-percent').value),flat=Number($('store-flat').value);$('store-example').textContent=Number.isFinite(percent)&&Number.isFinite(flat)?`A $10.00 carrier quote → ${formatMoney(1000+Math.round(1000*percent/100)+Math.round(flat*100))} customer price.`:'Enter valid markup and handling amounts.';}
$('store-percent').addEventListener('input',updateExample);$('store-flat').addEventListener('input',updateExample);
async function openManager({isCurrent=()=>true}={}){
  if(!state||isCurrent()!==true)return;managerViewGeneration++;finishManagerUnlock(pendingManagerUnlock);clearManagerUnlockPin();try{const fresh=await api('/api/session',undefined,'GET');if(isCurrent()!==true)return;state=fresh;$('manager-error').textContent='';renderManager();if(isCurrent()!==true)return;if(!managerDialog.open)managerDialog.showModal();if(state.manager.configured&&!state.manager.unlocked)$('unlock-pin').focus();}catch(error){if(isCurrent()===true)alertError(error);}
}
async function closeManager({discard=false}={}){
  clearManagerUnlockPin();
  if(managerBusy){announce('Finishing the settings change. Please wait a moment.');return;}
  if(!discard&&managerDrafts.size&&(state?.manager?.unlocked||!state?.manager?.configured)){managerLeave.hidden=false;managerLeave.scrollIntoView({block:'nearest'});keepManagerDraft.focus();return;}
  managerBusy=true;$('manager-close').disabled=$('manager-lock').disabled=true;$('manager-error').textContent='';
  try{const returningToGuide=managerDialog.dataset.setupGuideTask==='true'&&!!document.querySelector('#setup-guide-dialog[open]');if(state?.manager.unlocked&&!returningToGuide){const locked=await api('/api/lock',{});if(locked.manager?.unlocked)throw new Error('Manager access is still unlocked.');state=locked;}managerDrafts.clear();managerLeave.hidden=true;renderManager();managerDialog.close(managerDialog.dataset.returnToEquipment==='true'?'equipment':'');}
  catch{$('manager-error').textContent='Manager access could not be locked. Keep this window open and retry Lock settings & return to counter.';}
  finally{document.querySelectorAll('#manager-dialog input[type=password]').forEach(input=>input.value='');managerBusy=false;$('manager-close').disabled=$('manager-lock').disabled=false;document.dispatchEvent(new CustomEvent('shipsimple:manager'));}
}
for(const id of ['settings-button','markup-button','setup-start'])$(id).addEventListener('click',event=>{if(!state)return;event.preventDefault();event.stopImmediatePropagation();openManager();},true);
$('manager-close').addEventListener('click',closeManager);$('manager-lock').addEventListener('click',closeManager);
managerDialog.addEventListener('cancel',event=>{event.preventDefault();closeManager();});
function clearManagerUnlockPin(){$('unlock-pin').value='';managerUnlockViewKey=null;}
function currentManagerUnlock(run){return !!run&&pendingManagerUnlock===run&&managerDialog.open&&run.view===managerViewGeneration&&run.identity===managerUnlockViewIdentity(state,{entryRequired:document.body.dataset.staffEntryRequired==='true'});}
function finishManagerUnlock(run){if(!run||pendingManagerUnlock!==run)return;pendingManagerUnlock=null;managerBusy=false;if(run.button.isConnected)run.button.disabled=run.wasDisabled;}
function invalidateManagerUnlock(observed=state,entryRequired=document.body.dataset.staffEntryRequired==='true'){const run=pendingManagerUnlock;if(run&&(!managerDialog.open||run.view!==managerViewGeneration||run.identity!==managerUnlockViewIdentity(observed,{entryRequired})))finishManagerUnlock(run);}
managerDialog.addEventListener('beforetoggle',event=>{managerViewGeneration++;finishManagerUnlock(pendingManagerUnlock);if(event.newState==='closed')clearManagerUnlockPin();else{$('unlock-pin').value='';managerUnlockViewKey=managerUnlockViewIdentity(state,{entryRequired:document.body.dataset.staffEntryRequired==='true'});}});
managerDialog.addEventListener('close',()=>{if(!managerDialog.open)clearManagerUnlockPin();});
for(const type of ['shipsimple:state','shipsimple:staff','shipsimple:staff-entry'])document.addEventListener(type,event=>{const observed=type==='shipsimple:staff'&&event.detail&&Object.hasOwn(event.detail,'current')?{...state,staff:event.detail}:state,entryRequired=type==='shipsimple:staff-entry'?event.detail?.required===true:document.body.dataset.staffEntryRequired==='true';invalidateManagerUnlock(observed,entryRequired);if(!managerDialog.open||state?.manager?.unlocked)return;const key=managerUnlockViewIdentity(observed,{entryRequired});if(key===null||key!==managerUnlockViewKey)clearManagerUnlockPin();});
$('unlock-form').addEventListener('submit',async event=>{event.preventDefault();if(managerBusy)return;const identity=managerUnlockViewIdentity(state,{entryRequired:document.body.dataset.staffEntryRequired==='true'});if(identity===null)return;const button=event.submitter||$('unlock-form').querySelector('button[type=submit]'),run={identity,view:managerViewGeneration,reply:captureManagerUnlockReply(state),button,wasDisabled:button.disabled};pendingManagerUnlock=run;managerBusy=true;button.disabled=true;$('manager-error').textContent='';try{const approved=await api('/api/unlock',{pin:$('unlock-pin').value});if(!currentManagerUnlock(run)||!isCurrentManagerUnlockReply(run.reply,approved))return;state=approved;$('unlock-pin').value='';renderManager();}catch(error){if(!currentManagerUnlock(run))return;$('manager-error').textContent=error.message;$('unlock-pin').value='';$('unlock-pin').focus();}finally{finishManagerUnlock(run);}});
$('store-form').addEventListener('submit',async event=>{
  event.preventDefault();if(managerBusy)return;managerBusy=true;$('save-store').disabled=true;$('manager-error').textContent='';let saved=false;
  const settings={businessName:$('store-name').value.trim(),origin:{streetLines:[$('store-street').value.trim(),$('store-street-unit').value.trim()],city:$('store-city').value.trim(),state:$('store-state').value.trim(),postalCode:$('store-zip').value.trim(),timeZone:$('store-timezone').value,countryCode:'US',contact:{name:$('store-contact-name').value.trim(),company:$('store-name').value.trim(),phone:$('store-contact-phone').value.trim(),email:$('store-contact-email').value.trim()}},markupPercent:$('store-percent').value.trim(),flatFee:$('store-flat').value.trim(),pickupMethod:$('store-pickup').value};
  try{const initial=!state.manager.configured;if(initial&&$('new-manager-pin').value!==$('confirm-manager-pin').value)throw new Error('The manager PINs do not match. Enter them again.');state=await api(initial?'/api/setup':'/api/settings',initial?{settings,pin:$('new-manager-pin').value}:settings);managerDrafts.delete($('store-form'));saved=true;$('new-manager-pin').value='';$('confirm-manager-pin').value='';invalidate();refreshState();renderManager();announce('Store settings saved securely on this Windows PC.');}catch(error){$('manager-error').textContent=error.fields?Object.values(error.fields).join(' '):error.message;}
  finally{managerBusy=false;$('save-store').disabled=false;if(saved)document.dispatchEvent(new CustomEvent('shipsimple:setup-task-saved',{detail:{key:'prices'}}));}
});

setInterval(()=>{if(search){const parts=new Intl.DateTimeFormat('en-US',{timeZone:state.settings.origin.timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const get=type=>parts.find(p=>p.type===type).value;const today=`${get('year')}-${get('month')}-${get('day')}`;if(Date.now()>=search.expiresAt||$('shipDate').value<today){invalidate();announce('These carrier rates expired or the ship date passed. Find fresh rates before charging.');}}},5000);
const openingRecords=location.hostname==='127.0.0.1'?text('p','Opening store records…','notice opening-records'):null;
if(openingRecords){openingRecords.setAttribute('role','status');document.querySelector('.intro').after(openingRecords);document.querySelector('main').inert=true;document.querySelector('.topbar').inert=true;}
try{if(location.hostname==='127.0.0.1'){
  const response=await fetch('/api/session',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(45000)});
  if(response.ok){const data=await response.json();if(isCounterSession(data)){state=data;refreshState();
    const connectionButton=$('connections-button');connectionButton.textContent='Carrier connection settings';connectionButton.addEventListener('click',event=>{event.stopImmediatePropagation();if(managerDialog.open){const help=$('connections-dialog');if(!help.open)help.showModal();return;}openManager();},true);const connectionStatus=text('p','Use the store’s existing carrier website logins.');connectionStatus.id='local-connection-status';
    document.querySelector('.connection-note').replaceChildren(connectionStatus,connectionButton,text('p','API credentials are protected for this Windows user. Staff can search rates while manager settings are locked.'));refreshState();
    document.querySelector('footer').lastElementChild.textContent='Shipment details stay in memory. Carrier API requests go directly to official carrier endpoints.';
  }}}
}catch{/* Hosted static previews retain the clearly labelled website/manual workflow. */}finally{if(openingRecords){openingRecords.remove();document.querySelector('main').inert=document.body.dataset.staffEntryRequired==='true'||state?.staff?.signInRequired===true||document.body.dataset.hubOffline==='true';document.querySelector('.topbar').inert=false;}}
if(!state){const local=location.hostname==='127.0.0.1';const notice=text('p',local?'The local counter connection is unavailable. Reload the page or reopen Start ToughShip before quoting.':'ToughShip web preview. The register, mailbox records, protected reports and backups run in the Windows app. This page previews shipping details and manual price comparison.','preview-notice');if(!local){const link=text('a','Open installed Windows counter ↗');link.href='http://127.0.0.1:4173';link.target='_blank';link.rel='noopener noreferrer';notice.append(document.createTextNode(' '),link);}if(local)notice.classList.add('local-connection-unavailable');document.querySelector('.intro').after(notice);if(local){const retry=text('button','Try connection again','primary-button');retry.type='button';retry.id='local-connection-retry';retry.addEventListener('click',()=>location.reload());notice.append(document.createTextNode(' '),retry);document.querySelectorAll('#package-form input,#package-form select,#package-form button,#carrier-cards input,#carrier-cards select,#carrier-cards button').forEach(field=>field.disabled=true);$('settings-button').disabled=true;$('markup-button').disabled=true;}}

export function getContext(){return {state,automatic,selected:retailQuote(selected),shipment:state?shipmentPayload():null,generation};}
export function getConnectionAccess(){return {state,automatic};}
export async function refreshConnectedState({invalidateQuotes=true}={}){state=await api('/api/session',undefined,'GET');if(invalidateQuotes)invalidate();refreshState();renderManager();return state;}
export function invalidatePackage(){invalidate();invalidateManualQuoteDrafts();}
export {api,openManager,closeManager};
document.addEventListener('shipsimple:packing-changed',()=>{if(state&&search)renderRates(search);if(state&&selected)renderSelected();});
initOwnerActivity({read:()=>state,renew:payload=>api('/api/owner/activity',payload,'POST',{timeoutMs:15000}),apply:reply=>{state.manager={...state.manager,...reply.manager};if(state.staff?.current&&reply.staff?.current)state.staff.current.expiresAt=reply.staff.current.expiresAt;clearTimeout(managerExpiryTimer);managerExpiryTimer=setTimeout(()=>{if(state?.manager?.unlocked&&state.manager.expiresAt<=Date.now())revokeOwnerAccess();},Math.min(2147483647,Math.max(1,state.manager.expiresAt-Date.now()+5)));document.dispatchEvent(new CustomEvent('shipsimple:owner-activity'));if(state.staff?.current)document.dispatchEvent(new CustomEvent('shipsimple:staff-activity',{detail:{staffId:state.staff.current.id,expiresAt:state.staff.current.expiresAt}}));}});

/** A recovered form may show typing, but it cannot resume a carrier request. */
export function suspendShipmentDraftPrices(){shipmentDraftReviewRequired=true;setShipmentDraftReview(true);invalidate();}
export function finishShipmentDraftRestore({recovered=true}={}){shipmentDraftReviewRequired=recovered;setShipmentDraftReview(recovered);invalidate();}
export function reviewRecoveredShipment(){shipmentDraftReviewRequired=false;setShipmentDraftReview(false);$('package-form').requestSubmit();}
document.addEventListener('shipsimple:shipment-draft-review',event=>{shipmentDraftReviewRequired=event.detail?.required===true;});
