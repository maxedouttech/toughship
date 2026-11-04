import {assertPaymentReplyAccess} from './payment-access-context.mjs';
import {samePaidOriginal} from './financial-payment-guards.mjs';
import {rescueReconciliationMarker} from './rescue-review.mjs';
import {createHash,randomUUID} from 'node:crypto';
import {calculateQuote,parseMoneyToCents,validatePackage} from '../dist/quote-core.mjs';
import {normalizeSender} from '../dist/sender-core.mjs';
import {packingPriceSnapshot,publicPackingLines} from './packing.mjs';
import {currentStation,PRIMARY_STATION_ID} from './station-context.mjs';
import {unknownShippingHold,queueUnknownShippingHold,confirmUnknownShippingHold,refreshShippingHold,releaseShippingHold} from './shipping-hold.mjs';

const CARRIERS=['dhl','fedex','ups','usps'];
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const HOSTS={dhl:['mydhl.express.dhl'],fedex:['www.fedex.com'],ups:['www.ups.com','wwwapps.ups.com'],usps:['cns.usps.com','cnsb.usps.com']};
const FIELDS=['destination','country','shipDate','weightLb','weightOz','length','width','height','addressType','packaging','contents','declaredValue','signature','destinationStreet','destinationStreet2','destinationCity','destinationState','contentsKind','customsValue','manufactureCountry'];
const BOX_FIELDS=['weightLb','weightOz','length','width','height','declaredValue'];
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const copy=value=>structuredClone(value);
const money=value=>`${Math.floor(value/100)}.${String(value%100).padStart(2,'0')}`;
export class WebsiteWorkflowError extends Error{constructor(code,message,status=409){super(message);this.name='WebsiteWorkflowError';this.code=code;this.status=status;}}
const fail=(code,message,status)=>{throw new WebsiteWorkflowError(code,message,status);};
function text(value,label,max=100,{required=false}={}){
  if(value===undefined)value='';
  if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f-\u009f<>]/u.test(value))fail('INVALID_WEBSITE_FIELD',`Use ${label} in ${max} characters or fewer as plain text.`,400);
  const result=value.trim().normalize('NFC');if(required&&!result)fail('INVALID_WEBSITE_FIELD',`Enter ${label}.`,400);return result;
}
function cost(value,label){const cents=typeof value==='string'?parseMoneyToCents(value):null;if(cents===null||cents<=0||cents>1000000000)fail('INVALID_WEBSITE_COST',`Enter ${label} as a positive USD amount with up to two decimal places.`,400);return cents;}
function contact(input){
  if(!input||typeof input!=='object'||Array.isArray(input))fail('RECIPIENT_REQUIRED','Enter the recipient name and phone number.',400);
  const result=Object.fromEntries(['name','company','phone','email'].map(key=>[key,text(input[key],`the recipient ${key}`,key==='phone'?30:100)]));
  if(result.name.length<2||!/^\+?[0-9 ()-]{7,30}$/.test(result.phone)||result.phone.replace(/\D/g,'').length<8||result.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email))fail('RECIPIENT_REQUIRED','Enter the recipient name, phone number with area code, and a valid email if used.',400);
  return result;
}
function rawShipment(input){
  if(!input||typeof input!=='object'||Array.isArray(input))fail('INVALID_WEBSITE_SHIPMENT','Complete the package and recipient address before confirming payment.',400);
  if(input.packagingDetails!==undefined)fail('WEBSITE_PACKAGING_UNSUPPORTED','Use automatic shipping for these packaging choices, or finish the labels directly on the carrier website and save the finished shipment. The guided helper cannot safely fill these packaging choices.',400);
  const result={};
  for(const key of FIELDS){if(input[key]===undefined)continue;if(!['string','number'].includes(typeof input[key]))fail('INVALID_WEBSITE_SHIPMENT','Use plain-text shipping details.',400);result[key]=text(String(input[key]),'each shipping field',key==='contents'?500:100);}
  result.country=result.country?.toUpperCase();result.destinationState=result.destinationState?.toUpperCase();result.customsConfirmed=input.customsConfirmed===true;
  const sender=normalizeSender(input.sender);if(sender)result.sender=sender;
  if(input.packages!==undefined){
    if(!Array.isArray(input.packages)||!input.packages.length||input.packages.length>20)fail('INVALID_WEBSITE_SHIPMENT','Use between one and twenty boxes for the same recipient.',400);
    result.packages=input.packages.map(box=>{
      if(!box||typeof box!=='object'||Array.isArray(box))fail('INVALID_WEBSITE_SHIPMENT','Enter the weight and dimensions for every box.',400);
      return Object.fromEntries(BOX_FIELDS.filter(key=>box[key]!==undefined).map(key=>{if(!['string','number'].includes(typeof box[key]))fail('INVALID_WEBSITE_SHIPMENT','Use plain-text box weights and dimensions.',400);return[key,text(String(box[key]),'each box field',100)];}));
    });
  }
  return result;
}
function checkShipment(shipment,settings,now,referenceDay){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:settings.origin.timeZone||'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(part=>[part.type,part.value]));
  const valid=validatePackage(shipment,referenceDay??`${parts.year}-${parts.month}-${parts.day}`);
  if(!valid.valid)fail('INVALID_WEBSITE_SHIPMENT',Object.values(valid.errors)[0]||'Check every box before confirming payment.',400);
  const onlyUnit=/^(?:(?:apt|apartment|suite|ste|unit|floor|fl|room|rm|building|bldg)\.?(?=\s|#|\d)\s*#?\s*[\p{L}\p{N}-]+|#\s*[\p{L}\p{N}-]+|\d+(?:st|nd|rd|th)?\s+(?:floor|fl)\.?)$/iu;
  if(!shipment.destinationStreet||onlyUnit.test(shipment.destinationStreet)||!shipment.destinationCity||!shipment.destination)fail('RECIPIENT_ADDRESS_REQUIRED','Enter the recipient street address, city and postal code. Put the apartment or suite on its own line.',400);
  if(['US','CA'].includes(shipment.country)&&!/^[A-Z]{2}$/.test(shipment.destinationState||''))fail('RECIPIENT_ADDRESS_REQUIRED','Enter the two-letter recipient state or province.',400);
  for(const box of shipment.packages||[shipment])if(box.declaredValue){const value=parseMoneyToCents(box.declaredValue);if(value===null||value>10000000)fail('INVALID_WEBSITE_SHIPMENT','Use a declared value of no more than $100,000 per box.',400);}
  if(shipment.country!=='US'){
    const value=parseMoneyToCents(shipment.customsValue||'');
    if(!shipment.customsConfirmed||!shipment.contents||value===null||value>10000000||(shipment.contentsKind!=='documents'&&(value<=0||!/^[A-Z]{2}$/.test(shipment.manufactureCountry||''))))fail('CUSTOMS_REQUIRED','Complete and confirm the international contents, actual customs value, manufacture country and duties arrangements before confirming payment.',400);
  }
}
function selectedPacking(input=[]){if(!Array.isArray(input)||input.length>100||input.some(line=>!line||typeof line!=='object'||typeof line.itemId!=='string'||!Number.isInteger(line.quantity)||line.quantity<1||line.quantity>1000))fail('INVALID_PACKING_LINES','Choose valid packing items and quantities.',400);return input.map(({itemId,quantity})=>({itemId,quantity}));}
function tracking(input,count){
  if(!Array.isArray(input)||input.length!==count)fail('TRACKING_REQUIRED','Enter one different tracking number for every box.',400);
  const result=input.map(value=>text(value,'each box tracking number',100,{required:true}));
  if(result.some(value=>!/^[A-Za-z0-9][A-Za-z0-9 -]*$/.test(value))||new Set(result.map(value=>value.replace(/[ -]/g,'').toUpperCase())).size!==count)fail('TRACKING_REQUIRED','Each box needs a different tracking number containing letters, numbers, spaces or hyphens.',400);
  return result;
}
function summary(job){const w=job.websiteWorkflow;return{id:job.id,...(job.stationId?{stationId:job.stationId,stationName:job.stationName||''}:{}),...(w.canonicalPayment?{saleId:job.saleId,manualShippingId:job.manualShippingId,receiptNumber:job.receiptNumber,paymentSource:'shipsimple_register'}:{}),revision:w.revision,phase:w.phase,carrier:job.carrier,serviceName:job.serviceName,packageCount:job.packageCount,shippingMode:w.shippingMode,customerTotalCents:job.customerTotalCents,shippingCustomerTotalCents:job.shippingCustomerTotalCents,packingTotalCents:job.packingTotalCents,carrierEstimateCents:job.carrierEstimateCents,staffReportedCarrierCostCents:job.staffReportedCarrierCostCents??null,costDifferenceCents:job.staffReportedCarrierCostCents==null||job.packages.some(box=>!box.purchased)?null:job.staffReportedCarrierCostCents-job.carrierEstimateCents,ticketNumber:job.ticketNumber||'',payment:copy(job.payment),packages:job.packages.map(box=>({...box,purchased:box.purchased===true,carrierCostCents:box.carrierCostCents??null,printed:w.printedBoxes?.[box.sequenceNumber-1]===true})),international:job.shipment.country!=='US',createdAt:job.createdAt,updatedAt:job.updatedAt,message:job.message,documentsConfirmed:job.documentsConfirmed===true,labelSizeConfirmed:w.labelSizeConfirmed===true,printMethod:w.printMethod||null};}
function detail(job){return{...summary(job),shipment:copy(job.shipment),recipientContact:copy(job.recipientContact),packingLines:publicPackingLines(job.packingLines),capture:copy(job.websiteWorkflow.capture||null)};}

/** A durable staff checklist. This service never submits a carrier purchase or a print job. */
export function createWebsiteWorkflow({store,security,getShipmentStore,now=Date.now,paymentLedger}){
  let queue=Promise.resolve();
  const serial=operation=>{const result=queue.then(operation);queue=result.catch(()=>{});return result;};
  const stamp=()=>new Date(now()).toISOString();
  const records=()=>getShipmentStore();
  const get=async id=>{const job=await(await records()).get(id);if(!job?.websiteWorkflow||job.websiteWorkflow.version!==1)fail('WEBSITE_WORKFLOW_NOT_FOUND','This guided shipment was not found.',404);return job;};
  const canonical=job=>job.websiteWorkflow?.canonicalPayment===true;
  const assertStation=job=>{if(canonical(job)&&(job.stationId||PRIMARY_STATION_ID)!==currentStation().stationId)fail('WEBSITE_STATION_REQUIRED','Continue this paid shipment at the register that collected its payment.');};
  async function canonicalProof(job,session){if(!canonical(job))return null;assertStation(job);if(typeof paymentLedger?.getPaidManualContinuation!=='function')fail('REGISTER_PAID_SALE_REQUIRED','The original register payment must be checked before continuing.');const proof=await paymentLedger.getPaidManualContinuation(job.saleId,job.manualShippingId,session);if(proof.bindingFingerprint!==job.websiteWorkflow.paidBindingFingerprint||proof.manualId!==job.id||proof.customerTotalCents!==job.customerTotalCents)fail('REGISTER_PAID_SALE_REQUIRED','This guide no longer matches its exact paid receipt.');proof.assertCurrent();return proof;}
  const clearHold=async id=>{const jobs=await records(),all=await jobs.listAll(),unknown=[];for(const item of all.filter(row=>row.id!==id&&row.source==='website'&&row.status==='website_in_progress')){const job=await jobs.get(item.id);if(job?.websiteWorkflow?.phase==='purchase_unknown')unknown.push({id:job.id,at:job.createdAt,carrier:job.carrier,pendingUnknown:false});}return store.update(data=>releaseShippingHold(data,id,{unknown}));};
  async function reconcileTerminalHold(){
    const hold=store.read().shippingHold;
    if(hold?.type!=='website_workflow'||!UUID.test(hold.id||''))return;
    let job;try{job=await(await records()).get(hold.id);}catch{return;}
    const w=job?.websiteWorkflow;if(!w||w.version!==1||job.source!=='website'||job.payment?.confirmed!==true)return;
    const cancelled=w.phase==='cancelled'&&job.status==='website_cancelled'&&(job.payment.refundAttested===true||canonical(job))&&typeof w.cancellationNote==='string'&&w.cancellationNote.trim().length>=10;
    const completed=w.phase==='completed'&&job.status==='external_completed'&&job.externalCompletionConfirmed===true&&job.physicalLabelConfirmed===true&&job.documentsConfirmed===true&&Number.isInteger(job.packageCount)&&job.packageCount>=1&&job.packageCount<=20&&Array.isArray(job.packages)&&job.packages.length===job.packageCount&&job.packages.every((box,index)=>box.sequenceNumber===index+1&&box.purchased===true&&typeof box.trackingNumber==='string'&&box.trackingNumber.trim())&&new Set(job.packages.map(box=>box.trackingNumber)).size===job.packageCount&&Array.isArray(w.printedBoxes)&&w.printedBoxes.length===job.packageCount&&w.printedBoxes.every(value=>value===true);
    if(!cancelled&&!completed)return;
    // The terminal record is already durable. Repair only its matching leftover
    // reservation; an unknown, missing or unreadable purchase remains held.
    await clearHold(job.id);
  }
  const active=async({all:includeAll=false}={})=>{await reconcileTerminalHold();const all=await(await records()).listAll();const values=[];for(const item of all.filter(item=>item.source==='website'&&item.status==='website_in_progress')){const job=await get(item.id);if(includeAll||!canonical(job)||job.stationId===currentStation().stationId)values.push(job);}return values;};
  const assertPolicy=()=>{const data=store.read();if(data.restoreReviewRequired)fail('RESTORE_REVIEW_REQUIRED','A manager must review restored records and carrier accounts before another shipment can be bought.');if(data.maintenanceRestorePending)fail('RESTORE_RESTART_REQUIRED','Restart ShipSimple to complete the staged recovery before continuing.');};
  async function assertHold(job,{recordUnknown=false,proof}={}){await store.update(data=>{proof?.assertCurrent();const marker=canonical(job)&&unknownShippingHold(data,job.id);if(marker&&job.websiteWorkflow.phase!=='purchase_unknown'&&!recordUnknown)fail('WEBSITE_ACCOUNT_CHECK_REQUIRED','This shipment has an unfinished carrier-result check. Open its paid receipt and Continue shipping labels to recover that check.');if(data.shippingHold&&data.shippingHold.id!==job.id){if(canonical(job)&&recordUnknown)return;fail('PURCHASE_ON_HOLD','Another shipment needs a carrier-account check before continuing.');}if(!canonical(job)||job.websiteWorkflow.phase==='purchase_unknown')refreshShippingHold(data,{id:job.id,at:job.createdAt,carrier:job.carrier,type:'website_workflow'});});}
  async function settleCanonical(job,session){if(!canonical(job)||!['completed','cancelled'].includes(job.websiteWorkflow.phase))return;await paymentLedger.finishManualContinuation(job.saleId,job.manualShippingId,session,{cancelled:job.websiteWorkflow.phase==='cancelled'});}
  async function startPaidManual(payload,session){
    if(!payload||Object.keys(payload).some(key=>!['saleId','manualId'].includes(key))||!UUID.test(payload.saleId||'')||!UUID.test(payload.manualId||''))fail('REGISTER_MANUAL_CONTINUATION_REQUIRED','Open the exact saved receipt before continuing its shipping labels.',400);
    if(typeof paymentLedger?.getPaidManualContinuation!=='function'||typeof paymentLedger.reserveManualContinuation!=='function')fail('REGISTER_PAID_SALE_REQUIRED','The original register payment must be connected before continuing.');
    assertPolicy();const saleId=payload.saleId.toLowerCase(),manualId=payload.manualId.toLowerCase();let proof=await paymentLedger.getPaidManualContinuation(saleId,manualId,session);const jobs=await records();let existing=await jobs.get(manualId);
    proof.assertCurrent();
    if(existing){if(!canonical(existing)||existing.saleId!==saleId||existing.manualShippingId!==manualId||existing.websiteWorkflow.paidBindingFingerprint!==proof.bindingFingerprint)fail('REGISTER_MANUAL_SHIPPING_ALREADY_USED','This payment already belongs to another saved shipment. Open that record.');assertStation(existing);if(['completed','cancelled'].includes(existing.websiteWorkflow.phase)){await settleCanonical(existing,session);await clearHold(existing.id);}else{if(unknownShippingHold(store.read(),existing.id)&&existing.websiteWorkflow.phase!=='purchase_unknown'){existing=await jobs.update(existing.id,job=>{proof.assertCurrent();job.websiteWorkflow.phase='purchase_unknown';job.websiteWorkflow.revision++;job.message='A saved carrier-result check was interrupted. Check the carrier account before buying any label.';return job;});await store.update(data=>confirmUnknownShippingHold(data,existing.id));}await assertHold(existing,{proof,recordUnknown:existing.websiteWorkflow.phase==='purchase_unknown'});}return detail(existing);}
    if(proof.fulfillmentStatus==='completed')fail('REGISTER_MANUAL_SHIPPING_ALREADY_USED','This carrier website shipment is already completed. Open its saved record.');
    const all=await active({all:true});if(all.some(job=>!canonical(job)||job.stationId===currentStation().stationId))fail('WEBSITE_WORKFLOW_ACTIVE','Finish this register’s current carrier website shipment before starting another.');
    if(store.read().shippingHold||all.some(job=>job.websiteWorkflow.phase==='purchase_unknown')||(await jobs.listAll()).some(item=>['purchasing','purchase_unknown'].includes(item.status)||item.storageStatus==='incomplete'))fail('PURCHASE_ON_HOLD','A carrier purchase or uncertain result needs checking before continuing.');
    const shipment=copy(proof.rawShipment),recipientContact=contact(shipment.recipientContact);delete shipment.recipientContact;shipment.origin=proof.origin.postalCode;shipment.originDetails=copy(proof.origin);
    // A paid receipt must remain reachable for reconciliation/refund after its
    // original ship date. Eligibility for filling or buying is checked below.
    checkShipment(shipment,{origin:proof.origin},now(),shipment.shipDate);
    if(!CARRIERS.includes(proof.carrier)||!Number.isSafeInteger(proof.customerTotalCents)||proof.customerTotalCents<=0)fail('REGISTER_PAID_SALE_REQUIRED','The original paid carrier shipment could not be confirmed.');
    await paymentLedger.reserveManualContinuation(saleId,manualId,session);const reserved=await paymentLedger.getPaidManualContinuation(saleId,manualId,session);samePaidOriginal(proof,reserved);proof=reserved;proof.assertCurrent();assertPolicy();
    const at=stamp(),job={id:manualId,quoteId:'website-paid:'+manualId,stationId:proof.stationId,stationName:proof.stationName,source:'website',carrier:proof.carrier,status:'website_in_progress',createdAt:at,updatedAt:at,saleId,receiptNumber:proof.receiptNumber,manualShippingId:manualId,paymentSource:'shipsimple_register',ticketNumber:proof.receiptNumber,serviceName:proof.serviceName,recipientContact,recipientName:recipientContact.name,shipment,packageCount:shipment.packages?.length||1,customerTotalCents:proof.customerTotalCents,shippingCustomerTotalCents:proof.shippingCustomerTotalCents,packingTotalCents:proof.packingTotalCents,packingCostCents:null,packingLines:proof.packingLines,packingCatalogRevision:proof.packingCatalogRevision,carrierEstimateCents:proof.carrierCostCents,carrierChargeCents:null,staffReportedCarrierCostCents:null,payment:{confirmed:true,totalCents:proof.customerTotalCents,confirmedAt:at,source:'shipsimple_register',saleId},labels:[],documents:[],printStatus:'not_printed',externalCompletionConfirmed:false,physicalLabelConfirmed:false,documentsConfirmed:false,trackingNumber:null,message:'The exact register payment is saved. Review the frozen shipment on the carrier website before buying labels once.',warnings:['The saved register receipt verifies customer payment. Carrier purchases, costs and physical labels are reported and checked by staff on the carrier website.'],websiteWorkflow:{version:1,canonicalPayment:true,paidBindingFingerprint:proof.bindingFingerprint,phase:'review',revision:1,shippingMode:null,inputFingerprint:proof.bindingFingerprint,capture:null},events:[{at,action:'website_register_payment_verified',status:'website_in_progress'}]};
    job.packages=Array.from({length:job.packageCount},(_,index)=>({sequenceNumber:index+1,trackingNumber:null,purchased:false,carrierCostCents:null}));proof.assertCurrent();if(store.read().shippingHold)fail('PURCHASE_ON_HOLD','Another carrier purchase needs checking before this guide can start.');return detail(await jobs.create(job,{authorizeNow:()=>{proof.assertCurrent();return true;}}));
  }
  async function redirectPaidStart(payload,session){
    if(typeof paymentLedger?.findPaidManualContinuation!=='function')fail('REGISTER_PAID_SALE_REQUIRED','Open the original paid register receipt to continue shipping. Do not collect payment again for an existing receipt.');
    const shipment=copy(payload?.shipment),recipientContact=contact(payload?.recipientContact),recipe={carrier:payload?.carrier,serviceName:text(payload?.serviceName,'the carrier service name',100,{required:true}),carrierCostCents:cost(payload?.carrierCostUSD,'the complete carrier quote'),shipment,recipientContact,packingLines:selectedPacking(payload?.packingLines),packingCatalogRevision:payload?.packingCatalogRevision,allBoxesConfirmed:true},paid=await paymentLedger.findPaidManualContinuation(recipe);
    if(!paid?.paid||!UUID.test(paid.saleId||'')||!UUID.test(paid.manualId||''))fail('REGISTER_PAID_SALE_REQUIRED','Take payment in Register if this shipment is unpaid, then open its saved receipt. Do not collect payment again for an existing receipt.');
    if(payload.expectedCustomerTotalCents!==paid.shippingSubtotalCents)fail('WEBSITE_PRICE_CHANGED','The displayed amount differs from the saved paid shipment. Open its original register receipt.');
    return startPaidManual({saleId:paid.saleId,manualId:paid.manualId},session);
  }
  async function start(payload){
    await reconcileTerminalHold();
    assertPolicy();
    if(!UUID.test(payload.requestId||''))fail('INVALID_WEBSITE_REQUEST','Use the saved request ID for this guided shipment.',400);
    if(!CARRIERS.includes(payload.carrier))fail('INVALID_WEBSITE_CARRIER','Choose DHL, FedEx, UPS or USPS.',400);
    if(payload.paymentConfirmed!==true)fail('PAYMENT_REQUIRED','Confirm that the exact customer total has been paid in Silver before continuing to buy labels.',400);
    const shipment=rawShipment(payload.shipment),recipientContact=contact(payload.recipientContact),serviceName=text(payload.serviceName,'the carrier service name',100,{required:true}),ticketNumber=text(payload.ticketNumber,'the Silver ticket number',64),carrierEstimateCents=cost(payload.carrierCostUSD,'the complete carrier quote'),packingLines=selectedPacking(payload.packingLines);
    if(!Number.isSafeInteger(payload.expectedCustomerTotalCents)||payload.expectedCustomerTotalCents<=0)fail('INVALID_WEBSITE_TOTAL','Review the exact total paid in Silver.',400);
    const key=`website-workflow:${payload.requestId.toLowerCase()}`,inputFingerprint=hash({carrier:payload.carrier,serviceName,shipment,recipientContact,ticketNumber,carrierEstimateCents,expectedCustomerTotalCents:payload.expectedCustomerTotalCents,packingLines,packingCatalogRevision:payload.packingCatalogRevision??null}),jobs=await records(),existing=await jobs.findByQuoteId(key);
    if(existing){if(existing.websiteWorkflow?.inputFingerprint!==inputFingerprint)fail('WEBSITE_REQUEST_CONFLICT','This paid shipment was already started with different details. Resume the saved shipment instead of buying another label.');if(!['completed','cancelled'].includes(existing.websiteWorkflow.phase))await assertHold(existing);else await clearHold(existing.id);return detail(existing);}
    if((await active({all:true})).length)fail('WEBSITE_WORKFLOW_ACTIVE','Finish or resume the current paid shipment before starting another one.');
    const all=await jobs.listAll();if(all.some(item=>['purchasing','purchase_unknown'].includes(item.status)||item.storageStatus==='incomplete'))fail('PURCHASE_ON_HOLD','A previous purchase or incomplete record needs a carrier-account check first.');
    const settings=store.read().settings;if(!settings?.configured)fail('SETUP_REQUIRED','Finish Store setup before confirming customer payment.',400);
    shipment.origin=settings.origin.postalCode;shipment.originDetails=copy(settings.origin);checkShipment(shipment,settings,now());
    const price=calculateQuote(carrierEstimateCents,settings.markupPercent,parseMoneyToCents(settings.flatFee)),packing=packingPriceSnapshot(packingLines,store);
    if(!price)fail('SETUP_REQUIRED','Review the protected store markup and handling fee.',400);
    const customerTotalCents=price.totalCents+packing.packingTotalCents;
    if(packingLines.length&&payload.packingCatalogRevision!==packing.catalogRevision)fail('PACKING_CATALOG_CHANGED','Packing prices changed. Review the total before confirming payment.');
    if(customerTotalCents!==payload.expectedCustomerTotalCents)fail('WEBSITE_PRICE_CHANGED','The carrier quote, packing charges or store pricing changed. Check the exact total paid in Silver before continuing.');
    const id=randomUUID(),at=stamp(),job={id,quoteId:key,source:'website',carrier:payload.carrier,status:'website_in_progress',createdAt:at,updatedAt:at,ticketNumber,serviceName,recipientContact,recipientName:recipientContact.name,shipment,packageCount:shipment.packages?.length||1,customerTotalCents,shippingCustomerTotalCents:price.totalCents,packingTotalCents:packing.packingTotalCents,packingCostCents:packing.packingCostCents,packingLines:packing.lines,packingCatalogRevision:packing.catalogRevision,carrierEstimateCents,carrierChargeCents:null,staffReportedCarrierCostCents:null,payment:{confirmed:true,totalCents:customerTotalCents,confirmedAt:at},pricingRule:{markupPercent:settings.markupPercent,flatFee:settings.flatFee},labels:[],documents:[],printStatus:'not_printed',externalCompletionConfirmed:false,physicalLabelConfirmed:false,documentsConfirmed:false,trackingNumber:null,message:'Payment recorded by staff. Review the prepared shipment on the carrier website before buying labels.',warnings:['Silver payment, carrier purchase, cost and physical printing are confirmed by staff. They are not verified by Silver or a carrier API.'],websiteWorkflow:{version:1,phase:'review',revision:1,shippingMode:null,inputFingerprint,capture:null},events:[{at,action:'website_payment_confirmed',status:'website_in_progress'}]};
    job.packages=Array.from({length:job.packageCount},(_,index)=>({sequenceNumber:index+1,trackingNumber:null,purchased:false,carrierCostCents:null}));
    await store.update(data=>{assertPolicy();if(data.shippingHold)fail('PURCHASE_ON_HOLD','Another shipment needs a carrier-account check before continuing.');if(JSON.stringify(data.settings)!==JSON.stringify(settings))fail('WEBSITE_PRICE_CHANGED','Store settings changed. Review the total again before continuing.');const latest=packingPriceSnapshot(packingLines,data);if(latest.catalogRevision!==packing.catalogRevision)fail('PACKING_CATALOG_CHANGED','Packing prices changed. Review payment before continuing.');data.shippingHold={id,carrier:payload.carrier,at,type:'website_workflow'};});
    // If saving fails after the reservation, the durable hold deliberately remains.
    return detail(await jobs.create(job));
  }
  async function act(id,payload,session){
    const job=await get(id),proof=await canonicalProof(job,session),w=job.websiteWorkflow,action=text(payload.action,'the guided action',30,{required:true}),actionKey=hash(payload);
    if(canonical(job)&&(['review','purchase','purchase_box','resolve_box'].includes(action)||action==='resolve'&&payload.purchased===true))checkShipment(job.shipment,{origin:job.shipment.originDetails},now());
    if(action==='cancel')security.requireManager(session);
    if(!Number.isSafeInteger(payload.expectedRevision)||payload.expectedRevision<1)fail('WEBSITE_REVISION_REQUIRED','Reload the saved guided shipment before continuing.',400);
    if(payload.expectedRevision!==w.revision){if(w.lastActionKey===actionKey){if(['completed','cancelled'].includes(w.phase)){await settleCanonical(job,session);await clearHold(id);}return detail(job);}fail('WEBSITE_WORKFLOW_CHANGED','This guided shipment changed in another window. Reload it and check the current step.');}
    if(['completed','cancelled'].includes(w.phase)){if(action==='finish'&&w.phase==='completed'||action==='cancel'&&w.phase==='cancelled'){await settleCanonical(job,session);await clearHold(id);return detail(job);}fail('WEBSITE_WORKFLOW_COMPLETE','This shipment is already closed. Use its history record to view the saved result.');}
    assertPolicy();await assertHold(job,{recordUnknown:action==='uncertain',proof});
    const allowed=(...phases)=>{if(!phases.includes(w.phase))fail('WEBSITE_STEP_REQUIRED','Complete the current guided step before continuing. Do not buy another label.');};
    if(action==='cancel'){
      const note=text(payload.note,'the manager cancellation and reconciliation note',500,{required:true});
      if(payload.accountChecked!==true||payload.labelsReconciled!==true||!canonical(job)&&payload.silverRefundConfirmed!==true||note.length<10)fail('WEBSITE_CANCEL_RECONCILIATION_REQUIRED','A manager must check the carrier account, reconcile every label, confirm the needed Silver refund or adjustment, and record what happened before closing this paid shipment.',400);
      w.phase='cancelled';w.cancelledAt=stamp();w.cancellationNote=note;job.status='website_cancelled';if(canonical(job)){job.payment.refundAttested=false;job.message='The owner closed this guide after reconciling the carrier labels. Its register payment is still saved. Use the original receipt to record any actual customer refund. This action did not refund money or void a carrier label.';}else{job.payment.refundAttested=true;job.payment.refundAttestedAt=stamp();job.message='A manager closed this paid workflow after checking every carrier label and the Silver refund or adjustment. No refund or void was submitted by ShipSimple. Carrier refunds are not assumed; check carrier billing.';}
    }else if(action==='review'){
      allowed('review','ready_to_buy');if(payload.formReviewed!==true||cost(payload.carrierCostUSD,'the final carrier website total')!==job.carrierEstimateCents)fail('WEBSITE_REVIEW_REQUIRED','Check the recipient, return address, service, every box and the exact quoted carrier total before buying.');
      if(!['together','separate'].includes(payload.shippingMode)||job.carrier==='usps'&&job.packageCount>1&&payload.shippingMode!=='separate')fail('WEBSITE_SHIPPING_MODE_REQUIRED','Use a separate USPS label for every box, or select how this carrier will handle all boxes.',400);
      if(job.packages.some(box=>box.purchased)&&w.shippingMode!==payload.shippingMode)fail('WEBSITE_PARTIAL_PURCHASE','Some boxes already have purchased labels. Keep the saved separate-box workflow and finish only the remaining boxes.');
      w.shippingMode=payload.shippingMode;w.phase='ready_to_buy';job.message='Payment and shipment review are recorded. Buy on the carrier website once. If resuming, check carrier history before buying any remaining label.';
    }else if(action==='purchase_box'||action==='resolve_box'){
      if(action==='resolve_box'){allowed('purchase_unknown');if(payload.accountChecked!==true)fail('WEBSITE_ACCOUNT_CHECK_REQUIRED','Check the carrier account and the existing label for this box before recording it.',400);}else{allowed('ready_to_buy');if(payload.purchaseConfirmed!==true)fail('WEBSITE_PURCHASE_CONFIRMATION_REQUIRED','Confirm the purchased label and matching box number.',400);}
      if(w.shippingMode!=='separate')fail('WEBSITE_SHIPPING_MODE_REQUIRED','Choose separate box purchases before recording one box.',400);
      if(!Number.isInteger(payload.packageSequenceNumber)||payload.packageSequenceNumber<1||payload.packageSequenceNumber>job.packageCount)fail('WEBSITE_PURCHASE_CONFIRMATION_REQUIRED','Confirm the purchased label and matching box number.',400);
      const actual=cost(payload.actualCarrierCostUSD,'this box carrier charge'),number=tracking([payload.trackingNumber],1)[0],box=job.packages[payload.packageSequenceNumber-1];
      if(box.purchased){if(box.trackingNumber===number&&box.carrierCostCents===actual)return detail(job);fail('WEBSITE_BOX_ALREADY_PURCHASED','This box already has a saved purchased label. Print that label from carrier history instead of buying another.');}
      if(job.packages.some(item=>item.trackingNumber&&item.trackingNumber.replace(/[ -]/g,'').toUpperCase()===number.replace(/[ -]/g,'').toUpperCase()))fail('TRACKING_REQUIRED','This tracking number is already saved for another box.',400);
      Object.assign(box,{purchased:true,trackingNumber:number,carrierCostCents:actual});job.trackingNumber=job.packages.find(item=>item.trackingNumber)?.trackingNumber||null;
      const bought=job.packages.filter(item=>item.purchased);job.staffReportedCarrierCostCents=bought.reduce((sum,item)=>sum+item.carrierCostCents,0);
      w.phase=bought.length===job.packageCount?'purchased':'ready_to_buy';
      if(w.phase==='purchased')job.message='Every separate box purchase is saved. Print the existing labels from carrier history; do not buy them again.';
      else job.message=`Box ${box.sequenceNumber} purchase saved. ${bought.length} of ${job.packageCount} boxes purchased. Check carrier history before buying the remaining boxes. Never buy a saved box again.`;
    }else if(action==='purchase'||action==='resolve'&&payload.purchased===true){
      if(action==='purchase'){allowed('ready_to_buy');if(w.shippingMode==='separate'&&job.packageCount>1)fail('WEBSITE_BOX_CHECKPOINT_REQUIRED','Record each separate box purchase before moving to the next box.',400);if(payload.purchaseConfirmed!==true)fail('WEBSITE_PURCHASE_CONFIRMATION_REQUIRED','Confirm that the carrier website shows the labels were purchased. This button does not buy labels.',400);}else{allowed('purchase_unknown');if(payload.accountChecked!==true)fail('WEBSITE_ACCOUNT_CHECK_REQUIRED','Check the carrier account and history before resolving this result.',400);}
      const actual=cost(payload.actualCarrierCostUSD,'the actual complete carrier charge'),numbers=tracking(payload.packageTrackingNumbers,job.packageCount);
      if(job.packages.some((box,index)=>box.purchased&&box.trackingNumber!==numbers[index]))fail('WEBSITE_BOX_ALREADY_PURCHASED','Keep the saved tracking number for each box that was already purchased.',400);
      if(actual<job.packages.filter(box=>box.purchased).reduce((sum,box)=>sum+(box.carrierCostCents||0),0))fail('WEBSITE_COST_MISMATCH','The complete carrier charge cannot be less than the charges already saved for purchased boxes.',400);
      w.phase='purchased';job.staffReportedCarrierCostCents=actual;job.packages=numbers.map((trackingNumber,index)=>({sequenceNumber:index+1,trackingNumber,purchased:true,carrierCostCents:job.packages[index].carrierCostCents??(job.packageCount===1?actual:null)}));job.trackingNumber=numbers[0];job.printStatus='not_printed';job.message=actual===job.carrierEstimateCents?'Purchased labels recorded by staff. Print the existing labels from carrier history; do not buy them again.':`Purchased labels recorded. The actual carrier charge is USD ${money(actual)}, different from the USD ${money(job.carrierEstimateCents)} quote. The customer amount remains USD ${money(job.customerTotalCents)}. Reconcile the difference without buying another label.`;
    }else if(action==='uncertain'){
      allowed('review','ready_to_buy');w.phase='purchase_unknown';w.uncertainNote=text(payload.note,'a short account-check note',500)||'The carrier purchase result is unclear.';job.message='Stop. A charge or label may already exist. Check this carrier account and shipping history before doing anything else. Do not buy again.';
    }else if(action==='resolve'){
      allowed('purchase_unknown');if(payload.accountChecked!==true||payload.purchased!==false)fail('WEBSITE_ACCOUNT_CHECK_REQUIRED','Confirm you checked the carrier account and no charge or label was created for the remaining boxes.',400);const partial=job.packages.some(box=>box.purchased);w.phase=partial?'ready_to_buy':'review';if(!partial)w.shippingMode=null;w.capture=null;w.resolvedNotPurchasedAt=stamp();job.message=partial?'Previously purchased boxes are still saved. Staff checked carrier history and reported no additional purchase. Continue only with the remaining boxes.':'Staff checked the carrier account and reported no purchase. Review the full shipment again before buying once.';
    }else if(action==='print'){
      allowed('purchased','printed');if(payload.printMethod!==undefined&&!['zebra_4x6','carrier_native'].includes(payload.printMethod))fail('WEBSITE_PRINT_CHECK_REQUIRED','Choose the Zebra 4 × 6 format or the original carrier label format.',400);if(payload.labelSizeConfirmed!==true||!Array.isArray(payload.printedBoxes)||payload.printedBoxes.length!==job.packageCount||payload.printedBoxes.some(value=>value!==true))fail('WEBSITE_PRINT_CHECK_REQUIRED','Print the existing labels in the complete size supplied by the carrier, then check the clear physical label and correct tracking number for every box. Do not crop labels.',400);
      if(job.shipment.country!=='US'&&payload.documentsConfirmed!==true)fail('WEBSITE_DOCUMENTS_REQUIRED','Print and check the required customs documents shown by the carrier. Use ordinary paper when the carrier requires it.',400);
      w.printedBoxes=payload.printedBoxes.slice();w.labelSizeConfirmed=true;w.printMethod=payload.printMethod||'zebra_4x6';w.phase='printed';job.physicalLabelConfirmed=true;job.documentsConfirmed=job.shipment.country==='US'||payload.documentsConfirmed===true;job.printStatus='external';job.message='Staff checked every complete physical label in the carrier format and required documents. Finish to save this shipment and its receipt.';
    }else if(action==='finish'){
      allowed('printed');if(!job.physicalLabelConfirmed||!job.documentsConfirmed||w.printedBoxes?.length!==job.packageCount||w.printedBoxes.some(value=>value!==true)||!job.packages.every(box=>box.trackingNumber))fail('WEBSITE_COMPLETION_REQUIRED','Check every tracking number, physical label and required customs document before finishing.',400);w.phase='completed';w.completedAt=stamp();job.status='external_completed';job.externalCompletionConfirmed=true;job.printStatus='external';job.message='Carrier website purchase and every printed label confirmed by staff. Saved locally with the Silver ticket and customer receipt.';
    }else fail('INVALID_WEBSITE_ACTION','Choose an available guided shipment action.',400);
    w.revision++;w.lastActionKey=actionKey;job.updatedAt=stamp();const rescueAction=`website_${action}`,rescueMarker=rescueReconciliationMarker(store.read(),rescueAction);if(rescueMarker.rescueReviewId)job.rescueReconciliation={rescueId:rescueMarker.rescueReviewId,at:job.updatedAt,action:rescueAction};job.events=[...(job.events||[]),{at:stamp(),action:`website_${action}`,status:job.status,phase:w.phase,...rescueMarker}].slice(-200);
    if(canonical(job)&&w.phase==='purchase_unknown')await store.update(data=>{proof.assertCurrent();assertPolicy();queueUnknownShippingHold(data,{id,at:job.createdAt,carrier:job.carrier});});
    const saved=await(await records()).update(id,()=>{proof?.assertCurrent();return job;});
    if(canonical(job)&&w.phase==='purchase_unknown')await store.update(data=>confirmUnknownShippingHold(data,id));
    await settleCanonical(saved,session);
    if(['completed','cancelled'].includes(w.phase)||canonical(job)&&w.phase!=='purchase_unknown')await clearHold(id);
    return detail(saved);
  }
  async function capture(id,payload,session){
    const job=await get(id),proof=await canonicalProof(job,session),w=job.websiteWorkflow;
    if(canonical(job)){assertPolicy();await assertHold(job,{proof});}
    if(payload.expectedRevision!==w.revision)fail('WEBSITE_WORKFLOW_CHANGED','The guided shipment changed. Open its current step and read the confirmation again.');
    if(!['review','ready_to_buy','purchase_unknown','purchased'].includes(w.phase)||!job.payment?.confirmed)fail('WEBSITE_CAPTURE_UNAVAILABLE','Open the paid shipment that is waiting for carrier confirmation.');
    if(payload.carrier!==undefined&&payload.carrier!==job.carrier)fail('WEBSITE_CARRIER_MISMATCH','This carrier page does not match the paid shipment.',400);
    let page;try{page=new URL(payload.pageUrl);}catch{fail('INVALID_CARRIER_PAGE','Use the official carrier shipment confirmation or history page.',400);}
    if(page.protocol!=='https:'||page.username||page.password||page.port&&page.port!=='443'||!HOSTS[job.carrier].includes(page.hostname))fail('INVALID_CARRIER_PAGE','Use the official carrier shipment confirmation or history page.',400);
    if(!Array.isArray(payload.trackingNumbers)||payload.trackingNumbers.length>20)fail('INVALID_WEBSITE_CAPTURE','Read up to twenty visible tracking-number candidates.',400);
    const numbers=payload.trackingNumbers.length?tracking(payload.trackingNumbers,payload.trackingNumbers.length):[],totalUSD=payload.totalUSD===undefined||payload.totalUSD===''?null:money(cost(payload.totalUSD,'the visible carrier total'));
    if(!numbers.length&&!totalUSD)fail('INVALID_WEBSITE_CAPTURE','No clearly labeled tracking number or USD total was found. Enter the confirmation details manually.',400);
    const scope=payload.scope??'shipment';if(!['box','shipment'].includes(scope))fail('INVALID_WEBSITE_CAPTURE','Choose the matching box or complete-shipment confirmation.',400);
    let candidateNumbers=numbers,boxNumber=null;
    if(scope==='box'){
      if(!Number.isInteger(payload.packageSequenceNumber)||payload.packageSequenceNumber<1||payload.packageSequenceNumber>job.packageCount||numbers.length>1)fail('INVALID_WEBSITE_CAPTURE','Read only one tracking number from the selected box confirmation.',400);
      boxNumber=payload.packageSequenceNumber;candidateNumbers=w.capture?.scope==='box'&&w.capture.trackingNumbers.length===job.packageCount?w.capture.trackingNumbers.slice():Array(job.packageCount).fill('');if(numbers.length)candidateNumbers[boxNumber-1]=numbers[0];
    }
    w.capture={scope,packageSequenceNumber:boxNumber,trackingNumbers:candidateNumbers,totalUSD,pageUrl:page.origin+page.pathname,evidenceText:text(payload.evidenceText,'the visible confirmation evidence',1000),capturedAt:stamp(),requiresReview:true};w.revision++;job.updatedAt=stamp();
    return detail(await(await records()).update(id,()=>{proof?.assertCurrent();return job;}));
  }
  return{start:(payload,session)=>serial(()=>paymentLedger?.getPaidManualContinuation?redirectPaidStart(payload,session):start(payload)),startPaidManual:(payload,session)=>serial(()=>startPaidManual(payload,session)),action:(id,payload,session)=>serial(()=>act(id,payload,session)),capture:(id,payload,session)=>serial(()=>capture(id,payload,session)),async handle(req,res,url,session,payload){
    if(!url.pathname.startsWith('/api/website-workflows'))return false;
    const send=value=>{assertPaymentReplyAccess();res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
    if(req.method==='GET'&&url.pathname==='/api/website-workflows')return send({workflows:(await active()).map(summary)});
    if(req.method==='GET'&&url.pathname==='/api/website-workflows/helper'){
      if(url.searchParams.get('capability')!=='website-label-v1')fail('WEBSITE_HELPER_UPDATE_REQUIRED','Update or reload ShipSimple Carrier Helper before filling a paid shipment.');
      const carrier=url.searchParams.get('carrier');if(!CARRIERS.includes(carrier))fail('INVALID_WEBSITE_CARRIER','Open the matching carrier website.',400);
      const current=await active();if(current.length!==1)fail('WEBSITE_WORKFLOW_REQUIRED','Confirm payment in Silver and start the guided shipment first.');
      const job=current[0];if(job.carrier!==carrier)fail('WEBSITE_CARRIER_MISMATCH','Open the carrier selected for this paid shipment.');
      const proof=await canonicalProof(job,session);
      if(!job.payment?.confirmed||!['review','ready_to_buy'].includes(job.websiteWorkflow.phase))fail('WEBSITE_FILL_UNAVAILABLE','Do not refill or buy again. Check this shipment’s current step and carrier history.');
      if(canonical(job)){if(proof.fulfilledJobId!==job.id)fail('WEBSITE_WORKFLOW_HOLD_REQUIRED','Resume the original paid shipment before filling a carrier page.');if(store.read().shippingHold)fail('PURCHASE_ON_HOLD','An uncertain carrier purchase needs checking before filling another shipment.');checkShipment(job.shipment,{origin:job.shipment.originDetails},now());if(job.shipment.packagingDetails!==undefined)fail('WEBSITE_PACKAGING_UNSUPPORTED','Review this saved packaging directly on the carrier website. The helper cannot safely choose branded packaging.');}else if(store.read().shippingHold?.id!==job.id)fail('WEBSITE_WORKFLOW_HOLD_REQUIRED','Resume and review this paid shipment in ShipSimple before filling a carrier page.');
      assertPolicy();return send({workflowId:job.id,revision:job.websiteWorkflow.revision,carrier:job.carrier,phase:job.websiteWorkflow.phase,packageCount:job.packageCount,purchasedSequenceNumbers:job.packages.filter(box=>box.purchased).map(box=>box.sequenceNumber),packages:job.packages.map(box=>({...box,purchased:box.purchased===true})),shipment:{...copy(job.shipment),recipientContact:copy(job.recipientContact)},shippingMode:job.websiteWorkflow.shippingMode});
    }
    const match=url.pathname.match(/^\/api\/website-workflows\/([a-f0-9-]{36})(?:\/(action|capture))?$/);
    if(req.method==='GET'&&match&&!match[2]){const job=await get(match[1]);await canonicalProof(job,session);return send({workflow:detail(job)});}
    if(req.method==='POST'&&url.pathname==='/api/website-workflows/paid-manual'){security.rateLimit(session,'website-workflow-start',{limit:30,windowMs:60000});return send({workflow:await this.startPaidManual(payload,session)});}
    if(req.method==='POST'&&url.pathname==='/api/website-workflows'){security.rateLimit(session,'website-workflow-start',{limit:30,windowMs:60000});return send({workflow:await this.start(payload,session)});}
    if(req.method==='POST'&&match&&match[2])return send({workflow:await this[match[2]](match[1],payload,session)});
    return false;
  }};
}
