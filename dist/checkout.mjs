import {privateViewIdentity,privateViewAllowed} from './private-view-scope.mjs';
import {createCancellationPanel,cancellationTitle} from './cancellation-checks-ui.mjs';
import {createTrackingPanel,openTrackingIssues} from './shipping-assistance-ui.mjs';
import {printerChoice} from './printer-choice-core.mjs';
import {closeLabelPreview,labelPreviewButton} from './shipping-label-preview.mjs';
import {api,getContext,openManager,refreshConnectedState} from './connected.mjs';
import {formatMoney,parseMoneyToCents} from './quote-core.mjs';
import {packageCount,packageLabel,packageDetailsLines} from './packages-ui.mjs';
import {copyText,announce} from './app.mjs';
import {getPackingSelection} from './packing-state.mjs';
import {WEBSITE_CARRIERS} from './website-carriers.mjs';
import {displayServiceName} from './service-label.mjs';
import {openRegister,closeRegister,getActiveRegisterCartId} from './register-ui.mjs';
import {createFastCashCheckout} from './fast-checkout-ui.mjs';
import {getContentsScreeningInput} from './customs-entry.mjs';
import {downloadLocalFile} from './local-file-download.mjs';
import {icon} from './counter-icons.mjs';

const $=id=>document.getElementById(id);
const NAMES={dhl:'DHL Express',fedex:'FedEx',ups:'UPS',usps:'USPS'};
const STATUS={manual_recorded:'Saved carrier website record',website_in_progress:'Paid website shipment in progress',website_cancelled:'Closed by manager · carrier refund needs review',prepared:'Details checked · not purchased',purchasing:'Purchase in progress · do not buy again',purchased:'Postage purchased',external_completed:'Completed on carrier website · staff recorded',purchase_unknown:'Carrier account check required',purchase_rejected:'Label was not purchased',purchase_not_created:'Manager confirmed no shipment was created',handled_on_carrier:'Completed or resolved on carrier website',void_requested:'Void request needs carrier confirmation',voided:'Carrier confirmed void'};
let dialog,historyDialog,job=null,quote=null,quoteGeneration=0,busy=false,stale=false,rows=[],printers=[],latestTest=null,testRequestId=null,setupBusy=false,buttonStates=new Map(),inlineManager=false,jobLoadSequence=0,paidSaleId=null,historySequence=0,historyOffset=0;
const uncertainQuotes=new Set();
const reprintIntents=new Map(),voidIntents=new Map(),labelToolUncertain=new Set(),unconfirmedRefunds=new Set();
const documentDownloads=new Set();
function cancelDocumentDownloads(){for(const controller of documentDownloads)controller.abort();documentDownloads.clear();}
let fastCash=null,fastCashActive=false,lastExplicitSelection='',pendingTaskResume=null;
function template(markup){const t=document.createElement('template');t.innerHTML=markup;return t.content;}
function node(tag,value,css){const n=document.createElement(tag);if(value!==undefined)n.textContent=value;if(css)n.className=css;return n;}
function errorMessage(error){return error?.message||'The request was interrupted. Check the saved shipment status before continuing.';}
function setError(message){$('checkout-error').textContent=message;$('checkout-error').hidden=!message;if(message&&dialog?.open)$('checkout-error').scrollIntoView({block:'center'});}
function context(){return getContext();}
function checkoutAccess(){const c=context().state;if(!c)return false;const s=c.staff,m=c.manager;if(s?.current&&Number.isFinite(s.current.expiresAt)&&s.current.expiresAt<=Date.now())return false;if(s?.enabled!==true)return true;if(s.signInRequired)return false;return !!s.current&&s.current.expiresAt>Date.now()||m?.unlocked===true&&s.ownerUnlocked!==false&&(!Number.isFinite(m.expiresAt)||m.expiresAt>Date.now());}
const checkoutIdentity=()=>privateViewIdentity({...context().state,manager:{}});
const atCurrentRegister=value=>!value.stationId||value.stationId===context().state?.station?.id;
const canUseFastCash=()=>dialog.open&&checkoutAccess()&&fastCashActive&&!stale&&$('ordinary-parcel').checked&&context().generation===quoteGeneration&&context().selected?.id===quote?.id;

function isInternational(){return context().shipment?.country!=='US';}
function allButtons(container,disabled){container.querySelectorAll('button').forEach(button=>{button.disabled=disabled;});}
function setBusy(value){busy=value;if(value){jobLoadSequence++;buttonStates=new Map([...dialog.querySelectorAll('button')].map(button=>[button,button.disabled]));allButtons(dialog,true);}else{for(const[button,disabled]of buttonStates)if(button.isConnected)button.disabled=disabled;buttonStates.clear();$('prepare-shipment').disabled=stale;$('buy-label').disabled=stale||!paidSaleId;if(pendingTaskResume){const id=pendingTaskResume;pendingTaskResume=null;queueMicrotask(()=>resumeTask(id));}}}
function resumeTask(id){if(!checkoutAccess()||!['checkout-dialog','history-dialog'].includes(id))return;if(busy){pendingTaskResume=id;return;}if(document.querySelector('dialog[open]'))return;if(id==='checkout-dialog')resumeCheckout();else if(historyDialog&&!historyDialog.open){historyDialog.showModal();loadHistory();}}
function countries(select,initial=''){
  select.append(new Option('Choose country',''));
  for(const option of $('country').options){const clone=option.cloneNode(true);clone.selected=false;select.append(clone);}
  select.value=initial;
}

function initialize(){
  document.body.classList.add('checkout-enabled');const fastCss=node('link');fastCss.rel='stylesheet';fastCss.href='./fast-checkout.css';document.head.append(fastCss);
  const review=node('button','Review & take payment →','primary-button shipping-review');review.id='review-label';review.type='button';
  $('auto-copy-note').after(review,node('p','Check the name and address first. Then take payment in the register before buying the label.','checkout-small'));
  review.addEventListener('click',openCheckout);
  const strip=node('section',undefined,'shipment-history-strip');
  const status=node('span','Original purchased labels are saved with the store records.');status.id='shipping-status';
  const history=node('button','Shipment history →','text-button');history.id='shipment-history';history.type='button';history.addEventListener('click',openHistory);strip.append(status,history);document.querySelector('.next-package-row').before(strip);
  const quiet=document.querySelector('.quiet-card p');quiet.textContent='Review the details, confirm payment in the register, then buy and print. Reprints use the saved label.';
  document.querySelector('footer').lastElementChild.textContent='Purchased shipments and labels are saved with Windows user encryption. Carrier requests use official endpoints.';
  $('auto-price-content').querySelector('.pos-note').textContent='First choose Check shipment before payment. After the details are checked, enter this amount in the register and take payment.';
  createCheckoutDialog();createHistoryDialog();createPrinterSetup();
  document.addEventListener('shipsimple:resume-task',event=>{
    resumeTask(event.detail?.dialogId);
  });
  document.addEventListener('shipsimple:selection',updateControls);
  document.addEventListener('shipsimple:rate-picked',event=>{const c=context(),detail=event.detail||{},key=detail.quoteId+'|'+detail.generation;if(key===lastExplicitSelection||detail.quoteId!==c.selected?.id||detail.generation!==c.generation||dialog?.open||busy||c.selected?.environment!=='production'||c.selected?.purchaseSupported===false||!c.state?.shipping?.verified||!c.state.shipping.enabledCarriers?.includes(c.selected.carrier)||c.state.shipping.hold)return;lastExplicitSelection=key;queueMicrotask(()=>{const latest=context();if(latest.selected?.id===detail.quoteId&&latest.generation===detail.generation&&!dialog.open&&!busy)openCheckout();});});
  document.addEventListener('shipsimple:state',updateControls);
  document.addEventListener('shipsimple:manager',()=>{renderPrinterSetup();if(dialog?.open&&job&&job.status!=='prepared'&&!busy)renderJob(job);});
  document.addEventListener('shipsimple:invalidate',()=>{
    updateControls();
    if(dialog?.open&&(!job||job.status==='prepared')){stale=true;$('prepare-shipment').disabled=true;$('buy-label').disabled=true;setError('The package, quote or store settings changed. Close this window and find fresh rates before taking payment.');}
  });
  updateControls();renderPrinterSetup();
  setInterval(()=>{if(dialog?.open&&!checkoutAccess())document.dispatchEvent(new CustomEvent('shipsimple:staff-needed'));},500);
}

function updateControls(){
  if(!checkoutAccess())cancelDocumentDownloads();
  const c=context(),q=c.selected,s=c.state?.shipping;
  if(!$('review-label'))return;
  $('review-label').disabled=!q||q.environment!=='production'||q.purchaseSupported===false;$('review-label').hidden=q?.purchaseSupported===false;
  $('review-label').textContent=!q?'Choose a shipping price first':s?.verified&&s.enabledCarriers?.includes(q.carrier)?'Review & take payment →':'Manager: set up label printing →';
  $('shipping-status').textContent=s?.hold?'Label purchases are on hold. A manager must check the carrier account in Shipment history.':s?.verified?`4 × 6 labels · ${s.dpi} DPI · ${s.printerName}`:'Label printing needs one-time manager setup and a physical printer test.';
  $('shipping-status').classList.toggle('purchase-hold',!!s?.hold);
}

async function resumeCheckout(){
  if(busy||!checkoutAccess()||dialog.open)return;dialog.showModal();
  if(!job){$('recipient-name').focus();return;}
  const expectedId=job.id;setBusy(true);const sequence=jobLoadSequence,identity=checkoutIdentity();
  const current=()=>sequence===jobLoadSequence&&checkoutAccess()&&dialog.open&&checkoutIdentity()===identity;
  const result=$('shipment-result'),loading=node('p','Opening the saved shipment…','notice');
  loading.setAttribute('role','status');
  result.replaceChildren(loading);result.hidden=false;
  for(const id of ['label-details-form','checkout-payment','fast-checkout'])$(id).hidden=true;
  try{
    const fresh=await api('/api/shipments/'+encodeURIComponent(expectedId),undefined,'GET');
    if(!current())return;
    job=fresh;
    if(atCurrentRegister(fresh)&&fresh.status==='prepared'&&canUseFastCash()&&fastCash.snapshot()?.cart){
      result.hidden=true;
      try{
        if(await fastCash.resume(fresh)&&current()){$('label-details-form').hidden=false;return;}
      }catch{/* Recover through the saved sale when quick cash cannot resume. */}
      if(!current())return;
      $('fast-checkout').hidden=true;result.hidden=false;
    }
    if(fresh.status==='prepared')fresh.registerPayment=await readSavedPayment(fresh,current);
    if(current()){setError('');renderJob(fresh);}
  }catch(error){if(current()){fastCash?.reset();stale=true;setError(errorMessage(error));result.replaceChildren(action('Check saved shipment again',()=>loadJob(expectedId),'primary-button full-width'));}}
  finally{setBusy(false);}
}

async function readShipmentPayment(value){
  try{
    const payment=await api('/api/register/shipping/'+encodeURIComponent(value.id)+'/payment',undefined,'GET');
    if(payment?.paid===false||payment?.paid===true&&payment.saleId)return payment;
  }catch{/* A missing payment response is never evidence that a sale is unpaid. */}
  return {paid:false,lookupFailed:true};
}

async function readSavedPayment(value,current){
  const payment=await readShipmentPayment(value);
  if(!current()||payment.paid!==false||payment.saleId||value.status!=='prepared'||!atCurrentRegister(value))return payment;
  try{
    const {carts}=await api('/api/register/carts',undefined,'GET');
    const matches=carts.filter(cart=>cart.lines.some(line=>line.shipping?.shipmentId===value.id&&line.shipping.quoteId===value.quoteId&&!line.shipping.manual));
    if(matches.length===1)return {...payment,cartId:matches[0].id,handoffPending:matches[0].handoffPending===true};
    if(!matches.length)return payment;
  }catch{/* The saved payment check is still known, but the cart could not be resolved. */}
  return {...payment,cartLookupFailed:true};
}

function addBoxesSummary(container,shipment){
  const boxes=shipment?.packages?.length?shipment.packages:[shipment];
  if(!boxes[0])return;
  const list=node('ul',undefined,'box-summary-list');
  for(const[boxIndex,box]of boxes.entries()){
    const pounds=box.weight?.pounds??box.weightLb??0,ounces=box.weightOz??0,d=box.dimensions||box;
    list.append(node('li',`Box ${boxIndex+1}: ${pounds} lb${ounces?` ${ounces} oz`:''} · ${d.length||'—'} × ${d.width||'—'} × ${d.height||'—'} in${box.trackingNumber?` · tracking ${box.trackingNumber}`:''}`));
  }
  container.append(list);
}
function jobBoxCount(value){return value.packageCount||value.packages?.length||1;}

function savedBoxWeight(box){
  const pounds=box.weight?.pounds??(Number(box.weightLb||0)+Number(box.weightOz||0)/16);
  if(!Number.isFinite(pounds)||pounds<=0)return 'Not recorded';
  const totalOunces=Math.round(pounds*16000)/1000;
  const wholePounds=Math.floor(totalOunces/16),ounces=Number((totalOunces-wholePounds*16).toFixed(3));
  return wholePounds?wholePounds+' lb'+(ounces?' '+ounces+' oz':''):ounces+' oz';
}

function savedBoxFact(label,value,className){
  const fact=node('div',undefined,className);
  fact.append(node('dt',label),node('dd',value));
  return fact;
}

function savedLabelPreview(value){
  return labelPreviewButton({
    count:jobBoxCount(value),identity:checkoutIdentity,
    current:()=>dialog.open&&checkoutAccess()&&job?.id===value.id,
    load:(box,signal)=>api(`/api/shipments/${value.id}/label-preview/${box}`,undefined,'GET',{signal}),
  });
}

function renderSavedSummary(value){
  const summary=$('checkout-summary'),overview=node('div',undefined,'checkout-saved-overview'),service=node('div',undefined,'checkout-saved-service'),total=node('div',undefined,'checkout-saved-total');
  const boxes=value.packages||[],untracked=value.kind==='untracked_postage';
  const carrier=NAMES[value.carrier]||'Carrier',name=displayServiceName(value.serviceName);
  const serviceName=name.toLowerCase().startsWith(carrier.toLowerCase())?name:[carrier,name].filter(Boolean).join(' · ');
  service.append(node('span','Carrier service','checkout-saved-label'),node('strong',serviceName),node('span',untracked?'1 mailpiece':packageLabel(jobBoxCount(value)),'checkout-saved-count'));
  total.append(node('span','Shipping & packing','checkout-saved-label'),node('strong',formatMoney(value.customerTotalCents)),node('span','Before register tax'));
  overview.append(service,total);
  summary.replaceChildren(overview);
  summary.append(savedLabelPreview(value));

  if(boxes.length){
    const list=node('ul',undefined,'checkout-saved-boxes');list.setAttribute('aria-label',untracked?'Mailpiece details':'Boxes in this shipment');
    for(const [index,box]of boxes.entries()){
      const card=node('li',undefined,'checkout-saved-box'),heading=node('div',undefined,'checkout-saved-box-heading'),facts=node('dl',undefined,'checkout-saved-box-facts'),size=box.dimensions||box;
      heading.append(icon(untracked?'envelope':'parcel',22),node('strong',untracked?'Mailpiece':`Box ${box.sequenceNumber||index+1}`));
      facts.append(savedBoxFact('Weight',savedBoxWeight(box)),savedBoxFact('Outside size',size.length&&size.width&&size.height?`${size.length} × ${size.width} × ${size.height} in`:'Not recorded'));
      if(!untracked&&box.trackingNumber)facts.append(savedBoxFact('Tracking',box.trackingNumber,'checkout-saved-box-tracking'));
      card.append(heading,facts);list.append(card);
    }
    summary.append(list);
  }
  if(untracked){
    summary.append(node('p',`No tracking included · Postage reference ${value.carrierReference||value.id}`,'checkout-saved-reference'));
  }else{
    const mapped=new Set(boxes.map(box=>box.trackingNumber));
    const tracking=[...new Set([value.trackingNumber,...(value.trackingNumbers||[])])].filter(number=>number&&!mapped.has(number));
    if(tracking.length){
      const list=node('dl',undefined,'checkout-saved-unmapped-tracking');
      list.append(savedBoxFact(tracking.length===1?'Tracking':'Tracking numbers',tracking.join(' · ')));
      summary.append(list);
    }
  }
}

function createCheckoutDialog(){
  dialog=document.createElement('dialog');dialog.id='checkout-dialog';dialog.className='checkout-dialog';dialog.setAttribute('aria-labelledby','checkout-title');
  dialog.append(template(`<div class="dialog-heading"><div><p class="eyebrow">SHIPPING DETAILS</p><h2 id="checkout-title">Check. Charge. Print.</h2></div><button type="button" class="close-button" id="checkout-close" aria-label="Close label review">Close</button></div><div id="checkout-error" class="notice amber" role="alert" hidden></div><div id="checkout-summary" class="checkout-summary"></div><form id="label-details-form" novalidate><p class="checkout-step">1 <strong>Check who receives the package</strong><span>The name, address and phone number must match the recipient.</span></p><div class="checkout-grid"><label>Recipient name<input id="recipient-name" maxlength="70" autocomplete="off" required></label><label>Company <span class="optional-label">optional</span><input id="recipient-company" maxlength="70" autocomplete="off"></label><label>Phone number<input id="recipient-phone" type="tel" maxlength="25" autocomplete="off" required></label><label>Email <span class="optional-label">required by some international services</span><input id="recipient-email" type="email" maxlength="100" autocomplete="off"></label></div><section id="checkout-customs" hidden><p class="checkout-step">2 <strong>Complete the international shipping details</strong><span>List what is inside. Use the real values from the quote. Ask a manager if you are unsure about customs or export requirements.</span></p><div id="customs-items"></div><button type="button" id="add-customs-item" class="text-button">+ Add another item</button><p id="customs-totals" class="field-hint"></p><div class="checkout-grid"><label>Reason for export<select id="export-reason"><option value="SALE">Sale</option><option value="GIFT">Gift</option><option value="RETURN">Return</option><option value="SAMPLE">Sample</option></select></label><label>Invoice number <span class="optional-label">blank uses saved job reference</span><input id="invoice-number" maxlength="30" autocomplete="off"></label><label class="span-two">Export statement or FTR exemption — ask a manager if unsure<input id="export-statement" maxlength="100" placeholder="Enter the actual applicable statement" autocomplete="off"></label><label class="span-two">Export filing number (AES ITN) or exemption <span class="optional-label">carrier requirements vary</span><input id="aes-itn" maxlength="100" autocomplete="off"></label></div><label class="checkbox-label"><input id="declaration-confirmed" type="checkbox"> I checked the customs declaration, actual value, export requirements, and recipient-paid import duties with the shipper.</label></section><label class="checkbox-label ordinary-parcel"><input id="ordinary-parcel" type="checkbox"> I checked the contents. This is an ordinary unrestricted parcel; no dangerous goods, batteries requiring special handling, alcohol, weapons or other restricted items are included.</label><button type="submit" id="prepare-shipment" class="primary-button full-width">Check details and continue →</button><p class="checkout-small">No label is bought at this step. Fix any missing details before taking payment.</p></form><section id="checkout-payment" hidden><p class="checkout-step">2 <strong>Take payment in the register</strong><span>Enter the amount below in the register and collect payment. Then check the box below.</span></p><div class="checkout-pay-total"><span>Customer total before register tax</span><strong id="checkout-pay-total"></strong><button type="button" id="checkout-copy-price" class="secondary-button">Copy shipping amount</button></div><details class="receipt-reference"><summary>Add the Receipt / external reference <span class="optional-label">optional</span></summary><label>Receipt or external reference<input id="payment-reference" maxlength="64" autocomplete="off"></label></details><label class="checkbox-label paid-confirmation"><input id="paid-in-silver" type="checkbox"><span id="paid-label"></span></label><button type="button" id="buy-label" class="primary-button full-width" disabled>Buy carrier label & print</button><p class="checkout-small">This button charges the store’s carrier account and sends the label to the Zebra printer. The linked register receipt must be paid before this action can continue.</p></section><section id="shipment-result" hidden></section>`));
  document.body.append(dialog);
  dialog.addEventListener('close',cancelDocumentDownloads);
  dialog.addEventListener('close',closeLabelPreview);
  const sessionActions=node('div',undefined,'checkout-session-actions'),staffActions=node('div',undefined,'checkout-staff-actions');
  for(const[label,target]of [['Switch employee','staff-switch'],['Lock register','staff-lock']]){const control=node('button',label,'secondary-button');control.type='button';control.dataset.shippingSessionAction=target;control.addEventListener('click',()=>{if(!busy)$(target)?.click();});staffActions.append(control);}sessionActions.append(staffActions,$('checkout-close'));dialog.querySelector('.dialog-heading').append(sessionActions);
  const close=async()=>{if(busy){announce('The shipping action is finishing. Wait for its saved status.');return;}jobLoadSequence++;if(inlineManager){try{await api('/api/lock',{});inlineManager=false;await refreshConnectedState();}catch(error){setError('Manager access could not be locked. Keep this window open and try again.');return;}}dialog.close();$('recipient-name').value='';$('recipient-company').value='';$('recipient-phone').value='';$('recipient-email').value='';};
  $('checkout-close').addEventListener('click',close);dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  $('add-customs-item').addEventListener('click',()=>addCustomsRow());
  $('label-details-form').addEventListener('submit',prepareLabel);
  const fastContainer=node('div');fastContainer.id='fast-checkout';fastContainer.hidden=true;$('label-details-form').after(fastContainer);fastCash=createFastCashCheckout({api,container:fastContainer,practice:()=>!!context().state?.practice,current:canUseFastCash,onBusy:setBusy,onError:setError,onPaid:sale=>{paidSaleId=sale.id||sale.saleId;},onBuy:async sale=>{paidSaleId=sale.id||sale.saleId;setBusy(false);await purchaseLabel();},onOther:async data=>{if(!job||busy)return;await openRegister({...(data?.phase==='paid'?{saleId:data.receipt.id}:data?.cart?{cartId:data.cart.id}:{}),shipmentId:job.id,quoteId:job.quoteId,packingLines:getPackingSelection().packingLines,packingCatalogRevision:getPackingSelection().packingCatalogRevision,onPaid:sale=>{paidSaleId=sale.id||sale.saleId;fastCash.acceptPayment(sale);}});}});$('ordinary-parcel').addEventListener('change',()=>{if(fastCashActive&&!busy){if($('ordinary-parcel').checked)prepareLabel({preventDefault(){}});else fastCash.reset();}});
  document.addEventListener('shipsimple:contents-screening',event=>{if(!dialog?.open)return;const ordinary=$('ordinary-parcel');ordinary.checked=event.detail?.ordinaryConfirmed===true;ordinary.disabled=event.detail?.reviewRequired===true;if(!ordinary.checked)fastCash?.reset();});
  const payment=$('checkout-payment'),step=payment.querySelector('.checkout-step');
  step.replaceChildren(document.createTextNode('2 '),node('strong','Take payment in the ToughShip register'),node('span','The register saves the paid sale before this screen can buy labels. Shipping and packing below are before any register tax or other items.'));
  payment.querySelector('.receipt-reference').hidden=true;payment.querySelector('.paid-confirmation').hidden=true;$('paid-in-silver').disabled=true;$('payment-reference').disabled=true;
  const collect=node('button','Open register & take payment','primary-button full-width');collect.id='checkout-open-register';collect.type='button';
  const combine=node('button','Add to current open sale (combine shipments)','secondary-button full-width');combine.id='checkout-combine-register';combine.type='button';combine.hidden=true;
  const status=node('p','Payment has not been recorded.','notice');status.id='checkout-register-payment';status.setAttribute('role','status');$('buy-label').before(collect,combine,status);
  const onShippingPaid=sale=>{paidSaleId=sale.id||sale.saleId;$('checkout-register-payment').textContent=`Paid register receipt ${sale.receiptNumber||paidSaleId}. Return here to buy and print the labels.`;$('checkout-open-register').textContent='View paid register receipt';combine.hidden=true;$('buy-label').disabled=stale||busy;};
  collect.addEventListener('click',async()=>{if(busy||stale||!job)return;if(paidSaleId){await openRegister({saleId:paidSaleId});return;}const packing=getPackingSelection();await openRegister({quoteId:job.quoteId,shipmentId:job.id,packingLines:packing.packingLines,packingCatalogRevision:packing.catalogRevision,onPaid:onShippingPaid});});
  combine.addEventListener('click',async()=>{if(busy||stale||!job||paidSaleId)return;const activeCartId=getActiveRegisterCartId();if(!activeCartId){combine.hidden=true;return;}const packing=getPackingSelection();await openRegister({cartId:activeCartId,addShipment:{quoteId:job.quoteId,shipmentId:job.id,packingLines:packing.packingLines,packingCatalogRevision:packing.catalogRevision,keepOtherShipments:true},onPaid:onShippingPaid});});
  payment.querySelector('.checkout-small').textContent='Buy label & print charges the store’s shipping account only after the server confirms the linked register sale is paid. Check the printed label for every box.';
  $('buy-label').addEventListener('click',purchaseLabel);
  $('checkout-copy-price').addEventListener('click',async()=>{try{const q=await api('/api/quote',{id:quote.id});await copyText(q.copyAmount,'Shipping price copied. Take payment in the register before buying the label.');}catch(error){setError(errorMessage(error));stale=true;$('buy-label').disabled=true;}});
}

function createHistoryDialog(){
  historyDialog=document.createElement('dialog');historyDialog.id='history-dialog';historyDialog.className='history-dialog';historyDialog.setAttribute('aria-labelledby','history-title');
  historyDialog.append(template(`<div class="dialog-heading"><div><p class="eyebrow">SAVED STORE RECORDS</p><h2 id="history-title">Shipment history</h2></div><button class="close-button" type="button" id="history-close" aria-label="Close shipment history">Close</button></div><p class="dialog-intro">Find the shipment by name, tracking number or receipt. Open it to reprint a label, or choose Label refund for unused postage.</p><p id="history-message" role="status"></p><div id="shipment-history-list"></div><button type="button" id="refresh-history" class="secondary-button full-width">Refresh saved status</button>`));
  document.body.append(historyDialog);$('history-close').addEventListener('click',()=>{jobLoadSequence++;historyDialog.close();});historyDialog.addEventListener('cancel',()=>{jobLoadSequence++;});historyDialog.addEventListener('close',()=>{historySequence++;$('shipment-history-list').replaceChildren();});$('refresh-history').addEventListener('click',()=>loadHistory());
  const followUp=node('div',undefined,'history-search-actions');
  const trackingIssues=node('button','Tracking to review','secondary-button');trackingIssues.id='history-tracking-issues';trackingIssues.type='button';trackingIssues.addEventListener('click',()=>{historyDialog.close();if(!openTrackingIssues({openShipment:openTrackingAlert,backToShipments:openHistory}))announce('Sign in with your employee PIN before opening tracking.');});
  const postageFollowUp=node('button','View postage refund requests','secondary-button');postageFollowUp.id='history-postage-follow-up';postageFollowUp.type='button';postageFollowUp.setAttribute('aria-pressed','false');
  postageFollowUp.addEventListener('click',()=>{
    const enabled=$('history-status').value==='postage_cancellations';
    $('history-search').reset();$('history-status').value=enabled?'':'postage_cancellations';void loadHistory();
  });
  followUp.append(trackingIssues,postageFollowUp);$('history-message').before(followUp);
  const search=node('form',undefined,'history-search');search.id='history-search';search.append(template(`<label>Find a shipment<input id="history-ticket" type="search" maxlength="160" autocomplete="off" placeholder="Customer, phone, tracking or receipt number"></label><details class="history-filters"><summary>Narrow by date, carrier or status</summary><div class="history-filter-grid"><label>First date<input id="history-from" type="date"></label><label>Last date<input id="history-to" type="date"></label><label>Carrier<select id="history-carrier"><option value="">All carriers</option><option value="fedex">FedEx</option><option value="ups">UPS</option><option value="usps">USPS</option><option value="dhl">DHL Express</option></select></label><label>Shipment status<select id="history-status"><option value="">All saved shipments</option>${Object.entries(STATUS).map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}</select></label></div><p class="checkout-small">Dates use the store’s time zone. Searching does not contact a carrier.</p></details><div class="history-search-actions"><button type="submit" id="history-find" class="primary-button">Find shipments</button><button type="button" id="history-clear" class="secondary-button">Clear search</button></div>`));$('history-message').before(search);search.addEventListener('submit',event=>{event.preventDefault();loadHistory();});$('history-clear').addEventListener('click',()=>{search.reset();loadHistory();});
  const pages=node('nav',undefined,'history-page-actions');pages.setAttribute('aria-label','Shipment search pages');pages.append(template('<button type="button" id="history-previous" class="secondary-button" disabled>Previous shipments</button><span id="history-page-count" role="status"></span><button type="button" id="history-next" class="secondary-button" disabled>More shipments</button>'));$('refresh-history').before(pages);$('history-previous').addEventListener('click',()=>loadHistory({offset:Math.max(0,historyOffset-25)}));$('history-next').addEventListener('click',()=>loadHistory({offset:historyOffset+25}));
  $('history-status').add(new Option('Postage refund requests','postage_cancellations'),1);
  search.addEventListener('input',()=>{historySequence++;historyOffset=0;$('shipment-history-list').replaceChildren();$('history-page-count').textContent='';$('history-message').textContent='Search changed. Choose Find shipments.';for(const id of ['history-next','history-previous'])$(id).disabled=true;for(const id of ['history-find','refresh-history'])$(id).disabled=false;});
  for(const eventName of ['shipsimple:state','shipsimple:staff'])document.addEventListener(eventName,()=>{if(context().state?.staff?.signInRequired){historySequence++;search.reset();$('shipment-history-list').replaceChildren();if(historyDialog.open)historyDialog.close();}});
}

function showCheckoutContact(contact){
  const summary=$('checkout-summary');
  summary.querySelector('.checkout-contact')?.remove();
  if(contact)summary.prepend(node('strong',[contact.name,contact.phone].filter(Boolean).join(' · '),'checkout-contact'));
}

async function openCheckout(){
  const c=context();if(!checkoutAccess()){announce('Sign in again before opening shipping checkout.');return;}if(!c.selected||c.selected.environment!=='production'||c.selected.purchaseSupported===false)return;
  jobLoadSequence++;fastCash?.reset();
  if(!c.state.shipping?.verified||!c.state.shipping?.enabledCarriers?.includes(c.selected.carrier)){await openManager();$('shipping-setup').scrollIntoView({block:'start'});return;}
  if(uncertainQuotes.has(c.selected.id)){await openHistory();return;}
  quote=c.selected;quoteGeneration=c.generation;job=null;paidSaleId=null;stale=false;rows=[];dialog.classList.remove('payment-stage','tracking-status-view','cancellation-status-view','saved-shipment-view');
  dialog.querySelector('.dialog-heading .eyebrow').textContent='Shipping details';
  $('label-details-form').reset();$('label-details-form').hidden=false;$('checkout-payment').hidden=true;$('shipment-result').hidden=true;setError('');
  const contentsScreening=getContentsScreeningInput();$('ordinary-parcel').checked=contentsScreening?.answer==='ordinary'&&contentsScreening.confirmed===true;$('ordinary-parcel').disabled=!!contentsScreening&&contentsScreening.answer!=='ordinary';
  for(const key of ['name','company','phone','email'])$('recipient-'+key).value=$('counter-recipient-'+key)?.value.trim()||'';
  fastCashActive=(c.shipment.country==='US'||quote.provider==='easypost'&&c.shipment.customs?.version===2)&&!!$('recipient-name').value.trim()&&!!$('recipient-phone').value.trim();dialog.classList.toggle('fast-checkout-mode',fastCashActive);
  $('checkout-title').textContent=fastCashActive?(context().state?.practice?'Practice payment & labels':'Take payment & print'):'Check. Charge. Print.';$('checkout-summary').replaceChildren(node('strong',`${NAMES[quote.carrier]} · ${displayServiceName(quote.serviceName)}`),node('span',`${[c.shipment.destinationStreet||'Street address required',c.shipment.destinationStreet2].filter(Boolean).join(', ')} · ${c.shipment.destinationCity}, ${c.shipment.destinationState} ${c.shipment.destination} · ${c.shipment.country}`),node('b',`${formatMoney(quote.totalCents)} customer total before register tax`));
  if(fastCashActive)showCheckoutContact({name:$('recipient-name').value,phone:$('recipient-phone').value});
  addBoxesSummary($('checkout-summary'),c.shipment);$('checkout-summary').append(node('span',`This total covers ${quote.packageCount>1?'all ':''}${packageLabel(quote.packageCount||packageCount())} and any selected packing.`,'group-price-label'));$('buy-label').textContent=(quote.packageCount||packageCount())>1?`Buy & print ${quote.packageCount||packageCount()} labels`:'Buy carrier label & print';
  const originalQuote=quote.id,originalGeneration=quoteGeneration;
  $('checkout-summary').append(labelPreviewButton({
    count:quote.packageCount||packageCount(),identity:checkoutIdentity,
    current:()=>dialog.open&&checkoutAccess()&&!stale&&quote?.id===originalQuote&&context().generation===originalGeneration,
    load:sequence=>{
      const s=c.shipment,origin=s.sender?.address||c.state.settings?.origin||{};
      const returning=s.sender||origin.contact||{};
      const box=s.packages?.[sequence-1]||s;
      return {kind:'draft',sequence,service:displayServiceName(quote.serviceName),
        box:{weight:{pounds:Number(box.weightLb||0)+Number(box.weightOz||0)/16}},
        returnTo:[returning.name,returning.company,...(origin.streetLines||[]),[origin.city,origin.state,origin.postalCode].filter(Boolean).join(' '),origin.countryCode].filter(Boolean),
        deliverTo:[$('recipient-name').value,$('recipient-company').value,s.destinationStreet,s.destinationStreet2,[s.destinationCity,s.destinationState,s.destination].filter(Boolean).join(' '),s.country].filter(Boolean)};
    },
  }));
  const quotedCustoms=quote.provider==='easypost'&&c.shipment.customs?.version===2;
  $('checkout-customs').hidden=c.shipment.country==='US'||quotedCustoms;$('customs-items').replaceChildren();
  if(quotedCustoms){const customs=c.shipment.customs,review=node('section',undefined,'checkout-customs-review');review.append(node('h3','Customs details included in this price'),node('p',`Signer: ${customs.signer} · Recipient pays import duties and taxes.`),node('p',`Export filing / exemption: ${customs.exportStatement}`));for(const box of customs.boxes){review.append(node('strong',`Box ${box.sequenceNumber}`));if(customs.reason==='DOCUMENTS')review.append(node('p','Documents only — no goods'));else for(const item of box.items)review.append(node('p',`${item.quantity} × ${item.description} · ${formatMoney((parseMoneyToCents(item.unitValue)||0)*Number(item.quantity))} total · HS ${item.hsCode} · made in ${item.countryOfManufacture}`));}review.append(node('p','To change these details, close this review, return to Boxes, and find fresh prices.','field-hint'));$('checkout-summary').append(review);}
  $('checkout-payment').querySelector('.checkout-step').firstChild.textContent=c.shipment.country==='US'?'2 ':'3 ';
  const goods=c.shipment.contentsKind!=='documents';$('customs-items').hidden=!goods;$('add-customs-item').hidden=!goods;$('export-reason').closest('label').hidden=!goods;$('invoice-number').closest('label').hidden=!goods;
  if(c.shipment.country!=='US'&&goods)addCustomsRow({description:c.shipment.contents,countryOfManufacture:c.shipment.manufactureCountry});
  $('customs-totals').textContent=goods?`Total goods value for all boxes in quote: ${formatMoney(parseMoneyToCents(c.shipment.customsValue)||0)}. Check each item and its net weight.`:'Documents only. No goods, HS codes or merchandise values will be invented. Carrier restrictions still apply.';
  $('export-statement').closest('label').hidden=c.shipment.country==='US';$('aes-itn').closest('label').hidden=c.shipment.country==='US';
  $('prepare-shipment').disabled=false;
  if(!dialog.open)dialog.showModal();if(fastCashActive&&$('ordinary-parcel').checked)await prepareLabel({preventDefault(){}});else $('recipient-name').focus();
}

function addCustomsRow(initial={}){
  if(rows.length>=20){announce('A maximum of 20 customs entries is supported.');return;}
  const row=node('fieldset',undefined,'customs-item');const legend=node('legend',`Item ${rows.length+1}`);row.append(legend);
  const inputs={};
  const grid=node('div',undefined,'customs-item-grid');
  for(const [key,label,max]of [['description','What is the item?',70],['hsCode','HS code (6–10 digits)',10],['quantity','Quantity',4],['unitValue','Value of one item (USD)',12],['unitWeightPounds','Weight per unit (lb)',12]]){
    const wrapper=node('label',label);const input=document.createElement('input');input.maxLength=max;input.autocomplete='off';input.value=initial[key]||'';if(['quantity','unitValue','unitWeightPounds','hsCode'].includes(key))input.inputMode=key==='quantity'||key==='hsCode'?'numeric':'decimal';wrapper.append(input);grid.append(wrapper);inputs[key]=input;
  }
  const countryLabel=node('label','Country of manufacture'),select=document.createElement('select');countries(select,initial.countryOfManufacture);countryLabel.append(select);grid.append(countryLabel);inputs.countryOfManufacture=select;
  const remove=node('button','Remove item','text-button');remove.type='button';remove.addEventListener('click',()=>{if(rows.length===1){announce('Keep at least one customs item for goods.');return;}rows=rows.filter(item=>item.row!==row);row.remove();rows.forEach((item,index)=>item.row.querySelector('legend').textContent=`Item ${index+1}`);});
  row.append(grid,remove);rows.push({row,inputs});$('customs-items').append(row);
}

async function prepareLabel(event){
  event.preventDefault();if(busy||stale||!quote)return;
  if(context().generation!==quoteGeneration||context().selected?.id!==quote.id){setError('Find and select a fresh quote before preparing a label.');return;}
  if(!$('ordinary-parcel').checked){setError('Check the parcel contents confirmation before continuing.');$('ordinary-parcel').focus();return;}
  const packing=getPackingSelection(),payload={quoteId:quote.id,ticketNumber:$('silver-ticket')?.value.trim()||'',packingLines:packing.packingLines,packingCatalogRevision:packing.catalogRevision,expectedCustomerTotalCents:quote.totalCents,contentsAllowed:true,contentsScreening:getContentsScreeningInput(),recipientContact:{name:$('recipient-name').value.trim(),company:$('recipient-company').value.trim(),phone:$('recipient-phone').value.trim(),email:$('recipient-email').value.trim()}};
  if(isInternational()&&quote.provider!=='easypost')payload.customs={items:rows.map(({inputs})=>Object.fromEntries(Object.entries(inputs).map(([key,input])=>[key,input.value.trim()]))),reason:$('export-reason').value,invoiceNumber:$('invoice-number').value.trim(),exportComplianceStatement:$('export-statement').value.trim(),aesItn:$('aes-itn').value.trim(),confirmed:$('declaration-confirmed').checked};
  setError('');setBusy(true);
  const sequence=jobLoadSequence,identity=checkoutIdentity();
  const current=()=>sequence===jobLoadSequence&&dialog.open&&checkoutAccess()&&checkoutIdentity()===identity;
  const fields=[...$('label-details-form').querySelectorAll('input:enabled,select:enabled,textarea:enabled')];
  for(const field of fields)field.disabled=true;
  try{
    if(fastCashActive)fastCash.waiting('Checking details and the final cash total…');
    const prepared=await api('/api/shipments/prepare',payload);
    if(!current())return;
    job=prepared;
    if(job.status!=='prepared'){renderJob(job);return;}
    if(context().generation!==quoteGeneration){stale=true;setError('The original quote changed. No postage was bought. Find fresh rates.');return;}
    for(const [key,value] of Object.entries(payload.recipientContact)){
      $('recipient-'+key).value=value;
      if($('counter-recipient-'+key))$('counter-recipient-'+key).value=value;
    }
    showCheckoutContact(job.shipment?.destination?.contact||payload.recipientContact);
    $('checkout-summary').querySelector('.shipping-preview-trigger')?.replaceWith(savedLabelPreview(job));
    if(fastCashActive){$('label-details-form').hidden=false;$('checkout-payment').hidden=true;await fastCash.open(job);return;}
    const payment=await readShipmentPayment(job);
    if(!current())return;
    if(payment.lookupFailed||!payment.paid&&payment.saleId||payment.paid&&payment.fulfillmentStatus!=='paid'){
      renderJob({...job,registerPayment:payment});
      return;
    }
    dialog.classList.add('payment-stage');$('label-details-form').hidden=true;$('checkout-payment').hidden=false;
    $('checkout-pay-total').textContent=formatMoney(job.customerTotalCents);
    paidSaleId=payment.paid?payment.saleId:null;
    $('checkout-register-payment').textContent=payment.paid?`Paid register receipt ${payment.receiptNumber}. Original shipping payment is saved.`:'Payment has not been recorded.';
    $('checkout-open-register').textContent=payment.paid?'View paid register receipt':'Open register & take payment';
    $('checkout-combine-register').hidden=payment.paid||!getActiveRegisterCartId();
    $('checkout-open-register').focus();announce('Shipment details checked. Use the register to take payment before buying postage.');
  }catch(error){
    if(!current())return;
    showCheckoutContact(null);
    if(fastCashActive){retireFastCash();$('label-details-form').hidden=false;$('checkout-payment').hidden=true;$('shipment-result').hidden=true;$('checkout-title').textContent='Check shipping details';}
    if(error.code==='REGISTER_SHIPPING_PAYMENT_REVIEW'||error.code==='FAST_CHECKOUT_PAYMENT_REVIEW'){
      const id=error.shipmentId||job?.id;
      stale=true;
      $('label-details-form').hidden=true;$('checkout-payment').hidden=true;
      $('checkout-summary').replaceChildren();
      $('checkout-title').textContent='Review the original payment';
      const result=$('shipment-result');
      result.hidden=false;
      result.replaceChildren(action('Open saved shipment status',()=>id?loadJob(id):openHistory(),'primary-button full-width'));
    }
    setError(errorMessage(error));
  }
  finally{
    for(const field of fields)field.disabled=false;
    if(getContentsScreeningInput()?.answer==='review')$('ordinary-parcel').disabled=true;
    setBusy(false);
  }
}

function retireFastCash(){
  fastCash?.reset();
  fastCashActive=false;
  dialog.classList.remove('fast-checkout-mode');
}

async function purchaseLabel(){
  if(busy||stale||!job||job.status!=='prepared'||!paidSaleId)return;
  const {id,quoteId,customerTotalCents}=job,saleId=paidSaleId;
  retireFastCash();
  setError('');setBusy(true);uncertainQuotes.add(quoteId);
  const sequence=jobLoadSequence,identity=checkoutIdentity();
  const current=()=>sequence===jobLoadSequence&&dialog.open&&job?.id===id&&checkoutAccess()&&checkoutIdentity()===identity;
  const result=$('shipment-result'),waiting=node('p',context().state?.practice?'Preparing sample labels…':'Buying once and sending all labels to printer…','notice');
  waiting.setAttribute('role','status');
  $('label-details-form').hidden=true;$('checkout-payment').hidden=true;
  $('checkout-title').textContent='Payment saved';
  result.replaceChildren(waiting);result.hidden=false;
  try{
    const saved=await api(`/api/shipments/${id}/purchase`,{saleId,customerTotalCents},'POST',{timeoutMs:120000});
    if(!current())return;
    renderJob(saved);
    if(job.status==='purchased')document.dispatchEvent(new CustomEvent('shipsimple:job-saved',{detail:{jobId:id,job}}));
    try{
      await refreshConnectedState();
      if(current())renderJob(job);
    }catch(error){if(current())setError(errorMessage(error));}
  }catch(error){
    if(!current())return;
    stale=true;
    const preflight=['STALE_QUOTE','QUOTE_SESSION_REQUIRED','STALE_SHIPMENT','REGISTER_PAID_SALE_REQUIRED','REGISTER_PAID_QUOTE_REVIEW_REQUIRED','PACKING_CATALOG_CHANGED','PACKING_PRICE_CHANGED'].includes(error.code);
    if(preflight)job.resumeRateUnavailable=true;
    $('checkout-title').textContent=preflight?'Keep the existing payment receipt':'Check the saved shipment before continuing';
    result.replaceChildren(
      node('p',preflight?'This request did not buy postage. Do not collect another payment. A manager can review the saved receipt and this shipment before continuing.':'The purchase or print response was interrupted. A carrier charge or label may already exist. Do not buy again.','notice amber'),
      node('p',errorMessage(error)),
      action('Open saved shipment status',()=>loadJob(id),'primary-button full-width'),
      action('View saved payment receipt',()=>openRegister({saleId}))
    );
  }finally{setBusy(false);}
}

async function openHistory(){if(!historyDialog.open)historyDialog.showModal();await loadHistory();}
async function loadHistory({offset=0}={}){
  const own=++historySequence;historyOffset=offset;
  const postageFollowUp=$('history-status').value==='postage_cancellations';
  $('history-postage-follow-up').setAttribute('aria-pressed',String(postageFollowUp));
  $('history-message').textContent='Finding saved shipments…';$('shipment-history-list').replaceChildren();
  for(const id of ['refresh-history','history-find','history-previous','history-next'])$(id).disabled=true;
  $('history-page-count').textContent='';
  try{
    const params=new URLSearchParams({query:$('history-ticket').value.trim(),limit:'25',offset:String(offset)});
    for(const field of ['from','to','carrier','status'])if($('history-'+field).value)params.set(field,$('history-'+field).value);
    const data=await api('/api/shipments?'+params,undefined,'GET');
    if(own!==historySequence||!historyDialog.open)return;
    const total=data.totalMatches??data.shipments.length;
    $('history-message').textContent=data.shipping?.hold?'Purchases are on hold. Open the affected shipment and have a manager check the carrier account.':postageFollowUp?(total?'Open a refund to see the carrier’s decision. Check the carrier bill for any credit.':'No postage refund requests match this search.'):(total?`${total} saved shipment${total===1?'':'s'} found.`:'No shipments match. Check the spelling or clear the search.');
    for(const saved of data.shipments){
      const card=node('article',undefined,'history-job'),info=node('div');
      info.append(node('strong',`${NAMES[saved.carrier]||'Carrier'} · ${saved.serviceName||'Shipment'}`));
      const parties=[saved.senderName?'From '+saved.senderName:'',saved.recipientName?'To '+saved.recipientName:''].filter(Boolean);
      if(parties.length)info.append(node('span',parties.join(' · ')));
      info.append(node('span',`${new Date(saved.createdAt).toLocaleString(undefined,data.timeZone?{timeZone:data.timeZone}:{})} · ${packageLabel(jobBoxCount(saved))} · ${cancellationTitle(saved)||STATUS[saved.status]||saved.status}`),node('small',saved.kind==='untracked_postage'?`No tracking included · Postage reference ${saved.carrierReference||saved.id}`:saved.trackingNumber?`Tracking ${saved.trackingNumber}`:`Job ${saved.id}`));
      if(saved.storageStatus)info.append(node('strong','Protected record needs review · do not buy again','purchase-hold'));
      if(saved.receiptNumber||saved.ticketNumber)info.append(node('small',`Receipt / external ticket ${saved.receiptNumber||saved.ticketNumber}`));
      const open=node('button','Open shipment','secondary-button');open.type='button';open.addEventListener('click',()=>loadJob(saved.id));const actions=node('div',undefined,'history-job-actions');actions.append(open);
      if(!saved.storageStatus&&['purchased','external_completed','manual_recorded','website_cancelled','void_requested','voided'].includes(saved.status)){
        const label=['void_requested','voided'].includes(saved.status)?'View refund status':'Label refund';
        actions.append(action(label,()=>loadJob(saved.id,{showRefund:true}),'secondary-button'));
      }
      card.append(info,actions);$('shipment-history-list').append(card);
    }
    $('history-page-count').textContent=total?`${offset+1}–${offset+data.shipments.length} of ${total}`:'';
    $('history-previous').disabled=offset===0;
    $('history-next').disabled=!(data.hasMore??offset+data.shipments.length<total);
  }catch(error){if(own===historySequence&&historyDialog.open)$('history-message').textContent=errorMessage(error);}
  finally{if(own===historySequence){$('refresh-history').disabled=false;$('history-find').disabled=false;}}
}
async function openTrackingAlert(id,isCurrentPage=()=>true){
  const sourceKey=()=>privateViewIdentity({...context().state,manager:{}}),key=sourceKey(),sequence=jobLoadSequence+1;
  const current=()=>isCurrentPage()&&key!==null&&sourceKey()===key&&privateViewAllowed(context().state,{capability:'counter'})&&document.body.dataset.staffEntryRequired!=='true'&&jobLoadSequence===sequence;
  try{
    await loadJob(id,{requireOpen:true,isCurrent:current,afterRead:async()=>{
      const latest=await api('/api/session',undefined,'GET');
      return current()&&privateViewIdentity({...latest,manager:{}})===key&&privateViewAllowed(latest,{capability:'counter'});
    }});
  }catch(error){
    // A replacement shipment already owns checkout. Retire the old inbox behind it.
    if(jobLoadSequence>sequence&&dialog.open)return;
    throw error;
  }
  if(!current()||!dialog.open||job?.id!==id)return;
  const panel=dialog.querySelector('.saved-tracking');if(!panel)return;panel.open=true;panel.style.scrollMarginTop=(dialog.querySelector('.dialog-heading').offsetHeight+16)+'px';panel.scrollIntoView({block:'start'});panel.querySelector('summary')?.focus({preventScroll:true});
}

async function loadJob(id,{requireOpen=false,isCurrent=()=>true,afterRead,showRefund=false}={}){
  const interrupted=()=>Object.assign(new Error('Finish the shipment on screen, then open the saved shipment again.'),{status:409,code:'SHIPMENT_VIEW_BUSY'});
  if(busy){if(requireOpen)throw interrupted();return;}
  const sequence=++jobLoadSequence,identity=checkoutIdentity();
  const current=()=>sequence===jobLoadSequence&&!busy&&checkoutAccess()&&checkoutIdentity()===identity&&document.body.dataset.staffEntryRequired!=='true'&&isCurrent()===true;
  if(!current()){if(requireOpen)throw interrupted();return;}
  try{
    const loaded=await api(`/api/shipments/${id}`,undefined,'GET');
    if(!current()||afterRead&&await afterRead()!==true){if(requireOpen)throw interrupted();return;}
    if(['prepared','purchase_rejected','purchase_not_created'].includes(loaded.status))loaded.registerPayment=await readSavedPayment(loaded,current);
    if(!current()){if(requireOpen)throw interrupted();return;}
    unconfirmedRefunds.delete(id);job=loaded;historyDialog.close();quote=null;paidSaleId=null;setError('');renderJob(job);if(!dialog.open)dialog.showModal();if(showRefund)focusPostageRefund();
  }catch(error){if(current())announce(errorMessage(error));if(requireOpen)throw error;}
}

function focusPostageRefund(){
  const panel=dialog.querySelector('#unused-postage-tools,.cancellation-check-panel,#postage-refund-status');
  if(!panel)return;
  if(panel.tagName==='DETAILS')panel.open=true;
  const target=panel.querySelector('summary')||panel;
  if(target===panel)target.tabIndex=-1;
  panel.style.scrollMarginTop=(dialog.querySelector('.dialog-heading').offsetHeight+12)+'px';
  panel.scrollIntoView({block:'start'});
  target.focus({preventScroll:true});
}

function renderJob(value){
  if(!checkoutAccess()){job=value;fastCash?.reset();$('checkout-summary').replaceChildren();$('label-details-form').hidden=true;$('checkout-payment').hidden=true;$('shipment-result').replaceChildren();setError('Access ended. Sign in again to view the saved shipment. Any payment or postage already saved stays recorded.');return;}
  retireFastCash();dialog.classList.add('saved-shipment-view');
  const renderSequence=jobLoadSequence;dialog.classList.toggle('cancellation-status-view',!!value.cancellation);job=value;dialog.classList.remove('payment-stage');$('label-details-form').hidden=true;$('checkout-payment').hidden=true;$('shipment-result').hidden=false;$('checkout-title').textContent=cancellationTitle(job)||STATUS[job.status]||'Shipment status';
  const prepared=job.status==='prepared'&&!job.cancellation;
  dialog.querySelector('.dialog-heading .eyebrow').textContent=prepared?'Postage not purchased':'Saved shipment';
  if(prepared)$('checkout-title').textContent='Saved shipping details';
  renderSavedSummary(job);
  const area=$('shipment-result'),here=atCurrentRegister(job);
  area.replaceChildren();
  if(job.message)area.append(node('p',job.message,'job-message'));
  if(!here)area.prepend(node('p',`This shipment is at another register${job.stationName?' ('+job.stationName+')':''}.`+(job.status==='purchased'?' Use its Zebra printer for another copy.':''),'notice'));
  if(job.packingLines?.length){const packing=node('ul',undefined,'packing-receipt-lines');for(const line of job.packingLines)packing.append(node('li',`${line.name} × ${line.quantity} · ${formatMoney(line.lineTotalCents)}`));$('checkout-summary').append(packing);}
  if(job.carrierChargeCents!==null&&job.carrierChargeCents!==undefined&&job.carrierChargeCents!==job.carrierEstimateCents){
    const receiptHint=job.registerPayment?.paid||job.saleId?' Open the payment receipt for the amount paid.':'';
    area.append(node('p',`The carrier reported ${formatMoney(job.carrierChargeCents)}. The estimate was ${formatMoney(job.carrierEstimateCents)}. Check the difference in the carrier account. The saved shipping and packing subtotal is ${formatMoney(job.customerTotalCents)} before register tax.${receiptHint}`,'notice amber'));
  }
  if(job.status==='purchased'&&here)renderPurchased(area);
  if(job.status==='purchased')renderUnusedPostageTool(area,jobBoxCount(job));
  if(['purchasing','purchase_unknown'].includes(job.status)||context().state?.shipping?.hold?.id===job.id||job.status==='prepared'&&job.registerPayment?.fulfillmentStatus==='reserved')renderRecovery(area);
  if(job.status==='purchase_rejected')area.append(node('p',job.paymentSource==='shipsimple_register'?'The payment receipt stays saved. A manager must review the existing payment and rejected shipment before continuing. Do not charge the customer again.':'No automatic second purchase will be attempted. Review the saved shipment and any existing payment before continuing.','notice amber'));
  if(job.status==='prepared'){
    const payment=node('section',undefined,'checkout-saved-payment');payment.setAttribute('aria-label','Payment');
    renderPreparedPayment(payment);area.append(payment);
  }
  if(job.status!=='prepared'&&(job.registerPayment?.paid||job.saleId))area.append(action('View payment receipt',()=>openRegister({saleId:job.registerPayment?.saleId||job.saleId}),'secondary-button full-width'));
  if(job.status==='website_in_progress'){const resume=node('button','Continue buy & print','primary-button full-width');resume.type='button';const id=job.id;resume.addEventListener('click',()=>{dialog.close();document.dispatchEvent(new CustomEvent('shipsimple:website-resume',{detail:{id}}));});area.append(resume);}
  if(job.status==='website_cancelled')area.append(node('p','The manager closed this local workflow after recording carrier account and payment checks. This is not carrier confirmation of a void or refund. Check any pending carrier refunds separately.','notice amber'));
  if(job.status==='external_completed'){area.append(node('p',`Staff recorded payment and completion on the carrier website.${Number.isInteger(job.staffReportedCarrierCostCents)?` Carrier cost entered by staff: ${formatMoney(job.staffReportedCarrierCostCents)}.`:''} ToughShip did not buy or print this label. Use the carrier website for copies or cancellations.`,'notice'));const carrier=WEBSITE_CARRIERS[job.carrier];if(carrier){const reprint=node('a',`Open ${carrier.name} to reprint ${jobBoxCount(job)>1?'these existing labels':'this existing label'}`,'website-link full-width');reprint.id='website-reprint-link';reprint.href=carrier.url;reprint.target='_blank';reprint.rel='noopener noreferrer';area.append(reprint,node('p',`${carrier.history}. Match the saved tracking numbers shown above. Choose Print / Reprint for these same labels; do not choose Ship Again or buy new labels.`,'checkout-small'));}}
  if(['external_completed','manual_recorded','website_cancelled'].includes(job.status)){const manual=node('details',undefined,'job-tools label-void');manual.id='unused-postage-tools';manual.append(node('summary','Label refund through the carrier website'),node('p','Open the same carrier account or shipping program that made these labels. Check every original box and tracking number, then use its cancellation or refund option. For FedEx through FASCnet, return to the shipping tool used there. A local record is not a carrier refund.','checkout-next-step'));const account=WEBSITE_CARRIERS[job.carrier];if(account){const link=node('a','Open '+account.name+' account','website-link full-width');link.href=account.url;link.target='_blank';link.rel='noopener noreferrer';manual.append(link);}area.append(manual);}
  if(['void_requested','voided','handled_on_carrier'].includes(job.status)){
    const note=node('p','Check the original carrier account for any postage credit. Refund the customer separately from the paid register receipt if needed.','notice amber');
    if(!job.cancellation){
      note.id='postage-refund-status';
      const account=WEBSITE_CARRIERS[job.carrier];
      if(account){
        const link=node('a','Open '+account.name+' account','website-link');
        link.href=account.url;link.target='_blank';link.rel='noopener noreferrer';
        note.append(document.createTextNode(' '),link);
      }
    }
    area.append(note);
  }
  if(job.cancellation){const cancellation=createCancellationPanel(job,{api,getContext:context,onSaved:renderJob,openOwner:options=>{dialog.close();return openManager(options);},onOwnerUnlocked:()=>loadJob(value.id),isTaskCurrent:()=>job?.id===value.id&&jobLoadSequence===renderSequence});if(cancellation)area.append(cancellation);}
  if(['purchased','external_completed'].includes(job.status)){const receipt=node('button','View customer receipt','secondary-button full-width');receipt.type='button';receipt.id='customer-receipt-button';receipt.addEventListener('click',()=>document.dispatchEvent(new CustomEvent('shipsimple:receipt-open',{detail:{jobId:job.id}})));area.append(receipt);}
  renderTicket(area,{editable:!['purchasing','purchase_unknown'].includes(job.status)});
  const trackingPanel=createTrackingPanel(job);dialog.classList.toggle('tracking-status-view',!!trackingPanel);if(trackingPanel)area.append(trackingPanel);
  if(job.warnings?.length){const notes=node('details',undefined,'job-tools');notes.append(node('summary','Shipping notes'));for(const warning of job.warnings)notes.append(node('p',warning,'checkout-small'));area.append(notes);}
  const refresh=node('button','Check for an updated status','secondary-button checkout-refresh');refresh.type='button';refresh.addEventListener('click',()=>loadJob(job.id));area.append(refresh);
  const checked=job.status==='external_completed'||(job.status==='purchased'&&job.physicalLabelConfirmed&&(!job.documents?.length||job.documentsConfirmed));
  if(checked)area.append(node('p','Label checks are saved. Match each label to its box and put the package in the correct carrier collection area.','notice checkout-next-step'),action('Done — return to shipping',()=>$('checkout-close').click(),'primary-button full-width checkout-done'));
}

function renderPreparedPayment(area){
  const payment=job.registerPayment;
  const here=atCurrentRegister(job);
  if(!payment?.paid){
    if(payment?.lookupFailed||payment?.saleId||payment?.cartLookupFailed){
      area.append(node('p','Ask an owner to check the original sale before collecting any money.','notice'));
      if(payment.saleId)area.append(action('View saved payment receipt',()=>openRegister({saleId:payment.saleId})));
      return;
    }
    if(!here||payment?.handoffPending){
      area.append(node('p',here?'Finish moving this sale before taking payment.':'To move this unpaid sale to this register, find it under Unfinished sales.','notice'),
        action('Open unfinished sales',()=>openRegister({drafts:true}),'primary-button full-width'));
      return;
    }
    if(payment?.cartId){
      const {id:shipmentId,quoteId,packingLines=[],packingCatalogRevision}=job,{cartId}=payment;
      const details=node('div',undefined,'checkout-saved-payment-copy');
      details.append(node('span','Next step','checkout-saved-label'),node('h3','Take payment'),node('p','Open the saved sale to check the total and cash received.'));
      area.classList.add('checkout-saved-payment-next');
      area.append(details,
        action('Open saved sale',()=>openRegister({cartId,shipmentId,quoteId,packingLines,packingCatalogRevision,onPaid:()=>loadJob(shipmentId)}),'primary-button full-width'));
      return;
    }
    area.append(node('p','No unfinished sale was found. Check Saved sales before taking payment for this shipment.','notice'));
    return;
  }
  paidSaleId=payment.saleId;area.append(node('p',`Payment is already saved on receipt ${payment.receiptNumber}. Do not charge the customer again.`,'notice'),action('View paid register receipt',()=>openRegister({saleId:payment.saleId}),'secondary-button full-width'));
  if(!here)return;
  if(payment.fulfillmentStatus==='paid'&&!context().state?.shipping?.hold&&!job.resumeRateUnavailable){const count=jobBoxCount(job),resume=action(count>1?`Buy & print ${count} paid labels`:'Buy & print this paid label',()=>{stale=false;purchaseLabel();},'primary-button full-width');resume.id='resume-paid-shipment';area.append(node('p','This buys postage from the store’s carrier account and prints the labels. The saved customer payment will be checked again.','checkout-small'),resume);}
  area.append(node('p','An expired price, changed setup or lost browser session can require manager review. The cash receipt stays saved; do not start another payment for this package.','checkout-small'));
  if(payment.fulfillmentStatus==='paid'&&!context().state?.manager?.unlocked){const manager=node('details');manager.append(node('summary','Manager: review this payment'));renderInlineUnlock(manager);area.append(manager);}
}

function renderTicket(area,{editable=true}={}){
  const details=node('details',undefined,'job-tools checkout-saved-ticket');
  details.append(node('summary',editable&&job.ticketNumber?`Receipt / external ticket: ${job.ticketNumber}`:editable?'Receipt, ticket & shipment reference':'Shipment reference'));
  if(job.id){
    const reference=node('p',undefined,'checkout-saved-reference');
    reference.append(node('span','Shipment reference'),node('code',job.id));
    details.append(reference);
  }
  if(!editable){area.append(details);return;}
  const form=node('form',undefined,'ticket-attach-form'),label=node('label','Receipt / external ticket / transaction number'),input=document.createElement('input');input.maxLength=64;input.value=job.ticketNumber||'';input.autocomplete='off';label.append(input);const save=node('button','Save ticket number','secondary-button');save.type='submit';form.append(label,save,node('p','An optional reference for local reports. A typed reference does not prove payment.','checkout-small'));form.addEventListener('submit',async event=>{event.preventDefault();if(busy)return;setBusy(true);try{const updated=await api(`/api/shipments/${job.id}/ticket`,{ticketNumber:input.value.trim()});renderJob(updated);}catch(error){setError(errorMessage(error));}finally{setBusy(false);}});details.append(form);area.append(details);
}

function checkbox(label){const wrapper=node('label',undefined,'checkbox-label');const input=document.createElement('input');input.type='checkbox';wrapper.append(input,node('span',label));return {wrapper,input};}
function action(label,fn,css='secondary-button full-width'){const button=node('button',label,css);button.type='button';button.addEventListener('click',fn);return button;}
async function jobAction(path,payload){
  if(busy)return;
  const id=job.id,identity=checkoutIdentity();
  setError('');setBusy(true);
  const sequence=jobLoadSequence,current=()=>job?.id===id&&dialog.open&&checkoutAccess()&&checkoutIdentity()===identity&&jobLoadSequence===sequence;
  try{
    const value=await api(`/api/shipments/${id}/${path}`,payload,'POST',{timeoutMs:120000});
    if(path==='print'&&payload.requestId)reprintIntents.delete(id);
    if(!current())return;
    renderJob(value);
    if(path==='confirm'&&value.status==='purchased'&&value.physicalLabelConfirmed&&value.documentsConfirmed)
      document.dispatchEvent(new CustomEvent('shipsimple:job-saved',{detail:{jobId:value.id,job:value}}));
    await refreshConnectedState();
    if(current())renderJob(job);
  }catch(error){
    if(!error.status||error.status>=500){
      if(path==='void')unconfirmedRefunds.add(id);
      if(path==='print')labelToolUncertain.add(id);
    }
    if(current()){
      renderJob(job);
      setError(errorMessage(error));
    }
  }finally{setBusy(false);}
}

function renderPurchased(area){
  if(job.kind==='untracked_postage'){renderUntrackedPostage(area);return;}
  const count=jobBoxCount(job);area.append(node('h3',count>1?`Check all ${count} printed labels`:'Check the printed label'));if(count>1)area.append(node('p',`${job.labelCount||count} saved labels belong to this shipment. Match each tracking number to the correct box.`,'notice'));if(job.printProgress?.boxes?.length){const printNames={queued:'Sent to printer — check the printed label',printing:'Sending to printer',not_printed:'Not yet sent to printer',print_unknown:'Check printer before trying again',failed:'Could not send to printer'};const progress=node('ul',undefined,'tracking-list');for(const box of job.printProgress.boxes)progress.append(node('li',`Box ${box.sequenceNumber}: ${printNames[box.status]||box.status}`));area.append(progress);}
  const printText={not_printed:'Label has not been sent to the printer.',printing:'Label is being sent. Check the printer and Windows queue if this was interrupted.',queued:'Label sent to the Windows queue. Check that the physical label printed.',print_unknown:'Print result is uncertain. Check the printer and Windows queue before reprinting.',failed:'The label could not be sent. Postage is already purchased; use the saved label after fixing the printer.'};
  area.append(node('p',printText[job.printStatus]||'Look at the printer and check the printed label.',job.printStatus==='print_unknown'?'notice amber':'checkout-small'));
  area.append(node('p','Before attaching a label: check the name, address, whole barcode and tracking number on the printed label.','checkout-next-step'));
  if(!job.documents?.length&&!job.physicalLabelConfirmed&&job.printStatus==='queued'){area.append(action(context().state?.practice?'Sample labels checked — finish practice':count>1?'All labels checked — finish shipment':'Label checked — finish shipment',async()=>{await jobAction('confirm',{physicalLabelConfirmed:true,documentsConfirmed:true});if(job.physicalLabelConfirmed&&job.documentsConfirmed)$('checkout-close').click();},'primary-button full-width fast-physical-finish'));renderSavedLabelTools(area,count);return;}
  const labelCheck=checkbox(count>1?`I checked every physical 4 × 6 label for all ${count} boxes. Each whole label and barcode is clear, the recipient is correct, and each tracking number matches its box.`:'I checked the physical 4 × 6 label. The whole label and barcodes are clear, the recipient is correct, and tracking matches this package.');labelCheck.input.checked=job.physicalLabelConfirmed;area.append(labelCheck.wrapper);
  let documentsCheck=null;
  if(job.documents?.length){area.append(node('h3','Print the required shipping documents'),node('p','Choose each Download button below. Open the downloaded PDF file and choose Print. Check the carrier’s instructions for how many copies to attach. Ask a manager if you need help.','checkout-next-step'));for(const document of job.documents){const link=node('a',`Download ${String(document.type).replaceAll('_',' ')} (PDF)`,'document-link');link.href=`/api/shipments/${job.id}/documents/${document.index}`;link.download='';link.addEventListener('click',event=>{event.preventDefault();downloadShippingDocument(link,document);});area.append(link);}documentsCheck=checkbox('I downloaded, printed and checked the required customs / shipping documents and the copies required by the carrier.');documentsCheck.input.checked=job.documentsConfirmed;area.append(documentsCheck.wrapper);}
  const alreadyChecked=job.physicalLabelConfirmed&&(!job.documents?.length||job.documentsConfirmed);
  const confirm=action(alreadyChecked?'Label check saved ✓':'Save label check',()=>jobAction('confirm',{physicalLabelConfirmed:labelCheck.input.checked,documentsConfirmed:documentsCheck?documentsCheck.input.checked:true}),alreadyChecked?'secondary-button full-width':'primary-button full-width');
  labelCheck.input.disabled=alreadyChecked;if(documentsCheck)documentsCheck.input.disabled=alreadyChecked;
  const update=()=>{confirm.disabled=alreadyChecked||!labelCheck.input.checked||(documentsCheck&&!documentsCheck.input.checked);};labelCheck.input.addEventListener('change',update);documentsCheck?.input.addEventListener('change',update);update();area.append(confirm);
  renderSavedLabelTools(area,count);
}

async function downloadShippingDocument(link,document){
  if(busy||link.dataset.downloading==='true'||!checkoutAccess())return;
  const id=job.id,sequence=jobLoadSequence,label=link.textContent,controller=new AbortController();
  const current=()=>link.isConnected&&dialog.open&&checkoutAccess()&&job?.id===id&&jobLoadSequence===sequence;
  documentDownloads.add(controller);link.dataset.downloading='true';link.setAttribute('aria-disabled','true');link.setAttribute('aria-busy','true');link.textContent='Opening original PDF…';setError('');
  try{const started=await downloadLocalFile('/api/shipments/'+encodeURIComponent(id)+'/documents/'+document.index,{filename:'ToughShip-'+id+'-'+document.index+'.pdf',expectedTypes:['application/pdf'],maxBytes:7*1024*1024,timeoutMs:20000,isCurrent:current,signal:controller.signal});if(started&&current())announce('Download started. Open the original PDF and follow the carrier’s printing instructions.');}
  catch(error){if(current())setError(errorMessage(error)+' Choose Download again.');if([401,403].includes(error.status))refreshConnectedState({invalidateQuotes:false}).catch(()=>{});}
  finally{documentDownloads.delete(controller);if(link.isConnected){link.textContent=label;delete link.dataset.downloading;link.removeAttribute('aria-disabled');link.removeAttribute('aria-busy');}}
}

function renderSavedLabelTools(area,count){
  const details=node('details',undefined,'job-tools label-repair');details.id='saved-label-repair';details.open=['failed','print_unknown'].includes(job.printStatus);details.append(node('summary','Fix a misprinted label'));
  details.append(node('p','Use the same saved label for the same original box. This keeps its tracking number and does not buy postage again. Remove or destroy the damaged copy.','checkout-next-step'));
  const selections=[],choices=node('fieldset',undefined,'label-box-choices');choices.append(node('legend',count>1?'Which boxes need another label?':'Saved label'));
  for(let sequenceNumber=1;sequenceNumber<=count;sequenceNumber++){const saved=job.packages?.find(box=>box.sequenceNumber===sequenceNumber),tracking=saved?.trackingNumber||(count===1?job.trackingNumber:null),choice=checkbox('Box '+sequenceNumber+(tracking?' · '+tracking:''));choice.input.dataset.reprintBox=String(sequenceNumber);choice.input.checked=count===1;selections.push({sequenceNumber,input:choice.input});choices.append(choice.wrapper);}details.append(choices);
  const checked=checkbox('I checked the printer and Windows queue. These copies are still needed.'),same=checkbox('The damaged copies are removed. These labels are for the same original boxes still in the store.'),reprint=action('Reprint selected saved label',()=>{const packageSequenceNumbers=selections.filter(row=>row.input.checked).map(row=>row.sequenceNumber),key=JSON.stringify(packageSequenceNumbers),prior=reprintIntents.get(job.id);if(!prior||prior.key!==key)reprintIntents.set(job.id,{key,requestId:crypto.randomUUID()});return jobAction('print',{confirmed:true,printerChecked:checked.input.checked,samePackageConfirmed:same.input.checked,packageSequenceNumbers,requestId:reprintIntents.get(job.id).requestId});},'primary-button full-width');reprint.id='saved-label-reprint';
  const update=()=>{const amount=selections.filter(row=>row.input.checked).length;reprint.textContent=amount===1?'Reprint 1 saved label':'Reprint '+amount+' saved labels';reprint.disabled=!amount||!checked.input.checked||!same.input.checked||labelToolUncertain.has(job.id)||unconfirmedRefunds.has(job.id)||job.handedOver===true;};for(const input of [...selections.map(row=>row.input),checked.input,same.input])input.addEventListener('change',update);update();details.append(checked.wrapper,same.wrapper,reprint);
  if(job.handedOver===true)details.append(node('p','This package was recorded as handed to the carrier. Use its tracking or receipt; do not attach another shipping label.','notice amber'));
  const refresh=action('Check saved label status',async()=>{if(busy)return;setBusy(true);try{const value=await api('/api/shipments/'+job.id,undefined,'GET');labelToolUncertain.delete(job.id);reprintIntents.delete(job.id);renderJob(value);setError('');}catch(error){setError(errorMessage(error));}finally{setBusy(false);}});refresh.id='saved-label-status';details.append(refresh);
  if(labelToolUncertain.has(job.id)){details.open=true;details.prepend(node('p','The last reply was interrupted. Check the saved status, printer and Windows queue before another copy. Nothing repeats automatically.','notice amber'));}
  area.append(details);
}

function renderUnusedPostageTool(area,count){
  const controls=node('details',undefined,'job-tools manager-tools label-void');controls.id='unused-postage-tools';controls.append(node('summary','Request a label refund'));
  if(unconfirmedRefunds.has(job.id)){
    const id=job.id;
    controls.open=true;
    controls.append(node('p','The reply was interrupted. Check the saved request before sending another or using these labels.','notice amber'),action('Check saved refund request',()=>loadJob(id,{showRefund:true})));
    area.append(controls);return;
  }
  if(job.kind==='untracked_postage'){controls.append(node('p','Automatic refunds are not supported for this letter or large-envelope postage. Ask the owner to check the original account policy. A misprinted label does not automatically create a refund.','notice amber'));area.append(controls);return;}
  if(job.carrier==='dhl'&&job.provider!=='easypost'){controls.append(node('p','DHL cancellation is handled in the MyDHL account or by DHL support. ToughShip cannot cancel a MyDHL label automatically. Check the shipment and billing there.','checkout-next-step'));const link=node('a','Open MyDHL account','website-link full-width');link.href=WEBSITE_CARRIERS.dhl.url;link.target='_blank';link.rel='noopener noreferrer';controls.append(link);area.append(controls);return;}
  if(!context().state?.manager?.unlocked){controls.append(node('p','An owner checks unused postage before sending a cancellation request.','checkout-next-step'));renderInlineUnlock(controls,focusPostageRefund);area.append(controls);return;}
  controls.append(node('p',count>1?'The refund request covers all '+count+' labels. The customer’s payment stays on the original receipt.':'This requests a postage credit from the carrier. The customer’s payment stays on the original receipt.','checkout-next-step'));
  const unused=checkbox(count>1?'All boxes are still in the store and have never been handed to a carrier.':'The box is still in the store and has never been handed to a carrier.'),account=checkbox('I checked the original carrier account and removed or destroyed every printed label.'),reasonLabel=node('label','Why is this postage unused?'),reason=node('select');reason.id='unused-postage-reason';for(const[value,label]of [['','Choose a reason'],['Customer cancelled before carrier pickup','Customer cancelled the shipment'],['Incorrect address before carrier pickup','The address needs to be changed'],['Incorrect service before carrier pickup','The shipping service needs to be changed'],['other','Another reason']]){const option=node('option',label);option.value=value;reason.append(option);}reasonLabel.append(reason);const otherLabel=node('label','Tell us the reason'),other=node('textarea');other.id='unused-postage-other-reason';other.maxLength=300;other.minLength=10;otherLabel.append(other);otherLabel.hidden=true;
  const send=action(count===1?'Send label refund request':'Request refund for all '+count+' labels',()=>{const text=reason.value==='other'?other.value.trim():reason.value,fingerprint=JSON.stringify({reason:text}),prior=voidIntents.get(job.id);if(!prior||prior.fingerprint!==fingerprint)voidIntents.set(job.id,{fingerprint,requestId:crypto.randomUUID()});return jobAction('void',{requestId:voidIntents.get(job.id).requestId,confirmed:true,unusedConfirmed:unused.input.checked,labelsRemovedConfirmed:account.input.checked,carrierAccountChecked:account.input.checked,reason:text});},'danger-button full-width');send.id='unused-postage-request';const update=()=>{otherLabel.hidden=reason.value!=='other';const text=reason.value==='other'?other.value.trim():reason.value;send.disabled=!unused.input.checked||!account.input.checked||text.length<10||labelToolUncertain.has(job.id)||job.handedOver===true;};for(const input of [unused.input,account.input,reason,other])input.addEventListener('input',update);update();controls.append(unused.wrapper,account.wrapper,reasonLabel,otherLabel,send,node('p','After sending, check the carrier’s response here. If you also owe the customer money, open the original payment receipt.','notice'));if(job.handedOver===true)controls.prepend(node('p','Carrier handover is already recorded. This cannot be treated as unused postage.','notice amber'));area.append(controls);
}

function renderUntrackedPostage(area){
  area.append(node('h3','Check this one original postage label'),node('p','No tracking included. This postage belongs to this individual letter or large envelope. A printed label is not a USPS acceptance scan or a postal counter postmark.','notice'),node('p',job.printStatus==='queued'?'Original postage sent to the Windows queue. Check the physical printer.':job.printStatus==='not_printed'?'The original postage is saved and has not been sent by this workflow.':'The print result needs a physical printer and Windows queue check. Do not buy postage again.','notice amber'));
  const inspected=checkbox('I checked the complete physical postage, recipient, address and all original markings. It fits this one mailpiece and is clear.');inspected.input.checked=!!job.physicalLabelConfirmed;inspected.input.disabled=!!job.physicalLabelConfirmed;const save=action(job.physicalLabelConfirmed?'Postage check saved':'Save postage check',()=>jobAction('confirm',{physicalLabelConfirmed:inspected.input.checked,documentsConfirmed:true}),'primary-button full-width');save.disabled=!inspected.input.checked||!!job.physicalLabelConfirmed;inspected.input.addEventListener('change',()=>{save.disabled=!inspected.input.checked;});area.append(inspected.wrapper,save);
  if(job.printStatus==='not_printed'&&!job.postagePrintStarted&&!job.printProgress&&!job.postageRecovered){area.append(action('Print this saved original postage once',()=>jobAction('print',{}),'secondary-button full-width'));}
  if(!context().state?.manager?.unlocked){const tools=node('details',undefined,'job-tools');tools.append(node('summary','Owner: fix a spoiled or interrupted postage print'));renderInlineUnlock(tools);area.append(tools);return;}
  const details=node('details',undefined,'job-tools manager-tools');details.append(node('summary','Owner: recover a spoiled or interrupted postage print'),node('p','This prints the same purchased postage. It must never pay for a second mailpiece. Check and clear the Windows queue first. Every earlier copy must be spoiled or destroyed and never used.','notice amber'));
  const checked=checkbox('I checked and cleared the printer and Windows queue.'),unused=checkbox('Every earlier copy is spoiled or destroyed and has never been used as postage.'),label=node('label','Reason for printing this same postage again'),reason=node('textarea');reason.minLength=10;reason.maxLength=300;label.append(reason);let requestId=null;const print=action('Print this same original postage after owner checks',()=>{requestId??=crypto.randomUUID();return jobAction('print',{confirmed:true,printerChecked:checked.input.checked,originalNotUsed:unused.input.checked,reason:reason.value.trim(),requestId});});print.disabled=true;const update=()=>{print.disabled=!checked.input.checked||!unused.input.checked||reason.value.trim().length<10;};for(const input of [checked.input,unused.input,reason])input.addEventListener('input',update);details.append(checked.wrapper,unused.wrapper,label,print);area.append(details);

}

function renderInlineUnlock(area,afterUnlock){
  const panel=node('form',undefined,'manager-recovery');panel.append(node('h3','Unlock manager shipment actions'));
  const label=node('label','Manager PIN or passphrase'),input=document.createElement('input');input.type='password';input.autocomplete='current-password';input.maxLength=128;label.append(input);
  const submit=node('button','Unlock this shipment’s manager actions','primary-button full-width');submit.type='submit';
  panel.append(label,submit,node('p','Owner settings lock after 30 minutes without activity. Closing this window locks owner access.','checkout-small'));
  panel.addEventListener('submit',async event=>{event.preventDefault();if(busy)return;setError('');setBusy(true);try{await api('/api/unlock',{pin:input.value});input.value='';inlineManager=true;await refreshConnectedState();renderJob(job);afterUnlock?.();}catch(error){input.value='';setError(errorMessage(error));}finally{setBusy(false);}});
  area.append(panel);
}

function renderRecovery(area){
  if(job.recoveryTrackingNumbers?.length){area.append(node('h3','Tracking references requiring a carrier check'),node('p','These references came from an interrupted response. Their box mapping and shipment status have not been verified. Check every reference in the actual carrier account.','notice amber'));const candidates=node('ul',undefined,'tracking-list');for(const reference of job.recoveryTrackingNumbers)candidates.append(node('li',reference));area.append(candidates);}
  area.append(node('p','Do not buy another label for this package. Check the carrier account using the saved job reference or tracking number. Do not assume that an interrupted request failed.','notice amber'));
  if(job.carrierReference){const reference=node('div',undefined,'checkout-summary');reference.append(node('strong','Carrier reference'),node('b',job.carrierReference),action('Copy carrier reference',()=>copyText(job.carrierReference,'Carrier reference copied. Use it to check the actual carrier account.'),'secondary-button'));area.append(reference);}
  if(!context().state?.manager?.unlocked){renderInlineUnlock(area);return;}
  if(job.provider==='easypost'&&['purchasing','purchase_unknown'].includes(job.status)){
    const recovery=node('section',undefined,'manager-recovery');recovery.append(node('h3','Retrieve the original labels'),node('p','Ask EasyPost for this saved shipment’s original label files. This does not buy postage or send anything to the printer. After recovery, check the Windows queue before printing a saved label.','checkout-small'));
    const checked=checkbox('I want to retrieve the original labels for this saved shipment.');const recover=action('Retrieve original labels',()=>jobAction('recover',{confirmed:checked.input.checked}),'secondary-button full-width');recover.id='recover-original-labels';recover.disabled=true;checked.input.addEventListener('change',()=>{recover.disabled=!checked.input.checked;});recovery.append(checked.wrapper,recover);area.append(recovery);
  }
  const group=node('div',undefined,'manager-recovery');group.append(node('h3','Record the original account result'),node('p','Use the account that created this saved shipment. A missing result or 404 under a replacement key is not proof that no label or charge exists. This is an owner-reported account check, not an automatic carrier confirmation.','notice amber'));if(job.originalSource){group.append(node('p','Original source: '+job.originalSource.provider+' · '+job.originalSource.accountReference+(job.originalSource.carrierReference?' · '+job.originalSource.carrierReference:''),'checkout-small'));}
  const label=node('label','What did you confirm?'),outcome=document.createElement('select');outcome.append(new Option('Choose the verified outcome',''),new Option('No shipment or charge was created','not_created'),new Option('Shipment handled on carrier website','handled_on_carrier'));label.append(outcome);
  const noteLabel=node('label','What did the carrier account show? (at least 10 characters)'),note=document.createElement('textarea');note.maxLength=300;note.rows=3;noteLabel.append(note);const confirmed=checkbox('I checked the original saved carrier account and every box or tracking reference. A missing result under another key is not my proof.');
  const save=action('Save account check and clear purchase hold',()=>jobAction('resolve',{outcome:outcome.value,note:note.value.trim(),confirmed:confirmed.input.checked,originalSourceBinding:job.originalSource?.sourceBinding,originalAccountChecked:confirmed.input.checked,allBoxesAndTrackingChecked:confirmed.input.checked,newKeyLookupIsNotProof:confirmed.input.checked}),'primary-button full-width');const update=()=>{save.disabled=!outcome.value||note.value.trim().length<10||!confirmed.input.checked;};outcome.addEventListener('change',update);note.addEventListener('input',update);confirmed.input.addEventListener('change',update);update();group.append(label,noteLabel,confirmed.wrapper,save);area.append(group);
}

function createPrinterSetup(){
  const section=node('section',undefined,'shipping-setup');section.id='shipping-setup';section.setAttribute('aria-labelledby','shipping-setup-title');
  section.append(template(`<h3 id="shipping-setup-title">Automatic label printing — manager setup</h3><p class="field-hint">Works with Zebra ZPL, Star Micronics (mC-Label / TSP700 / TSP800), Epson (ColorWorks / TM-L90 / TM-L100), Rollo, DYMO, Brother, and any physical 4 × 6 Windows label printer. Complete carrier approvals and one physical test before staff buy postage.</p><div id="printer-setup-error" class="field-error" role="alert"></div><form id="shipping-setup-form"><label>4 × 6 label printer in Windows<select id="printer-queue"><option value="">Checking Windows printers…</option></select></label><button type="button" id="load-printers" class="text-button">Refresh printer list</button><label>Printer resolution — match the printer or driver<select id="printer-dpi"><option value="203">203 DPI</option><option value="300">300 DPI</option></select></label><label>Label print mode<select id="printer-label-protocol"><option value="auto">Auto-detect from driver (Recommended)</option><option value="zpl">ZPL Direct (Zebra &amp; ZPL emulation)</option><option value="windows-gdi">Windows Driver (Star, Epson, Rollo, DYMO, Brother, Any)</option><option value="star-raster">Star Raster (TSP800II / TSP700II / mC-Label RAW)</option><option value="escpos-raster">ESC/POS Raster (Epson TM-L90 / TM-L100 RAW)</option><option value="tspl">TSPL Direct (Rollo / TSC / MUNBYN RAW)</option></select></label><label class="checkbox-label"><input id="stock-confirmed" type="checkbox"> I installed 4 × 6 inch label stock and selected the matching Windows printer driver and resolution.</label><fieldset class="carrier-approval"><legend>Approved carrier shipping accounts</legend><p class="field-hint">Enable only carriers whose production shipping API access and label requirements the business has approved. Rate access alone does not prove shipping approval.</p><div id="shipping-carriers"></div></fieldset><label class="checkbox-label"><input id="dhl-fit-approved" type="checkbox"> DHL’s compact label format has been approved and physically checked for this 4 × 6 printer.</label><label class="checkbox-label"><input id="usps-postage-fit-approved" type="checkbox"> I reviewed and physically accepted the actual USPS untracked 4 × 6 postage format on this 203 DPI label printer. The full postage must fit the mailpiece; no scaling or cropping is allowed.</label><p class="field-hint">ZPL queues send unchanged carrier ZPL; Star, Epson, Rollo, DYMO, Brother and Windows Driver queues automatically print carrier-native 4 × 6 PNG labels.</p><button type="submit" class="secondary-button full-width" id="save-printing">Save label setup</button></form><div class="printer-test"><strong id="printer-verified-status">Physical printer test not confirmed.</strong><p class="field-hint">After saving, print one test label. Inspect its size, complete border and clear text at the actual printer.</p><button type="button" id="print-test-label" class="secondary-button full-width">Print one test label (no postage)</button><label class="checkbox-label"><input id="test-inspected" type="checkbox" disabled> I checked the latest physical test: 4 × 6 inches, complete border, correct orientation and clear text.</label><button type="button" id="confirm-printer-test" class="primary-button full-width" disabled>Confirm physical printer test</button><p id="printer-test-message" role="status"></p></div>`));
  $('manager-lock').before(section);
  for(const[id,name]of Object.entries(NAMES)){const entry=checkbox(name);entry.input.dataset.shippingCarrier=id;$('shipping-carriers').append(entry.wrapper);}
  $('shipping-carriers').append(node('p','USPS automatic purchases require an approved CONTRACT quote and EPS payment authorization. Retail and Commercial USPS quotes are completed on the USPS website.','field-hint'));
  $('load-printers').addEventListener('click',loadPrinters);
  const printerHelp=node('details',undefined,'printer-help');printerHelp.id='printer-discovery-help';printerHelp.append(node('summary','My label printer is missing from the list'),node('p','1. Keep the printer powered on and connected via USB or network to this PC. 2. Install the official Windows driver (Zebra Setup Utilities ZPL driver, Star Windows Software for TSP/mC-Label, Epson APD / ColorWorks Windows driver, or Rollo/DYMO/Brother driver). 3. Return here and choose Refresh printer list. ToughShip lists installed physical Windows printer queues.','field-hint'));const instructions=node('a','Open Zebra’s Windows setup instructions');instructions.href='https://support.zebra.com/article/000020331';instructions.target='_blank';instructions.rel='noopener noreferrer';printerHelp.append(instructions);$('load-printers').after(printerHelp);
  let printerPanelVisible=false;const observePrinterPanel=()=>{const manager=$('manager-dialog'),visible=manager?.open&&manager.dataset.settingsTask==='shipping-printer'&&context().state?.manager?.unlocked===true;if(visible&&!printerPanelVisible){printerPanelVisible=true;loadPrinters();}else if(!visible)printerPanelVisible=false;};const printerPanelObserver=new MutationObserver(observePrinterPanel);printerPanelObserver.observe($('manager-dialog'),{attributes:true,attributeFilter:['open','data-settings-task']});
  $('printer-queue').addEventListener('change',()=>{const p=printers.find(p=>p.name===$('printer-queue').value);const resolvedDpi=p?.dpi||p?.effectiveDpi;if(resolvedDpi)$('printer-dpi').value=String(resolvedDpi);if($('printer-label-protocol'))$('printer-label-protocol').value='auto';latestTest=null;testRequestId=null;$('test-inspected').disabled=true;$('test-inspected').checked=false;$('confirm-printer-test').disabled=true;});
  $('printer-dpi').addEventListener('change',()=>{latestTest=null;testRequestId=null;$('test-inspected').disabled=true;$('confirm-printer-test').disabled=true;});
  $('printer-label-protocol')?.addEventListener('change',()=>{latestTest=null;testRequestId=null;$('test-inspected').disabled=true;$('confirm-printer-test').disabled=true;});
  $('shipping-setup-form').addEventListener('submit',async event=>{event.preventDefault();if(setupBusy)return;if(!$('stock-confirmed').checked){$('printer-setup-error').textContent='Confirm the actual label stock, driver and resolution first.';return;}const enabled=[...document.querySelectorAll('[data-shipping-carrier]:checked')].map(input=>input.dataset.shippingCarrier);setupBusy=true;$('save-printing').disabled=true;try{testRequestId=null;const protoVal=$('printer-label-protocol')?.value||'auto';await api('/api/shipping/setup',{printerName:$('printer-queue').value,dpi:Number($('printer-dpi').value),widthInches:4,heightInches:6,...(protoVal!=='auto'?{labelProtocol:protoVal}:{}),enabledCarriers:enabled,dhl4x6Validated:$('dhl-fit-approved').checked,uspsUntracked4x6Validated:$('usps-postage-fit-approved').checked});await refreshConnectedState();$('printer-test-message').textContent='Label setup saved. Print and inspect the test before buying postage.';$('printer-setup-error').textContent='';}catch(error){$('printer-setup-error').textContent=errorMessage(error);}finally{setupBusy=false;$('save-printing').disabled=false;renderPrinterSetup();}});
  $('print-test-label').addEventListener('click',async()=>{if(setupBusy||!confirm('Print exactly one 4 × 6 test label on the selected label printer? This uses one label and buys no postage.'))return;setupBusy=true;$('print-test-label').disabled=true;testRequestId??=crypto.randomUUID();latestTest=null;$('test-inspected').disabled=true;$('confirm-printer-test').disabled=true;try{const result=await api('/api/printer/test',{confirmed:true,requestId:testRequestId},'POST',{timeoutMs:120000});latestTest=result.test;testRequestId=null;$('printer-test-message').textContent=`${result.message} Windows job ${result.test.windowsJobId}.`;$('test-inspected').disabled=false;$('test-inspected').checked=false;await refreshConnectedState();}catch(error){$('printer-setup-error').textContent=`${errorMessage(error)} Check the Windows queue and physical printer before printing another test.`;}finally{setupBusy=false;renderPrinterSetup();}});
  $('test-inspected').addEventListener('change',()=>{$('confirm-printer-test').disabled=!latestTest||!$('test-inspected').checked;});
  $('confirm-printer-test').addEventListener('click',async()=>{if(setupBusy||!latestTest||!$('test-inspected').checked)return;setupBusy=true;try{await api('/api/printer/confirm',{confirmed:true,testId:latestTest.id});await refreshConnectedState();$('printer-test-message').textContent='Physical test confirmed. Approved production carriers can now buy and print labels.';document.dispatchEvent(new CustomEvent('shipsimple:setup-task-saved',{detail:{key:'printer'}}));}catch(error){$('printer-setup-error').textContent=errorMessage(error);}finally{setupBusy=false;renderPrinterSetup();}});
}

async function loadPrinters(){
 if(setupBusy)return;setupBusy=true;$('load-printers').disabled=true;$('load-printers').textContent='Checking Windows printers…';$('printer-setup-error').textContent='';let chosen='',dpi;
 try{const previous=$('printer-queue').value,data=await api('/api/printers',undefined,'GET');await refreshConnectedState({invalidateQuotes:false});if(!context().state?.manager?.unlocked)return;printers=Array.isArray(data.printers)?data.printers:[];const saved=context().state.shipping?.printerName,select=$('printer-queue');select.replaceChildren(new Option(printers.length?'Choose this PC’s label printer':'No Windows printer found',''));for(const printer of printers){const choice=printerChoice(printer),option=new Option(choice.label,printer.name);option.disabled=!choice.usable;select.append(option);}const usable=printers.filter(p=>printerChoice(p).usable);chosen=usable.find(p=>p.name===previous)?.name||usable.find(p=>p.name===saved)?.name||(usable.length===1?usable[0].name:'');const chosenPrinter=usable.find(p=>p.name===chosen);dpi=chosenPrinter?.dpi||chosenPrinter?.effectiveDpi;if(!usable.length)$('printer-setup-error').textContent=printers.some(p=>p.isZebra||p.isStar||p.isEpson)?'A printer was found, but its Windows driver or resolution needs attention. The printer list explains what is missing.':'Windows has not listed a usable physical label printer on this register. Connect your Zebra, Star, Epson, Rollo, DYMO, or Brother printer and install its Windows driver, then choose Refresh printer list.';
 }catch(error){$('printer-setup-error').textContent=errorMessage(error);$('printer-queue').replaceChildren(new Option('Choose Refresh printer list to try again',''));}finally{setupBusy=false;$('load-printers').disabled=false;$('load-printers').textContent='Refresh printer list';renderPrinterSetup();if(chosen){$('printer-queue').value=chosen;if(dpi)$('printer-dpi').value=String(dpi);}}
}
function renderPrinterSetup(){if(!$('shipping-setup'))return;const c=context(),s=c.state?.shipping||{};$('shipping-setup').hidden=!c.state?.manager?.configured||!c.state?.manager?.unlocked;const select=$('printer-queue');if(s.printerName&&!Array.from(select.options).some(option=>option.value===s.printerName))select.append(new Option(`${s.printerName} · saved printer`,s.printerName));select.value=s.printerName||'';$('printer-dpi').value=String(s.dpi||203);if($('printer-label-protocol'))$('printer-label-protocol').value=s.labelProtocol||'auto';document.querySelectorAll('[data-shipping-carrier]').forEach(input=>{input.checked=!!s.enabledCarriers?.includes(input.dataset.shippingCarrier);});$('dhl-fit-approved').checked=!!s.dhl4x6Validated;$('usps-postage-fit-approved').checked=!!s.uspsUntracked4x6Validated;$('printer-verified-status').textContent=s.verified?'Physical printer test confirmed ✓':'Physical printer test not confirmed.';$('print-test-label').disabled=!s.printerName||setupBusy;}

if(context().state)initialize();

export {loadJob as openSavedShipment,openHistory};

export const isPrinterSetupBusy=()=>setupBusy;
