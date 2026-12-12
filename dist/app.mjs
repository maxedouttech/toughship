import {getPackageInputs,packageCount,packageLabel,packageDetailsLines,packageField,showPackageErrors,replacePackageMeasurements,replacePackageDraftInputs} from './packages-ui.mjs';
import {parseMoneyToCents, formatMoney, calculateQuote, validatePackage, sanitizeSettings} from './quote-core.mjs';
import {getPackingSelection,packingTotal,resetPacking,setPackingQuantity} from './packing-state.mjs';
import {getSenderInput,validateSenderFields,senderLines} from './sender-ui.mjs';
import {initServicePickers} from './carrier-service-picker.mjs';
import {carrierPortal} from './counter-profile.mjs';
import {calculateShippingPrice} from './shipping-pricing-core.mjs';
import {getCustomsInput,getContentsScreeningInput,getCustomsDraftInput,applyCustomsDraftInput} from './customs-entry.mjs';
import {getContentsDraftInput,applyContentsDraftInput} from './contents-safety-ui.mjs';
import {getPackagingInput,getPackagingDraftInput,applyPackagingDraftInput} from './packaging-ui.mjs';
import {validateShipmentDraftData,SHIPMENT_DRAFT_FIELDS} from './shipment-draft-core.mjs';
import {normalizePackagingDetails,packagingCarrierCompatible} from './packaging-core.mjs';
import {addressUnitReviewErrors} from './address-fields.mjs';

const $ = id => document.getElementById(id);
const CARRIERS = [
  {id:'dhl',name:'DHL Express',short:'DHL',url:'https://mydhl.express.dhl/us/en/home.html',placeholder:'e.g. Express Worldwide'},
  {id:'fedex',name:'FedEx',short:'FedEx',url:'https://www.fedex.com/en-us/online/rating.html',placeholder:'e.g. Ground'},
  {id:'ups',name:'UPS',short:'UPS',url:'https://www.ups.com/us/en/shipping/quote',placeholder:'e.g. Ground'},
  {id:'usps',name:'USPS',short:'USPS',url:'https://cns.usps.com/',placeholder:'e.g. Ground Advantage'}
].map(carrier=>({...carrier,url:carrierPortal(carrier.id)?.url||carrier.url,portalLabel:carrierPortal(carrier.id)?.label||`Open ${carrier.short}`}));
const COUNTRY_CODES = 'AF AX AL DZ AS AD AO AI AQ AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM BT BO BQ BA BW BV BR IO BN BG BF BI CV KH CM CA KY CF TD CL CN CX CC CO KM CG CD CK CR CI HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FK FO FJ FI FR GF PF TF GA GM GE DE GH GI GR GL GD GP GU GT GG GN GW GY HT HM VA HN HK HU IS IN ID IR IQ IE IM IL IT JM JP JE JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MS MA MZ MM NA NR NP NL NC NZ NI NE NG NU NF MK MP NO OM PK PW PS PA PG PY PE PH PN PL PT PR QA RE RO RU RW BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL SG SX SK SI SB SO ZA GS SS ES LK SD SR SJ SE CH SY TW TJ TZ TH TL TG TK TO TT TN TR TM TC TV UG UA AE GB US UM UY UZ VU VE VN VG VI WF EH YE ZM ZW'.split(' ');
const countryNames = new Intl.DisplayNames(['en'],{type:'region'});
const countryOptions = COUNTRY_CODES.map(code=>({code,name:countryNames.of(code)})).sort((a,b)=>a.name.localeCompare(b.name));
for (const {code,name} of [{code:'US',name:'United States'},...countryOptions.filter(c=>c.code!=='US')]) {
  const option = document.createElement('option'); option.value=code; option.textContent=name; $('country').append(option);
}

const SETTINGS_KEY='shipsimple.settings.v1';
let storageAvailable=true;
let settings,shippingPricing;
try {settings=sanitizeSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY)||'null'));} catch {settings=sanitizeSettings(null); storageAvailable=false;}
let ready=false, attempted=false, selected=null, packageSnapshot='', toastTimeout,shipmentDraftReviewRequired=false;
let helperBoxImportAllowed=()=>false;
const quotes = Object.fromEntries(CARRIERS.map(c=>[c.id,{price:'',service:'',basis:'account',updatedAt:0}]));
const automaticCarrier=q=>CARRIERS.find(carrier=>q.source===`${carrier.id}_auto`);
const EXPIRY_MS=20*60*1000;
const PACKAGE_FIELDS=['origin','destination','country','weightLb','weightOz','length','width','height','shipDate','addressType','packaging','contents','declaredValue','signature'];
// Keep field names stable when inline validation messages appear inside their labels.
for(const [id,label] of Object.entries({origin:'From ZIP code',country:'Destination country',length:'Length',width:'Width',height:'Height',shipDate:'Ship date',declaredValue:'Declared value (USD)'}))$(id).setAttribute('aria-label',label);
const localDate=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const packageData=()=>({...Object.fromEntries(PACKAGE_FIELDS.map(key=>[key,$(key).value.trim()])),...(packageCount()>1?{packages:getPackageInputs()}:{})});
const EXTRA_PACKAGE_FIELDS=['destinationStreet','destinationStreet2','destinationCity','destinationState','contentsKind','customsValue','manufactureCountry'];
const extendedPackage=()=>({...packageData(),...Object.fromEntries(EXTRA_PACKAGE_FIELDS.map(id=>[id,$(id)?.value?.trim()||''])),customsConfirmed:$('customs-check').checked,...(getCustomsInput()?{customs:getCustomsInput()}:{}),...(getContentsScreeningInput()?{contentsScreening:getContentsScreeningInput()}:{}),...(getPackagingInput()?{packagingDetails:getPackagingInput()}:{}),...(getSenderInput()?{sender:getSenderInput()}:{})});
const snapshot=()=>JSON.stringify(extendedPackage());
const announce=message=>{$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>$('toast').hidden=true,6000);};
const international=()=>$('country').value!=='US';
const quoteCents=q=>{const c=parseMoneyToCents(q.price);return c!==null&&c>0?c:null;};
const fresh=q=>q.updatedAt>0 && Date.now()-q.updatedAt<EXPIRY_MS && (!q.expiresAt||Date.now()<q.expiresAt);
const validQuote=q=>quoteCents(q)!==null&&q.service.trim().length>0&&q.service.length<=100&&fresh(q)&&!q.needsReview&&q.packageFingerprint===snapshot()&&q.checkedPackageCount===packageCount()&&(packageCount()===1||q.allBoxesConfirmed===true);
const currentPackageReady=()=>!shipmentDraftReviewRequired&&ready&&snapshot()===packageSnapshot&&validate(false).valid;
function armManualEntry(){if(ready&&snapshot()!==packageSnapshot)invalidateManualQuoteDrafts();ready=validate(false).valid;packageSnapshot=ready?snapshot():'';$('step-two').classList.toggle('active',ready);}
export function prepareAutomaticQuoteShipment(){armManualEntry();return getPackageSnapshot();}
export function validateCounterFields(){return validate(true);}
export function manualCarrierPackagingCompatible(carrier){return packagingCarrierCompatible(getPackagingInput()?.packages||[],carrier);}
function manualPackagingReviewed(carrier){try{return packagingCarrierCompatible(normalizePackagingDetails(getPackagingInput(),packageCount()),carrier);}catch{return false;}}
function getSelection(){if(!selected||!currentPackageReady()||!settings.configured||!manualPackagingReviewed(selected))return null;const q=quotes[selected];if(!validQuote(q))return null;const shipping=calculateShippingPrice(quoteCents(q),selected,q.service,settings,shippingPricing);if(!shipping)return null;const packing=packingTotal(),totalCents=shipping.totalCents+packing;if(!Number.isSafeInteger(totalCents)||totalCents>1000000000)return null;const result={...shipping,shippingCustomerTotalCents:shipping.totalCents,packingTotalCents:packing,totalCents};return {carrier:CARRIERS.find(c=>c.id===selected),q,result};}

function validate(show=false){const result=validatePackage(packageData()),sender=validateSenderFields({show}),units=addressUnitReviewErrors();if(!sender.valid){Object.assign(result.errors,sender.errors);result.valid=false;}if(Object.keys(units).length){Object.assign(result.errors,units);result.valid=false;}for(const [index,box]of getPackageInputs().entries())if(box.declaredValue!==''&&parseMoneyToCents(box.declaredValue)===null){result.errors[index===0?'declaredValue':`packages.${index}.declaredValue`]=`Box ${index+1}: enter a USD amount, such as 100.00.`;result.valid=false;}if(international()&&!$('customs-check').checked){result.errors.customs='Confirm the customs and duty check below.';result.valid=false;}if(show){for(const key of PACKAGE_FIELDS){const e=$(key+'-error');if(e){e.textContent=result.errors[key]||'';$(key).setAttribute('aria-invalid',String(Boolean(result.errors[key])));}}showPackageErrors(result.errors);$('customs-check').setAttribute('aria-invalid',String(Boolean(result.errors.customs)));}return result;}

function renderCards(){
  $('carrier-cards').replaceChildren();
  for(const carrier of CARRIERS){
    const card=document.createElement('article');card.className='carrier-card';card.id=`card-${carrier.id}`;
    // This template contains fixed developer-owned labels only. User values use DOM properties below.
    card.innerHTML=`<div class="carrier-topline"><span class="carrier-brand ${carrier.id}">${carrier.id==='fedex'?'Fed<span class="ex">Ex</span>':carrier.short}</span><a class="carrier-link" href="${carrier.url}" target="_blank" rel="noopener noreferrer" aria-label="${carrier.portalLabel} in a new tab">${carrier.portalLabel} ↗</a></div><fieldset class="carrier-fieldset" id="fields-${carrier.id}"><legend class="sr-only">${carrier.name} confirmed quote</legend><div class="carrier-entry"><label for="service-${carrier.id}">Service name<input id="service-${carrier.id}" maxlength="100" placeholder="${carrier.placeholder}" autocomplete="off"></label><label for="amount-${carrier.id}"><span class="group-total-label">Final total (USD)</span><input id="amount-${carrier.id}" inputmode="decimal" maxlength="12" placeholder="0.00" autocomplete="off" aria-describedby="status-${carrier.id}"></label></div><div class="quote-basis"><label for="basis-${carrier.id}">Price type</label><select id="basis-${carrier.id}"><option value="account">Business / account</option><option value="retail">Retail / public</option></select></div><div class="box-price-confirmation" id="box-price-confirmation-${carrier.id}" hidden><label class="checkbox-label"><input type="checkbox" id="all-boxes-${carrier.id}"><span>I checked the carrier total includes every box in this shipment.</span></label></div><div class="carrier-bottom"><span class="rate-status" id="status-${carrier.id}">Waiting for package</span><button class="select-quote" id="select-${carrier.id}" type="button" disabled>Select quote →</button></div></fieldset>`;
    $('carrier-cards').append(card);const recheck=document.createElement('button');recheck.type='button';recheck.id='recheck-'+carrier.id;recheck.className='secondary-button manual-price-recheck';recheck.setAttribute('aria-describedby','status-'+carrier.id);recheck.title='Check this service and final total on the carrier website for the current addresses and every box, then confirm here.';recheck.hidden=true;recheck.addEventListener('click',()=>{armManualEntry();const q=quotes[carrier.id];if(!currentPackageReady()||!manualPackagingReviewed(carrier.id)||quoteCents(q)===null||!q.service.trim())return;q.updatedAt=Date.now();q.expiresAt=q.updatedAt+EXPIRY_MS;q.packageFingerprint=snapshot();q.checkedPackageCount=packageCount();q.needsReview=false;q.source='manual';delete q.helperReference;delete q.requestId;q.allBoxesConfirmed=packageCount()>1;$('all-boxes-'+carrier.id).checked=q.allBoxesConfirmed;selected=null;updateQuotes();renderReceipt();announce('Carrier price checked for the current '+packageLabel()+'. Choose Use this price to continue.');});$('fields-'+carrier.id).append(recheck);$('all-boxes-'+carrier.id).addEventListener('change',()=>{const checked=$('all-boxes-'+carrier.id).checked;armManualEntry();$('all-boxes-'+carrier.id).checked=checked;quotes[carrier.id].allBoxesConfirmed=checked;selected=null;updateQuotes();renderReceipt();});
    for(const key of ['service','price','basis']){const input=$((key==='price'?'amount':key)+'-'+carrier.id);input.addEventListener('input',()=>{const value=input.value,oldCents=quoteCents(quotes[carrier.id]),oldService=quotes[carrier.id].service;armManualEntry();const q=quotes[carrier.id];q[key]=value;if(key==='service'&&oldCents!==null&&oldService.trim()&&oldService.trim()!==value.trim())q.needsReview=true;q.source='manual';delete q.helperReference;delete q.requestId;if(key==='price'&&quoteCents(q)!==oldCents){q.updatedAt=quoteCents(q)!==null?Date.now():0;q.expiresAt=q.updatedAt?q.updatedAt+EXPIRY_MS:0;q.packageFingerprint=snapshot();q.checkedPackageCount=packageCount();q.needsReview=false;q.allBoxesConfirmed=false;$('all-boxes-'+carrier.id).checked=false;}if(selected===carrier.id)selected=null;updateQuotes();renderReceipt();});}
    $('select-'+carrier.id).addEventListener('click',()=>{if(!currentPackageReady()||!manualPackagingReviewed(carrier.id)||!validQuote(quotes[carrier.id]))return;if(!settings.configured){openSettings();return;}selected=carrier.id;updateQuotes();renderReceipt();$('step-three').classList.add('active');const data=getSelection();if(data)announce(`${carrier.name} selected. Customer price ${formatMoney(data.result.totalCents)}, before POS tax.`);if(matchMedia('(max-width:650px)').matches)$('price-title').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'start'});});
  }
}

function updateQuotes(){
  const packageReady=currentPackageReady();
  const available=CARRIERS.map(c=>({id:c.id,q:quotes[c.id]})).filter(c=>packageReady&&manualPackagingReviewed(c.id)&&validQuote(c.q));
  const min=available.length>1?Math.min(...available.map(c=>quoteCents(c.q))):null;
  for(const {id} of CARRIERS){const q=quotes[id],packagingReady=manualPackagingReviewed(id),valid=packageReady&&packagingReady&&validQuote(q),cents=quoteCents(q),hasPrice=!!q.price&&!!q.service.trim(),needsReview=!!q.needsReview||hasPrice&&(q.packageFingerprint!==snapshot()||q.checkedPackageCount!==packageCount());$('fields-'+id).disabled=false;$('box-price-confirmation-'+id).hidden=packageCount()===1;$('card-'+id).querySelector('.group-total-label').textContent=packageCount()>1?`Carrier total for all ${packageLabel()} (USD)`:'Final total (USD)';const recheck=$('recheck-'+id);recheck.hidden=!(hasPrice&&(needsReview||!fresh(q)));recheck.disabled=!packageReady||!packagingReady||cents===null;recheck.textContent=packageCount()>1?'I checked this total for all '+packageLabel():'I checked this price again';const button=$('select-'+id);button.disabled=!valid;button.textContent=selected===id?'✓ Selected':'Use this price';$('card-'+id).classList.toggle('chosen',selected===id&&valid);const status=$('status-'+id);status.classList.toggle('lowest',valid&&min!==null&&cents===min);status.textContent=!packagingReady?'Check packaging details above':!packageReady?'Complete package details to select':q.price&&cents===null?'Enter a valid USD total':hasPrice&&needsReview?'Details changed · check this carrier price again':hasPrice&&!fresh(q)?'Expired · check carrier again':valid&&min!==null&&cents===min?`Lowest of ${available.length} entered`:valid?(automaticCarrier(q)?`Copied from ${automaticCarrier(q).short} · estimate`:'Staff-entered quote'):packageCount()>1&&hasPrice&&!q.allBoxesConfirmed?'Confirm every box is included':'Enter service & price';}
  $('copy-package').disabled=!packageReady;
  $('carrier-instructions').textContent=packageReady?`Enter the carrier’s total for all ${packageLabel()}, then select a quote.`:'Enter carrier quotes here. Complete the package details above before selecting a quote.';
  document.dispatchEvent(new CustomEvent('shipsimple:carrier-quotes-changed'));
}

function renderReceipt(){
  const data=getSelection();$('price-empty').hidden=!!data;$('price-content').hidden=!data;
  document.dispatchEvent(new CustomEvent('shipsimple:manual-selection'));
  const flat=data?.result?.flatFeeCents??(parseMoneyToCents(settings.flatFee)||0);
  $('markup-button').textContent=settings.configured?`${settings.markupPercent}%${flat?' + '+formatMoney(flat):''} ↗`:'Set markup ↗';
  if(!data){$('step-three').classList.remove('active');return;}
  const {carrier,q,result}=data;
  if($('manual-packing-row')){$('manual-packing-row').hidden=!result.packingTotalCents;$('manual-packing-total').textContent=formatMoney(result.packingTotalCents);}
  $('selected-carrier').textContent=carrier.name+' · '+(q.basis==='website'?'Website estimate':q.basis==='account'?'Business / account':'Retail / public');
  $('selected-service').textContent=q.service.trim();$('manual-box-summary').textContent=`Total for ${packageLabel()}`;
  $('selected-time').textContent=automaticCarrier(q)?`Copied from ${carrier.short} · confirm the final total on ${carrier.short} before buying`:q.source==='browser_helper'?`Reviewed website price · recheck by ${new Date(q.expiresAt).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}`:`Price entered ${new Date(q.updatedAt).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})} · recheck within 20 minutes`;
  $('base-price').textContent=formatMoney(result.baseCents);$('markup-label').textContent=result.pricingLabel||`Store markup (${settings.markupPercent}%)`;$('markup-price').textContent=formatMoney(result.markupCents-flat);$('flat-row').hidden=flat===0;$('flat-price').textContent=formatMoney(flat);$('total-price').textContent=formatMoney(result.totalCents);$('duty-summary').hidden=!international();
}

function clearQuotes(){selected=null;ready=false;packageSnapshot='';for(const c of CARRIERS){quotes[c.id]={price:'',service:'',basis:'account',updatedAt:0};$('amount-'+c.id).value='';$('service-'+c.id).value='';$('basis-'+c.id).value='account';$('all-boxes-'+c.id).checked=false;}$('step-two').classList.remove('active');updateQuotes();renderReceipt();}
export function invalidateManualQuoteDrafts({force=false}={}){const key=snapshot();let changed=false;for(const q of Object.values(quotes))if(q.price&&(force||q.packageFingerprint!==key||q.checkedPackageCount!==packageCount())){if(!q.needsReview)changed=true;q.needsReview=true;delete q.requestId;}if(force||selected&&!validQuote(quotes[selected]))selected=null;ready=validate(false).valid;packageSnapshot=ready?key:'';$('step-two').classList.toggle('active',ready);updateQuotes();renderReceipt();return changed;}
function invalidate(){if(invalidateManualQuoteDrafts())announce('Shipment details changed. Your entered prices are kept. Check the carrier price again before using it.');}

function packageText(){const d=packageData();return ['SHIPPING DETAILS — reference for carrier website',...senderLines(),'STORE SHIPPING LOCATION',`${d.origin}, United States`,'SHIP TO / RECIPIENT',$('counter-recipient-name')?.value,$('counter-recipient-phone')?.value,$('destinationStreet')?.value,$('destinationStreet2')?.value,[$('destinationCity')?.value,$('destinationState')?.value,d.destination].filter(Boolean).join(' '),countryNames.of(d.country),`Ship date: ${d.shipDate}`,`Shipment: ${packageLabel()} — quote one total for every box`,...packageDetailsLines(),`Destination type: ${$('addressType').selectedOptions[0].textContent}`,`Packaging: ${$('packaging').selectedOptions[0].textContent}`,d.contents?`Contents: ${d.contents}`:'',`Signature: ${$('signature').selectedOptions[0].textContent}`,international()?'International: confirm customs information for every box and duty payer on carrier site.':'','Check the customer return address separately from the store shipping location and delivery address. This is not a shipping label.'].filter(Boolean).join('\n');}

async function copyText(value,message){try{if(!navigator.clipboard?.writeText)throw Error('Clipboard unavailable');await navigator.clipboard.writeText(value);announce(message);}catch{let dialog=$('copy-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='copy-dialog';dialog.setAttribute('aria-labelledby','copy-title');const title=document.createElement('h2');title.id='copy-title';title.textContent='Copy your text';const hint=document.createElement('p');hint.className='dialog-intro';hint.textContent='Automatic copying is unavailable in this browser. Select and copy the text below.';const area=document.createElement('textarea');area.id='copy-fallback';area.className='copy-fallback';area.readOnly=true;area.setAttribute('aria-label','Text to copy');const close=document.createElement('button');close.className='primary-button full-width';close.textContent='Done';close.onclick=()=>dialog.close();dialog.append(title,hint,area,close);document.body.append(dialog);}$('copy-fallback').value=value;dialog.showModal();$('copy-fallback').focus();$('copy-fallback').select();}}

$('package-form').addEventListener('submit',event=>{event.preventDefault();setShipmentDraftReview(false);attempted=true;const result=validate(true);if(!result.valid){announce('Please finish the highlighted package details, then continue.');const first=Object.keys(result.errors)[0];if(first==='customs'){$('customs-check').focus();announce(result.errors.customs);}else packageField(first)?.focus();return;}ready=true;packageSnapshot=snapshot();$('step-two').classList.add('active');updateQuotes();$('carrier-cards').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'center'});$('carriers-title').focus({preventScroll:true});announce(`${packageLabel()} ready. Open a carrier website to get its final total for the whole shipment.`);});

for(const key of PACKAGE_FIELDS){$(key).addEventListener('input',()=>{invalidate();if(attempted)validate(true);if(key==='country')updateDestination();if(key==='addressType')$('po-box-note').hidden=$('addressType').value!=='poBox';});}
document.addEventListener('shipsimple:boxes-changed',()=>{invalidate();if(attempted)validate(true);});
$('package-form').addEventListener('input',event=>{if(EXTRA_PACKAGE_FIELDS.includes(event.target.id))invalidate();});
$('customs-check').addEventListener('change',()=>{invalidate();if(attempted)validate(true);});
function updateDestination(){$('international-note').hidden=!international();$('postal-label').textContent=international()?'To postal code (if used)':'To ZIP code';$('destination').setAttribute('aria-label',$('postal-label').textContent);$('destination').placeholder=international()?'Postal':'ZIP';const region=$('destinationState'),regionLabel=$('destination-region-label');if(region)region.placeholder=$('country').value==='US'?'CA':$('country').value==='CA'?'ON':'';if(regionLabel)regionLabel.textContent=$('country').value==='US'?'State':$('country').value==='CA'?'Province':'Region';$('destination').inputMode=international()?'text':'numeric';$('customs-check').checked=false;}
$('copy-package').addEventListener('click',()=>{if(ready&&snapshot()===packageSnapshot)copyText(packageText(),'Package details copied. Use them as a reference on the carrier site.');});
$('copy-total').addEventListener('click',()=>{const data=getSelection();if(!data){invalidateManualQuoteDrafts();announce('This quote is no longer current. Check the carrier price again.');return;}const cents=BigInt(data.result.totalCents);copyText(`${cents/100n}.${String(cents%100n).padStart(2,'0')}`,'Shipping price copied. Use the Windows register to take payment before buying labels.');});
$('copy-summary').addEventListener('click',()=>{const data=getSelection();if(!data){invalidateManualQuoteDrafts();announce('Check a fresh carrier price first.');return;}const {carrier,q,result}=data;copyText(`${carrier.name} — ${q.service.trim()}\n${packageLabel()} — one shipment total\n${packageDetailsLines().join('\n')}\nShipping service: ${formatMoney(result.shippingCustomerTotalCents)} USD${result.packingTotalCents?'\nPacking: '+formatMoney(result.packingTotalCents)+' USD':''}\nTotal: ${formatMoney(result.totalCents)} USD before POS tax\n${$('origin').value} → ${countryNames.of($('country').value)} ${$('destination').value}\nShip date: ${$('shipDate').value}${international()?'\nImport duties/taxes may be additional; confirm payer with carrier.':''}\nStaff-entered quote; no label purchased by ToughShip.`, 'Shipping note copied.');});

function openSettings(){$('setting-origin').value=settings.origin;$('setting-percent').value=settings.markupPercent;$('setting-flat').value=settings.flatFee;$('settings-error').textContent='';example();$('settings-dialog').showModal();}
function example(){const q=calculateQuote(1000,$('setting-percent').value,parseMoneyToCents($('setting-flat').value));$('markup-example').textContent=q?`A $10.00 carrier quote → ${formatMoney(q.totalCents)} customer price.`:'Enter a valid percentage and handling fee to see an example.';}
$('setting-percent').addEventListener('input',example);$('setting-flat').addEventListener('input',example);
$('settings-form').addEventListener('submit',e=>{e.preventDefault();const raw={origin:$('setting-origin').value.trim(),markupPercent:$('setting-percent').value.trim(),flatFee:$('setting-flat').value.trim()};const next=sanitizeSettings(raw);if(!next.configured||raw.origin&&!/^\d{5}(-\d{4})?$/.test(raw.origin)){$('settings-error').textContent='Use a valid US ZIP, a markup from 0 to 1,000%, and a nonnegative USD fee (up to 2 decimals).';return;}const originChanged=next.origin!==settings.origin;settings=next;try{localStorage.setItem(SETTINGS_KEY,JSON.stringify(settings));storageAvailable=true;}catch{storageAvailable=false;}if(originChanged){$('origin').value=settings.origin;invalidate();if(attempted)validate(true);}selected=null;updateQuotes();renderReceipt();$('settings-dialog').close();announce(storageAvailable?'Store settings saved in this browser.':'Settings applied for this tab. Browser storage is unavailable; settings will reset when you reload.');});
for(const id of ['settings-button','markup-button'])$(id).addEventListener('click',openSettings);
$('help-button').addEventListener('click',()=>$('help-dialog').showModal());$('connections-button').addEventListener('click',()=>$('connections-dialog').showModal());
document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>button.closest('dialog').close()));
$('new-package').addEventListener('click',()=>$('reset-dialog').showModal());
$('confirm-reset').addEventListener('click',()=>{$('package-form').reset();$('origin').value=settings.origin;$('country').value='US';$('shipDate').value=localDate();$('shipDate').min=localDate();attempted=false;for(const key of PACKAGE_FIELDS){const el=$(key+'-error');if(el)el.textContent='';$(key).removeAttribute('aria-invalid');}clearQuotes();updateDestination();$('po-box-note').hidden=true;$('reset-dialog').close();$('origin').focus();announce('Ready for the next package.');});
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!document.querySelector('dialog[open]')){e.preventDefault();$('package-form').requestSubmit();}});
setInterval(()=>{if(ready&&(!validatePackage(packageData()).valid||snapshot()!==packageSnapshot)){invalidateManualQuoteDrafts();announce('Package details need checking. Your entered prices are kept.');return;}if(selected&&!validQuote(quotes[selected])){selected=null;announce('The selected quote expired. Check the carrier price again.');}updateQuotes();renderReceipt();},15000);
$('origin').value=settings.origin;$('shipDate').value=localDate();$('shipDate').min=localDate();renderCards();initServicePickers();updateDestination();updateQuotes();renderReceipt();
if(!storageAvailable)announce('Browser storage is unavailable. Store settings apply only in this tab.');

export function applyStoreSettings(state){
  const previous=JSON.stringify([settings,shippingPricing]);
  settings=sanitizeSettings({...state.settings,origin:state.settings.origin?.postalCode||''});
  shippingPricing=state.shippingPricing;
  if(previous!==JSON.stringify([settings,shippingPricing]))for(const quote of Object.values(quotes))delete quote.requestId;
  $('origin').value=settings.origin;
  invalidateManualQuoteDrafts();
}
export function getManualSelection(){const data=getSelection();if(!data)return null;data.q.requestId??=crypto.randomUUID();const packing=getPackingSelection();return {carrier:data.carrier.id,serviceName:data.q.service.trim(),carrierCostCents:data.result.baseCents,customerTotalCents:data.result.totalCents,shippingCustomerTotalCents:data.result.shippingCustomerTotalCents,packingLines:packing.packingLines,packingCatalogRevision:packing.catalogRevision,packingTotalCents:packing.packingTotalCents,pricingBasis:data.q.basis,fingerprint:JSON.stringify([snapshot(),packing.fingerprint,packing.catalogRevision,data.carrier.id,data.q.service.trim(),data.result.baseCents,data.result.totalCents,data.q.basis]),requestId:data.q.requestId};}
export function getPackageSnapshot(){return {shipment:extendedPackage(),fingerprint:snapshot(),ready:!shipmentDraftReviewRequired&&ready&&snapshot()===packageSnapshot};}
export function setShipmentDraftReview(required){shipmentDraftReviewRequired=required===true;document.body.dataset.shipmentDraftReview=String(shipmentDraftReviewRequired);if(shipmentDraftReviewRequired){selected=null;ready=false;packageSnapshot='';}document.dispatchEvent(new CustomEvent('shipsimple:shipment-draft-review',{detail:{required:shipmentDraftReviewRequired}}));}
export function getShipmentDraftInput(){
 const fieldIds={ticketNumber:'silver-ticket',rateMode:'mode-select'},fields=Object.fromEntries(Object.keys(SHIPMENT_DRAFT_FIELDS).map(key=>[key,$(fieldIds[key]||key)?.value||'']));
 const senderField=key=>$('counter-sender-'+key)?.value||'';
 return validateShipmentDraftData({version:1,fields,packages:getPackageInputs(),unitNotes:{sender:$('counter-sender-street2')?.dataset.addressDraftUnit||'',recipient:$('destinationStreet2')?.dataset.addressDraftUnit||''},sender:{name:senderField('name'),phone:senderField('phone'),address:{streetLines:[senderField('street'),senderField('street2')],city:senderField('city'),state:senderField('state'),postalCode:senderField('zip'),countryCode:'US'}},recipientContact:Object.fromEntries(['name','phone','company','email'].map(key=>[key,$('counter-recipient-'+key)?.value||''])),...(getCustomsDraftInput()?{customs:getCustomsDraftInput()}:{}),...(getContentsDraftInput()?{contentsScreening:getContentsDraftInput()}:{}),...(getPackagingDraftInput()?{packagingDetails:getPackagingDraftInput()}:{}),packing:getPackingSelection().packingLines,manualPrices:CARRIERS.map(({id})=>({carrier:id,price:quotes[id].price,service:quotes[id].service,basis:quotes[id].basis||'account'}))});
}
export function emptyShipmentDraftInput(){return validateShipmentDraftData({version:1,fields:{country:'US',shipDate:localDate(),addressType:$('addressType')?.options[0]?.value||'',packaging:'own',signature:'none',contentsKind:'goods',rateMode:$('mode-select')?.value||'manual'},packages:[{}]});}
export function applyShipmentDraftInput(value,{recovered=true}={}){
 const data=validateShipmentDraftData(value),warnings=[];setShipmentDraftReview(true);document.dispatchEvent(new CustomEvent('shipsimple:shipment-draft-replacing'));clearQuotes();
 const fieldIds={ticketNumber:'silver-ticket',rateMode:'mode-select'};
 for(const[key,text]of Object.entries(data.fields)){const input=$(fieldIds[key]||key);if(input)input.value=text;}
 if(!data.fields.country)$('country').value='US';if(!data.fields.shipDate)$('shipDate').value=localDate();
 $('mode-select')?.dispatchEvent(new Event('change',{bubbles:true}));
 const sender=data.sender||{name:'',phone:'',address:{streetLines:[],city:'',state:'',postalCode:''}},senderValues={name:sender.name,phone:sender.phone,street:sender.address.streetLines[0],street2:sender.address.streetLines[1],city:sender.address.city,state:sender.address.state,zip:sender.address.postalCode};
 for(const[key,text]of Object.entries(senderValues)){const input=$('counter-sender-'+key);if(input)input.value=text||'';}
 for(const key of ['name','phone','company','email'])if($('counter-recipient-'+key))$('counter-recipient-'+key).value=data.recipientContact[key]||'';
 replacePackageDraftInputs(data.packages);updateDestination();
 const hasCustoms=!!data.customs&&(data.customs.reason||data.customs.signer||data.customs.exportStatement||data.customs.invoiceNumber||data.customs.boxes.some(box=>box.items.some(item=>Object.entries(item).some(([key,text])=>key!=='quantity'&&text.trim()))));
 applyCustomsDraftInput(data.customs);applyPackagingDraftInput(data.packagingDetails);applyContentsDraftInput(data.contentsScreening);
 // When only the legacy/manual customs form was used, retain that exact typing.
 if(!hasCustoms)for(const key of ['contents','contentsKind','customsValue','manufactureCountry'])if($(key))$(key).value=data.fields[key]||'';
 resetPacking();for(const line of data.packing)try{setPackingQuantity(line.itemId,line.quantity);}catch{warnings.push('One earlier packing charge is no longer available. Choose it again from the current list.');}
 for(const item of data.manualPrices){const q=quotes[item.carrier];q.price=item.price;q.service=item.service;q.basis=item.basis;q.source='restored_reference';q.updatedAt=0;q.needsReview=true;q.allBoxesConfirmed=false;$('amount-'+item.carrier).value=item.price;$('service-'+item.carrier).value=item.service;if(![...$('basis-'+item.carrier).options].some(option=>option.value===item.basis))$('basis-'+item.carrier).append(new Option('Earlier website reference — check again',item.basis));$('basis-'+item.carrier).value=item.basis;}
 for(const input of document.querySelectorAll('#package-form input[type=checkbox],#customs-check,#customs-export-confirmed'))if(!input.closest('.csf-category'))input.checked=false;
 for(const id of ['counter-customer-search','saved-box-size'])if($(id))$(id).value='';
 for(const list of document.querySelectorAll('.counter-suggestions')){list.hidden=true;list.replaceChildren();}
 for(const field of document.querySelectorAll('#package-form [aria-invalid],#customer-sender [aria-invalid]'))field.removeAttribute('aria-invalid');
 attempted=false;selected=null;ready=false;packageSnapshot='';setShipmentDraftReview(recovered);updateQuotes();renderReceipt();document.dispatchEvent(new CustomEvent('shipsimple:shipment-draft-restored',{detail:{recovered,unitNotes:data.unitNotes,warnings:[...new Set(warnings)]}}));return [...new Set(warnings)];
}
export function clearShipmentDraftInput(){return applyShipmentDraftInput(emptyShipmentDraftInput(),{recovered:false});}
/** Read the same checked quote totals used for selection, without changing the shipment. */
export function getCarrierComparisonQuotes(){
  const usable=currentPackageReady()&&settings.configured,packing=packingTotal();
  return CARRIERS.map(({id})=>{
    const q=quotes[id],price=usable&&manualPackagingReviewed(id)&&validQuote(q)?calculateShippingPrice(quoteCents(q),id,q.service,settings,shippingPricing):null;
    const total=price?price.totalCents+packing:null,valid=Number.isSafeInteger(total)&&total<=1000000000;
    return {carrier:id,source:q.source||'manual',serviceName:q.service.trim(),valid,customerTotalCents:valid?total:null,
      packageCount:packageCount(),selected:valid&&id===selected,expiresAt:valid?Math.min(q.updatedAt+EXPIRY_MS,q.expiresAt||Infinity):null};
  });
}
/** Keep the carrier cost unmarked-up; the normal quote model adds store charges once. */
export function importAutomaticCarrierQuote({carrier='dhl',candidate,pricingBasis='website',packageFingerprint,coveredCount,expiresAt}){
  if(shipmentDraftReviewRequired)throw Error('Check the restored shipment details and get current prices first.');
  if(!manualPackagingReviewed(carrier))throw Error('Check the actual packaging and use its matching carrier before importing a website price.');
  const metadata=CARRIERS.find(item=>item.id===carrier);if(!metadata)throw Error('Choose a supported shipping carrier.');
  if(!helperBoxImportAllowed()||packageFingerprint!==snapshot()||!validate(false).valid)throw Error(`Complete and check the current shipment before using this ${metadata.short} estimate.`);
  const cents=parseMoneyToCents(candidate?.baseAmountUSD);
  if(!Number.isSafeInteger(cents)||cents<=0||cents>100000000||typeof candidate.serviceName!=='string'||!candidate.serviceName.trim()||candidate.serviceName.length>100||/[\u0000-\u001f<>]/.test(candidate.serviceName)||!['account','retail','website'].includes(pricingBasis)||coveredCount!==packageCount()||!Number.isFinite(expiresAt)||expiresAt<=Date.now())throw Error(`Read a fresh, complete ${metadata.short} shipment total.`);
  const amount=(cents/100).toFixed(2),old=quotes[carrier],source=`${carrier}_auto`;
  if(old.source===source&&old.price===amount&&old.service===candidate.serviceName&&old.basis===pricingBasis&&old.packageFingerprint===packageFingerprint){old.expiresAt=expiresAt;return;}
  ready=true;packageSnapshot=snapshot();$('step-two').classList.add('active');
  quotes[carrier]={price:amount,service:candidate.serviceName,basis:pricingBasis,source,packageFingerprint,checkedPackageCount:packageCount(),updatedAt:Date.now(),expiresAt,allBoxesConfirmed:packageCount()>1,requestId:crypto.randomUUID()};
  if(![...$('basis-'+carrier).options].some(option=>option.value==='website'))$('basis-'+carrier).append(new Option('Website estimate','website'));
  $('amount-'+carrier).value=amount;$('service-'+carrier).value=candidate.serviceName;$('basis-'+carrier).value=pricingBasis;$('all-boxes-'+carrier).checked=packageCount()>1;
  if(selected===carrier)selected=null;updateQuotes();renderReceipt();
}
export function clearAutomaticCarrierQuote(carrier){
  if(!CARRIERS.some(item=>item.id===carrier)||quotes[carrier].source!==`${carrier}_auto`)return;
  quotes[carrier].needsReview=true;delete quotes[carrier].requestId;
  if(selected===carrier)selected=null;updateQuotes();renderReceipt();
}
// Preserve the first DHL integration for installed helpers and saved test fixtures.
export const importAutomaticDhlQuote=options=>importAutomaticCarrierQuote({...options,carrier:'dhl'});
export const clearAutomaticDhlQuote=()=>clearAutomaticCarrierQuote('dhl');
export function importHelperBoxDetails({packages,automatic=false}){
  if(shipmentDraftReviewRequired)throw Error('Check the restored shipment details before using carrier website details.');
  if(!helperBoxImportAllowed())throw Error('Finish or resolve the paid shipment before replacing box details.');
  replacePackageMeasurements(packages);invalidateManualQuoteDrafts();
  $('weightLb').dispatchEvent(new Event('input',{bubbles:true}));
  if(!automatic){document.dispatchEvent(new CustomEvent('shipsimple:box-import-used'));announce(`${packageLabel()} copied from the carrier. Check these weights and sizes, then get fresh prices. Addresses and declared values were kept.`);}
}
export function setHelperBoxImportGuard(check){if(typeof check!=='function')throw Error('A current-shipment check is required.');helperBoxImportAllowed=check;}
export function importHelperQuote({carrier,serviceName,baseAmount,pricingBasis,packageFingerprint,packageCount:coveredCount=1,allBoxesConfirmed=false,helperReference,expiresAt}){
  if(shipmentDraftReviewRequired)throw Error('Check the restored shipment details and get current prices first.');
  if(!manualPackagingReviewed(carrier))throw Error('Check the actual packaging and use its matching carrier before importing a website price.');
  if(!CARRIERS.some(c=>c.id===carrier)||!ready||packageSnapshot!==snapshot()||packageFingerprint!==snapshot())throw Error('The package changed. Prepare the package and get fresh carrier prices.');
  if(typeof serviceName!=='string'||!serviceName.trim()||serviceName.length>100||/[\u0000-\u001f<>]/.test(serviceName))throw Error('Select a clearly named carrier service.');
  const cents=parseMoneyToCents(baseAmount);if(cents===null||cents<=0)throw Error('Choose a complete USD carrier total.');
  if(!['account','retail'].includes(pricingBasis))throw Error('Confirm whether this is a business/account or retail/public price.');
  if(packageCount()>1&&(coveredCount!==packageCount()||allBoxesConfirmed!==true))throw Error('Review the full total for every box before importing.');
  const amount=`${Math.floor(cents/100)}.${String(cents%100).padStart(2,'0')}`;
  if(expiresAt!==undefined&&(!Number.isFinite(expiresAt)||expiresAt<=Date.now()))throw Error('The helper quote expired. Get fresh carrier prices.');
  document.dispatchEvent(new CustomEvent('shipsimple:helper-quote-used',{detail:{carrier}}));
  quotes[carrier]={price:amount,service:serviceName.trim(),basis:pricingBasis,packageFingerprint,checkedPackageCount:packageCount(),updatedAt:Date.now(),source:'browser_helper',helperReference,expiresAt,allBoxesConfirmed:packageCount()>1,requestId:crypto.randomUUID()};
  $('all-boxes-'+carrier).checked=packageCount()>1;
  $('amount-'+carrier).value=amount;$('service-'+carrier).value=serviceName.trim();$('basis-'+carrier).value=pricingBasis;selected=null;updateQuotes();renderReceipt();announce('Reviewed website quote added. Select the service to calculate the customer price.');
}
export function invalidateHelperQuotes(validReferences=[]){
  const valid=new Set(validReferences);let changed=false;
  for(const {id}of CARRIERS)if(quotes[id]?.source==='browser_helper'&&!valid.has(quotes[id].helperReference)){
    if(!quotes[id].needsReview)changed=true;quotes[id].needsReview=true;delete quotes[id].requestId;if(selected===id)selected=null;
  }
  if(changed){updateQuotes();renderReceipt();announce('Reviewed carrier prices changed or expired. Review the current total before charging.');}
}
export {packageData,copyText,announce,clearQuotes};
document.addEventListener('shipsimple:packing-changed',()=>{for(const quote of Object.values(quotes))delete quote.requestId;updateQuotes();renderReceipt();});
$('confirm-reset').addEventListener('click',resetPacking);
document.addEventListener('shipsimple:staff-entry',event=>{if(event.detail?.required)invalidateManualQuoteDrafts({force:true});});
