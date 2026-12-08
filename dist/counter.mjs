import {initContentsReviews} from './contents-reviews-ui.mjs';
import {initCarrierCapabilities} from './carrier-capabilities-ui.mjs';
import {initSupportHealth} from './support-health-ui.mjs';
import {privateViewIdentity,privateViewAllowed} from './private-view-scope.mjs';
import {createLazyWorkspace} from './lazy-workspace.mjs';
import {captureCounterReplyScope,counterReplyScopeCurrent} from './counter-session-core.mjs';
import {recordSaved} from './record-scope-copy.mjs';
import {initRetailTagBatches} from './retail-tag-batches-ui.mjs';
import {flushPrivateDraftsBeforeEmployeeChange} from './draft-lifecycle.mjs';
import {initAppUpdates} from './app-updates-ui.mjs';
import {initOtaUpdates} from './ota-updates-ui.mjs';
import {initDesktopLifecycleClient} from './lifecycle-client.mjs';
import {initOwnerSecurity,isPublicOwnerRecoveryDialog} from './owner-security-ui.mjs';
import {initCounterWorkspaces} from './counter-workspaces.mjs';
import {initFindAnything} from './find-anything-ui.mjs';
import {initCounterGuidance} from './counter-guidance.mjs';
import {initShiftKpiBar} from './shift-kpi-bar.mjs';
import {initShipmentHubUI} from './shipment-hub-ui.mjs';
import {initCustomerAddressConfirm} from './customer-display-confirm.mjs';
import {initClaimsUI} from './claims-ui.mjs';
import {initCommandPalette} from './command-palette-ui.mjs';
import {initBoxFitterUI} from './box-fitter-ui.mjs';
import {initQuoteSheetUI} from './quote-sheet-ui.mjs';
import {initCustomsInvoiceUI} from './customs-invoice-ui.mjs';
import {initStoreAnalyticsUI} from './store-analytics-ui.mjs';
import {initPickupAlertsUI} from './mailbox-notify-ui.mjs';
import {initFreightCratingUI} from './freight-crating-ui.mjs';
import {initZReportUI} from './z-report-ui.mjs';
import {initCounterShell300} from './counter-shell-300.mjs';
import {initScanRouter} from './scan-router-ui.mjs';
import {initKioskQueueUI} from './kiosk-queue-ui.mjs';
import {initPrinterRoutingUI} from './printer-routing-ui.mjs';
import {initCarrierAuditUI} from './carrier-audit-ui.mjs';
import {initCustomerDisplayRates} from './customer-display-rates.mjs';
import {initCmraRenewalUI} from './cmra-renewal-ui.mjs';
import {initShreddingScaleUI} from './shredding-scale-ui.mjs';
import {initEasyModeUI} from './easy-mode-ui.mjs';
import {initClosingChecklistUI} from './closing-checklist-ui.mjs';
import {initEasyPostServicesUI} from './easypost-services-ui.mjs';
import {initDialogHistory} from './dialog-history-ui.mjs';
import {buildRepeatShipmentDraft} from './repeat-shipment-core.mjs';
import {applyShipmentDraftInput} from './app.mjs';
import {initStoreTrial} from './store-trial-ui.mjs';
import {initModalOrder} from './modal-order.mjs';
import {initUsbScale} from './usb-scale-ui.mjs';
import {initAddressDatabaseSetup} from './address-database-ui.mjs';
import {initPackageBoardUI} from './package-board-ui.mjs';
import {initStoreIdentity} from './store-identity-ui.mjs';
import {initPostagePrices,openPostagePrices} from './postage-prices-ui.mjs';
import {openSavedShipment,isPrinterSetupBusy} from './checkout.mjs';
import './helper.mjs';
import {api,getContext,getConnectionAccess,refreshConnectedState,invalidatePackage,openManager,closeManager} from './connected.mjs';
import {announce} from './app.mjs';
import * as manual from './app.mjs';
import {getPackageInputs,packageLabel,packageCount,packageDetailsLines} from './packages-ui.mjs';
import {formatMoney} from './quote-core.mjs';
import {getPackingSelection} from './packing-state.mjs';
import {initCounterTools} from './counter-tools.mjs';
import {initSenderSection,getSenderInput,validateSenderFields,senderLines} from './sender-ui.mjs';
import {createAddressFields,addressUnitReviewErrors} from './address-fields.mjs';
import {initWebsiteWorkflow} from './website-workflow.mjs';
import {initSimpleCounter} from './simple-counter.mjs';
import {initStocktake} from './stocktake-ui.mjs';
import {initRegisterUI,openRegister,openInventory,getManualRegisterPayment,getActiveRegisterCartId,setRegisterCartPreference} from './register-ui.mjs';
import {initCounterShell} from './counter-shell.mjs';
import {initMoneyFields} from './money-fields.mjs';
import {initStaffEntry} from './staff-entry.mjs';
import {initStoreNetworkUI} from './store-network-ui.mjs';
import {initContinuityUI,openContinuity} from './continuity-ui.mjs';
import {initCarrierBillingUI,openCarrierBilling} from './carrier-billing-ui.mjs';
import {initDeviceCheck} from './device-check-ui.mjs';
import {initSettingsNavigation} from './settings-navigation.mjs';
import {initReceiptBranding} from './receipt-branding-ui.mjs';
import {initMailServices} from './mail-services-ui.mjs';
import {initCounterUtilities} from './counter-utilities-ui.mjs';
import {initShippingPricing} from './shipping-pricing-ui.mjs';
import {initStaff} from './staff-ui.mjs';
import {initShippingAssistance} from './shipping-assistance-ui.mjs';
import {initCustomerAccounts} from './customer-accounts-ui.mjs';
import {initImportedLabels} from './imported-labels-ui.mjs';
import {initCustomsEntry} from './customs-entry.mjs';
import {initShipmentDraftUI} from './shipment-draft-ui.mjs';
import {initReadiness} from './readiness-ui.mjs';
import {openBackups} from './backup-ui.mjs';
import {openHistory} from './checkout.mjs';
import {initMailServicesExtras} from './mail-services-extras-ui.mjs';
import {prefillForwardingShipment} from './shipment-prefill.mjs';
import {setShipmentReview} from './shipment-guards.mjs';
import {initBoxBarcodes,getNewPresetCarrierPackaging,applySavedBoxPreset} from './box-barcodes-ui.mjs';
import {initCounterPreferences} from './counter-preferences.mjs';
import {initPackaging} from './packaging-ui.mjs';
import {initCustomerImport} from './customer-import-ui.mjs';
import {initCarrierCloseout} from './carrier-closeout-ui.mjs';
import {initNotifications} from './notifications-ui.mjs';
import {initPractice} from './practice-ui.mjs';
import {initMailboxForms} from './mailbox-forms-ui.mjs';
import {initShippingOverview} from './shipping-overview-ui.mjs';
import {initPackageShelfLabels} from './package-shelf-labels-ui.mjs';
import {initFastAddressEntry} from './fast-address-entry.mjs';
import {initMailboxIdReport} from './mailbox-id-report-ui.mjs';
import {initCounterIcons} from './counter-icons.mjs';
import {initPostageBalance} from './postage-balance-ui.mjs';
import {initCounterHints} from './counter-hints.mjs';
import {initSetupGuide} from './setup-guide-ui.mjs';
import {initReturns} from './returns-ui.mjs';
import {openReturnChargeSettings} from './return-charges-ui.mjs';
import {openRecord as openPackageRecord,printCustody} from './operations.mjs';

initModalOrder();
const $=id=>document.getElementById(id);
const node=(tag,value,css)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=value;if(css)n.className=css;return n;};
function fixed(markup){const t=document.createElement('template');t.innerHTML=markup;return t.content;}
const context=()=>getContext();
let reportsDialog,reportData=null,reportSnapshot=null,savedReportId=null,reportsUnlockedHere=false,reportBusy=false,reportSequence=0,reportAccessTimer,reportViewIdentity=null,reportDownloadUrl=null,reportUnlockScope=null,reportOpening=null,reportOpenVersion=0,manualDialog,manualQuote=null,manualBusy=false,onlinePreference=false,localCustomer=null;
const suggestionControllers=[];
let fallbackRequest=null;
let recipientAddressController;
let recipientSaveSequence=0;

function initialize(){
  document.body.classList.add('counter-enabled');
  const recipient=node('section',undefined,'counter-recipient');recipient.setAttribute('aria-labelledby','counter-recipient-title');
  recipient.append(fixed(`<div class="counter-section-heading"><div><h3 id="counter-recipient-title">Who receives the package?</h3><p>Recipient details are optional for a quote. Check them before buying a label.</p></div><span class="local-only-tag">Saved customers for this store</span></div><div class="recipient-search-wrap"><label for="counter-customer-search">Saved recipient (optional)<input id="counter-customer-search" type="search" maxlength="100" autocomplete="off" placeholder="Name or phone" aria-describedby="customer-search-status"></label><p id="customer-search-status" class="counter-status" role="status"></p></div><div class="counter-contact-grid"><label>Recipient name<input id="counter-recipient-name" maxlength="70" autocomplete="off"></label><label>Phone number<input id="counter-recipient-phone" type="tel" maxlength="25" autocomplete="off"></label><details class="counter-contact-extras"><summary>Company & email <span class="optional-label">optional</span></summary><div class="counter-contact-grid"><label>Company<input id="counter-recipient-company" maxlength="70" autocomplete="off"></label><label>Email<input id="counter-recipient-email" type="email" maxlength="100" autocomplete="off"></label></div></details></div>`));
  document.querySelector('.route-fields').before(recipient);
  const save=node('div',undefined,'customer-save-row');save.append(fixed(`<label class="checkbox-label"><input id="save-customer-consent" type="checkbox" aria-describedby="save-customer-status"> Save recipient for next time</label><span id="save-customer-status" class="counter-status" role="status"></span>`));$('destination-details').after(save);
  initCustomerAddressConfirm({getContext,getPackageSummary:()=>{try{const n=packageCount();return `${n} ${n===1?'box':'boxes'}`;}catch{return '';}},announce});
  const ticket=node('div',undefined,'counter-ticket');ticket.append(fixed(`<label for="silver-ticket">External reference <span class="optional-label">optional · can add later</span><input id="silver-ticket" maxlength="64" autocomplete="off" placeholder="Optional outside receipt number"></label><p>Optional reference from an outside system. ToughShip links its own paid receipt automatically.</p>`));document.querySelector('.form-actions').before(ticket);
  const box=node('label','Saved box for Box 1','saved-box-select');const select=document.createElement('select');select.id='saved-box-size';select.append(new Option('Choose a saved box or enter details below',''));box.append(select);document.querySelector('.measurements').before(box);
  select.addEventListener('change',()=>{const preset=context().state.counter?.boxPresets?.find(box=>box.id===select.value);if(!preset)return;try{applySavedBoxPreset($('box-1'),preset,{state:context().state,invalidatePackage,announce});select.value=preset.id;}catch(error){select.value='';announce(error.message);}});
  for(const key of ['length','width','height'])$(key).addEventListener('input',()=>{$('saved-box-size').value='';});
  $('save-customer-consent').addEventListener('change',()=>{if($('save-customer-consent').checked)void saveCustomer();else resetRecipientSave('Previously saved recipients stay in the address book.');});
  for(const id of ['counter-recipient-name','counter-recipient-company','counter-recipient-phone','counter-recipient-email','destinationStreet','destinationStreet2','destinationCity','destinationState','destination','country','addressType'])for(const event of ['input','change'])$(id).addEventListener(event,()=>resetRecipientSave());
  document.addEventListener('shipsimple:address-filled',event=>{if(event.detail?.party==='recipient')resetRecipientSave();});
  let saveAccess=recipientSaveAccess(),saveStaff=JSON.stringify([context().state?.staff?.current?.id,context().state?.staff?.signInRequired===true]);
  document.addEventListener('shipsimple:state',()=>{const next=recipientSaveAccess();if(next!==saveAccess)resetRecipientSave();saveAccess=next;});
  document.addEventListener('shipsimple:staff',event=>{if(!event.detail||!Object.hasOwn(event.detail,'current'))return;const next=JSON.stringify([event.detail.current?.id,event.detail.signInRequired===true]);if(next!==saveStaff)resetRecipientSave();saveStaff=next;});
  document.addEventListener('shipsimple:staff-entry',event=>{if(event.detail?.required||event.detail?.busy)resetRecipientSave();});
  document.addEventListener('shipsimple:staff-needed',()=>resetRecipientSave());
  suggestionControllers.push(createSuggestions($('counter-customer-search'),{source:'local',status:$('customer-search-status')}));
  const addressStatus=node('p',undefined,'counter-status');addressStatus.id='address-search-status';addressStatus.setAttribute('role','status');$('destinationStreet').closest('label').append(addressStatus);
  $('country').addEventListener('change',()=>suggestionControllers.forEach(c=>c.close()));
  $('confirm-reset').addEventListener('click',()=>{for(const key of ['name','company','phone','email'])$('counter-recipient-'+key).value='';$('counter-customer-search').value='';$('silver-ticket').value='';resetRecipientSave();$('saved-box-size').value='';localCustomer=null;suggestionControllers.forEach(c=>c.close());});
  initSenderSection({onChange:invalidatePackage,copy:manual.copyText,announce});
  const addressOptions={api,enabled:()=>!!context().state.counter?.onlineAddressSuggestions,onChange:invalidatePackage,announce};
  const recipientAddress=createAddressFields({...addressOptions,street:$('destinationStreet'),unit:$('destinationStreet2'),city:$('destinationCity'),state:$('destinationState'),postal:$('destination'),country:$('country'),status:addressStatus,postalStatusId:'destination-postal-status',onApply:()=>resetRecipientSave()});
  recipientAddressController=recipientAddress;
  const senderAddress=createAddressFields({...addressOptions,street:$('counter-sender-street'),unit:$('counter-sender-street2'),city:$('counter-sender-city'),state:$('counter-sender-state'),postal:$('counter-sender-zip'),country:'US',postalStatusId:'counter-sender-postal-status'});
  suggestionControllers.push(recipientAddress,senderAddress);
  $('confirm-reset').addEventListener('click',()=>{recipientAddress.reset();senderAddress.reset();});
  document.addEventListener('shipsimple:sender-intake',()=>senderAddress.reset());
  createCounterSettings();createTools();createReports();createManualCompletion();
  document.addEventListener('shipsimple:state',renderCounterState);document.addEventListener('shipsimple:manager',renderCounterState);renderCounterState();
}

function currentContact(){return {name:$('counter-recipient-name').value.trim(),company:$('counter-recipient-company').value.trim(),phone:$('counter-recipient-phone').value.trim(),email:$('counter-recipient-email').value.trim(),address:{streetLines:[$('destinationStreet').value.trim(),$('destinationStreet2').value.trim()].filter(Boolean),city:$('destinationCity').value.trim(),state:$('destinationState').value.trim(),postalCode:$('destination').value.trim(),countryCode:$('country').value,residential:$('addressType').value==='residential'}};}
function recipientSaveAccess(){const state=context().state,staff=state?.staff;return JSON.stringify([state?.csrfToken,state?.station?.id,staff?.current?.id,staff?.signInRequired===true,!!staff?.current&&Number.isFinite(staff.current.expiresAt)&&staff.current.expiresAt<=Date.now()]);}
function resetRecipientSave(message=''){recipientSaveSequence++;const consent=$('save-customer-consent');consent.checked=false;consent.disabled=false;consent.removeAttribute('aria-busy');$('save-customer-status').textContent=message;}
async function saveCustomer(){
  const consent=$('save-customer-consent');if(!consent.checked||consent.disabled)return;
  if(addressUnitReviewErrors().destinationStreet2){consent.checked=false;$('save-customer-status').textContent='Check the apartment / suite below before saving this recipient.';$('destinationStreet2-review-keep')?.focus();return;}
  const own=++recipientSaveSequence,snapshot=currentContact(),signature=JSON.stringify(snapshot),access=recipientSaveAccess();
  const current=()=>own===recipientSaveSequence&&consent.checked&&signature===JSON.stringify(currentContact())&&access===recipientSaveAccess()&&document.body.dataset.staffEntryRequired!=='true';
  consent.disabled=true;consent.setAttribute('aria-busy','true');$('save-customer-status').textContent='Saving recipient...';
  try{const saved=await api('/api/counter/contacts',{...snapshot,consentConfirmed:true});if(!current()){if(own===recipientSaveSequence)resetRecipientSave();return;}localCustomer=saved.contact||saved;$('save-customer-status').textContent='Recipient saved for next time.';}
  catch(error){if(!current()){if(own===recipientSaveSequence)resetRecipientSave();return;}consent.checked=false;$('save-customer-status').textContent=error.message||'Recipient could not be saved. Check the details and try again.';}
  finally{if(own===recipientSaveSequence){consent.disabled=false;consent.removeAttribute('aria-busy');}}
}

function createSuggestions(input,{status}){
  const wrap=node('div',undefined,'suggestion-anchor');input.after(wrap);wrap.append(input);const list=node('ul',undefined,'counter-suggestions');list.id=input.id+'-suggestions';list.setAttribute('role','listbox');list.hidden=true;wrap.append(list);input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-controls',list.id);input.setAttribute('aria-expanded','false');
  input.setAttribute('aria-label','Saved recipient (optional)');
  let timer,sequence=0,candidates=[],active=-1;
  function close(){clearTimeout(timer);sequence++;list.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');active=-1;}
  function highlight(index){active=index;[...list.querySelectorAll('[role=option]')].forEach((option,i)=>{option.setAttribute('aria-selected',String(i===index));});if(index>=0){input.setAttribute('aria-activedescendant',list.id+'-'+index);$(list.id+'-'+index)?.scrollIntoView({block:'nearest'});}else input.removeAttribute('aria-activedescendant');}
  function choose(index){const candidate=candidates[index];if(!candidate)return;if(!applyAddress(candidate)){input.focus();return;}close();input.value=candidate.name||candidate.label;status.textContent='Saved customer applied. Check the current address and contact details.';}
  function render(items){candidates=items;active=-1;list.replaceChildren();if(!items.length){close();return;}items.forEach((candidate,index)=>{const option=node('li');option.id=list.id+'-'+index;option.setAttribute('role','option');option.setAttribute('aria-selected','false');option.append(node('strong',candidate.name||candidate.label||candidate.address.streetLines.join(', ')),node('span',[candidate.address.streetLines.join(', '),candidate.address.city,candidate.address.state,candidate.address.postalCode,candidate.address.countryCode].filter(Boolean).join(' · ')),node('small','Saved for this store'));option.addEventListener('pointerdown',event=>event.preventDefault());option.addEventListener('click',()=>choose(index));list.append(option);});list.hidden=false;input.setAttribute('aria-expanded','true');}
  async function search(){const query=input.value.trim(),country=$('country').value,own=++sequence;if(query.length<2){list.hidden=true;input.setAttribute('aria-expanded','false');status.textContent='';return;}status.textContent='Looking for saved recipients…';
    try{const result=await api('/api/counter/suggest',{query});if(own!==sequence||query!==input.value.trim()||country!==$('country').value)return;
      const all=(result.contacts||[]).filter(candidate=>candidate.address?.streetLines?.length).map(contact=>({...contact,source:'local'})).slice(0,10);render(all);status.textContent=all.length?`${all.length} saved recipient${all.length===1?'':'s'}. Choose one to fill their name and address.`:'No saved match. Enter the recipient and address below.';
    }catch{if(own===sequence)status.textContent='Saved customers could not be loaded. Enter the recipient and address below.';}
  }
  input.addEventListener('input',()=>{clearTimeout(timer);sequence++;input.removeAttribute('aria-activedescendant');list.hidden=true;input.setAttribute('aria-expanded','false');timer=setTimeout(search,300);});
  input.addEventListener('keydown',event=>{if(event.key==='Escape'){close();return;}if(event.key==='Enter'&&active<0){event.preventDefault();if(list.hidden)search();else status.textContent='Use the arrow keys and Enter, or click a saved recipient.';return;}if(list.hidden)return;if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();highlight((active+(event.key==='ArrowDown'?1:-1)+candidates.length)%candidates.length);}else if(event.key==='Enter'&&active>=0){event.preventDefault();choose(active);}else if(event.key==='Tab')close();});
  input.addEventListener('blur',()=>setTimeout(()=>{if(!wrap.contains(document.activeElement))close();},0));return {close};
}

function applyAddress(candidate){
  const address=candidate.address;if(!address||!Array.from($('country').options).some(option=>option.value===address.countryCode)){announce('This address country is not supported by the form. Enter it manually.');return false;}
  if(!recipientAddressController?.applyAddress(address))return false;
  if(candidate.source==='local'){for(const key of ['name','company','phone','email'])$('counter-recipient-'+key).value=candidate[key]||'';if(typeof address.residential==='boolean')$('addressType').value=address.residential?'residential':'commercial';localCustomer=candidate;}
  invalidatePackage();$('destination').dispatchEvent(new Event('input',{bubbles:true}));resetRecipientSave();if(candidate.source==='local')document.dispatchEvent(new CustomEvent('shipsimple:address-filled',{detail:{party:'recipient'}}));return true;
}

function createCounterSettings(){
  const section=node('section',undefined,'counter-settings');section.id='counter-settings';section.append(fixed(`<h3>Counter shortcuts & privacy</h3><form id="address-preferences-form"><label class="checkbox-label"><input id="online-address-enabled" type="checkbox"> Enable online address help</label><p class="field-hint">Off by default. When enabled, street searches plus ZIP / postal code, city, state and country go to Photon / OpenStreetMap. US ZIP codes alone go to Zippopotam.us to fill city and state. Names, phone numbers, email and apartment / suite entries stay local. Check every address before making a label; suggestions do not verify delivery.</p><button class="secondary-button" type="submit">Save suggestion preference</button></form><h4>Saved outside box sizes</h4><p class="field-hint">Staff choose a size explicitly. Weight and contents value are always entered for the actual packed package.</p><div id="saved-box-list"></div><form id="box-preset-form" class="box-preset-form"><label>Box name<input id="box-preset-name" maxlength="50" placeholder="e.g. Small store box" required></label><div class="box-preset-dimensions"><label>Length (in)<input id="box-preset-length" inputmode="decimal" required></label><label>Width (in)<input id="box-preset-width" inputmode="decimal" required></label><label>Height (in)<input id="box-preset-height" inputmode="decimal" required></label></div><button class="secondary-button" type="submit">Save box size</button></form><p id="counter-settings-status" role="status" class="counter-status"></p>`));$('manager-lock').before(section);
  $('address-preferences-form').addEventListener('submit',async event=>{event.preventDefault();await settingAction(event.submitter,()=>api('/api/counter/preferences',{onlineAddressSuggestions:$('online-address-enabled').checked}),'Suggestion preference saved.');});
  const remove=node('button','Remove selected saved customer','text-button');remove.type='button';remove.id='remove-selected-customer';remove.hidden=true;$('address-preferences-form').before(remove);remove.addEventListener('click',async()=>{if(!localCustomer?.id||!context().state.manager.unlocked)return;if(!confirm(`Remove ${localCustomer.name||'this customer'} from the encrypted local address book? The current package details will stay on screen.`))return;remove.disabled=true;try{await api('/api/counter/contacts/'+encodeURIComponent(localCustomer.id),{},'DELETE');localCustomer=null;$('counter-customer-search').value='';suggestionControllers.forEach(controller=>controller.close());$('save-customer-status').textContent='Saved customer removed. Current package details are unchanged.';$('counter-settings-status').textContent='Saved customer removed from this PC.';renderCounterState();}catch(error){$('counter-settings-status').textContent=error.message;}finally{remove.disabled=false;}});
  $('box-preset-form').addEventListener('submit',async event=>{event.preventDefault();await settingAction(event.submitter,()=>api('/api/counter/presets',{name:$('box-preset-name').value.trim(),length:Number($('box-preset-length').value),width:Number($('box-preset-width').value),height:Number($('box-preset-height').value),barcode:$('box-preset-barcode')?.value||'',...(getNewPresetCarrierPackaging()?{carrierPackaging:getNewPresetCarrierPackaging()}:{})}),'Box size saved.');});
}
async function settingAction(button,request,message){button.disabled=true;try{await request();await refreshConnectedState({invalidateQuotes:false});$('counter-settings-status').textContent=message;}catch(error){$('counter-settings-status').textContent=error.message;}finally{button.disabled=false;}}
function renderCounterState(){
  const c=context(),presets=c.state?.counter?.boxPresets||[];if(!$('saved-box-size'))return;const selected=$('saved-box-size').value;$('saved-box-size').replaceChildren(new Option('Choose a saved box or enter details below',''));for(const box of presets)$('saved-box-size').append(new Option(`${box.name} · ${box.length} × ${box.width} × ${box.height} in`,box.id));$('saved-box-size').value=selected;$('saved-box-size').closest('label').hidden=!presets.length;
  if(onlinePreference!==!!c.state?.counter?.onlineAddressSuggestions){suggestionControllers.forEach(controller=>{controller.close();controller.refresh?.();});onlinePreference=!!c.state?.counter?.onlineAddressSuggestions;}
  $('counter-settings').hidden=!c.state?.manager?.unlocked;$('online-address-enabled').checked=!!c.state?.counter?.onlineAddressSuggestions;$('saved-box-list').replaceChildren();for(const box of presets){const row=node('div',undefined,'saved-box-row');row.append(node('span',`${box.name} · ${box.length} × ${box.width} × ${box.height} in`));const remove=node('button','Remove','text-button');remove.type='button';remove.addEventListener('click',()=>settingAction(remove,()=>api('/api/counter/presets/'+encodeURIComponent(box.id),{},'DELETE'),'Box size removed.'));row.append(remove);$('saved-box-list').append(row);}
  $('remove-selected-customer').hidden=!c.state?.manager?.unlocked||!localCustomer?.id;$('remove-selected-customer').textContent=localCustomer?.name?`Remove saved customer: ${localCustomer.name}`:'Remove selected saved customer';
  updateReportAccess();
}

const reportIdentity=()=>privateViewIdentity(context().state),reportAllowed=()=>privateViewAllowed(context().state,{owner:true,capability:'cost_view'}),reportRoleAllowed=()=>privateViewAllowed(context().state,{capability:'cost_view'}),reportEmployee=()=>{const state=context().state,person=state?.staff?.current,station=state?.station||state?.register?.station;return JSON.stringify([person?.id,person?.signInKey,person?.signedInAt,person?.role,state?.staff?.permissionPolicy?.revision,station]);};
const reportScope=()=>({sequence:reportSequence,identity:reportViewIdentity}),reportCurrent=own=>reportsDialog?.open&&own.sequence===reportSequence&&own.identity!==null&&own.identity===reportViewIdentity&&own.identity===reportIdentity()&&reportAllowed();
const reportChanged=()=>Object.assign(Error('The employee or owner access changed. Reopen Shipment reports.'),{code:'REPORT_VIEW_CHANGED',status:409});
function clearReportData(){reportSequence++;reportData=null;reportSnapshot=null;savedReportId=null;reportViewIdentity=null;reportUnlockScope=null;reportBusy=false;reportsUnlockedHere=false;for(const key of ['reports-pin','report-from','report-to','report-ticket','report-carrier'])if($(key))$(key).value='';for(const key of ['report-results','report-summary','saved-report-list'])$(key).replaceChildren();$('report-status').textContent='';$('report-save').disabled=$('report-csv').disabled=true;$('reports-unlock').querySelector('button').disabled=false;if(reportDownloadUrl){URL.revokeObjectURL(reportDownloadUrl);reportDownloadUrl=null;}}
function hideReportData(message){clearTimeout(reportAccessTimer);clearReportData();const role=reportRoleAllowed();$('reports-unlock').hidden=!role;$('reports-content').hidden=true;$('reports-error').textContent=message||(role?'Owner access ended. Unlock to view Shipment reports. Saved reports are kept.':'Shipment reports contain store costs. Close this window, then choose an authorized employee at the top.');}
function updateReportAccess(){clearTimeout(reportAccessTimer);if(!reportsDialog?.open)return;if(reportUnlockScope&&reportUnlockScope.employee===reportEmployee()&&reportRoleAllowed())return;if(!reportAllowed()||reportViewIdentity!==reportIdentity()){hideReportData();return;}const state=context().state,expires=Math.min(state?.manager?.expiresAt??Infinity,state?.staff?.current?.expiresAt??Infinity);if(Number.isFinite(expires))reportAccessTimer=setTimeout(()=>{if(reportsDialog.open)hideReportData();},Math.max(1,Math.min(expires-Date.now()+5,2147483647)));}
async function checkReportDelivery(own){if(!reportCurrent(own))throw reportChanged();const latest=await api('/api/session',undefined,'GET');if(!reportCurrent(own))throw reportChanged();if(privateViewIdentity(latest)!==own.identity||!privateViewAllowed(latest,{owner:true,capability:'cost_view'})){hideReportData();throw reportChanged();}return true;}
async function reportCall(own,path,payload,method='POST'){if(!reportCurrent(own))throw reportChanged();let value;try{value=await api(path,payload,method);}catch(error){if(!reportCurrent(own))throw reportChanged();if([401,403].includes(error.status)||['STAFF_SIGN_IN_CHANGED','REGISTER_READER_ACCESS_CHANGED','REGISTER_READER_STATION_CHANGED','REPORT_ACCESS_CHANGED','owner_approval_changed','station_revoked'].includes(error.code)){hideReportData(error.message);throw reportChanged();}throw error;}await checkReportDelivery(own);return value;}
for(const event of ['shipsimple:before-employee-change','shipsimple:staff-entry'])document.addEventListener(event,signal=>{if(reportsDialog?.open&&(event==='shipsimple:before-employee-change'||signal.detail?.required===true))hideReportData('Sign in again, then reopen Shipment reports. Saved reports are kept.');});
function reportError(error){$('reports-error').textContent=error.message;if(error.status===401||error.status===403)hideReportData(error.message);}

function createTools(){
  const tools=node('div',undefined,'counter-tools');tools.append(fixed(`<span>History and reports are saved for this store</span><div><button type="button" id="browser-helper-button" class="text-button">Browser helper</button><button type="button" id="local-reports-button" class="text-button">Shipment reports <span class="optional-label">manager</span></button></div>`));document.querySelector('.shipment-history-strip').after(tools);$('local-reports-button').addEventListener('click',openReports);
  const helper=document.createElement('dialog');helper.id='browser-helper-dialog';helper.setAttribute('aria-labelledby','browser-helper-title');helper.append(fixed(`<div class="dialog-heading"><div><p class="eyebrow">USE YOUR EXISTING CARRIER LOGINS</p><h2 id="browser-helper-title">Browser helper</h2></div><button type="button" class="close-button" id="browser-helper-close" aria-label="Close browser helper">×</button></div><p class="dialog-intro">The optional Edge / Chrome helper copies this package into supported carrier forms and brings a rate back for your review. Sign in directly on the carrier website. ToughShip never needs the website password.</p><div id="browser-helper-content"><p class="notice">The browser helper must be installed and paired with this local Windows counter. Open the Browser helper setup guide included with ToughShip.</p></div><p class="field-hint">Always check the carrier’s filled address, package and options. Import only a final USD rate for this exact package. Buying a label on the carrier site is a separate staff action.</p>`));document.body.append(helper);$('browser-helper-button').addEventListener('click',()=>{document.dispatchEvent(new CustomEvent('shipsimple:helper-open'));helper.showModal();});$('browser-helper-close').addEventListener('click',()=>helper.close());
}

function createReports(){
  reportsDialog=document.createElement('dialog');reportsDialog.id='reports-dialog';reportsDialog.className='reports-dialog';reportsDialog.setAttribute('aria-labelledby','reports-title');reportsDialog.append(fixed(`<div class="dialog-heading"><div><p class="eyebrow">ENCRYPTED ON THIS WINDOWS PC</p><h2 id="reports-title">Shipment reports</h2></div><button type="button" class="close-button" id="reports-close" aria-label="Close reports">×</button></div><p class="dialog-intro">Find shipments by date or receipt reference. These shipping amounts are before register tax. Open the register report for sales, tax, payment methods and refunds.</p><p id="reports-error" class="field-error" role="alert"></p><form id="reports-unlock"><label>Manager PIN or passphrase for reports<input id="reports-pin" type="password" autocomplete="current-password" maxlength="128" required></label><button class="primary-button full-width" type="submit">Unlock local reports</button></form><div id="reports-content" hidden><form id="reports-filter" class="reports-filter"><label>From date<input id="report-from" type="date" required></label><label>Through date<input id="report-to" type="date" required></label><label class="report-ticket-filter">External receipt<input id="report-ticket" maxlength="64" placeholder="All tickets" autocomplete="off"></label><button type="submit" class="primary-button">Show report</button></form><div class="report-actions"><button type="button" class="text-button" id="report-today">Today</button><button type="button" class="secondary-button" id="report-save" disabled>Save this report</button><button type="button" class="secondary-button" id="report-csv" disabled>Download CSV</button></div><p id="report-status" class="counter-status" role="status"></p><div id="report-summary" class="report-summary"></div><div id="report-results"></div><p class="field-hint">CSV downloads contain business data in readable form. Encrypted saved reports stay protected for this Windows user. Amounts exclude any register tax and do not prove final carrier billing or refunds.</p></div>`));document.body.append(reportsDialog);
  $('reports-close').addEventListener('click',closeReports);reportsDialog.addEventListener('cancel',event=>{event.preventDefault();closeReports();});reportsDialog.addEventListener('close',()=>{if(!reportsDialog.open&&!reportOpening)clearReportData();});$('reports-unlock').addEventListener('submit',unlockReports);
  const carrier=node('label','Carrier'),select=document.createElement('select');select.id='report-carrier';select.append(new Option('All carriers',''),...['dhl','fedex','ups','usps'].map(id=>new Option(id.toUpperCase(),id)));carrier.append(select);$('reports-filter').querySelector('button').before(carrier);
  const saved=node('details',undefined,'saved-reports');saved.append(node('summary','Previously saved encrypted reports'));const reload=node('button','Refresh saved reports','text-button');reload.type='button';reload.addEventListener('click',loadSavedReports);const list=node('div');list.id='saved-report-list';saved.append(reload,list);$('report-results').after(saved);
  $('report-csv').textContent='Save report & download spreadsheet (CSV)';
  $('reports-filter').addEventListener('submit',event=>{event.preventDefault();loadReports();});$('reports-filter').addEventListener('input',()=>{reportSequence++;reportData=null;reportSnapshot=null;savedReportId=null;$('report-save').disabled=$('report-csv').disabled=true;$('report-status').textContent='Filters changed. Choose Show report to update the results before saving or exporting.';});$('report-today').addEventListener('click',()=>{const today=storeDate();$('report-from').value=today;$('report-to').value=today;loadReports();});$('report-save').addEventListener('click',saveReport);$('report-csv').addEventListener('click',downloadCsv);
}
function storeDate(){const timeZone=context().state?.settings?.origin?.timeZone||Intl.DateTimeFormat().resolvedOptions().timeZone;const parts=new Intl.DateTimeFormat('en-US',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(type=>parts.find(part=>part.type===type).value).join('-');}
async function unlockReports(event){event.preventDefault();if(reportBusy)return;if(!reportRoleAllowed()){hideReportData();return;}const own={employee:reportEmployee(),sequence:++reportSequence},button=event.submitter;reportUnlockScope=own;reportBusy=true;button.disabled=true;$('reports-error').textContent='';try{await api('/api/unlock',{pin:$('reports-pin').value});if(reportUnlockScope!==own||!reportsDialog.open||own.employee!==reportEmployee()){if(reportsDialog.open&&reportUnlockScope===own)hideReportData();return;}$('reports-pin').value='';await refreshConnectedState({invalidateQuotes:false});if(reportUnlockScope!==own||!reportsDialog.open||own.employee!==reportEmployee()||!reportAllowed()){if(reportsDialog.open&&reportUnlockScope===own)hideReportData();return;}reportUnlockScope=null;reportBusy=false;button.disabled=false;reportsUnlockedHere=true;reportViewIdentity=reportIdentity();$('reports-unlock').hidden=true;$('reports-content').hidden=false;if(!$('report-from').value)$('report-from').value=$('report-to').value=storeDate();updateReportAccess();await loadReports();await loadSavedReports();}catch(error){if(reportUnlockScope===own&&reportsDialog.open&&own.employee===reportEmployee()){$('reports-error').textContent=error.message;$('reports-pin').value='';}}finally{if(reportUnlockScope===own){reportUnlockScope=null;reportBusy=false;button.disabled=false;}}}
async function openReports(){const openVersion=++reportOpenVersion;if(reportsDialog.open)reportsDialog.close();clearReportData();const entry=reportIdentity(),own={sequence:reportSequence};reportOpening=own;try{await refreshConnectedState({invalidateQuotes:false});if(reportOpening!==own||openVersion!==reportOpenVersion)return;if(entry!==reportIdentity()){announce('The sign-in changed. Open Shipment reports again with the current employee.');return;}reportViewIdentity=reportIdentity();$('reports-error').textContent='';$('reports-unlock').hidden=reportAllowed();$('reports-content').hidden=!reportAllowed();if(!$('report-from').value)$('report-from').value=$('report-to').value=storeDate();reportsDialog.showModal();reportOpening=null;updateReportAccess();if(reportAllowed()&&reportViewIdentity===reportIdentity()){await loadReports();await loadSavedReports();}else if(!reportRoleAllowed())hideReportData();else $('reports-pin').focus();}catch(error){if(openVersion===reportOpenVersion)announce(error.message);}finally{if(reportOpening===own)reportOpening=null;}}
async function closeReports(){if(reportBusy)return;const version=reportOpenVersion;if(reportsUnlockedHere&&reportAllowed()&&reportViewIdentity===reportIdentity()){try{await api('/api/lock',{});await refreshConnectedState({invalidateQuotes:false});if(version!==reportOpenVersion)return;}catch(error){if(version===reportOpenVersion)$('reports-error').textContent='Owner access could not be locked. Try Close again, or use Lock at the top.';return;}}if(version!==reportOpenVersion)return;clearReportData();reportsDialog.close();}
function reportFilters(){return {from:$('report-from').value,to:$('report-to').value,ticketQuery:$('report-ticket').value.trim(),carrier:$('report-carrier').value};}
async function loadReports(){
  if(!reportAllowed()||reportViewIdentity!==reportIdentity()){hideReportData();return;}reportSequence++;const own=reportScope(),filters=reportFilters();reportData=null;reportSnapshot=null;savedReportId=null;$('reports-error').textContent='';$('report-status').textContent='Loading local records…';$('report-save').disabled=$('report-csv').disabled=true;
  try{const result=await reportCall(own,'/api/reports/preview',filters);if(!reportCurrent(own))return;reportData=result;reportSnapshot=filters;renderReport(reportData);$('report-save').disabled=$('report-csv').disabled=false;}catch(error){if(!reportCurrent(own))return;reportData=null;reportError(error);$('report-status').textContent='';}
}
function renderReport(data){
  const rows=data.rows||[],summary=data.totals||{};$('report-status').textContent=`${rows.length} local shipment record${rows.length===1?'':'s'}. ${data.notice||'Carrier purchase responses, staff-entered costs and pending estimates are separate.'}`;$('report-summary').replaceChildren();
  for(const[label,value]of [['Carrier-confirmed customer charges',summary.confirmedCustomerChargeCents],['Carrier purchase cost',summary.confirmedCarrierChargeCents],['Confirmed charge difference',summary.confirmedDifferenceCents],['Website customer charges · staff confirmed',summary.staffReportedCustomerChargeCents],['Website carrier cost · staff entered',summary.staffReportedCarrierChargeCents],['Website difference · staff entered',summary.staffReportedDifferenceCents],['Packing revenue · completed shipments',summary.packingRevenueCents],['Known packing material costs',summary.packingKnownCostCents]])if(Number.isInteger(value)){$('report-summary').append(node('div'));$('report-summary').lastChild.append(node('span',label),node('strong',formatMoney(value)));}
  const counts=node('p',`${summary.confirmedCount||0} carrier-confirmed · ${summary.staffReportedCount||0} website / staff-reported · ${summary.pendingCount||0} pending · ${summary.reviewCount||0} need review · ${summary.voidOrRefundCount||0} void / refund records`,'field-hint');$('report-summary').append(counts);if(summary.packingUnknownCostCount)$('report-summary').append(node('p',String(summary.packingUnknownCostCount)+' packing records have unknown material costs. Charge difference is not net profit.','field-hint'));
  const list=$('report-results');list.replaceChildren();if(!rows.length){list.append(node('p','No saved shipments match these filters.','notice'));return;}
  const table=document.createElement('table');table.className='report-table';const caption=node('caption','Saved shipping transactions');table.append(caption);const head=document.createElement('thead'),header=document.createElement('tr');for(const label of ['Date / ticket','Shipment','Customer charge','Carrier cost','Status']){const th=node('th',label);th.scope='col';header.append(th);}head.append(header);table.append(head);const body=document.createElement('tbody');for(const row of rows){const tr=document.createElement('tr'),date=node('td');date.append(node('span',row.storeDay||new Date(row.createdAt).toLocaleDateString()),node('small',row.ticketReference?`Receipt ${row.ticketReference}`:'No receipt reference'));const shipment=node('td');shipment.append(node('strong',`${String(row.carrier||'').toUpperCase()} · ${row.serviceName||'Shipment'}`),node('small',`${packageLabel(row.packageCount||1)}${row.trackingNumbers?.length?' · '+row.trackingNumbers.join(' · '):row.trackingNumber?' · '+row.trackingNumber:''}`));if(row.id){const button=node('button','Open record','text-button');button.type='button';button.addEventListener('click',async()=>{await closeReports();if(!reportsDialog.open)await openSavedShipment(row.id);});shipment.append(button);}const charge=node('td',Number.isInteger(row.customerChargeCents)?formatMoney(row.customerChargeCents):'Not recorded');if(Number.isInteger(row.packingChargeCents)&&row.packingChargeCents>0)charge.append(node('small','Includes '+formatMoney(row.packingChargeCents)+' packing'));if(row.paymentSource==='shipsimple_register')charge.append(node('small','Linked ToughShip receipt'));else if(row.paymentAttested)charge.append(node('small','Legacy staff payment confirmation'));else charge.append(node('small','No linked payment proof'));const cost=node('td');if(Number.isInteger(row.carrierConfirmedChargeCents))cost.append(node('strong',formatMoney(row.carrierConfirmedChargeCents)),node('small','Carrier purchase response'));else if(Number.isInteger(row.carrierStaffReportedChargeCents))cost.append(node('strong',formatMoney(row.carrierStaffReportedChargeCents)),node('small','Website cost · staff entered'));else cost.append(node('strong',Number.isInteger(row.carrierEstimateCents)?formatMoney(row.carrierEstimateCents):'Not recorded'),node('small','Estimate · actual cost not recorded'));const status=node('td',String(row.status||'').replaceAll('_',' '));status.append(node('small',String(row.financialStatus||'').replaceAll('_',' ')));tr.append(date,shipment,charge,cost,status);body.append(tr);}table.append(body);const scroll=node('div',undefined,'report-table-scroll');scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label','Shipping report table, scroll horizontally for all columns');scroll.append(table);list.append(scroll);
}
async function saveReport(){
  if(!reportData||!reportSnapshot||!reportAllowed())return;const own=reportScope(),snapshot={...reportSnapshot};$('report-save').disabled=true;
  try{const result=await reportCall(own,'/api/reports/save',snapshot);if(!reportCurrent(own))return;savedReportId=result.id||result.report?.id;if(!savedReportId)throw new Error('No saved report identifier was returned.');$('report-status').textContent='Report saved securely for this store.';await loadSavedReports();}
  catch(error){if(reportCurrent(own)){reportError(error);if(error.code!=='REPORT_VIEW_CHANGED')$('report-status').textContent='If the save was interrupted, refresh Previously saved reports before saving again. The original report may already be saved.';}}finally{if(reportCurrent(own))$('report-save').disabled=!reportData;}
}
async function downloadCsv(){
  if(!reportData||!reportSnapshot||!reportAllowed())return;const own=reportScope(),snapshot={...reportSnapshot};let id=savedReportId;$('report-csv').disabled=true;
  try{if(!id){const result=await reportCall(own,'/api/reports/save',snapshot);if(!reportCurrent(own))return;id=result.id||result.report?.id;savedReportId=id;}if(!id)throw new Error('The report could not be saved before exporting.');const response=await fetch('/api/reports/'+encodeURIComponent(id)+'/csv',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(45000)});if(!reportCurrent(own))return;if(!response.ok){const error=new Error('The CSV could not be downloaded. Unlock reports and try again.');error.status=response.status;throw error;}const blob=await response.blob();await checkReportDelivery(own);if(!reportCurrent(own))return;if(reportDownloadUrl)URL.revokeObjectURL(reportDownloadUrl);const url=URL.createObjectURL(blob);reportDownloadUrl=url;const link=node('a');link.href=url;link.download=`ToughShip-${snapshot.from}-${snapshot.to}.csv`;if(!reportCurrent(own)){URL.revokeObjectURL(url);if(reportDownloadUrl===url)reportDownloadUrl=null;return;}link.click();setTimeout(()=>{URL.revokeObjectURL(url);if(reportDownloadUrl===url)reportDownloadUrl=null;},5000);$('report-status').textContent='Encrypted report saved and CSV downloaded. Keep the readable CSV in a private location.';}
  catch(error){if(reportCurrent(own))reportError(error);}finally{if(reportCurrent(own))$('report-csv').disabled=!reportData;}
}
async function loadSavedReports(){if(!reportAllowed()||reportViewIdentity!==reportIdentity())return;const own=reportScope();try{const data=await reportCall(own,'/api/reports',undefined,'GET');if(!reportCurrent(own))return;$('saved-report-list').replaceChildren();for(const report of data.reports||[]){const row=node('div',undefined,'saved-box-row');row.append(node('span',`${report.from} – ${report.to} · ${report.rowCount} records · saved ${new Date(report.savedAt).toLocaleString()}`));const open=node('button','View','text-button');open.type='button';open.addEventListener('click',async()=>{if(!reportAllowed()||reportViewIdentity!==reportIdentity())return;reportSequence++;const own=reportScope();try{const saved=await reportCall(own,'/api/reports/'+encodeURIComponent(report.id),undefined,'GET');if(!reportCurrent(own))return;reportData=saved;reportSnapshot={from:saved.from,to:saved.to,...saved.filters};savedReportId=saved.id;$('report-from').value=saved.from;$('report-to').value=saved.to;$('report-ticket').value=saved.filters?.ticketQuery||'';$('report-carrier').value=saved.filters?.carrier||'';renderReport(saved);$('report-status').textContent='Viewing a saved report. Choose Show report for updated figures.';$('report-save').disabled=$('report-csv').disabled=false;}catch(error){if(reportCurrent(own))reportError(error);}});row.append(open);$('saved-report-list').append(row);}if(!data.reports?.length)$('saved-report-list').append(node('p','No reports have been explicitly saved yet.','counter-status'));}catch(error){if(reportCurrent(own))reportError(error);}}

function createManualCompletion(){
  const button=node('button','Save finished shipment','secondary-button full-width');button.type='button';button.id='manual-complete-button';$('copy-summary').after(button);button.addEventListener('click',()=>{if(!validateSenderFields({show:true,focus:true}).valid){announce('Finish the customer and return address first.');return;}const selected=getWebsiteSelection();if(!selected){announce('Find and select a fresh carrier website quote first.');return;}manualQuote=selected;$('manual-completion-form').reset();$('manual-ticket').value=$('silver-ticket').value.trim();$('manual-completion-error').textContent='';$('manual-completion-summary').replaceChildren(node('strong',`${String(selected.carrier).toUpperCase()} · ${selected.serviceName}`),node('span',`${formatMoney(selected.carrierCostCents)} ${selected.apiFallback?'carrier estimate · confirm it matches the website total':'carrier cost entered by staff'}`),node('b',`${formatMoney(selected.customerTotalCents)} customer total, including packing, for all ${packageLabel()}`));const boxList=node('ul',undefined,'box-summary-list');for(const line of packageDetailsLines())boxList.append(node('li',line));$('manual-completion-summary').append(boxList);const sender=getSenderInput();if(sender){const who=node('section',undefined,'sender-completion-summary');who.append(node('strong','CUSTOMER / SENDER — RETURN ADDRESS'),node('p',senderLines(sender).slice(1).join(' · ')),node('strong','SHIP TO / RECIPIENT'),node('p',[$('counter-recipient-name').value,$('destinationStreet').value,$('destinationStreet2').value,$('destinationCity').value,$('destinationState').value,$('destination').value,$('country').value].filter(Boolean).join(' · ')));$('manual-completion-summary').append(who);}renderManualTracking();manualDialog.showModal();});
  manualDialog=document.createElement('dialog');manualDialog.id='manual-completion-dialog';manualDialog.setAttribute('aria-labelledby','manual-completion-title');manualDialog.append(fixed(`<div class="dialog-heading"><div><p class="eyebrow">ALREADY COMPLETED ON THE CARRIER WEBSITE</p><h2 id="manual-completion-title">Save the finished shipment</h2></div><button type="button" id="manual-completion-close" class="close-button" aria-label="Close completed website shipment">×</button></div><p class="dialog-intro">Do this after the customer has paid in the ToughShip register and you have bought and printed every label on the carrier website. This saves the record here. It does not buy another label.</p><div id="manual-completion-summary" class="checkout-summary"></div><p id="manual-completion-error" class="field-error" role="alert"></p><form id="manual-completion-form"><label>External reference <span class="optional-label">optional · can add later</span><input id="manual-ticket" maxlength="64" autocomplete="off"></label><div id="manual-package-tracking" class="manual-package-tracking"><label>Tracking number <span class="optional-label">optional</span><input id="manual-tracking" maxlength="80" autocomplete="off"></label></div><label class="checkbox-label"><input id="manual-payment-confirmed" type="checkbox" required> I checked that the customer paid this total in the ToughShip register, including any tax.</label><label class="checkbox-label"><input id="manual-label-confirmed" type="checkbox" required> I bought and printed every box’s label on the carrier website and checked the labels, customer return address and delivery address. The carrier price includes all boxes.</label><button type="submit" id="manual-save-record" class="primary-button full-width">Save shipment</button></form>`));document.body.append(manualDialog);$('manual-completion-close').addEventListener('click',()=>{if(!manualBusy)manualDialog.close();});const manualCancel=node('button','Cancel — keep working on the shipment','secondary-button full-width counter-manual-cancel');manualCancel.type='button';manualCancel.addEventListener('click',()=>{if(!manualBusy)manualDialog.close();});$('manual-completion-form').append(manualCancel);manualDialog.addEventListener('cancel',event=>{if(manualBusy)event.preventDefault();});$('manual-completion-form').addEventListener('submit',saveManualCompletion);
  const automaticButton=node('button','Save finished shipment','secondary-button full-width');automaticButton.id='auto-manual-complete-button';automaticButton.type='button';$('auto-price-content').append(automaticButton);automaticButton.addEventListener('click',()=>button.click());const update=()=>{const selected=getWebsiteSelection();button.disabled=automaticButton.disabled=!selected;automaticButton.hidden=!context().selected||context().selected.purchaseSupported!==false;};for(const event of ['shipsimple:manual-selection','shipsimple:selection','shipsimple:state','shipsimple:invalidate'])document.addEventListener(event,update);update();
}
function getWebsiteSelection(){const selected=manual.getManualSelection?.();if(selected)return selected;const c=context(),q=c.selected;if(!c.automatic||!q||q.environment!=='production'||q.purchaseSupported!==false||Date.now()>=q.expiresAt)return null;const packing=getPackingSelection(),key=q.id+packing.fingerprint;if(fallbackRequest?.key!==key)fallbackRequest={key,id:crypto.randomUUID()};return {apiFallback:true,carrier:q.carrier,serviceName:q.serviceName,carrierCostCents:q.baseCents,customerTotalCents:q.totalCents,packingLines:packing.packingLines,packingCatalogRevision:packing.catalogRevision,packingTotalCents:packing.packingTotalCents,requestId:fallbackRequest.id,fingerprint:JSON.stringify([c.shipment,packing.fingerprint]),packageCount:q.packageCount||packageCount()};}
function renderManualTracking(){
  const area=$('manual-package-tracking');area.replaceChildren();
  for(let index=0;index<packageCount();index++){const label=node('label',packageCount()>1?`Box ${index+1} tracking number · optional`:'Tracking number · optional'),input=document.createElement('input');input.id=index===0?'manual-tracking':`manual-tracking-${index+1}`;input.maxLength=80;input.autocomplete='off';label.append(input);area.append(label);}
}
async function saveManualCompletion(event){
  event.preventDefault();if(manualBusy||!manualQuote)return;const current=getWebsiteSelection();if(!current||current.fingerprint!==manualQuote.fingerprint||current.requestId!==manualQuote.requestId){$('manual-completion-error').textContent='The package or selected quote changed. Close this window and check the website quote again.';return;}const registerPayment=getManualRegisterPayment();if(!registerPayment){$('manual-completion-error').textContent='Record this shipment payment in the register first.';return;}if(!$('manual-label-confirmed').checked)return;manualBusy=true;$('manual-save-record').disabled=true;$('manual-completion-error').textContent='';
  try{const job=await api('/api/shipments/manual',{requestId:manualQuote.requestId,saleId:registerPayment.saleId,carrier:manualQuote.carrier,serviceName:manualQuote.serviceName,carrierCost:(manualQuote.carrierCostCents/100).toFixed(2),expectedCustomerTotalCents:manualQuote.customerTotalCents,packingLines:manualQuote.packingLines||[],packingCatalogRevision:manualQuote.packingCatalogRevision,recipientContact:Object.fromEntries(['name','company','phone','email'].map(key=>[key,$('counter-recipient-'+key)?.value.trim()||''])),ticketNumber:$('manual-ticket').value.trim(),trackingNumber:$('manual-tracking').value.trim(),...(packageCount()>1?{packageTrackingNumbers:[...$('manual-package-tracking').querySelectorAll('input')].map(input=>input.value.trim())}:{}),externalCompletionConfirmed:true,shipment:context().shipment});$('silver-ticket').value=$('manual-ticket').value.trim();manualDialog.close();announce(recordSaved('Completed website shipment',getContext()?.state)+' No postage was bought or printed.');document.dispatchEvent(new CustomEvent('shipsimple:job-saved',{detail:{jobId:job.id,job}}));await openSavedShipment(job.id);}catch(error){$('manual-completion-error').textContent=error.message||'The response was interrupted. Check Shipment history before saving this completed shipment again.';}finally{manualBusy=false;$('manual-save-record').disabled=false;}
}

if(context().state){initialize();initCounterTools();initWebsiteWorkflow({getWebsiteSelection});}
initSimpleCounter();
initCustomsEntry({getContext:getConnectionAccess});
initPackaging({getContext:getConnectionAccess,invalidatePackage,announce});
const shipmentDraftStyle=document.createElement('link');shipmentDraftStyle.rel='stylesheet';shipmentDraftStyle.href=new URL('./shipment-draft-ui.css',import.meta.url).href;document.head.append(shipmentDraftStyle);
document.addEventListener('shipsimple:shipment-draft-replacing',()=>{localCustomer=null;const search=$('counter-customer-search'),status=$('customer-search-status');if(search)search.value='';if(status)status.textContent='';suggestionControllers.forEach(controller=>controller.close());if($('save-customer-consent'))resetRecipientSave();});
initContentsReviews({api,getContext,openOwner:openManager,dismissOwnerDialog:()=>document.getElementById('manager-dialog')?.close(),refreshContext:refreshConnectedState,announce});
initShipmentDraftUI({api,getContext,onAnnounce:announce,onOpenSavedShipment:id=>openSavedShipment(id,{requireOpen:true}),canRestore:access=>access?.state?.restorePending||access?.state?.restoreReviewRequired?'Finish the restored-store review before continuing this shipment.':access?.state?.shipping?.hold||document.querySelector('#checkout-dialog[open],#manual-completion-dialog[open],#register-dialog[open]')?'Finish or save the transaction on screen before continuing this shipment. Your draft is kept.':true});
initBoxBarcodes({api,getContext,refreshContext:refreshConnectedState,invalidatePackage,announce});
initRegisterUI({onInitialSetup:openInitialSetupIfRequired});
const returnFeeSetup=node('button','Usual printing & packing prices','secondary-button');returnFeeSetup.id='manager-return-fees';returnFeeSetup.type='button';returnFeeSetup.disabled=!context().state;returnFeeSetup.addEventListener('click',()=>openReturnChargeSettings({api,getContext}));document.querySelector('.register-manager-shortcut')?.append(returnFeeSetup);
let pendingStaffSetup;
function requestStaffSetup(){pendingStaffSetup?.();const currentOwner=context().state?.manager;if(currentOwner?.unlocked===true&&(!Number.isFinite(currentOwner.expiresAt)||currentOwner.expiresAt>Date.now())){staffTools.openManager();return;}const manager=$('manager-dialog');const cleanup=()=>{document.removeEventListener('shipsimple:manager',ready);manager?.removeEventListener('close',cleanup);pendingStaffSetup=null;};const ready=()=>{if(context().state?.manager?.unlocked){cleanup();queueMicrotask(()=>{if(manager?.open)manager.close();staffTools.openManager();});}};pendingStaffSetup=cleanup;document.addEventListener('shipsimple:manager',ready);manager?.addEventListener('close',cleanup);openManager();}
const staffTools=initStaff({api,getContext,refreshContext:()=>refreshConnectedState({invalidateQuotes:false}),beforeEmployeeChange:()=>flushPrivateDraftsBeforeEmployeeChange({announce}),onSetup:requestStaffSetup,onStoreSetup:()=>guidedSettings('saved-history')});
let deviceTools;
const networkTools=initStoreNetworkUI({api,getContext,refreshContext:()=>refreshConnectedState({invalidateQuotes:false}),openManager,openStaffSetup:()=>staffTools.openManager(),openDevices:()=>deviceTools?.open()});
initContinuityUI({api,getContext,refreshContext:()=>refreshConnectedState({invalidateQuotes:false}),onOpenRegisters:()=>networkTools.open()});
initCarrierBillingUI({api,getContext,refreshContext:()=>refreshConnectedState({invalidateQuotes:false})});
function leaveSettingsFor(action){const manager=$('manager-dialog');if(manager?.open)manager.close();action();}
const continuitySetup=node('button','Keep the store running','secondary-button');continuitySetup.id='manager-continuity';continuitySetup.type='button';continuitySetup.dataset.counterIcon='backup';continuitySetup.addEventListener('click',()=>leaveSettingsFor(()=>openContinuity({setup:true})));$('manager-lock')?.before(continuitySetup);
const billingSetup=node('button','Carrier bills','secondary-button');billingSetup.id='manager-carrier-billing';billingSetup.type='button';billingSetup.dataset.counterIcon='document';billingSetup.addEventListener('click',()=>leaveSettingsFor(openCarrierBilling));$('manager-lock')?.before(billingSetup);
document.addEventListener('shipsimple:carrier-billing-open',()=>leaveSettingsFor(openCarrierBilling));
deviceTools=initDeviceCheck({api,getContext,openPrinterSetup:()=>networkTools.openPrinterSetup(),openDrawer:()=>openRegister({till:true}),openCardSetup:openEquipmentCardSetup});
document.addEventListener('shipsimple:register-card-setup',event=>{
  deviceTools.open({returnTo:'register'});
  if(event.detail?.stripeTest&&getContext().state?.register?.stripeTerminal?.testOnly===true)$('dc-stripe-terminal')?.click();
});
const deviceSetup=node('button','Printers & equipment','secondary-button');deviceSetup.id='manager-device-check';deviceSetup.type='button';deviceSetup.addEventListener('click',()=>deviceTools.open());$('manager-lock')?.before(deviceSetup);
const deviceNav=node('button','Printers & equipment','station-nav-button');deviceNav.id='station-devices';deviceNav.type='button';deviceNav.dataset.counterIcon='printer';deviceNav.addEventListener('click',()=>deviceTools.open());document.querySelector('#fast-more-tools .fast-more-content')?.append(deviceNav);
function reflectDevices(){const state=context().state;deviceNav.disabled=!state||state.staff?.signInRequired===true||document.body.dataset.hubOffline==='true';}reflectDevices();document.addEventListener('shipsimple:state',reflectDevices);
const staffButton=node('button','Time clock','secondary-button');staffButton.id='station-staff';staffButton.type='button';staffButton.addEventListener('click',()=>staffTools.open());document.querySelector('.station-nav-bottom')?.prepend(staffButton);
const staffSetup=node('section',undefined,'counter-manager-section');staffSetup.append(node('h3','Staff & time clock'),node('p','Add each employee’s name and PIN, then require staff sign-in. Sales and returns record the person signed in. Time clock actions stay separate.'));const staffManage=node('button','Open staff setup','secondary-button');staffManage.type='button';staffManage.id='manager-staff';staffManage.addEventListener('click',()=>staffTools.openManager());staffSetup.append(staffManage);$('manager-lock')?.before(staffSetup);
let staffLockTransition=false;
function reflectStaffAccess(){const access=context().state?.staff,required=!!access?.signInRequired||document.body.dataset.staffEntryRequired==='true';staffButton.hidden=!context().state;staffButton.disabled=!context().state;staffButton.textContent='Time clock';staffButton.title=access?.current?(access.current.shift?(access.current.shift.onBreak?'On break':'Clocked in'):'Clocked out'):'Sign in to use your time clock';document.body.classList.toggle('staff-access-required',required);document.querySelector('main').inert=required||document.body.dataset.hubOffline==='true';for(const button of document.querySelectorAll('.station-navigation>.station-nav-button,.cs-primary-nav>.station-nav-button,.cs-tools-content>.station-nav-button,.ss3-dock-tabs>.station-nav-button'))button.disabled=required||document.body.dataset.hubOffline==='true'||!context().state;let hint=$('staff-access-hint');if(!hint){hint=node('p','Sign in to start the counter. Your customer’s unfinished details stay here.','notice');hint.id='staff-access-hint';document.querySelector('.intro').after(hint);}hint.hidden=!required;if(required)for(const open of document.querySelectorAll('dialog[open]'))if(!isPublicOwnerRecoveryDialog(open)&&!(staffLockTransition&&['customer-import-dialog','retail-inventory-dialog','stocktake-dialog'].includes(open.id))&&!['staff-entry-dialog','staff-dialog','manager-dialog','store-network-dialog','setup-guide-dialog'].includes(open.id)&&!(open.id==='readiness-dialog'&&context().state?.manager?.unlocked===true&&context().state.manager.expiresAt>Date.now())&&open.getAttribute('aria-busy')!=='true')open.close();const signed=access?.current?.name||(access?.ownerUnlocked?'Owner':null);if(signed){const initials=$('ms-staff');if(initials){initials.value=signed.slice(0,40);initials.readOnly=true;initials.closest('.ms-identity').hidden=true;}}else if($('ms-staff')){$('ms-staff').readOnly=false;$('ms-staff').closest('.ms-identity').hidden=false;}}
for(const event of ['shipsimple:state','shipsimple:manager','shipsimple:staff-entry'])document.addEventListener(event,signal=>{if(signal.type==='shipsimple:staff-entry')staffLockTransition=signal.detail?.locking===true;queueMicrotask(reflectStaffAccess);});let staffPromptPending=false;document.addEventListener('shipsimple:staff-needed',async()=>{if(staffPromptPending)return;staffPromptPending=true;const original=captureCounterReplyScope(getContext().state);try{await refreshConnectedState({invalidateQuotes:false});}catch{if(counterReplyScopeCurrent(original,getContext().state,'staff'))announce('Employee access could not be refreshed. Check the connection and try again.');}finally{staffPromptPending=false;}});
initShippingPricing({api,getContext,refreshContext:refreshConnectedState});
initShippingAssistance({api,getContext,refreshContext:refreshConnectedState});
const readiness=initReadiness({api,getContext,actions:{trial:()=>storeTrial.open(),resumeSetup:()=>setupGuide?.open(),setup:openManager,network:()=>networkTools.open(),register:()=>openRegister({settings:true}),staff:()=>staffTools.openManager(),printer:async()=>{await openManager();$('shipping-setup')?.scrollIntoView({block:'start'});},backups:openBackups,history:openHistory,savedHistory:openHistoryCare,items:()=>openInventory()}}),readinessButton=node('button','Check store readiness','secondary-button');readinessButton.id='manager-readiness';readinessButton.type='button';readinessButton.addEventListener('click',()=>readiness.open());$('manager-settings')?.prepend(readinessButton);
let mailExtras;
const mailServices=initMailServices({api,getContext,openRegister,openExtras:options=>mailExtras.open(options),openShelfLabel:id=>shelfLabels.open({packageId:id}),lookupShelfCode:code=>shelfLabels.lookup(code)});
const shelfLabels=initPackageShelfLabels({api,getContext,openPackage:id=>mailServices.open({packageId:id})});
mailExtras=initMailServicesExtras({api,getContext,openNewShipment:prefill=>prefillForwardingShipment(prefill,{getContext:getConnectionAccess,announce}),openMailbox:options=>mailServices.open(options)});
setShipmentReview('mail-forwarding',shipment=>mailExtras.checkActiveShipment(shipment));
const mailButton=node('button','Incoming packages','station-nav-button');mailButton.id='station-mail-services';mailButton.type='button';mailButton.disabled=!context().state;mailButton.addEventListener('click',()=>mailServices.open());$('station-history')?.after(mailButton);
const mailboxButton=node('button','Mailboxes','station-nav-button');mailboxButton.id='station-mailboxes';mailboxButton.type='button';mailboxButton.dataset.counterIcon='mailbox';mailboxButton.disabled=!context().state;mailboxButton.addEventListener('click',()=>mailServices.open({tab:'mailboxes'}));mailButton.after(mailboxButton);
const itemButton=node('button','Items & stock','station-nav-button');itemButton.id='station-inventory';itemButton.type='button';itemButton.dataset.counterIcon='barcode';itemButton.disabled=!context().state;itemButton.addEventListener('click',()=>openInventory());mailboxButton.after(itemButton);
const managerMail=node('section',undefined,'counter-manager-section');managerMail.append(node('h3','Mailboxes & incoming packages'),node('p','Add mailbox numbers, set rental prices and review renewals.'));const mailSetup=node('button','Set up mailboxes & rental prices','secondary-button');mailSetup.id='manager-mail-services';mailSetup.type='button';mailSetup.addEventListener('click',()=>mailServices.open({tab:'setup'}));managerMail.append(mailSetup);$('manager-lock')?.before(managerMail);
const stocktake=initStocktake({api,getContext,refreshContext:()=>refreshConnectedState({invalidateQuotes:false})}),stocktakeButton=node('button','Count stock','station-nav-button');stocktakeButton.id='station-stocktake';stocktakeButton.type='button';stocktakeButton.dataset.counterIcon='barcode';stocktakeButton.addEventListener('click',()=>stocktake.open());itemButton.after(stocktakeButton);
const inventorySetup=node('button','Manage items & stock','secondary-button');inventorySetup.id='manager-retail-inventory';inventorySetup.type='button';inventorySetup.addEventListener('click',()=>openInventory());$('manager-lock')?.before(inventorySetup);
initRetailTagBatches({api,getContext,onPrinterSetup:()=>networkTools.openPrinterSetup()});
const utilities=initCounterUtilities({api,getContext,openRegister,openInventory}),toolsButton=node('button','Labels & tools','station-nav-button');toolsButton.id='station-utilities';toolsButton.type='button';toolsButton.disabled=!context().state;toolsButton.addEventListener('click',()=>utilities.open());itemButton.after(toolsButton);
const importedLabels=initImportedLabels({api,getContext}),importButton=node('button','Print an existing shipping label','cu-tab');importButton.id='cu-import-label';importButton.type='button';importButton.addEventListener('click',()=>{document.getElementById('cu-dialog')?.close();importedLabels.open();});document.querySelector('#cu-dialog .cu-tabs')?.append(importButton);
const returnsDesk=initReturns({api,getContext,openRegister,openImportedLabel:options=>importedLabels.open(options),openRecord:openPackageRecord,printReceipt:printCustody}),returnsNav=node('button','Returns & drop-offs','station-nav-button');returnsNav.id='station-returns';returnsNav.type='button';returnsNav.dataset.counterIcon='parcel';returnsNav.addEventListener('click',()=>returnsDesk.open());document.querySelector('#fast-more-tools .fast-more-content')?.prepend(returnsNav);
document.addEventListener('shipsimple:return-edit',event=>returnsDesk.open({record:event.detail?.record}));
document.addEventListener('shipsimple:return-fees',event=>returnsDesk.open({record:event.detail?.record,fees:true}));
function reflectReturnsAccess(){const s=context().state;returnsNav.disabled=!!s&&(s.staff?.signInRequired===true||document.body.dataset.hubOffline==='true');}reflectReturnsAccess();document.addEventListener('shipsimple:state',reflectReturnsAccess);
const customers=initCustomerAccounts({api,getContext,openRegister}),customerButton=node('button','Customers & invoices','station-nav-button');customerButton.id='station-customers';customerButton.type='button';customerButton.disabled=!context().state;customerButton.addEventListener('click',()=>customers.open());$('station-register')?.after(customerButton);const customerSetup=node('section',undefined,'counter-manager-section');customerSetup.append(node('h3','Customers, invoices & service prices'));const customerSettings=node('button','Open customer & service setup','secondary-button');customerSettings.id='manager-customers';customerSettings.type='button';customerSettings.addEventListener('click',()=>customers.open({settings:true}));customerSetup.append(customerSettings);$('manager-lock')?.before(customerSetup);document.addEventListener('shipsimple:open-service-prices',()=>customers.open({tab:'services'}));
const managerTools=node('section',undefined,'counter-manager-section');managerTools.append(node('h3','Handling labels & product import'));const toolsSetup=node('button','Open labels & product import','secondary-button');toolsSetup.id='manager-counter-utilities';toolsSetup.type='button';toolsSetup.addEventListener('click',()=>utilities.open());managerTools.append(toolsSetup);$('manager-lock')?.before(managerTools);
const customerImport=initCustomerImport({api,getContext}),contactImport=node('button','Import or export customer contacts','secondary-button');contactImport.id='manager-customer-import';contactImport.type='button';contactImport.addEventListener('click',()=>customerImport.open());customerSetup.append(node('p','Move contact details with a reviewed CSV file. Balances and payment history stay with their original receipts.'),contactImport);
const purchasing=createLazyWorkspace({name:'Stock & orders',module:'./inventory-purchasing-ui.mjs',dialogId:'ip-dialog',getContext,announce,styles:['./inventory-purchasing-ui.css','./inventory-purchasing-fast.css'],initialize:module=>module.initInventoryPurchasing({api,getContext,listenForOpen:false})}),stockTool=node('button','Stock & orders','cu-tab');stockTool.id='cu-stock-orders';stockTool.type='button';stockTool.addEventListener('click',()=>{document.getElementById('cu-dialog')?.close();purchasing.open();});document.querySelector('#cu-dialog .cu-tabs')?.append(stockTool);const stockSetup=node('button','Stock & orders','secondary-button');stockSetup.id='manager-stock-orders';stockSetup.type='button';stockSetup.addEventListener('click',()=>purchasing.open());managerTools.append(node('p','Make a supplier order, then count deliveries into stock. Orders are saved to the store; suppliers are not contacted.'),stockSetup);
document.addEventListener('shipsimple:stock-orders-open',event=>purchasing.open({deliveries:event.detail?.deliveries===true,returnToInventory:true}));
const labelDesigner=createLazyWorkspace({name:'Make a store label',module:'./label-designer-ui.mjs',dialogId:'ld-dialog',getContext,announce,styles:['./label-designer-ui.css'],initialize:module=>module.initLabelDesigner({api,getContext})}),designTool=node('button','Make a store label','cu-tab');designTool.id='cu-label-designer';designTool.type='button';designTool.addEventListener('click',()=>{document.getElementById('cu-dialog')?.close();labelDesigner.open();});document.querySelector('#cu-dialog .cu-tabs')?.append(designTool);const designSetup=node('button','Make a store label','secondary-button');designSetup.id='manager-label-designer';designSetup.type='button';designSetup.addEventListener('click',()=>labelDesigner.open());managerTools.append(designSetup);
const postageBalance=initPostageBalance(),postageTool=node('button','Postage still needed','cu-tab');postageTool.id='cu-postage-balance';postageTool.type='button';postageTool.addEventListener('click',()=>{document.getElementById('cu-dialog')?.close();postageBalance.open();});document.querySelector('#cu-dialog .cu-tabs')?.append(postageTool);
const carrierPaperwork=initCarrierCloseout({getContext,openManager,announce}),paperworkTool=node('button','Prepare carrier paperwork','secondary-button');paperworkTool.id='history-carrier-paperwork';paperworkTool.type='button';paperworkTool.addEventListener('click',()=>{document.getElementById('history-dialog')?.close();carrierPaperwork.open();});document.querySelector('#history-dialog .dialog-intro')?.after(paperworkTool);const paperworkSetup=node('button','Prepare carrier paperwork','secondary-button');paperworkSetup.id='manager-carrier-paperwork';paperworkSetup.type='button';paperworkSetup.addEventListener('click',()=>carrierPaperwork.open());managerTools.append(paperworkSetup);
const customerMessages=initNotifications({api,getContext}),messageTool=node('button','Customer messages','ca-tab');messageTool.id='ca-notifications';messageTool.type='button';messageTool.addEventListener('click',()=>{document.getElementById('ca-dialog')?.close();customerMessages.open();});document.querySelector('#ca-dialog .ca-tabs')?.append(messageTool);const messageSetup=node('button','Set up customer email','secondary-button');messageSetup.id='manager-notifications';messageSetup.type='button';messageSetup.addEventListener('click',()=>customerMessages.open({owner:true}));customerSetup.append(messageSetup);
const mailboxForms=initMailboxForms({api,getContext}),mailboxFormSetup=node('button','Prepare a mailbox Form 1583 draft','secondary-button');mailboxFormSetup.id='manager-mailbox-forms';mailboxFormSetup.type='button';mailboxFormSetup.addEventListener('click',()=>mailboxForms.open());managerMail.append(mailboxFormSetup);
const mailboxIds=initMailboxIdReport({api,getContext,openMailbox:options=>mailServices.open(options)}),mailboxIdButton=node('button','Check mailbox ID review dates','secondary-button');mailboxIdButton.id='manager-mailbox-id-report';mailboxIdButton.type='button';mailboxIdButton.addEventListener('click',()=>mailboxIds.open());managerMail.append(mailboxIdButton);
const bookkeeper=createLazyWorkspace({name:'Download records for the bookkeeper',module:'./accounting-export-ui.mjs',dialogId:'accounting-export-dialog',getContext,announce,styles:['./accounting-export-ui.css'],initialize:module=>module.initAccountingExport({api,getContext})}),bookkeeperButton=node('button','Download records for the bookkeeper','secondary-button');bookkeeperButton.id='manager-bookkeeper-export';bookkeeperButton.type='button';bookkeeperButton.addEventListener('click',()=>bookkeeper.open());managerTools.append(bookkeeperButton);
const storeDayCloseout=createLazyWorkspace({name:'Close the day',module:'./store-day-closeout-ui.mjs',dialogId:'store-day-closeout-dialog',getContext,announce,styles:['./store-day-closeout-ui.css'],initialize:module=>module.initStoreDayCloseout({api,getContext,openBookkeeping:day=>bookkeeper.open({day}),onUnlock:()=>requestReportsUnlock({},()=>storeDayCloseout.open())})});
const shippingOverview=initShippingOverview({api,getContext}),shippingReportButton=node('button','Shipping sales & costs','secondary-button');shippingReportButton.id='manager-shipping-overview';shippingReportButton.type='button';shippingReportButton.addEventListener('click',()=>shippingOverview.open());managerTools.append(shippingReportButton);
let pendingReportsUnlock;
function requestReportsUnlock(options={},openDestination){
 pendingReportsUnlock?.();const manager=$('manager-dialog');let done=false;
 const cleanup=()=>{if(done)return;done=true;document.removeEventListener('shipsimple:manager',ready);manager?.removeEventListener('close',cleanup);pendingReportsUnlock=null;};
 const ready=()=>{const state=context().state;if(done||!state?.manager?.unlocked||state.staff?.ownerUnlocked===false)return;cleanup();queueMicrotask(()=>{
  if(openDestination){if(manager?.open)manager.close();openDestination();}else reportHub.open(options);
 });};
 pendingReportsUnlock=cleanup;document.addEventListener('shipsimple:manager',ready);manager?.addEventListener('close',cleanup);openManager({isCurrent:()=>!done}).then(ready);
}
const reportHub = createLazyWorkspace({
 name: 'Reports',
 module: './reports-hub-ui.mjs',
 styles: ['./reports-hub-ui.css'],
 reserveStyleOrder: true,
 dialogId: 'reports-hub-dialog',
 getContext,
 announce,
 initialize: ({initReportHub}) => initReportHub({
  api, getContext, onUnlock: requestReportsUnlock,
  openShipping: () => shippingOverview.open(),
  openBookkeeping: () => bookkeeper.open(),
  openMailbox: () => mailServices.open({tab: 'mailboxes'}),
  openCloseout: () => storeDayCloseout.open()
 })
});
document.addEventListener('shipsimple:item-report', event => {
 const itemId = event.detail?.itemId;
 if (itemId) reportHub.open({itemId});
});
document.addEventListener('shipsimple:stock-report-open', () => reportHub.open({kind: 'movements'}));
const reportSetup=node('button','Reports & item sales','secondary-button');reportSetup.id='manager-report-hub';reportSetup.type='button';reportSetup.addEventListener('click',()=>reportHub.open());$('manager-lock')?.before(reportSetup);
const reportNav=node('button','Reports','station-nav-button');reportNav.id='station-reports';reportNav.type='button';reportNav.dataset.counterIcon='document';reportNav.addEventListener('click',()=>reportHub.open());document.querySelector('#fast-more-tools .fast-more-content')?.prepend(reportNav);
function reflectReportAccess(){const state=context().state;reportNav.disabled=!state||state.staff?.signInRequired===true||document.body.dataset.hubOffline==='true';}reflectReportAccess();document.addEventListener('shipsimple:state',reflectReportAccess);
const templateSetup=node('button','Ready-made emails & receipt messages','secondary-button');templateSetup.id='manager-message-templates';templateSetup.type='button';templateSetup.addEventListener('click',()=>customerMessages.openTemplates());$('manager-lock')?.before(templateSetup);
document.addEventListener('shipsimple:receipt-wording',async()=>{await openRegister({settings:true});$('register-receipt-footer')?.scrollIntoView({block:'center'});});
if($('manual-payment-confirmed')){$('manual-payment-confirmed').required=false;$('manual-payment-confirmed').disabled=true;$('manual-payment-confirmed').closest('label').hidden=true;}
if($('manual-complete-button'))$('manual-complete-button').addEventListener('click',event=>{if(getManualRegisterPayment())return;event.preventDefault();event.stopImmediatePropagation();announce('Take payment in the register before saving the finished shipment.');$('station-manual-register')?.click();},true);

reflectStaffAccess();
initCounterPreferences({announce});
initPractice({api,getContext,invalidatePackage,openRegister,openMail:options=>mailServices.open(options),refreshContext:refreshConnectedState,announce});
initCounterIcons();
initFastAddressEntry({api,getContext,announce});
initReceiptBranding({api,getContext});
let setupGuide,staffEntry;
async function openInitialSetupIfRequired(){
  try{
    const status=await api('/api/setup-guide/status',undefined,'GET');
    if(status.initialSetupRequired!==true)return false;
    await setupGuide.open();
  }catch{
    announce('Store setup could not be checked. Open the setup guide or try again.');
  }
  return true;
}
const setupGuideOwner=node('button','Friendly setup guide','secondary-button');setupGuideOwner.id='manager-setup-guide';setupGuideOwner.type='button';setupGuideOwner.addEventListener('click',()=>setupGuide?.open({review:true}));$('manager-lock')?.before(setupGuideOwner);
const setupGuideNav=node('button','Setup guide','station-nav-button');setupGuideNav.id='station-setup-guide';setupGuideNav.type='button';setupGuideNav.dataset.counterIcon='store';setupGuideNav.addEventListener('click',()=>setupGuide?.open());document.querySelector('#fast-more-tools .fast-more-content')?.append(setupGuideNav);
initDesktopLifecycleClient();
initAddressDatabaseSetup({api,getContext});
initAppUpdates({api,getContext});
initOtaUpdates({api,getContext,openManager,announce});
initOwnerSecurity({api,getContext,refreshContext:refreshConnectedState,announce});
let historyCare;
async function openHistoryCare(){try{historyCare??=(await import('./history-care-ui.mjs')).initHistoryCare({api,getContext,refreshContext:()=>refreshConnectedState({invalidateQuotes:false}),openItems:()=>openInventory(),navigate:{items:()=>openInventory(),backups:openBackups,settings:openManager,'owner-access':()=>document.getElementById('manager-owner-security')?.click(),'store-trial':()=>storeTrial.open(),devices:()=>deviceTools.open()}});await historyCare.open();}catch(error){announce(error.message);}}
const historyCareButton=node('button','Saved history & space','secondary-button');historyCareButton.id='manager-saved-history';historyCareButton.type='button';historyCareButton.addEventListener('click',openHistoryCare);$('manager-lock')?.before(historyCareButton);
const ownerHealth=initSupportHealth({api,getContext,refreshContext:()=>refreshConnectedState({invalidateQuotes:false}),actions:{settings:openManager,network:()=>networkTools.open(),savedHistory:openHistoryCare,backups:openBackups,devices:()=>deviceTools.open(),history:openHistory,register:()=>openRegister({till:true}),carrierBilling:openCarrierBilling,operations:()=>document.dispatchEvent(new CustomEvent('shipsimple:operations-open',{detail:{view:'find'}}))}});
const healthButton=node('button','Store health & support','secondary-button');healthButton.id='manager-owner-health';healthButton.type='button';healthButton.dataset.counterIcon='store';healthButton.addEventListener('click',()=>leaveSettingsFor(()=>ownerHealth.open()));$('manager-lock')?.before(healthButton);
document.addEventListener('shipsimple:owner-health-open',event=>ownerHealth.open({mode:event.detail?.mode}));
const carrierPrograms=initCarrierCapabilities({api,getContext,openSettings:openManager,dismissOwnerDialog:()=>document.getElementById('manager-dialog')?.close(),requestEmployee:async({label,proceed,isCurrent=()=>true})=>{if(!isCurrent())return;const s=context().state;if(!s?.staff?.enabled||!s.staff.people?.length){if(isCurrent())setupGuide?.open();return;}await openManager({isCurrent});if(isCurrent())staffEntry?.openForSettings({label,onSignedIn:proceed});},leaveSettings:leaveSettingsFor});
const dailyWorkspaces=createLazyWorkspace({name:'Counter workspace',module:'./daily-workspaces-ui.mjs',dialogId:'daily-workspaces-dialog',getContext,announce,styles:['./daily-workspaces.css'],initialize:module=>module.initDailyWorkspaces({api,getContext})});
const workspaceSetup=node('button','Counter workspace','secondary-button');workspaceSetup.id='manager-counter-workspace';workspaceSetup.type='button';workspaceSetup.dataset.counterIcon='store';workspaceSetup.addEventListener('click',()=>{const manager=document.getElementById('manager-dialog'),wasOpen=!!manager?.open,navigation=()=>JSON.stringify([manager?.dataset.settingsView,manager?.dataset.settingsGroup,manager?.dataset.settingsTask,document.getElementById('settings-search')?.value]),original=navigation();dailyWorkspaces.open({},{beforeOpen:()=>{if(wasOpen&&(!manager.open||navigation()!==original))throw Error('The settings task changed before the workspace opened.');manager?.close();}});});$('manager-lock')?.before(workspaceSetup);
const settingsHub=initSettingsNavigation({getContext,requestSignIn:({label,proceed})=>{const s=context().state;if(!s?.staff?.enabled||!s.staff.people?.length){setupGuide?.open();return;}staffEntry?.openForSettings({label,onSignedIn:proceed});}});
reflectStaffAccess();
initCounterHints();
async function guidedSettings(id){const manager=$('manager-dialog');if(manager.open)manager.close();await openManager();settingsHub?.select(id);}
async function openEquipmentCardSetup(id,{isCurrent,back}){
 const manager=$('manager-dialog');
 manager.dataset.returnToEquipment='true';
 manager.returnValue='';
 await openManager({isCurrent});
 if(!isCurrent()||!manager.open){
  delete manager.dataset.returnToEquipment;
  return false;
 }
 settingsHub.select(id,{afterUnlock:true});
 manager.addEventListener('close',()=>{
  delete manager.dataset.returnToEquipment;
  if(!manager.open&&manager.returnValue==='equipment')back();
 },{once:true});
 return true;
}
const managerReturn=['#manager-close','#manager-lock'];for(const selector of managerReturn){document.querySelector(selector)?.addEventListener('click',event=>{const manager=$('manager-dialog');if(manager.dataset.setupGuideTask==='true'&&setupGuide?.dialog.open){event.preventDefault();event.stopImmediatePropagation();if(setupGuide.isTaskBusy()){announce('Finishing this setup step. Please wait a moment.');return;}closeManager();}},true);}
$('manager-dialog')?.addEventListener('cancel',event=>{if($('manager-dialog').dataset.setupGuideTask==='true'&&setupGuide?.dialog.open){event.preventDefault();event.stopImmediatePropagation();if(setupGuide.isTaskBusy()){announce('Finishing this setup step. Please wait a moment.');return;}closeManager();}},true);
setupGuide=initSetupGuide({api,getContext,refreshContext:()=>refreshConnectedState({invalidateQuotes:false}),onExit:()=>{if($('manager-dialog')?.open)$('manager-dialog').close();},actions:{
 staff:{open:()=>staffTools.openManager({setupGuide:true}),dialogId:'staff-dialog',closeSelector:'#staff-close'},
 staffSignIn:{open:()=>staffEntry.openForSetup(),dialogId:'staff-entry-dialog',closeSelector:'#staff-entry-back'},
 register:{open:()=>openRegister({settings:true}),dialogId:'register-dialog',closeSelector:':scope > .dialog-heading .close-button'},
 shipping:{open:()=>guidedSettings('automatic-shipping'),dialogId:'manager-dialog',closeSelector:'#manager-close,#manager-lock'},
 prices:{open:()=>guidedSettings('store-details'),dialogId:'manager-dialog',closeSelector:'#manager-close,#manager-lock'},
 printer:{open:()=>guidedSettings('shipping-printer'),dialogId:'manager-dialog',closeSelector:'#manager-close,#manager-lock',isBusy:isPrinterSetupBusy},
 items:{open:()=>openInventory(),dialogId:'retail-inventory-dialog',closeSelector:'#ri-close'},
 mailboxes:{open:()=>mailServices.open({tab:'setup'}),dialogId:'ms-dialog',closeSelector:'#ms-close'},
 connect:{open:()=>networkTools.open('second'),dialogId:'store-network-dialog',closeSelector:':scope > header button,:scope > .dialog-heading button'},
 devices:{open:()=>deviceTools.open(),dialogId:'device-check-dialog',closeSelector:':scope > header button,:scope > .dialog-heading button'},
 practice:{open:()=>{$('open-practice')?.click();}},
 chooseShipping:value=>{const access=getContext();if(value==='automatic'&&!access.state?.easypost?.configured)return;const desired=value==='websites'?'manual':'automatic',mode=$('mode-select');if(mode&&mode.value!==desired){mode.value=desired;mode.dispatchEvent(new Event('change',{bubbles:true}));}}
}});
function reflectSetupGuide(){const s=context().state;setupGuideNav.disabled=!!s&&document.body.dataset.hubOffline==='true';}reflectSetupGuide();document.addEventListener('shipsimple:state',reflectSetupGuide);
if(new URLSearchParams(location.search).get('setup')==='1')setupGuide.open({review:true});else setupGuide.boot();
if(context().state)staffTools.refresh().catch(()=>{});
const counterShell=initCounterShell({api,getContext,getActiveCartId:getActiveRegisterCartId,openRegister});
setRegisterCartPreference(()=>counterShell.requestedCartId);
initMoneyFields();
staffEntry=initStaffEntry({api,getContext,refreshContext:refreshConnectedState,onSetup:requestStaffSetup,onFirstSetup:()=>setupGuide.open(),onStoreSetup:openManager,beforeEmployeeChange:()=>flushPrivateDraftsBeforeEmployeeChange({announce}),announce});
initUsbScale({getContext,announce});
initStoreIdentity({api,getContext,refreshContext:refreshConnectedState,openManager});
initPostagePrices({api,getContext});
const packageBoard=initPackageBoardUI({api,getContext,openIntake:openPackageRecord,openMail:options=>mailServices.open(options),openShipment:openSavedShipment,openCarrierPaperwork:()=>carrierPaperwork.open()});
for(const [id,label,view,kind] of [['station-packages','Packages here','store','parcels'],['station-pickups','Carrier pickup','pickups','truck']]){const button=node('button',label,'station-nav-button');button.id=id;button.type='button';button.dataset.counterIcon=kind;button.addEventListener('click',()=>packageBoard.open({view}).catch(error=>announce(error.message)));document.querySelector('.cs-primary-nav')?.append(button);}
const postageButton=node('button','Postage prices','station-nav-button');postageButton.id='station-postage-prices';postageButton.type='button';postageButton.dataset.counterIcon='stamp';postageButton.addEventListener('click',()=>openPostagePrices().catch(error=>announce(error.message)));document.querySelector('.cs-primary-nav')?.append(postageButton);
for(const [entry,label,picture]of [['receive','Receive package','parcel'],['collect','Collect package','barcode'],['renew','Renew mailbox','mailbox']]){const button=node('button',label,'station-nav-button');button.id='station-mail-'+entry;button.type='button';button.dataset.counterIcon=picture;button.addEventListener('click',()=>{const source=document.getElementById(entry==='renew'?'station-mailboxes':'station-mail-services');if(source&&!source.disabled)mailServices.navigate({entry});});document.querySelector('.cs-primary-nav')?.append(button);}
counterShell.registerNavigation();

reflectStaffAccess();
const consistencySheet=node('link');consistencySheet.rel='stylesheet';consistencySheet.href=new URL('./ui-consistency.css',import.meta.url).href;document.head.append(consistencySheet);
document.querySelector('#help-dialog')?.addEventListener('click',event=>{const button=event.target.closest('[data-guide-open]');if(!button)return;const targets={ship:'station-new-shipment',returns:'station-returns',register:'station-register',mailboxes:'station-mailboxes'},target=document.getElementById(targets[button.dataset.guideOpen]);if(target&&!target.disabled){document.getElementById('help-dialog').close();if(button.dataset.guideOpen==='ship'){document.getElementById('package')?.scrollIntoView({block:'start'});document.getElementById('counter-sender-name')?.focus({preventScroll:true});}else target.click();}});

initCounterWorkspaces();
initFindAnything({api,getContext,openReceipt:id=>openRegister({saleId:id}),openShipment:openSavedShipment,openOperation:openPackageRecord,openMail:options=>mailServices.open(options),openCustomer:options=>customers.open(options)});
const claimsManager=initClaimsUI({api,getContext,announce});
const boxFitter=initBoxFitterUI({getContext,announce});
const quoteSheet=initQuoteSheetUI({getContext,announce});
const customsInvoice=initCustomsInvoiceUI({getContext,announce});
const storeAnalytics=initStoreAnalyticsUI({api,getContext,onUnlock:()=>openManager(),announce});
const pickupAlerts=initPickupAlertsUI({api,getContext,announce});
const freightCrating=initFreightCratingUI({getContext,announce});
const zReport=initZReportUI({api,getContext,announce});
document.addEventListener('shipsimple:analytics-open',()=>void storeAnalytics.open());
document.addEventListener('shipsimple:zreport-open',()=>void zReport.open());
async function repeatSavedShipment(shipmentId){
 try{
  const data=await api(`/api/shipments/${encodeURIComponent(shipmentId)}`,undefined,'GET');
  const draft=buildRepeatShipmentDraft(data?.shipment||data);
  if(!draft)throw new Error('Could not load saved shipment details.');
  applyShipmentDraftInput(draft,{recovered:false});
  document.getElementById('package')?.scrollIntoView({block:'start'});
  document.getElementById('weightLb')?.focus({preventScroll:true});
  announce('Loaded details from previous shipment — confirm box weight and get fresh prices.');
 }catch(err){
  announce(err?.message||'Could not clone that shipment.');
 }
}
const shipmentHub=initShipmentHubUI({api,getContext,openNewShipment:()=>{document.getElementById('station-new-shipment')?.click();document.getElementById('counter-sender-name')?.focus({preventScroll:true});},openIntake:openPackageRecord,openMail:options=>mailServices.open(options),openShipment:openSavedShipment,repeatShipment:repeatSavedShipment,openRegister,openCarrierPickup:options=>packageBoard.open({view:'pickups',...(options||{})}),openDropoffs:()=>document.getElementById('station-dropoffs')?.click(),openClaims:options=>claimsManager.open(options),announce});
initCounterGuidance({getContext,openSavedShipments:openHistory,openDevices:()=>deviceTools.open()});
initShiftKpiBar({getContext,openRegister,openCustomerAccounts:options=>customers.open(options),openShipments:()=>shipmentHub.open({stageGroup:'action_needed'})});

const kioskQueue=initKioskQueueUI({api,getContext,onLoadEntry:()=>{document.getElementById('package')?.scrollIntoView({block:'start'});},announce});
const printerRouting=initPrinterRoutingUI({api,getContext,openManager,announce});
const carrierAudit=initCarrierAuditUI({api,getContext,openManager,announce});
const cmraRenewal=initCmraRenewalUI({api,getContext,openManager,announce});
const shreddingScale=initShreddingScaleUI({api,getActiveCartId:getActiveRegisterCartId,openRegister,announce});
document.addEventListener('shipsimple:open-shredding-scale',event=>shreddingScale?.open(event.detail||{}));
const closingChecklist=initClosingChecklistUI({
 api,
 getContext,
 openCarrierCloseout:()=>carrierPaperwork.open(),
 openRegisterDrafts:()=>openRegister({drafts:true}),
 openRegisterTill:()=>openRegister({till:true}),
 openZReport:()=>zReport.open(),
 openBackups:()=>openBackups(),
 announce,
});
initCustomerDisplayRates({getContext,announce});
const easyPostServices=initEasyPostServicesUI({api,getContext,openManager,announce});
const scanRouter=initScanRouter({
 api,
 openShipmentHub:options=>shipmentHub.open(options),
 openRegister:options=>openRegister(options),
 openMailboxes:options=>mailServices.open(options),
 openDropoffs:()=>{const btn=document.getElementById('station-returns')||document.getElementById('station-dropoffs');btn?.click();},
 applyBoxPreset:preset=>applySavedBoxPreset?.(preset),
 announce,
});
const easyMode=initEasyModeUI({
 openShip:()=>{document.getElementById('station-new-shipment')?.click();},
 openDropoffs:()=>{const btn=document.getElementById('station-returns')||document.getElementById('station-dropoffs');btn?.click();},
 openRegister:()=>openRegister(),
 openMailboxes:()=>mailServices.open(),
 openShredding:()=>shreddingScale?.open(),
 openClosing:()=>closingChecklist?.open(),
 openReset:()=>document.getElementById('new-package')?.click(),
 announce,
});
const counterShell300=initCounterShell300({
 getContext,
 openRegister:()=>openRegister(),
 openShipmentHub:()=>shipmentHub.open(),
 openDropoffs:()=>{const btn=document.getElementById('station-returns')||document.getElementById('station-dropoffs');btn?.click();},
 openMailboxes:()=>mailServices.open(),
 openAnalytics:()=>void storeAnalytics.open(),
 openScanBar:()=>scanRouter?.openBar(),
 openKioskQueue:()=>kioskQueue?.open(),
 openInventory:()=>openInventory(),
 openPrinterRouting:()=>printerRouting?.open(),
 openCarrierAudit:()=>carrierAudit?.open(),
 openCmraRenewal:()=>cmraRenewal?.open(),
 openShreddingScale:()=>shreddingScale?.open(),
 openClosingChecklist:()=>closingChecklist?.open(),
 openHelpGuide:()=>easyMode?.openHowDoI(),
 announce,
});

const storeTrial=initStoreTrial({getContext,actions:{devices:()=>deviceTools.open({returnTo:'store-trial'}),practice:()=>document.getElementById('open-practice')?.click(),register:async()=>{await openManager();settingsHub?.select('items');},shipping:async()=>{await openManager();document.getElementById('shipping-setup')?.scrollIntoView({block:'start'});},returns:()=>returnsDesk.open(),network:()=>networkTools.open(),backups:openBackups,till:()=>openRegister({till:true})}});
initCommandPalette({
 getContext,
 openShipmentHub:options=>shipmentHub.open(options),
 openClaims:options=>claimsManager.open(options),
 openBoxFitter:()=>boxFitter.open(),
 openQuoteSheet:()=>quoteSheet.open(),
 openCustomsInvoice:()=>customsInvoice.open(),
 openAnalytics:()=>storeAnalytics.open(),
 openPickupAlerts:()=>pickupAlerts.open(),
 openFreightCrating:()=>freightCrating.open(),
 openZReport:()=>zReport.open(),
 openRegister,
 openBackups,
 openKioskQueue:()=>kioskQueue?.open(),
 openKioskTablet:()=>kioskQueue?.openTablet(),
 toggleKioskLan:()=>kioskQueue?.toggleLan(),
 printKioskQrSign:()=>kioskQueue?.printQrSign(),
 isKioskLanEnabled:()=>kioskQueue?.isLanEnabled?.()===true,
 openShreddingScale:()=>shreddingScale?.open(),
 openClosingChecklist:()=>closingChecklist?.open(),
 openPrinterRouting:()=>printerRouting?.open(),
 openDevices:()=>deviceTools?.open(),
 openScanBar:()=>scanRouter?.openBar(),
 openInventory:()=>openInventory(),
 openStocktake:()=>stocktake?.open(),
 openPurchasing:()=>purchasing?.open(),
 openCmraRenewal:()=>cmraRenewal?.open(),
 openMailboxForms:()=>mailboxForms?.open(),
 openMailboxIdReport:()=>mailboxIds?.open(),
 openCarrierAudit:()=>carrierAudit?.open(),
 openCarrierBilling:()=>openCarrierBilling(),
 openCarrierPaperwork:()=>carrierPaperwork?.open(),
 openEasyPostServices:()=>easyPostServices?.open(),
 openPostagePrices:()=>openPostagePrices(),
 openStaffClock:()=>staffTools?.open(),
 openStaffSetup:()=>requestStaffSetup(),
 openBookkeeper:()=>bookkeeper?.open(),
 openStoreDayCloseout:()=>storeDayCloseout?.open(),
 openShippingOverview:()=>shippingOverview?.open(),
 openStoreNetwork:()=>networkTools?.open(),
 openContinuity:()=>openContinuity(),
 openOwnerHealth:()=>ownerHealth?.open(),
 openReadiness:()=>readiness?.open(),
 openSetupGuide:()=>setupGuide?.open({review:true}),
 openHowDoI:()=>easyMode?.openHowDoI(),
 openLabelDesigner:()=>labelDesigner?.open(),
 openImportedLabels:()=>importedLabels?.open(),
 openCustomerMessages:()=>customerMessages?.open(),
 openCustomerImport:()=>customerImport?.open(),
 openHistoryCare:()=>openHistoryCare(),
 openOwnerSettings:()=>openManager(),
 openCounterWorkspace:()=>dailyWorkspaces?.open(),
 openStoreTrial:()=>storeTrial?.open(),
 toggleFullFrame:()=>counterShell300?.toggleFullFrame(),
 isFullFrame:()=>counterShell300?.isFullFrame?.()===true,
 toggleEasyMode:()=>easyMode?.toggleEasyMode(),
 isEasyMode:()=>easyMode?.isEasyMode?.()===true,
 announce,
});
initDialogHistory({
 openers:{
  'register-dialog':()=>openRegister(),
  'shipment-hub-dialog':()=>shipmentHub.open(),
  'returns-dialog':()=>returnsDesk.open(),
  'operations-dialog':()=>document.getElementById('station-dropoffs')?.click(),
  'package-board-dialog':()=>packageBoard.open(),
  'ms-dialog':()=>mailServices.open(),
  'me-dialog':()=>mailExtras?.open(),
  'mail-services-extras-dialog':()=>mailExtras?.open(),
  'ca-dialog':()=>customers.open(),
  'notifications-dialog':()=>customerMessages.open(),
  'cu-dialog':()=>utilities.open(),
  'retail-inventory-dialog':()=>openInventory(),
  'stocktake-dialog':()=>stocktake.open(),
  'ip-dialog':()=>purchasing.open(),
  'ld-dialog':()=>labelDesigner.open(),
  'il-dialog':()=>importedLabels.open(),
  'imported-labels-dialog':()=>importedLabels.open(),
  'pb-dialog':()=>postageBalance.open(),
  'postage-balance-dialog':()=>postageBalance.open(),
  'postage-prices-dialog':()=>openPostagePrices(),
  'history-dialog':()=>openHistory(),
  'manager-dialog':()=>openManager(),
  'reports-hub-dialog':()=>reportHub.open(),
  'reports-dialog':()=>openReports(),
  'store-analytics-dialog':()=>storeAnalytics.open(),
  'shipping-overview-dialog':()=>shippingOverview.open(),
  'store-day-closeout-dialog':()=>storeDayCloseout.open(),
  'accounting-export-dialog':()=>bookkeeper.open(),
  'closing-checklist-dialog':()=>closingChecklist.open(),
  'shredding-scale-dialog':()=>shreddingScale.open(),
  'z-report-dialog':()=>zReport.open(),
  'kiosk-queue-dialog':()=>kioskQueue.open(),
  'claims-dialog':()=>claimsManager.open(),
  'printer-routing-dialog':()=>printerRouting.open(),
  'device-check-dialog':()=>deviceTools.open(),
  'carrier-audit-dialog':()=>carrierAudit.open(),
  'carrier-billing-dialog':()=>openCarrierBilling(),
  'carrier-closeout-dialog':()=>carrierPaperwork.open(),
  'cmra-renewal-dialog':()=>cmraRenewal.open(),
  'mf-dialog':()=>mailboxForms.open(),
  'mi-dialog':()=>mailboxIds.open(),
  'ci-dialog':()=>customerImport.open(),
  'customer-import-dialog':()=>customerImport.open(),
  'easypost-services-dialog':()=>easyPostServices.open(),
  'pickup-alerts-dialog':()=>pickupAlerts.open(),
  'box-fitter-dialog':()=>boxFitter.open(),
  'quote-sheet-dialog':()=>quoteSheet.open(),
  'customs-invoice-dialog':()=>customsInvoice.open(),
  'freight-crating-dialog':()=>freightCrating.open(),
  'backup-dialog':()=>openBackups(),
  'staff-dialog':()=>staffTools.open(),
  'store-network-dialog':()=>networkTools.open(),
  'continuity-dialog':()=>openContinuity(),
  'owner-health-dialog':()=>ownerHealth.open(),
  'readiness-dialog':()=>readiness.open(),
  'setup-guide-dialog':()=>setupGuide?.open({review:true}),
  'history-care-dialog':()=>openHistoryCare(),
  'daily-workspaces-dialog':()=>dailyWorkspaces.open(),
  'store-trial-dialog':()=>storeTrial.open(),
  'ss3-how-do-i-dialog':()=>easyMode?.openHowDoI(),
  'help-dialog':()=>document.getElementById('help-button')?.click(),
  'browser-helper-dialog':()=>document.getElementById('browser-helper-button')?.click(),
 },
 announce,
});
