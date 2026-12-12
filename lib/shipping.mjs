import {displayShipmentGuidance, shipmentGuidance} from './shipment-guidance.mjs';
import {shippingLabelPreview} from './shipping-label-preview.mjs';
import {storeDate} from './store-date.mjs';
import {assertPaymentReplyAccess,paymentAccessOptions} from './payment-access-context.mjs';
import {createCancellationService} from './cancellation-service.mjs';
import {cancellationPublic} from './cancellation-checks.mjs';
import {assertCancellationLabelUseAllowed,cancellationOperationalPolicy} from './cancellation-operational-policy.mjs';
import {samePaidOriginal} from './financial-payment-guards.mjs';
import {rescueReconciliationMarker} from './rescue-review.mjs';
import {shippingAccountFingerprint,shippingReviewActorBinding,assertOriginalShippingCredentials,shippingSourceReview,manualShippingSourceReview,assertShippingSourceChange} from './shipping-source-binding.mjs';
import {assertAutomaticContents,normalizeContentsScreening} from '../dist/contents-safety-core.mjs';
import path from 'node:path';
import {checkpointContinuityEffect} from './continuity-context.mjs';
import {isReceiptPaper} from '../dist/receipt-paper.mjs';
import {currentStation,normalizeStationId,PRIMARY_STATION_ID} from './station-context.mjs';
import {UUID as PRINT_REQUEST_ID} from './station-print-core.mjs';
import {normalizeHistoryFilters,historyMetadataMatches,readShipmentHistory,searchShipmentHistory} from './shipment-history.mjs';
import {validateUntrackedPostageLabel} from './usps-mail-label.mjs';
import {validateUpsRasterLabel} from './ups-label-raster.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {parseMoneyToCents,calculateQuote,validatePackage} from '../dist/quote-core.mjs';
import {listPrinters,printZpl,createTestLabel,validateZpl,validateLabelImageBase64,isUsableLabelPrinter,classifyPrinter} from './printer.mjs';
import {getShipmentPackages,totalPackageWeight} from './packages.mjs';
import {normalizePackagingDetails,packagingCarrierCompatible} from '../dist/packaging-core.mjs';
import {shipmentPackageCount,shipmentPackageSummaries,shipmentTrackingNumbers,shipmentRecoveryTrackingNumbers} from './shipment-summary.mjs';
import {packingPriceSnapshot,publicPackingLines,assertPackingSnapshotCurrent} from './packing.mjs';
import {buildCustomerReceipt,renderReceiptHtml} from './receipts.mjs';
import {receiptLogoFromStore} from './receipt-branding.mjs';
import {normalizeSender} from '../dist/sender-core.mjs';
import {easyPostCredentials,validateEasyPostShipment,createEasyPostShipment,voidEasyPostShipment,recoverEasyPostShipment} from './easypost.mjs';
import {calculateShippingPrice} from '../dist/shipping-pricing-core.mjs';
import {releaseShippingHold} from './shipping-hold.mjs';
import {normalizeSavedLabelSelection,validateUnusedPostageVoid,validateUnusedPostageDeclarations} from './label-care.mjs';
import {readEasyPostTracking} from './easypost.mjs';

const IDS=['dhl','fedex','ups','usps'];
export class ShippingError extends Error{
  constructor(code,message,status=409){super(message);this.name='ShippingError';this.code=code;this.status=status;}
}
const fail=(code,message,status)=>{throw new ShippingError(code,message,status);};
const text=(value,max=100)=>typeof value==='string'&&!/[\u0000-\u001f\u007f<>]/.test(value)?value.trim().slice(0,max):'';
const fingerprint=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const publicJob=job=>({originalSource:shippingSourceReview(job),cancellation:cancellationPublic(job),...((job.kind==='untracked_postage')?{kind:job.kind,postageRecovered:!!job.postageRecovered,postagePrintStarted:!!job.postagePrintStartedAt}:{}),id:job.id,quoteId:job.quoteId,...(job.stationId?{stationId:job.stationId,stationName:job.stationName||''}:{}),source:job.source||(['external_completed','manual_recorded'].includes(job.status)?'website':'api'),provider:job.shipment?.carrierOptions?.provider||'direct',saleId:job.saleId||null,receiptNumber:job.receiptNumber||'',paymentSource:job.paymentSource||job.payment?.source||'legacy_staff_statement',ticketNumber:job.ticketNumber||'',carrierReference:job.shipment?.carrierOptions?.provider==='easypost'?job.shipment.carrierOptions.remoteId:job.shipment?.reference||null,createdAt:job.createdAt,updatedAt:job.updatedAt,carrier:job.carrier,status:job.status,trackingNumber:job.trackingNumber||job.recovery?.trackingNumber||null,packageCount:shipmentPackageCount(job),packages:shipmentPackageSummaries(job),trackingNumbers:shipmentTrackingNumbers(job),recoveryTrackingNumbers:shipmentRecoveryTrackingNumbers(job),labelCount:job.labels?.length||0,printProgress:job.printProgress?{...job.printProgress,queuedCount:job.printProgress.boxes.filter(box=>box.status==='queued').length}:null,serviceName:job.serviceName,customerTotalCents:job.customerTotalCents,shippingCustomerTotalCents:job.shippingCustomerTotalCents??job.customerTotalCents,packingTotalCents:job.packingTotalCents??0,packingLines:publicPackingLines(job.packingLines||[]),packingCatalogRevision:job.packingCatalogRevision??0,carrierEstimateCents:job.carrierEstimateCents,carrierChargeCents:job.carrierChargeCents??null,staffReportedCarrierCostCents:job.staffReportedCarrierCostCents??null,externalCompletionConfirmed:job.externalCompletionConfirmed===true,printStatus:job.printStatus,windowsJobId:job.windowsJobId||null,message:displayShipmentGuidance(job.message||''),warnings:(job.warnings||[]).map(displayShipmentGuidance),documents:(job.documents||[]).map((d,index)=>({index,type:d.type||'Shipping document',format:d.format})),documentsConfirmed:!!job.documentsConfirmed,physicalLabelConfirmed:!!job.physicalLabelConfirmed});
function packingSelection(input){
  if(input===undefined)return [];
  if(!Array.isArray(input)||input.length>100||input.some(line=>!line||typeof line!=='object'||Array.isArray(line)||typeof line.itemId!=='string'||!Number.isInteger(line.quantity)||line.quantity<1||line.quantity>1000))fail('INVALID_PACKING_LINES','Choose packing items with quantities from 1 to 1,000.',400);
  return input.map(({itemId,quantity})=>({itemId,quantity}));
}
function packingFields(packing,shippingCustomerTotalCents){
  const customerTotalCents=shippingCustomerTotalCents+packing.packingTotalCents;
  if(!Number.isSafeInteger(customerTotalCents))fail('PACKING_TOTAL_TOO_LARGE','The combined shipment total is too large.',400);
  return {shippingCustomerTotalCents,packingTotalCents:packing.packingTotalCents,packingCostCents:packing.packingCostCents,packingLines:packing.lines,packingCatalogRevision:packing.catalogRevision,customerTotalCents};
}
function strictText(value,label,max,{required=false}={}){
  if(value===undefined)value='';
  if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f-\u009f<>]/.test(value))fail('INVALID_RECORD_FIELD',`Use ${label} in ${max} characters or fewer without control characters.`,400);
  const result=value.trim();if(required&&!result)fail('INVALID_RECORD_FIELD',`Enter ${label}.`,400);return result;
}
function ticketNumber(value){return strictText(value,'the receipt or ticket number',64);}
function manualPackage(input,carrier){
  if(!input||typeof input!=='object'||Array.isArray(input))fail('INVALID_MANUAL_SHIPMENT','Enter the completed shipment package details.',400);
  const result={};
  const sender=normalizeSender(input.sender);if(sender)result.sender=sender;
  for(const key of ['destination','country','shipDate','weightLb','weightOz','length','width','height','addressType','packaging','contents','declaredValue','signature','destinationStreet','destinationStreet2','destinationCity','destinationState','contentsKind','customsValue','manufactureCountry']){
    const value=input[key];if(value===undefined)continue;
    if(!['string','number'].includes(typeof value))fail('INVALID_MANUAL_SHIPMENT','Use plain-text package details for the completed shipment.',400);
    result[key]=strictText(String(value),'each package field',key==='contents'?500:100);
  }
  if(input.customsConfirmed!==undefined)result.customsConfirmed=input.customsConfirmed===true;
  if(input.contentsScreening!==undefined)result.contentsScreening=normalizeContentsScreening(input.contentsScreening);
  if(input.packagingDetails!==undefined){let choices;try{choices=normalizePackagingDetails(input.packagingDetails,input.packages?.length||1);}catch(error){fail('INVALID_MANUAL_SHIPMENT',error.message,400);}if(!packagingCarrierCompatible(choices,carrier))fail('PACKAGING_CARRIER_MISMATCH','This branded packaging belongs to another carrier. Use the matching carrier or choose the actual store packaging before saving this shipment.',400);result.packagingDetails=structuredClone(input.packagingDetails);}
  if(input.packages!==undefined){
    if(!Array.isArray(input.packages)||input.packages.length<2||input.packages.length>20)fail('INVALID_MANUAL_SHIPMENT','Use two to twenty boxes for a multi-box shipment.',400);
    result.packages=input.packages.map(box=>{
      if(!box||typeof box!=='object'||Array.isArray(box))fail('INVALID_MANUAL_SHIPMENT','Enter the weight and dimensions for every box.',400);
      return Object.fromEntries(['weightLb','weightOz','length','width','height','declaredValue'].filter(key=>box[key]!==undefined).map(key=>{
        if(!['string','number'].includes(typeof box[key]))fail('INVALID_MANUAL_SHIPMENT','Use plain-text weights and dimensions for every box.',400);
        return [key,strictText(String(box[key]),'each box field',100)];
      }));
    });
  }
  return result;
}
function recoveryDetails(carrier,result,expected){
  const candidates=(Array.isArray(result?.packages)?result.packages:[]).slice(0,20).map(box=>({sequenceNumber:box?.sequenceNumber,trackingNumber:text(box?.trackingNumber,100)}));
  // An array position is not proof of box identity after an incomplete carrier
  // response. Retain every candidate number separately, but expose a mapping
  // only when the carrier supplied a unique, in-range sequence and tracking ID.
  const packages=candidates.filter(box=>Number.isInteger(box.sequenceNumber)&&box.sequenceNumber>=1&&box.sequenceNumber<=expected&&box.trackingNumber&&candidates.filter(item=>item.sequenceNumber===box.sequenceNumber).length===1&&candidates.filter(item=>item.trackingNumber===box.trackingNumber).length===1);
  const trackingNumbers=[...new Set([text(result?.trackingNumber,100),...candidates.map(box=>box.trackingNumber),...(Array.isArray(result?.trackingNumbers)?result.trackingNumbers:[]).slice(0,20).map(value=>text(value,100)),...(Array.isArray(result?.labels)?result.labels:[]).slice(0,20).map(label=>text(label?.trackingNumber,100))].filter(Boolean))];
  return {carrier,trackingNumber:text(result?.trackingNumber,100),shipmentId:text(result?.shipmentId,100),packages,trackingNumbers};
}
function checkedPurchaseResult(result,job,dpi){
  const expected=getShipmentPackages(job.shipment).length;
  if(job.kind==='untracked_postage'){if(result?.kind!=='untracked_postage'||result.carrier!=='usps'||result.packageCount!==1||result.trackingNumber!==null||!Array.isArray(result.trackingNumbers)||result.trackingNumbers.length||result.currency!=='USD'||result.carrierChargeCents!==job.carrierEstimateCents||result.labels?.length!==1||result.documents?.length||result.shipmentId!==job.shipment.carrierOptions.remoteId||JSON.stringify(result.packages)!==JSON.stringify([{sequenceNumber:1,trackingNumber:null}])||JSON.stringify(result.easypostShipmentIds)!==JSON.stringify([result.shipmentId]))throw new Error('Untracked postage proof did not match');validateUntrackedPostageLabel(result.labels[0],job);return result;}
  if(result?.kind==='untracked_postage'||result?.labels?.some(label=>label?.kind==='untracked_postage'))throw new Error('Tracked shipment cannot be reclassified');
  if(!result||result.carrier!==job.carrier||!text(result.trackingNumber,100)||!Array.isArray(result.labels)||result.labels.length!==expected)throw new Error('Incomplete shipping labels');
  if(result.currency!=='USD'||result.carrierChargeCents!=null&&(!Number.isSafeInteger(result.carrierChargeCents)||result.carrierChargeCents<0))throw new Error('Invalid carrier shipment total');
  let packages;
  if(expected>1){
    if(result.packageCount!==expected||!Array.isArray(result.packages)||result.packages.length!==expected)throw new Error('Incomplete shipping packages');
    if(new Set(result.labels.map(label=>label.dataBase64)).size!==expected)throw new Error('Repeated carrier package label');
    const seen=new Set(),tracking=new Set();
    for(let sequenceNumber=1;sequenceNumber<=expected;sequenceNumber++){
      const box=result.packages.find(item=>item.sequenceNumber===sequenceNumber),labels=result.labels.filter(label=>label.packageSequenceNumber===sequenceNumber);
      if(!box||!text(box.trackingNumber,100)||tracking.has(box.trackingNumber)||labels.length!==1||labels[0].trackingNumber!==box.trackingNumber)throw new Error('Carrier package mapping could not be confirmed');
      seen.add(sequenceNumber);tracking.add(box.trackingNumber);
    }
    if(seen.size!==expected)throw new Error('Duplicate carrier package mapping');
    packages=result.packages;
  }else{
    if(result.packageCount!==undefined&&result.packageCount!==1)throw new Error('Unexpected carrier package count');
    if(result.packages!==undefined){
      if(!Array.isArray(result.packages)||result.packages.length!==1||result.packages[0]?.sequenceNumber!==1||!text(result.packages[0]?.trackingNumber,100))throw new Error('Invalid carrier package mapping');
      packages=result.packages;
    }else packages=[{sequenceNumber:1,trackingNumber:result.trackingNumber}];
    const label=result.labels[0];
    if(label.packageSequenceNumber!==undefined&&label.packageSequenceNumber!==1||label.trackingNumber!==undefined&&label.trackingNumber!==packages[0].trackingNumber)throw new Error('Carrier label does not match the saved box');
  }
  const expectedFormat=job.shipment?.label?.format==='PNG'?'PNG':'ZPL';
  for(const label of result.labels){if(label.format!==expectedFormat||(expectedFormat==='ZPL'&&label.dpi!==dpi))throw new Error('Unsupported carrier label');if(expectedFormat==='PNG'){validateLabelImageBase64(label.dataBase64);}else{validateZpl(label.dataBase64);validateUpsRasterLabel(label);}}
  return {...result,packageCount:expected,packages,trackingNumbers:packages.map(box=>box.trackingNumber),labels:result.labels.map(label=>({...label,packageSequenceNumber:label.packageSequenceNumber||1,trackingNumber:label.trackingNumber||packages[0].trackingNumber}))};
}
function onlyUnitLine(line){return typeof line!=='string'||!line.trim()||/^(?:(?:apt|apartment|suite|ste|unit|floor|fl|room|rm|building|bldg)\.?(?=\s|#|\d)\s*#?\s*[\p{L}\p{N}-]+|#\s*[\p{L}\p{N}-]+|\d+(?:st|nd|rd|th)?\s+(?:floor|fl)\.?)$/iu.test(line.trim());}
function contact(input,label){
  const c={name:text(input?.name,70),company:text(input?.company,70),phone:text(input?.phone,25),email:text(input?.email,100)};
  if(c.name.length<2||c.phone.replace(/\D/g,'').length<8||c.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email))fail('CONTACT_REQUIRED',`Enter the ${label} name, phone number and a valid email address if used.`,400);
  return c;
}
export function prepareShipment(record,payload,config,id){
  const s=structuredClone(record.shipment);
  assertAutomaticContents(s);if(payload.contentsScreening!==undefined){const screened=normalizeContentsScreening(payload.contentsScreening);assertAutomaticContents({...s,contentsScreening:screened});if(JSON.stringify(screened)!==JSON.stringify(s.contentsScreening))fail('STALE_QUOTE','The package contents check changed. Find fresh prices before taking payment.',400);}
  const provider=record.carrierOptions?.provider;
  if(provider!=='easypost'&&(normalizeSender(s.sender,{allowIncomplete:true})||normalizeSender(payload.sender,{allowIncomplete:true})))fail('SENDER_WEBSITE_REQUIRED','Finish this shipment on the carrier website. Check the customer return address separately from the store address where the package ships from. Then save the finished shipment in ShipSimple.',400);
  if(provider==='easypost'&&payload.sender!==undefined&&JSON.stringify(normalizeSender(payload.sender))!==JSON.stringify(normalizeSender(s.sender)))fail('STALE_QUOTE','The customer return address changed. Find fresh prices before preparing the label.',400);
  if(payload.contentsAllowed!==true)fail('CONTENTS_CHECK_REQUIRED','Confirm this is an ordinary parcel allowed by the selected carrier. Restricted goods and dangerous goods require the carrier’s specialist workflow.',400);
  if(!Array.isArray(s.destination.streetLines)||onlyUnitLine(s.destination.streetLines[0]))fail('ADDRESS_REQUIRED','Enter the actual recipient street address on the first address line; an apartment or suite alone is not enough. Find fresh rates after correcting it.',400);
  s.origin.contact=contact(s.origin.contact,'sender in Store setup');
  const recipient=contact(payload.recipientContact,'recipient');
  if(provider==='easypost'&&JSON.stringify(recipient)!==JSON.stringify(s.destination.contact))fail('STALE_QUOTE','The recipient contact details changed after the price was requested. Find fresh prices before preparing the label.',400);
  s.destination.contact=recipient;
  s.serviceCode=record.quote.serviceCode;s.carrierOptions=structuredClone(record.carrierOptions||{});
  const labelFormat=config.labelProtocol&&config.labelProtocol!=='zpl'?'PNG':'ZPL';
  s.reference=id.replaceAll('-','').slice(0,30);s.label={format:labelFormat,widthInches:4,heightInches:6,dpi:config.dpi};
  if(provider==='easypost'&&s.destination.countryCode!=='US'){
    if(s.customs?.version!==2||payload.customs!==undefined&&JSON.stringify(payload.customs)!==JSON.stringify(s.customs))fail('STALE_QUOTE','Customs details changed after the quote. Return to Boxes and find fresh prices before taking payment.',400);
    return s;
  }
  if(s.destination.countryCode!=='US'){
    const raw=payload.customs||{},items=raw.items;
    if(s.contents.kind==='documents'){
      if(record.quote.carrier==='usps')fail('UNSUPPORTED_SHIPMENT','Use the USPS website for international document shipments. This app does not substitute a goods value for zero-value documents.',400);
      if(raw.confirmed!==true)fail('CUSTOMS_REQUIRED','Confirm this shipment contains documents only and the customs details are accurate.',400);
      s.customs={items:[],reason:'SALE',currency:'USD',invoiceNumber:s.reference,exportComplianceStatement:text(raw.exportComplianceStatement,100),aesItn:text(raw.aesItn,100)};
      return s;
    }
    if(!Array.isArray(items)||items.length<1||items.length>20)fail('CUSTOMS_REQUIRED','Enter one to twenty itemized customs entries.',400);
    let value=0,weight=0;
    const normalized=items.map(item=>{
      const n={description:text(item.description,70),hsCode:text(item.hsCode,10),countryOfManufacture:text(item.countryOfManufacture,2).toUpperCase(),quantity:Number(item.quantity),unitValueCents:parseMoneyToCents(String(item.unitValue??'')),unitWeightPounds:Number(item.unitWeightPounds)};
      if(!n.description||!/^[0-9]{6,10}$/.test(n.hsCode)||!/^[A-Z]{2}$/.test(n.countryOfManufacture)||!Number.isSafeInteger(n.quantity)||n.quantity<1||n.quantity>9999||n.unitValueCents===null||n.unitValueCents<=0||!Number.isFinite(n.unitWeightPounds)||n.unitWeightPounds<=0)fail('CUSTOMS_REQUIRED','Each customs item needs a description, 6–10 digit HS code, manufacture country, quantity, actual unit value and unit weight.',400);
      value+=n.quantity*n.unitValueCents;weight+=n.quantity*n.unitWeightPounds;return n;
    });
    if(value!==s.contents.valueCents||weight>(s.packages?totalPackageWeight(s):s.weight.pounds)+0.0001)fail('CUSTOMS_MISMATCH','Item values must equal the quoted customs value and item weights must fit within the total packed weight. Correct the shipment and find fresh rates if needed.',400);
    const reason=['SALE','GIFT','RETURN','SAMPLE'].includes(raw.reason)?raw.reason:null;
    if(!reason||raw.confirmed!==true)fail('CUSTOMS_REQUIRED','Confirm the customs declaration and shipment purpose.',400);
    s.customs={items:normalized,reason,currency:'USD',invoiceNumber:text(raw.invoiceNumber,30)||(record.quote.carrier==='usps'?s.reference.slice(0,15):s.reference),exportComplianceStatement:text(raw.exportComplianceStatement,100),aesItn:text(raw.aesItn,100)};
    if(s.contents.kind==='goods'&&record.quote.carrier==='fedex'&&!s.customs.exportComplianceStatement)fail('EXPORT_DECLARATION_REQUIRED','FedEx international goods require your actual ITN or applicable FTR exemption. Confirm this with the carrier.',400);
    if(record.quote.carrier==='usps'&&!s.customs.aesItn)fail('EXPORT_DECLARATION_REQUIRED','USPS international labels require the applicable AES ITN or exemption supplied by the shipper.',400);
    if(s.contents.kind==='goods'&&record.quote.carrier==='dhl'&&!s.customs.aesItn)fail('EXPORT_DECLARATION_REQUIRED','DHL international goods require the applicable AES ITN or exemption supplied by the shipper.',400);
  }
  return s;
}

/** One durable job per quote; purchases and uncertain print operations are never retried automatically. */
export function createShippingService({store,security,getQuote,shipmentStore,shipmentCipher,restrictPermissions=true,shippingAdapters,printer={listPrinters,printZpl,createTestLabel},fetchImpl=fetch,now=Date.now,paymentLedger,isShipmentHandedOver=async()=>false}){
  let jobsPromise,purchaseBusy=false,credentialChanging=false;const locks=new Set();
  const jobs=async()=>shipmentStore||(jobsPromise??=import('./shipment-store.mjs').then(m=>store.directory?m.createShipmentStore({directory:path.join(store.directory,'shipments'),cipher:shipmentCipher,restrictPermissions}):m.createMemoryShipmentStore()));
  const cancellations=createCancellationService({getStore:jobs,credentialsNow:job=>easyPostCredentials(store.read(),job.carrier),fetchImpl,now});
  const stamp=()=>new Date(now()).toISOString();
  const config=(base=store.read().shipping||{})=>printer.shippingConfig?.(base)??base;
  const policy=()=>{
    const c=config(),hold=store.read().shippingHold;return {printerName:c.printerName||'',...(c.labelProtocol?{labelProtocol:c.labelProtocol}:{}),dpi:c.dpi||203,widthInches:4,heightInches:6,verified:!!c.verifiedAt,enabledCarriers:c.enabledCarriers||[],dhl4x6Validated:!!c.dhl4x6Validated,uspsUntracked4x6Validated:!!c.uspsUntracked4x6Validated,hold:hold?{id:hold.id,message:hold.type==='website_workflow'?'Resume and finish the paid carrier website shipment before starting another label purchase.':'A previous purchase needs a carrier-account check before another label can be bought.'}:null};
  };
  const adapters=async()=>shippingAdapters||Object.fromEntries(await Promise.all(IDS.map(async id=>[id,await import(`./carriers/${id}-shipping.mjs`)])));
  const adapterFor=async(carrier,provider)=>provider==='easypost'?{validateShipment:validateEasyPostShipment,createShipment:createEasyPostShipment,voidShipment:voidEasyPostShipment}:(await adapters())[carrier];
  const credentialsFor=(data,carrier,provider)=>provider==='easypost'?easyPostCredentials(data,carrier):data.carriers?.[carrier];
  const handoffBusinessFingerprint=(data,carrier,provider)=>fingerprint({settings:data.settings,credentials:credentialsFor(data,carrier,provider),shippingPricing:data.shippingPricing,packingCatalog:data.packingCatalog});
  const get=async id=>{const job=await(await jobs()).get(id);if(!job)fail('SHIPMENT_NOT_FOUND','This shipment was not found.',404);return job;};
  const update=async(id,changes,action,assertCurrent)=>{return(await jobs()).update(id,j=>{assertCurrent?.();Object.assign(j,changes,{updatedAt:stamp()});const at=stamp(),marker=rescueReconciliationMarker(store.read(),action);j.events=[...(j.events||[]),{at,action,status:j.status,...marker}].slice(-200);if(marker.rescueReviewId)j.rescueReconciliation={rescueId:marker.rescueReviewId,at,action};},assertCurrent?{authorizeNow:assertCurrent}:undefined);};
  const clearPurchaseHold=async id=>{const records=await jobs(),unknown=[];for(const item of(await records.listAll()).filter(row=>row.id!==id&&row.source==='website'&&row.status==='website_in_progress')){const other=await records.get(item.id);if(other?.websiteWorkflow?.phase==='purchase_unknown')unknown.push({id:other.id,at:other.createdAt,carrier:other.carrier,pendingUnknown:false});}await store.update(data=>releaseShippingHold(data,id,{unknown}));};
  const locked=async(id,fn)=>{if(credentialChanging)fail('CARRIER_CONNECTION_CHANGING','The owner is reviewing a carrier connection. Keep this shipment saved and try again when that check finishes.');if(locks.has(id))fail('SHIPMENT_BUSY','This shipment is finishing an action. Wait and open its status.');locks.add(id);try{return await fn();}finally{locks.delete(id);}};
  const checkPrinter=async c=>{
    const p=(await printer.listPrinters()).find(p=>p.name===c.printerName);
    if(!isUsableLabelPrinter(p,c.dpi))fail('PRINTER_REQUIRED','Select an installed 4 × 6 label printer (Zebra, Star, Epson, Rollo, DYMO, Brother, or Windows label queue) with its matching resolution in Store setup.');
    return p;
  };
  const purchasePolicy=async(carrier,provider)=>{
    if(store.read().restoreReviewRequired)fail('RESTORE_REVIEW_REQUIRED','A manager must review the restored carrier accounts and saved shipment states before postage can be bought.');
    const c=config();if(!c.verifiedAt||!c.enabledCarriers?.includes(carrier))fail('SHIPPING_SETUP_REQUIRED','A manager must test the 4 × 6 printer and enable label purchases for this carrier in Store setup.');
    const nonZpl=Boolean(c.labelProtocol&&c.labelProtocol!=='zpl');
    if(provider==='easypost'&&!nonZpl&&c.dpi!==203&&!(carrier==='ups'&&c.dpi===300))fail('UNSUPPORTED_DPI','Choose a tested 4 × 6 label printer. UPS supports 203 or 300 DPI; other ZPL carrier labels require 203 DPI.');
    if(carrier==='dhl'&&!c.dhl4x6Validated)fail('LABEL_VALIDATION_REQUIRED','DHL compact labels must be approved and physically tested for this printer before purchases are enabled.');
    const credentials=credentialsFor(store.read(),carrier,provider);if(!credentials||credentials.environment!=='production')fail('PRODUCTION_REQUIRED','Production shipping API access is required. Sandbox labels cannot be sold to a customer.');
    if(carrier==='usps'&&provider!=='easypost'&&(credentials.accountType!=='EPS'||['crid','mid','manifestMid','accountNumber'].some(k=>!credentials[k])))fail('USPS_ENROLLMENT_REQUIRED','Save the approved USPS Ship EPS payment account, CRID, MID and manifest MID in carrier setup.');
    await checkPrinter(c);return c;
  };
  function assertJobStation(job){const active=currentStation();if(normalizeStationId(job?.stationId??PRIMARY_STATION_ID)!==active.stationId)fail('SHIPMENT_STATION_REQUIRED','Finish this shipment at its original register before taking payment or printing another copy.');}
  function assertPreparedCurrent(job){
    assertJobStation(job);
    const data=store.read(),c=config(),provider=job?.shipment?.carrierOptions?.provider,credentials=job&&credentialsFor(data,job.carrier,provider),label=job?.shipment?.label;
    const expectedLabelFormat=c.labelProtocol&&c.labelProtocol!=='zpl'?'PNG':'ZPL';
    if(!job||job.status!=='prepared'||job.source!=='api')fail('STALE_SHIPMENT','Open a current prepared shipment before taking its payment.');assertAutomaticContents(job.shipment);
    if(data.restoreReviewRequired||data.maintenanceRestorePending||data.shippingHold||purchaseBusy)fail('PURCHASE_ON_HOLD','Finish recovery or the carrier-account check before taking shipping payment.');
    if(!c.verifiedAt||!c.printerName||![203,300].includes(c.dpi)||c.widthInches!==4||c.heightInches!==6||!c.enabledCarriers?.includes(job.carrier)||label?.dpi!==c.dpi||label.format!==expectedLabelFormat||label.widthInches!==4||label.heightInches!==6)fail('SHIPPING_SETUP_REQUIRED','Label printing changed or is not enabled for this carrier. Review setup and prepare the current shipment before taking payment.');
    if(!credentials||credentials.environment!=='production')fail('PRODUCTION_REQUIRED','The original production carrier account must be connected before taking shipping payment.');
    if(provider==='easypost'&&expectedLabelFormat==='ZPL'&&c.dpi!==203&&!(job.carrier==='ups'&&c.dpi===300))fail('UNSUPPORTED_DPI','This automatic carrier connection requires a tested 203 DPI ZPL printer; UPS also supports 300 DPI.');
    if(job.carrier==='dhl'&&!c.dhl4x6Validated)fail('LABEL_VALIDATION_REQUIRED','Review and physically test the required DHL label format before taking payment.');
    if(job.kind==='untracked_postage'&&!c.uspsUntracked4x6Validated)fail('USPS_POSTAGE_FORMAT_REVIEW_REQUIRED','The owner must approve the actual USPS untracked postage format before payment.');
    if(job.carrier==='usps'&&provider!=='easypost'&&(credentials.accountType!=='EPS'||['crid','mid','manifestMid','accountNumber'].some(key=>!credentials[key])))fail('USPS_ENROLLMENT_REQUIRED','The approved USPS payment account must remain connected before taking payment.');
    if(job.configFingerprint!==fingerprint({settings:data.settings,shipping:c,credentials}))fail('STALE_SHIPMENT','Store, printer or carrier setup changed after this shipment was prepared. Review current details before taking payment.');
    return true;
  }
  async function prepareUnpaidHandoff(job,session){
    const untouched=value=>value?.status==='prepared'&&value.source==='api'&&!value.saleId&&!value.payment?.confirmed&&value.printStatus==='not_printed'&&!value.labels?.length&&!value.documents?.length&&!value.trackingNumber&&!value.postagePrintStartedAt;
    if(!untouched(job))fail('REGISTER_HANDOFF_PAYMENT_STARTED','Only an unpaid shipment with no purchase or printing attempt can move. Open its saved receipt or shipment status.');
    const data=store.read(),provider=job.shipment?.carrierOptions?.provider,c=await purchasePolicy(job.carrier,provider),businessProof=handoffBusinessFingerprint(data,job.carrier,provider),configProof=fingerprint({settings:data.settings,shipping:c,credentials:credentialsFor(data,job.carrier,provider)});
    if(job.handoffBusinessFingerprint?job.handoffBusinessFingerprint!==businessProof:job.configFingerprint!==configProof)fail('STALE_SHIPMENT','The original store or carrier setup cannot be confirmed for this move. Review fresh shipping prices before payment.');
    const station=currentStation(),candidate={...structuredClone(job),stationId:station.stationId,stationName:station.stationName,sessionId:session.id,configFingerprint:configProof,handoffBusinessFingerprint:businessProof};
    const invariant=value=>fingerprint({id:value.id,quoteId:value.quoteId,shipment:value.shipment,customerTotalCents:value.customerTotalCents,packingLines:value.packingLines,packingCatalogRevision:value.packingCatalogRevision});
    const original=invariant(job),assertCurrent=()=>{assertPreparedCurrent(candidate);assertPackingSnapshotCurrent(candidate,store.read());if(handoffBusinessFingerprint(store.read(),job.carrier,provider)!==businessProof)fail('STALE_SHIPMENT','Store or carrier setup changed before the move finished. Review this shipment again.');return true;};
    assertCurrent();
    return {assertCurrent,async commit({requestId,assertCartCurrent}){assertCurrent();if(typeof assertCartCurrent!=='function'||assertCartCurrent()!==true)fail('REGISTER_HANDOFF_CHANGED','This sale moved again. Open its current unfinished sale.');return(await jobs()).update(job.id,latest=>{assertCurrent();if(assertCartCurrent()!==true||!untouched(latest)||invariant(latest)!==original)fail('REGISTER_HANDOFF_CHANGED','This shipment changed before the move finished. Open its current status.');if(latest.stationId===candidate.stationId&&latest.sessionId===candidate.sessionId&&latest.configFingerprint===configProof&&latest.events?.some(event=>event.action==='unpaid_register_handoff'&&event.requestId===requestId))return latest;Object.assign(latest,{stationId:candidate.stationId,stationName:candidate.stationName,sessionId:candidate.sessionId,configFingerprint:configProof,handoffBusinessFingerprint:businessProof});latest.events=[...(latest.events||[]),{at:stamp(),action:'unpaid_register_handoff',status:'prepared',requestId,fromStationId:job.stationId||PRIMARY_STATION_ID,stationId:station.stationId}].slice(-200);return latest;});}};
  }
  async function printJob(job,{reprint=false,checked=false,session,requestId,explicitRequest=false,originalNotUsed=false,reason='',selectionPayload={}}={}){
    assertJobStation(job);
    const untracked=job.kind==='untracked_postage';
    const trackedCheck=work=>{try{return work();}catch(error){if(['CancellationOperationalPolicyError','CancellationOwnerReviewError','CancellationCheckError','TrackingObservationError','ShippingSourceError'].includes(error?.name))fail(error.code,error.message,error.status);fail('PRINT_ORIGINAL_SOURCE_INVALID','The complete original label record could not be checked. Keep its saved status.');}};
    const trackedPolicy=record=>trackedCheck(()=>assertCancellationLabelUseAllowed(record));
    // A tracked request row records intent, not proof of a completed native
    // effect. Exact recovery returns saved state only, before new-use gates.
    if(!untracked&&requestId!==undefined){const priorRequest=job.printRequests?.find(value=>value.requestId===requestId);if(priorRequest){trackedCheck(()=>cancellationOperationalPolicy(job));const chosen=normalizeSavedLabelSelection(job,selectionPayload,{fail}),selection=selectionPayload.packageSequenceNumbers===undefined?{}:{packageSequenceNumbers:chosen,samePackageConfirmed:true},expected=fingerprint({requestId,reprint,checked,...selection});if(priorRequest.fingerprint!==expected)fail('PRINT_REQUEST_CONFLICT','This print request was already saved with different queue checks. Open the saved label status.');return job;}}
    if(!untracked)trackedPolicy(job);
    if(job.status!=='purchased')fail('LABEL_UNAVAILABLE','Only successfully purchased, saved labels can be printed. Check this shipment status.');
    const selected=normalizeSavedLabelSelection(job,selectionPayload,{fail,handedOver:await isShipmentHandedOver(job.id)}),selectedFingerprint=selectionPayload.packageSequenceNumbers===undefined?{}:{packageSequenceNumbers:selected,samePackageConfirmed:true};
    if(['printing','print_unknown','queued'].includes(job.printStatus)&&!(reprint&&checked))fail('CHECK_PRINTER_FIRST','Check every physical label and the Windows queue, then confirm before printing another copy.');
    let trackedRequestFingerprint;if(!untracked&&(requestId!==undefined||explicitRequest&&currentStation().sharedStore)){if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(requestId||''))fail('PRINT_REQUEST_REQUIRED','Open this saved label again before requesting another copy.',400);trackedRequestFingerprint=fingerprint({requestId,reprint,checked,...selectedFingerprint});if((job.printRequests?.length||0)>=100)fail('PRINT_REQUEST_LIMIT','Ask the owner to review this label before printing more copies.');}const prior=untracked&&(!!job.postagePrintStartedAt||!!job.printProgress||!!job.postageRecovered),review=untracked&&(prior||reprint);let requestFingerprint;
    if(review){security.requireManager(session);if(!reprint||!checked||originalNotUsed!==true||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(requestId||'')||text(reason,300).length<10)fail('POSTAGE_REPRINT_REVIEW_REQUIRED','An owner must check the Windows queue, confirm the original postage was spoiled or destroyed and never used, and record a reason before printing this same postage again.');reason=text(reason,300);requestFingerprint=fingerprint({requestId,checked:true,originalNotUsed:true,reason,...selectedFingerprint});const existing=job.postagePrintRequests?.find(item=>item.requestId===requestId);if(existing){if(existing.fingerprint!==requestFingerprint)fail('POSTAGE_REPRINT_CONFLICT','This print request was already saved with different details. Open the saved postage status.');return job;}if((job.postagePrintRequests?.length||0)>=100)fail('POSTAGE_REPRINT_LIMIT','This postage requires owner review in the carrier account before any further printing.');}
    const c=config();if(untracked&&!c.uspsUntracked4x6Validated)fail('USPS_POSTAGE_FORMAT_REVIEW_REQUIRED','The owner must approve the actual USPS untracked 4 × 6 postage format for this 203 DPI printer before printing.');if(!c.verifiedAt||c.dpi!==job.shipment.label.dpi)fail('PRINTER_REQUIRED','The saved labels require the same tested printer resolution used when they were bought.');
    if(untracked)await checkPrinter(c);
    const count=shipmentPackageCount(job),labels=[...job.labels].filter(label=>selected.includes(label.packageSequenceNumber||1)).sort((a,b)=>(a.packageSequenceNumber||1)-(b.packageSequenceNumber||1)),printCount=labels.length;for(const label of labels)validateUpsRasterLabel(label);
    if(typeof paymentLedger?.getPaidShipmentGuard!=='function')fail('REGISTER_PAID_SALE_REQUIRED','The exact saved payment must be checked before printing this saved postage.');const paidGuard=await paymentLedger.getPaidShipmentGuard(job);if(!paidGuard?.proof||typeof paidGuard.assertCurrent!=='function')fail('REGISTER_PAID_SALE_REQUIRED','The exact saved payment cannot be confirmed.');if(untracked)validateUntrackedPostageLabel(labels[0],job);
    const assertAuthority=()=>{try{const guardResult=paidGuard.assertCurrent();if(guardResult&&typeof guardResult.then==='function'){Promise.resolve(guardResult).catch(()=>{});fail('REGISTER_PAID_SALE_REQUIRED','The final saved payment check must finish before printing.');}if(review)security.requireManager(session);const actor=session?.counterPermissionCheckNow?.(review?'owner':'counter');if(actor&&typeof actor.then==='function'){Promise.resolve(actor).catch(()=>{});fail('PRINT_AUTHORIZATION_REQUIRED','The final operator check must finish before printing.');}if(actor&&actor.kind!=='disabled'&&actor.authenticated!==true)fail('PRINT_AUTHORIZATION_REQUIRED','Sign in again before printing saved postage.',401);if(typeof session?.counterPermissionCheck==='function'&&typeof session?.counterPermissionCheckNow!=='function')fail('PRINT_AUTHORIZATION_REQUIRED','The final operator check is unavailable. Sign in again before printing.',401);if(JSON.stringify(config())!==JSON.stringify(c)||store.read().restoreReviewRequired||store.read().maintenanceRestorePending||store.read().shippingHold)fail('PRINTER_CHANGED','Printer, carrier hold or store recovery settings changed. Check the saved postage before printing.');}catch(error){error.needsManualCheck=false;throw error;}};
    const recipe=record=>fingerprint({id:record.id,quoteId:record.quoteId,carrier:record.carrier,kind:record.kind??null,stationId:record.stationId??null,shipment:record.shipment,packages:record.packages,labels:record.labels,documents:record.documents,packingLines:record.packingLines||[],saleId:record.saleId??null,paymentSource:record.paymentSource??null}),originalRecipe=untracked?null:recipe(job);let originalGuard;
    const assertOriginal=()=>{if(untracked)return;if(!originalGuard?.record||typeof originalGuard.assertCurrent!=='function')fail('PRINT_ORIGINAL_SOURCE_REQUIRED','The complete original label record must be checked before printing. No new copy was sent.');let result;try{result=originalGuard.assertCurrent();}catch(error){if(error?.name==='CapturedPrivateReadError'&&error.code==='SOURCE_SNAPSHOT_CHANGED'&&error.status===409)fail('PRINT_ORIGINAL_SOURCE_CHANGED','The original saved label changed. Open its latest status before printing.');throw error;}if(result?.then){Promise.resolve(result).catch(()=>{});fail('PRINT_ORIGINAL_SOURCE_REQUIRED','The final original label check must finish synchronously before printing.');}if(result!==true)fail('PRINT_ORIGINAL_SOURCE_CHANGED','The original saved label changed. Open its latest status before printing.');trackedPolicy(originalGuard.record);if(originalGuard.record.status!=='purchased'||recipe(originalGuard.record)!==originalRecipe)fail('PRINT_ORIGINAL_SOURCE_CHANGED','The original saved label recipe changed. Keep its saved status.');};
    const assertCurrent=()=>{try{assertAuthority();assertOriginal();}catch(error){error.needsManualCheck=false;throw error;}};
    const refreshOriginal=async()=>{if(untracked)return;assertAuthority();const records=await jobs();assertAuthority();if(typeof records.getTrackingReadGuard!=='function')fail('PRINT_ORIGINAL_SOURCE_REQUIRED','This store cannot freshly check the complete original label record. No new copy was sent.');let next;
      try{next=await records.getTrackingReadGuard(job.id,{authorizeNow:()=>{assertAuthority();return true;}});}
      catch(error){assertAuthority();if(error?.name==='CapturedPrivateReadError'&&error.code==='SOURCE_SNAPSHOT_CHANGED'&&error.status===409)fail('PRINT_ORIGINAL_SOURCE_CHANGED','The original saved label changed. Open its latest status before printing.');throw error;}
      assertAuthority();originalGuard=next;assertCurrent();};
    await refreshOriginal();if(!untracked)await checkPrinter(c);
    const progress={attemptId:randomUUID(),startedAt:stamp(),reprint,boxes:labels.map(label=>({sequenceNumber:label.packageSequenceNumber||1,status:'pending',windowsJobId:null}))};
    // Journal each box before entering Windows, then persist its queue result.
    // A partial group or interruption always requires a physical queue check.
    assertCurrent();
    await update(job.id,{...(untracked?{postagePrintStartedAt:job.postagePrintStartedAt||stamp()}:{}),...(review?{postagePrintRequests:[...(job.postagePrintRequests||[]),{requestId,fingerprint:requestFingerprint,reason,queueChecked:true,originalNotUsed:true,at:stamp()}]}:{}),...(trackedRequestFingerprint?{printRequests:[...(job.printRequests||[]),{requestId,fingerprint:trackedRequestFingerprint,attemptId:progress.attemptId,at:stamp()}]}:{}),printStatus:'printing',printProgress:progress,physicalLabelConfirmed:false,message:`Sending ${printCount===count?(count===1?'the saved label':`all ${count} saved labels`):`saved labels for box ${selected.join(', ')}`} to Windows. If interrupted, check every label and the queue before reprinting.`},'print_started');
    let lastId=null,current=null,accepted=false;
    try{
      await refreshOriginal();
      for(const label of labels){
        current=progress.boxes.find(box=>box.sequenceNumber===(label.packageSequenceNumber||1));current.status='printing';
        await update(job.id,{printStatus:'printing',printProgress:progress},'box_print_started');
        await refreshOriginal();
        assertCurrent();
        const isPngLabel=label.format==='PNG';
        const result=await printer.printZpl({printerName:c.printerName,dataBase64:label.dataBase64,...(isPngLabel?{labelFormat:'PNG',imageBase64:label.dataBase64}:{}),documentName:`ShipSimple ${label.trackingNumber||job.trackingNumber||job.id} - ${untracked?'original untracked postage':`Box ${current.sequenceNumber} of ${count}`}`},{expectedDpi:job.shipment.label.dpi,...(c.labelProtocol?{labelProtocol:c.labelProtocol}:{}),operation:{sourceKind:'shipment',sourceId:job.id,attemptId:progress.attemptId,sequenceNumber:current.sequenceNumber,requestId:requestId||progress.attemptId},assertCurrent});
        accepted=true;lastId=result.windowsJobId;current.status='queued';current.windowsJobId=lastId;if(result.destination)current.destination=structuredClone(result.destination);if(result.queueJobId)current.queueJobId=result.queueJobId;
        await update(job.id,{printStatus:'printing',printProgress:progress,windowsJobId:lastId},'box_print_queued');
      }
      progress.completedAt=stamp();
      return await update(job.id,{printStatus:'queued',printProgress:progress,windowsJobId:lastId,message:`${printCount===count?(count===1?'Label':`All ${count} labels`):`Labels for box ${selected.join(', ')}`} sent to the Windows queue. Check ${count===1?'the physical label':'each physical label and its matching box'} before attaching.`},reprint?'reprint_queued':'print_queued');
    }catch(error){
      const uncertain=error.needsManualCheck||accepted||current?.status==='queued';
      if(current?.status==='printing')current.status=error.needsManualCheck?'unknown':'failed';
      return update(job.id,{printStatus:uncertain?'print_unknown':'failed',printProgress:progress,windowsJobId:error.windowsJobId||lastId,message:count>1?'The label group was interrupted. Check every physical label and the Windows queue before reprinting the saved group. No postage will be bought again.':error?.name==='PrintError'?error.message:'The print result could not be confirmed. Check the printer and Windows queue before reprinting.'},'print_problem');
    }
  }
  async function handle(req,res,url,session,payload){
    const route=url.pathname;
    const send=(status,data)=>{assertPaymentReplyAccess();res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));return true;};
    const previewRoute=/^\/api\/shipments\/([a-f0-9-]{36})\/label-preview\/([1-9]\d?)$/.exec(route);
    if(req.method==='GET'&&previewRoute){
      const {authorizeNow}=paymentAccessOptions();
      const current=()=>{
        authorizeNow();
        if(store.read().maintenanceRestorePending)fail('RESTORE_RESTART_REQUIRED','Finish store recovery before opening labels.',409);
        return true;
      };
      current();
      const records=await jobs();
      const original=await records.getTrackingReadGuard(previewRoute[1],{authorizeNow:current});
      const sequence=Number(previewRoute[2]);
      if(sequence>shipmentPackageCount(original.record))fail('LABEL_PREVIEW_BOX','Choose a box in this shipment.',404);
      const preview=await shippingLabelPreview(original.record,sequence);
      original.assertCurrent();
      current();
      return send(200,preview);
    }
    const cancellationRoute=/^\/api\/shipments\/([a-f0-9-]{36})\/cancellation-(status|checks)(?:\/([a-f0-9-]{36}))?$/.exec(route);
    if(cancellationRoute){
      const [,id,action,requestId]=cancellationRoute,access=paymentAccessOptions(),assertOwner=()=>{access.authorizeNow();security.requireManager(session);const person=session.counterPermissionCheckNow?.('counter');if(person?.then){Promise.resolve(person).catch(()=>{});fail('CANCELLATION_EMPLOYEE_REQUIRED','Sign in again before opening cancellation checks.',401);}if(!person?.staffId||person.authenticated!==true)fail('CANCELLATION_EMPLOYEE_REQUIRED','Use your own employee PIN before opening cancellation checks.',401);return true;};
      assertOwner();
      if(req.method==='GET'&&action==='checks'&&requestId)return send(200,await cancellations.receipt(id,requestId,{authorizeNow:assertOwner}));
      if(req.method==='POST'&&action==='status'&&!requestId)return locked(id,async()=>{const result=await cancellations.check(id,payload,{authorizeNow:assertOwner,actor:session.counterPermissionCheckNow('counter')});return send(200,{...publicJob(result.job),cancellationObservation:result.observation});});
      return false;
    }
    if(req.method==='GET'&&route==='/api/printers'){session.privateOutputAssertNow?.();security.requireManager(session);const printers=await printer.listPrinters();session.privateOutputAssertNow?.();return send(200,{printers});}
    if(req.method==='GET'&&route==='/api/shipments'){
      if(store.read().maintenanceRestorePending)fail('RESTORE_RESTART_REQUIRED','Restart ShipSimple to finish recovery before searching saved shipments.');
      const timeZone=store.read().settings?.origin?.timeZone||'America/Los_Angeles';
      const input={};for(const[key,value]of url.searchParams){if(!['query','ticket','from','to','carrier','status','offset','limit'].includes(key)||Object.hasOwn(input,key))fail('HISTORY_INVALID_FILTER','Use each shipment search filter once.',400);input[key]=value;}
      const legacy=!['query','from','to','carrier','status','offset','limit'].some(key=>Object.hasOwn(input,key)),filters=normalizeHistoryFilters({...input,limit:input.limit??(legacy?'50':'25')},timeZone);
      const records=await jobs();let result;
      if(!filters.query&&!filters.ticket&&typeof records.listAll==='function'){
        const matches=(await records.listAll()).filter(record=>historyMetadataMatches(record,filters)).sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)||a.id.localeCompare(b.id)),page=matches.slice(filters.offset,filters.offset+filters.limit),ids=new Set(page.map(record=>record.id));
        const snapshot=await readShipmentHistory(records,{filter:record=>ids.has(record.id)}),selected=searchShipmentHistory(snapshot.records,{...filters,offset:0});if(snapshot.records.length!==page.length||selected.totalMatches!==page.length)fail('HISTORY_SOURCE_CHANGED','Saved shipment status changed while this page was loading. Search the current saved records again.');
        result={...selected,totalMatches:matches.length,offset:filters.offset,limit:filters.limit,hasMore:filters.offset+filters.limit<matches.length};
      }else{const snapshot=await readShipmentHistory(records,{filter:record=>historyMetadataMatches(record,filters)});result=searchShipmentHistory(snapshot.records,filters);}
      if(legacy)result.shipments=result.shipments.map(({senderName,recipientName,...row})=>row);
      if((store.read().settings?.origin?.timeZone||'America/Los_Angeles')!==timeZone||store.read().maintenanceRestorePending)fail('HISTORY_SOURCE_CHANGED','Store recovery or time-zone settings changed. Search the current saved records again.');if(typeof session?.counterPermissionCheckNow==='function'){const proof=session.counterPermissionCheckNow('counter');if(proof&&typeof proof.then==='function'){Promise.resolve(proof).catch(()=>{});fail('STAFF_SIGN_IN_REQUIRED','Sign in again before searching saved shipments.',401);}if(!(proof?.kind==='disabled'||proof?.authenticated===true&&['owner','staff'].includes(proof.kind)))fail('STAFF_SIGN_IN_REQUIRED','Sign in again before searching saved shipments.',401);}return send(200,{...result,...(legacy&&result.hasMore?{limited:true}:{}),shipping:policy()});
    }
    const match=route.match(/^\/api\/shipments\/([a-f0-9-]{36})(?:\/(purchase|print|void|resolve|recover|confirm|documents|ticket|receipt)(?:\/(\d+))?)?$/);
    if(req.method==='GET'&&match){
      const job=await get(match[1]);
      if(match[2]==='receipt'){
        const business=store.read(),receipt=buildCustomerReceipt(job,business.settings,{logo:receiptLogoFromStore(business)});
        if(url.searchParams.get('format')==='html'){
          const paper=url.searchParams.get('paper')||'letter';if(!isReceiptPaper(paper))fail('INVALID_RECEIPT_PAPER','Choose Letter, 4 × 6, 80 mm or 58 mm receipt paper.',400);
          res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"});res.end(renderReceiptHtml(receipt,{paper}));return true;
        }
        return send(200,receipt);
      }
      if(match[2]==='documents'&&match[3]!==undefined){const d=job.documents?.[Number(match[3])];if(!d||d.format!=='PDF'||typeof d.dataBase64!=='string')fail('DOCUMENT_NOT_FOUND','This shipping document was not found.',404);const bytes=Buffer.from(d.dataBase64,'base64');if(bytes.length>7*1024*1024||!bytes.subarray(0,5).equals(Buffer.from('%PDF-')))fail('INVALID_DOCUMENT','The carrier document could not be opened. Check the carrier account.');res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="ShipSimple-${job.id}-${match[3]}.pdf"`,'Cache-Control':'no-store'});res.end(bytes);return true;}
      if(!match[2])return send(200,{...publicJob(job),handedOver:await isShipmentHandedOver(job.id)});return false;
    }
    if(req.method!=='POST')return false;
    if(route==='/api/shipments/manual'){
      if(typeof payload.requestId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(payload.requestId))fail('INVALID_MANUAL_REQUEST','Use the stable request ID for this completed website shipment.',400);
      const requestId=payload.requestId.toLowerCase();
      return locked(`manual:${requestId}`,async()=>{
        const carrier=typeof payload.carrier==='string'?payload.carrier.toLowerCase():'';
        if(!IDS.includes(carrier))fail('INVALID_MANUAL_CARRIER','Choose DHL, FedEx, UPS or USPS for this completed shipment.',400);
        const serviceName=strictText(payload.serviceName,'the carrier service name',100,{required:true}),ticket=ticketNumber(payload.ticketNumber),tracking=strictText(payload.trackingNumber,'the tracking number',80);
        if(tracking&&!/^[A-Za-z0-9][A-Za-z0-9 -]*$/.test(tracking))fail('INVALID_TRACKING_NUMBER','Use letters, digits, spaces or hyphens for the tracking number.',400);
        const cost=typeof payload.carrierCost==='string'?parseMoneyToCents(payload.carrierCost):null;
        if(cost===null||cost<=0||cost>1000000000)fail('INVALID_MANUAL_COST','Enter the confirmed carrier website cost as a positive USD amount with up to two decimal places.',400);
        if(payload.externalCompletionConfirmed!==true)fail('MANUAL_CONFIRMATION_REQUIRED','Confirm completion of every label on the carrier website.',400);
        if(!Number.isSafeInteger(payload.expectedCustomerTotalCents)||payload.expectedCustomerTotalCents<0)fail('INVALID_MANUAL_TOTAL','Review the exact customer price before saving this completed shipment.',400);
        const snapshot=manualPackage(payload.shipment,carrier),packageCount=snapshot.packages?.length||1;
        let packageTrackingNumbers=payload.packageTrackingNumbers;
        if(packageTrackingNumbers===undefined)packageTrackingNumbers=packageCount===1?[tracking]:Array(packageCount).fill('');
        if(!Array.isArray(packageTrackingNumbers)||packageTrackingNumbers.length!==packageCount)fail('INVALID_TRACKING_NUMBER','Use one tracking-number field for each box in this shipment.',400);
        packageTrackingNumbers=packageTrackingNumbers.map(value=>{const number=strictText(value,'each box tracking number',80);if(number&&!/^[A-Za-z0-9][A-Za-z0-9 -]*$/.test(number))fail('INVALID_TRACKING_NUMBER','Use letters, digits, spaces or hyphens for each tracking number.',400);return number;});
        const entered=packageTrackingNumbers.filter(Boolean);if(new Set(entered).size!==entered.length)fail('INVALID_TRACKING_NUMBER','Each box needs its own tracking number. Leave an unknown box number blank.',400);
        const selectedPacking=packingSelection(payload.packingLines);
        const recipientName=payload.recipientName===undefined?'':strictText(payload.recipientName,'the recipient name',100);
        let recipientContact;
        if(payload.recipientContact!==undefined){if(!payload.recipientContact||typeof payload.recipientContact!=='object'||Array.isArray(payload.recipientContact))fail('INVALID_RECORD_FIELD','Use the recipient contact fields as plain text.',400);recipientContact=Object.fromEntries(['name','company','phone','email'].map(key=>[key,strictText(payload.recipientContact[key],`the recipient ${key}`,key==='phone'?30:100)]));if(recipientContact.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientContact.email))fail('INVALID_RECORD_FIELD','Enter a valid recipient email address or leave it blank.',400);}
        const key=`manual:${requestId}`,fingerprintInput={carrier,serviceName,cost,expectedCustomerTotalCents:payload.expectedCustomerTotalCents,ticketNumber:ticket,trackingNumber:tracking,shipment:snapshot},inputFingerprint=fingerprint({...fingerprintInput,packageTrackingNumbers,...(selectedPacking.length?{packingLines:selectedPacking}:{}),...(recipientName?{recipientName}:{}),...(recipientContact?{recipientContact}:{})});
        const records=await jobs(),existing=await records.findByQuoteId(key);
        if(existing){const legacyMatch=!existing.manualInputVersion&&packageCount===1&&payload.packageTrackingNumbers===undefined&&existing.manualInputFingerprint===fingerprint(fingerprintInput);if(existing.manualInputFingerprint!==inputFingerprint&&!legacyMatch)fail('MANUAL_REQUEST_CONFLICT','This completed shipment was already saved with different details. Open its history record instead of saving it again.');return send(200,publicJob(existing));}
        const settings=store.read().settings;
        if(!settings?.configured)fail('SETUP_REQUIRED','Finish Store setup before saving completed shipments.',400);
        snapshot.origin=settings.origin.postalCode;
        const valid=validatePackage(snapshot,storeDate(now(), settings.origin.timeZone || 'America/Los_Angeles'));
        if(!valid.valid)fail('INVALID_MANUAL_SHIPMENT',Object.values(valid.errors)[0]||'Check the completed package details.',400);
        if(snapshot.declaredValue&&parseMoneyToCents(snapshot.declaredValue)===null)fail('INVALID_MANUAL_SHIPMENT','Use a valid USD declared value or leave it blank.',400);
        const shippingPricing=store.read().shippingPricing,price=calculateShippingPrice(cost,carrier,serviceName,settings,shippingPricing);
        if(!price)fail('SETUP_REQUIRED','Review the store markup and handling fee before saving this shipment.',400);
        const rule=shippingPricing?.rules?.find(item=>item.id===price.pricingRuleId),pricingRule={markupPercent:rule?.markupPercent??settings.markupPercent,flatFee:rule?.flatFee??settings.flatFee,...(rule?{id:rule.id,revision:price.pricingRuleRevision,minimumPrice:rule.minimumPrice,minimumAddedCents:price.minimumAddedCents}: {})};
        const prices=packingFields(packingPriceSnapshot(selectedPacking,store),price.totalCents);
        if(selectedPacking.length&&payload.packingCatalogRevision!==prices.packingCatalogRevision)fail('PACKING_CATALOG_CHANGED','Packing prices changed. Review the packing items and full customer total before saving this shipment.');
        if(payload.expectedCustomerTotalCents!==prices.customerTotalCents)fail('MANUAL_PRICE_CHANGED','The entered carrier cost, packing prices or protected store pricing rule changed. Review the full customer price before saving this completed shipment.');
        if(!paymentLedger?.verifyPaidManualShipment)fail('REGISTER_PAID_SALE_REQUIRED','Complete payment for this carrier website shipment in the ShipSimple register first.');
        const paid=await paymentLedger.verifyPaidManualShipment({...payload,carrier,serviceName,carrierCostCents:cost,shipment:payload.shipment,recipientContact,packingLines:selectedPacking,packingCatalogRevision:payload.packingCatalogRevision,allBoxesConfirmed:true});
        await paymentLedger.reservePaidManualShipment?.(requestId,paid);
        let manualCommitCheck;if(typeof paymentLedger.getPaidManualShipmentGuard!=='function')fail('REGISTER_PAID_SALE_REQUIRED','The exact saved manual payment must be checked before saving this completion.'); if(typeof paymentLedger.getPaidManualShipmentGuard==='function'){const finalPaid=await paymentLedger.getPaidManualShipmentGuard({...payload,carrier,serviceName,carrierCostCents:cost,shipment:payload.shipment,recipientContact,packingLines:selectedPacking,packingCatalogRevision:payload.packingCatalogRevision,allBoxesConfirmed:true});samePaidOriginal(paid,finalPaid.proof);finalPaid.assertCurrent();manualCommitCheck=()=>{finalPaid.assertCurrent();return true;};}
        const job=await records.create({id:requestId,quoteId:key,stationId:currentStation().stationId,stationName:currentStation().stationName,createdAt:stamp(),updatedAt:stamp(),source:'website',carrier,status:'external_completed',ticketNumber:paid.receiptNumber||ticket,saleId:paid.saleId||null,receiptNumber:paid.receiptNumber||'',manualShippingId:paid.manualId||null,paymentSource:paid.paymentSource||'shipsimple_register',recipientName:recipientContact?.name||recipientName,...(recipientContact?{recipientContact}:{}),trackingNumber:tracking||packageTrackingNumbers.find(Boolean)||null,packageCount,packages:packageTrackingNumbers.map((trackingNumber,index)=>({sequenceNumber:index+1,trackingNumber:trackingNumber||null})),serviceName,...prices,carrierEstimateCents:cost,carrierChargeCents:null,staffReportedCarrierCostCents:cost,payment:{confirmed:true,source:paid.paymentSource||'shipsimple_register',saleId:paid.saleId||null},externalCompletionConfirmed:true,shipment:snapshot,labels:[],documents:[],printStatus:'external',manualInputVersion:3,manualInputFingerprint:inputFingerprint,pricingRule,events:[{at:stamp(),action:'website_completion_recorded',status:'external_completed'}],warnings:['Carrier website completion and carrier cost are reported by staff. The saved register receipt verifies customer payment; it does not verify carrier billing or physical labels.'],message:'Completed website shipment saved locally and linked to its register receipt. No carrier purchase or print job was made by this action.'},{authorizeNow:manualCommitCheck});
        await paymentLedger.completePaidManualShipment?.(job.id,paid);
        return send(200,publicJob(job));
      });
    }
    if(route==='/api/shipping/setup'){
      security.requireManager(session);
      const next={printerName:text(payload.printerName,256),dpi:Number(payload.dpi),widthInches:4,heightInches:6,enabledCarriers:IDS.filter(id=>payload.enabledCarriers?.includes(id)),dhl4x6Validated:payload.dhl4x6Validated===true,...(payload.uspsUntracked4x6Validated!==undefined?{uspsUntracked4x6Validated:payload.uspsUntracked4x6Validated===true}:{})};
      if(payload.widthInches!==4||payload.heightInches!==6||![203,300].includes(next.dpi))fail('LABEL_SIZE_REQUIRED','Confirm 4 × 6 inch labels and the printer resolution before saving.',400);
      const matched=await checkPrinter(next);
      const classified=classifyPrinter(matched);
      if(typeof payload.labelProtocol==='string'&&['zpl','windows-gdi','star-raster','escpos-raster','tspl'].includes(payload.labelProtocol)){
        next.labelProtocol=payload.labelProtocol;
      }else if(classified.labelProtocol&&classified.labelProtocol!=='zpl'){
        next.labelProtocol=classified.labelProtocol;
      }
      if(printer.saveShippingConfig)await printer.saveShippingConfig(next,{assertCurrent:()=>security.requireManager(session)});
      else await store.update(d=>{security.requireManager(session);if(d.shippingHold)fail('PURCHASE_ON_HOLD','Finish the purchase or reconcile its hold before changing printer settings.');const current=d.shipping||{};if(current.printerName===next.printerName&&current.dpi===next.dpi&&current.labelProtocol===next.labelProtocol){next.verifiedAt=current.verifiedAt;next.test=current.test;}d.shipping=next;});return send(200,{shipping:policy()});
    }
    if(route==='/api/printer/sample'){
      const assertPermission=()=>{
        const proof=session.printerSampleAssertNow?.();
        if(proof?.then)Promise.resolve(proof).catch(()=>{});
        if(proof!==true)fail('PRINTER_SAMPLE_PERMISSION_REQUIRED','Sign in with permission to print a sample label.',403);
      };
      assertPermission();
      if(payload?.confirmed!==true||typeof payload.requestId!=='string'||!PRINT_REQUEST_ID.test(payload.requestId)||Object.keys(payload).some(key=>!['confirmed','requestId'].includes(key)))fail('PRINT_REQUEST_REQUIRED','Choose Print sample label to send one sample to this register’s printer.',400);
      security.rateLimit(session,'printer-sample',{limit:5,windowMs:60000});
      const station=currentStation(),saved=config(),requestId=payload.requestId.toLowerCase();
      if(!saved.printerName||!saved.verifiedAt)fail('PRINTER_SAMPLE_SETUP_REQUIRED','Ask the owner to set up and verify this register’s Zebra first.',409);
      const savedProof=fingerprint(saved);
      const assertCurrent=()=>{
        try{
          assertPermission();
          const data=store.read();
          if(data.shippingHold||data.maintenanceRestorePending||data.restoreReviewRequired||data.rescueReviewRequired)fail('PRINT_STORE_ON_HOLD','Finish the store recovery or carrier-account check before printing.',409);
          if(currentStation().stationId!==station.stationId||fingerprint(config())!==savedProof)fail('PRINTER_CHANGED','This register’s printer setup changed. Open Printers & equipment again.',409);
        }catch(error){error.needsManualCheck=false;throw error;}
      };
      assertCurrent();
      const selected=await checkPrinter(saved);
      assertCurrent();
      const result=await printer.printZpl({printerName:saved.printerName,dataBase64:createTestLabel({dpi:saved.dpi}),documentName:'ShipSimple equipment sample - TEST ONLY'},{expectedDpi:saved.dpi,expectedPrinter:selected,...(saved.labelProtocol?{labelProtocol:saved.labelProtocol}:{}),operation:{sourceKind:'utility',sourceId:station.stationId,attemptId:requestId,sequenceNumber:1,requestId},assertCurrent});
      assertPermission();
      if(result?.status!=='queued'||!Number.isSafeInteger(result.windowsJobId)||result.windowsJobId<=0)fail('PRINT_UNCONFIRMED','Check the label printer and its Windows queue before printing another sample.',503);
      return send(200,{message:'One sample label was sent to this register’s label printer. Check the label on the printer.'});
    }
    if(route==='/api/printer/test'){
      security.requireManager(session);if(payload.confirmed!==true)fail('CONFIRM_TEST','Confirm printing one test label.',400);
      const station=currentStation(),requestId=payload.requestId||randomUUID();if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(requestId)||station.stationId!==PRIMARY_STATION_ID&&!payload.requestId)fail('PRINT_REQUEST_REQUIRED','Open printer setup again before requesting this test.',400);
      let c=config();if(c.test?.id===requestId)return send(200,{test:c.test,message:'This original test label was already queued. Check its size, border and clarity at this register.'});await checkPrinter(c);
      if(printer.beginTest)c=await printer.beginTest({expectedConfig:c,assertCurrent:()=>security.requireManager(session)});
      else{await store.update(d=>{if(d.shippingHold)fail('PURCHASE_ON_HOLD','Finish the purchase or reconcile its hold before testing the printer.');if(d.shipping?.printerName!==c.printerName||d.shipping?.dpi!==c.dpi)fail('PRINTER_CHANGED','Printer settings changed. Select the queue and try the test again.');delete d.shipping.verifiedAt;delete d.shipping.test;});c=config();}
      const assertCurrent=()=>{try{security.requireManager(session);const data=store.read();if(data.shippingHold||data.maintenanceRestorePending||data.restoreReviewRequired||fingerprint(config())!==fingerprint(c)||currentStation().stationId!==station.stationId)fail('PRINTER_CHANGED','The register, operator or printer setup changed before this test. Open setup again.');}catch(error){error.needsManualCheck=false;throw error;}};
      const result=await printer.printZpl({printerName:c.printerName,dataBase64:printer.createTestLabel({dpi:c.dpi}),documentName:'ShipSimple TEST ONLY - NOT POSTAGE'},{expectedDpi:c.dpi,...(c.labelProtocol?{labelProtocol:c.labelProtocol}:{}),operation:{sourceKind:'test',sourceId:station.stationId,attemptId:requestId,sequenceNumber:1,requestId},assertCurrent});
      const test={id:requestId,windowsJobId:result.windowsJobId,at:result.queuedAt||stamp()};if(printer.recordTest)await printer.recordTest({test,printer:result.destination?.printer},{expectedConfig:c,assertCurrent:()=>security.requireManager(session)});else await store.update(d=>{if(d.shipping.printerName===c.printerName&&d.shipping.dpi===c.dpi)d.shipping.test=test;});return send(200,{test,message:'One test label was queued. Check its size, border and clarity at this register’s printer.'});
    }
    if(route==='/api/printer/confirm'){
      security.requireManager(session);const c=config();if(payload.confirmed!==true||!c.test||payload.testId!==c.test.id)fail('TEST_REQUIRED','Print and inspect the latest test label before confirming this printer.',400);
      if(printer.confirmTest)await printer.confirmTest({testId:payload.testId},{expectedConfig:c,assertCurrent:()=>security.requireManager(session)});
      else await store.update(d=>{if(d.shippingHold)fail('PURCHASE_ON_HOLD','Finish the purchase or reconcile its hold before changing printer acceptance.');if(d.shipping?.printerName!==c.printerName||d.shipping?.dpi!==c.dpi||d.shipping?.test?.id!==payload.testId)fail('TEST_REQUIRED','Printer settings or the latest test changed. Print and inspect a fresh test label.',400);d.shipping.verifiedAt=stamp();});return send(200,{shipping:policy()});
    }
    if(route==='/api/shipments/prepare'){
      const ticket=ticketNumber(payload.ticketNumber);
      const record=getQuote(payload.quoteId,session),provider=record.carrierOptions?.provider,c=await purchasePolicy(record.quote.carrier,provider);
      getQuote(payload.quoteId,session);if(JSON.stringify(c)!==JSON.stringify(config()))fail('SHIPPING_SETUP_CHANGED','Printer settings changed during preparation. Review setup and prepare again.');
      if(store.read().shippingHold)fail('PURCHASE_ON_HOLD','A previous label purchase needs a manager to check the carrier account first.');
      const existing=await(await jobs()).findByQuoteId(payload.quoteId),id=existing?.id||randomUUID();if(existing)assertJobStation(existing);
      const untracked=record.carrierOptions?.mailpieceKind==='untracked_first';if(untracked&&!c.uspsUntracked4x6Validated)fail('USPS_POSTAGE_FORMAT_REVIEW_REQUIRED','The owner must approve the actual USPS untracked 4 × 6 postage format for this 203 DPI printer before taking payment.');
      const shipment=prepareShipment(record,payload,c,id),adapter=await adapterFor(record.quote.carrier,provider);
      adapter.validateShipment?.(shipment,credentialsFor(store.read(),record.quote.carrier,provider),{now,dhl4x6Validated:!!c.dhl4x6Validated});
      if(existing&&existing.status!=='prepared')return send(200,publicJob(existing));
      const selectedPacking=packingSelection(payload.packingLines),prices=packingFields(packingPriceSnapshot(selectedPacking,store),record.quote.totalCents);
      if(selectedPacking.length&&payload.packingCatalogRevision!==prices.packingCatalogRevision)fail('PACKING_CATALOG_CHANGED','Packing prices changed. Review the packing items and full customer total before preparing this shipment.');
      if((selectedPacking.length||payload.expectedCustomerTotalCents!==undefined)&&payload.expectedCustomerTotalCents!==prices.customerTotalCents)fail('CUSTOMER_PRICE_CHANGED','Review the current shipping and packing total before preparing this shipment. Packing prices may have changed.');
      if(existing){
        if(JSON.stringify({...existing.shipment,reference:''})!==JSON.stringify({...shipment,reference:''}))fail('ALREADY_PREPARED','A shipment was already prepared from this quote with different contact or customs details. Find fresh rates to change it.');
        if(existing.sessionId!==session.id)fail('QUOTE_SESSION_REQUIRED','Use the browser session that prepared this shipment.');
        return locked(id,async()=>{
          const latest=await get(id);
          assertJobStation(latest);
          if(latest.status!=='prepared')return send(200,publicJob(latest));
          if(latest.sessionId!==session.id)fail('QUOTE_SESSION_REQUIRED','Use the browser session that prepared this shipment.');
          const changes={...prices,ticketNumber:ticket};
          if(Object.entries(changes).every(([key,value])=>JSON.stringify(latest[key])===JSON.stringify(value))){
            return send(200,publicJob(latest));
          }
          const check=()=>{
            assertPaymentReplyAccess();
            getQuote(payload.quoteId,session);
            assertPackingSnapshotCurrent(prices,store);
            return true;
          };
          const saved=await paymentLedger?.withUnpaidShipmentEdit?.(latest,()=>update(id,changes,'packing_reviewed',check));
          if(!saved)return send(409,{
            code:'REGISTER_SHIPPING_PAYMENT_REVIEW',shipmentId:id,
            error:'Check the original register payment before changing this shipment. The saved packing and price are unchanged. Do not collect another payment.',
          });
          return send(200,publicJob(saved));
        });
      }
      const job=await(await jobs()).create({...(untracked?{kind:'untracked_postage'}:{}),id,quoteId:payload.quoteId,stationId:currentStation().stationId,stationName:currentStation().stationName,createdAt:stamp(),updatedAt:stamp(),source:'api',carrierCredentialFingerprint:fingerprint(credentialsFor(store.read(),record.quote.carrier,provider)),carrierAccountFingerprint:shippingAccountFingerprint(credentialsFor(store.read(),record.quote.carrier,provider)),carrierSource:{environment:credentialsFor(store.read(),record.quote.carrier,provider)?.environment||'not_recorded',accountReference:provider==='easypost'?credentialsFor(store.read(),record.quote.carrier,provider)?.accountId||'Not recorded':'Original direct carrier account'},ticketNumber:ticket,carrier:record.quote.carrier,status:'prepared',trackingNumber:null,packageCount:getShipmentPackages(shipment).length,serviceName:record.quote.serviceName,...prices,carrierEstimateCents:record.quote.baseCents,carrierChargeCents:null,shipment,labels:[],documents:[],printStatus:'not_printed',events:[],sessionId:session.id,handoffBusinessFingerprint:handoffBusinessFingerprint(store.read(),record.quote.carrier,provider),configFingerprint:fingerprint({settings:store.read().settings,shipping:config(),credentials:credentialsFor(store.read(),record.quote.carrier,provider)})});
      return send(200,publicJob(job));
    }
    if(match){const[id,action]=[match[1],match[2]];
      if(action!=='ticket'&&(await get(id)).websiteWorkflow)fail('WEBSITE_WORKFLOW_REQUIRED','Resume this shipment in the guided buy and print workflow. Its purchase and physical labels must be checked there.');
      if(action==='ticket')return locked(id,async()=>{await get(id);if(!Object.hasOwn(payload,'ticketNumber'))fail('INVALID_RECORD_FIELD','Enter the receipt or ticket number, or explicitly clear the field.',400);const ticket=ticketNumber(payload.ticketNumber);return send(200,publicJob(await update(id,{ticketNumber:ticket},'ticket_updated')));});
      if(action==='purchase')return locked(id,async()=>{
        let job=await get(id);assertJobStation(job);
        if(job.status==='purchased')return send(200,publicJob(job));
        assertAutomaticContents(job.shipment);
        if(job.status!=='prepared')fail('PURCHASE_CHECK_REQUIRED','This purchase was already attempted. Check shipment history and the carrier account; it will not be bought again.');
        if(job.sessionId!==session.id){const savedPayment=await paymentLedger?.shippingPayment?.(job);if(savedPayment?.paid)fail('REGISTER_PAID_QUOTE_REVIEW_REQUIRED','The customer’s payment is saved. A manager must reconcile this receipt and a fresh carrier quote before buying a replacement label.');fail('QUOTE_SESSION_REQUIRED','Use the browser session that prepared this shipment.');}
        if(!paymentLedger?.verifyPaidShipment||!paymentLedger?.reservePaidShipment)fail('REGISTER_PAID_SALE_REQUIRED','Complete payment for this exact shipment in the ShipSimple register before buying labels.');
        if(payload.customerTotalCents!==undefined&&payload.customerTotalCents!==job.customerTotalCents)fail('PAYMENT_REQUIRED','Review the exact saved shipping price before buying postage.',400);
        const paid=await paymentLedger.verifyPaidShipment(job,payload.saleId,payload),paymentTicket=paid.receiptNumber||ticketNumber(payload.ticketNumber===undefined?job.ticketNumber:payload.ticketNumber);
        let record;try{record=getQuote(job.quoteId,session);}catch(error){if(paid.paymentSource==='shipsimple_register')fail('REGISTER_PAID_QUOTE_REVIEW_REQUIRED','The customer’s payment is saved, but this carrier quote is no longer current. A manager must reconcile the paid receipt and a fresh shipping price. No replacement label or extra charge was made.');throw error;}
        const provider=job.shipment?.carrierOptions?.provider;const c=await purchasePolicy(job.carrier,provider),data=store.read();if(job.kind==='untracked_postage'&&!c.uspsUntracked4x6Validated)fail('USPS_POSTAGE_FORMAT_REVIEW_REQUIRED','The owner must approve this original untracked postage format before purchase.');
        assertPackingSnapshotCurrent(job,store);
        if(job.configFingerprint!==fingerprint({settings:data.settings,shipping:c,credentials:credentialsFor(data,job.carrier,provider)}))fail('STALE_SHIPMENT','Store, printer or carrier settings changed. Find fresh rates before buying this label.');
        if(purchaseBusy||data.shippingHold)fail('PURCHASE_ON_HOLD','Another purchase is running or needs a manager carrier-account check.');
        purchaseBusy=true;
        try{
          await paymentLedger.reservePaidShipment(job,payload.saleId,payload);
          await store.update(d=>{getQuote(job.quoteId,session);if(d.restoreReviewRequired)fail('RESTORE_REVIEW_REQUIRED','A manager must review the restored carrier accounts and saved shipment states before postage can be bought.');assertPackingSnapshotCurrent(job,d);if(job.configFingerprint!==fingerprint({settings:d.settings,shipping:config(d.shipping||{}),credentials:credentialsFor(d,job.carrier,provider)}))fail('STALE_SHIPMENT','Store, printer or carrier settings changed. Find fresh rates before buying this label.');if(d.shippingHold)fail('PURCHASE_ON_HOLD','Another purchase needs a carrier-account check.');d.shippingHold={id,at:stamp(),carrier:job.carrier};});
          await update(id,{status:'purchasing',ticketNumber:paymentTicket,saleId:paid.saleId||null,receiptNumber:paid.receiptNumber||'',paymentSource:paid.paymentSource||'shipsimple_register',payment:{confirmed:true,source:paid.paymentSource||'shipsimple_register',saleId:paid.saleId||null,reference:paid.receiptNumber||text(payload.paymentReference,80)},message:'The carrier purchase is in progress. Do not create another label for this package.'},'purchase_started');
          let result;
          try{const adapter=await adapterFor(job.carrier,provider);await checkpointContinuityEffect('carrier-purchase',job.id);if(typeof paymentLedger.getPaidShipmentGuard!=='function')fail('REGISTER_PAID_SALE_REQUIRED','The original payment guard is unavailable. Check its saved receipt.');const currentPaid=await paymentLedger.getPaidShipmentGuard({...job,saleId:paid.saleId,receiptNumber:paid.receiptNumber,paymentSource:paid.paymentSource});samePaidOriginal(paid,currentPaid.proof);currentPaid.assertCurrent();getQuote(job.quoteId,session);if(job.configFingerprint!==fingerprint({settings:store.read().settings,shipping:config(),credentials:credentialsFor(store.read(),job.carrier,provider)}))fail('STALE_SHIPMENT','Carrier or printer setup changed before the original request.');result=await adapter.createShipment(job.shipment,credentialsFor(data,job.carrier,provider),{fetchImpl,timeoutMs:30000,now,dhl4x6Validated:!!c.dhl4x6Validated});}
          catch(error){
            const known=['AUTH_FAILED','INVALID_CREDENTIALS','SETUP_REQUIRED','UNSUPPORTED_OPTION','UNSUPPORTED_OPTIONS','UNSUPPORTED_SHIPMENT','LABEL_VALIDATION_REQUIRED','DHL_LABEL_VALIDATION_REQUIRED','UNSUPPORTED_DPI','SHIPMENT_REJECTED','INVALID_SHIPMENT','INVALID_CUSTOMS','UNSUPPORTED_LABEL','STALE_QUOTE','USPS_ENROLLMENT_REQUIRED','EXPORT_DECLARATION_REQUIRED'].includes(error?.code);
            const status=known?'purchase_rejected':'purchase_unknown',message=known?String(error.message).slice(0,500):'The carrier purchase result is uncertain. A charge or label may exist. A manager must check the carrier account before buying another label.';
            job=await update(id,{status,message,recovery:error.recovery?recoveryDetails(job.carrier,error.recovery,shipmentPackageCount(job)):null},status);
            await paymentLedger.fulfillmentResult?.(job,known?'rejected':'unknown');
            if(known)await clearPurchaseHold(id);
            return send(200,publicJob(job));
          }
          try{
            result=checkedPurchaseResult(result,job,c.dpi);
            result.warnings=[...(result.warnings||[])];
            if(result.carrierChargeCents===null||result.carrierChargeCents===undefined)result.warnings.push('The carrier did not confirm a final billed total. Check its account invoice; the displayed carrier cost remains an estimate.');
            else if(result.carrierChargeCents!==job.carrierEstimateCents)result.warnings.push(`Carrier charge differs from the estimate: estimate $${(job.carrierEstimateCents/100).toFixed(2)}, returned charge $${(result.carrierChargeCents/100).toFixed(2)}. ${shipmentGuidance.chargeReview}`);
            job=await update(id,{...result,status:'purchased',printStatus:'not_printed',message:'Postage purchased and original label saved. Preparing to print.'},'purchase_saved');
            await paymentLedger.fulfillmentResult?.(job,'purchased');
          }catch{
            // The charge can exist even if validation or local persistence failed. Keep the durable hold.
            try{job=await update(id,{status:'purchase_unknown',recovery:recoveryDetails(job.carrier,result,shipmentPackageCount(job)),message:'The carrier may have charged this shipment, but the complete label group could not be safely saved. Check every box in the carrier account. Do not buy again.'},'purchase_save_problem');}catch{}
            await paymentLedger.fulfillmentResult?.(job,'unknown');
            fail('PURCHASE_CHECK_REQUIRED','The carrier may have created a label or charge. Check shipment history and the carrier account before doing anything else.');
          }
          await clearPurchaseHold(id);
          try{job=await printJob(job,{session});}catch(error){const ambiguous=!(error instanceof ShippingError)&&!(error?.name==='PrintError'&&!error.needsManualCheck);job=await update(id,{printStatus:ambiguous?'print_unknown':'failed',message:ambiguous?'Postage is purchased. The print result could not be saved with certainty. Check the physical printer and Windows queue before reprinting.':`Postage is purchased and saved. ${error.message}`},'print_setup_problem');}return send(200,publicJob(job));
        }finally{purchaseBusy=false;}
      });
      if(action==='print')return locked(id,async()=>{const job=await get(id);return send(200,publicJob(await printJob(job,{reprint:payload.confirmed===true,checked:payload.printerChecked===true,session,requestId:payload.requestId,explicitRequest:true,originalNotUsed:payload.originalNotUsed,reason:payload.reason,selectionPayload:payload})));});
      if(action==='confirm')return locked(id,async()=>{const job=await get(id);if(job.status!=='purchased'||payload.physicalLabelConfirmed!==true||job.documents?.length&&payload.documentsConfirmed!==true)fail('INSPECT_SHIPMENT','Confirm the physical label is clear and the required customs documents have been printed and checked.',400);return send(200,publicJob(await update(id,{physicalLabelConfirmed:true,documentsConfirmed:!job.documents?.length||payload.documentsConfirmed===true,message:'Physical label and required shipping documents confirmed by staff.'},'staff_checked')));});
      if(action==='recover')return locked(id,async()=>{
        security.requireManager(session);const job=await get(id),held=store.read().shippingHold;
        if(payload.confirmed!==true||job.shipment?.carrierOptions?.provider!=='easypost'||!['purchasing','purchase_unknown'].includes(job.status)||held?.id!==id||job.payment?.confirmed!==true)fail('RECOVERY_NOT_AVAILABLE','Choose the held EasyPost shipment after checking its saved payment status.');
        const originalCredentials=credentialsFor(store.read(),job.carrier,'easypost');assertOriginalShippingCredentials(job,originalCredentials);const originalFingerprint=fingerprint(originalCredentials),assertOriginal=()=>{security.requireManager(session);if(fingerprint(credentialsFor(store.read(),job.carrier,'easypost'))!==originalFingerprint)fail('ORIGINAL_CARRIER_ACCOUNT_REQUIRED','The original carrier connection changed during recovery. Keep the hold and review the saved shipment.');};const result=checkedPurchaseResult(await recoverEasyPostShipment(job,originalCredentials,{fetchImpl,timeoutMs:30000}),job,job.shipment.label.dpi);assertOriginal();
        security.requireManager(session);const recovered=await update(id,{...result,...(job.kind==='untracked_postage'?{postageRecovered:true}:{}),status:'purchased',printStatus:'not_printed',message:'Original purchased EasyPost labels recovered and saved. No postage was bought and no print job was sent. Check the printer and Windows queue before choosing Reprint.'},'original_labels_recovered',assertOriginal);
        await paymentLedger?.fulfillmentResult?.(recovered,'purchased');
        await clearPurchaseHold(id);return send(200,publicJob(recovered));
      });
      if(action==='resolve')return locked(id,async()=>{
        security.requireManager(session);const job=await get(id);
        const held=store.read().shippingHold?.id===id,registerPayment=job.status==='prepared'?await paymentLedger?.shippingPayment?.(job):null,reservedRegister=registerPayment?.paid&&registerPayment.fulfillmentStatus==='reserved';
        if(!held&&!reservedRegister&&!['purchase_unknown','purchasing'].includes(job.status)||payload.confirmed!==true||!['not_created','handled_on_carrier'].includes(payload.outcome)||text(payload.note,300).length<10)fail('ACCOUNT_CHECK_REQUIRED','Check this carrier account and record what happened before clearing the purchase hold.',400);
        if(job.status==='purchased'&&payload.outcome==='not_created')fail('PURCHASE_EXISTS','This job already has a saved purchased label. Record it as handled on the carrier to clear the hold.');
        const paymentLookup=await paymentLedger?.shippingPayment?.(job),paidGuard=job.paymentSource==='shipsimple_register'&&typeof paymentLedger?.getPaidShipmentGuard==='function'?await paymentLedger.getPaidShipmentGuard(job):null;const actor=session.counterPermissionCheckNow?.('owner')||{kind:'owner',authenticated:true,name:'Owner'};if(actor&&typeof actor.then==='function'){Promise.resolve(actor).catch(()=>{});fail('ACCOUNT_CHECK_REQUIRED','Reopen owner access before reviewing the original account.',401);}const operator=session.inventoryEmployeeNow?.();if(operator&&typeof operator.then==='function'){Promise.resolve(operator).catch(()=>{});fail('ACCOUNT_CHECK_REQUIRED','The employee proof must finish first.',401);}const actualActor={kind:'owner',authenticated:true,name:'Owner',...(operator?.staffId?{staffId:operator.staffId,staffName:operator.name,role:operator.role}:{})},sourceReview={...manualShippingSourceReview(job,payload,actualActor,now()),paymentSource:job.paymentSource||job.payment?.source||'legacy_staff_statement',saleId:job.saleId||paymentLookup?.saleId||null},ownerLease=session.managerLeaseId,operatorBinding=shippingReviewActorBinding(operator),assertReview=()=>{security.requireManager(session);if(shippingReviewActorBinding(session.inventoryEmployeeNow?.())!==operatorBinding)fail('ORIGINAL_ACCOUNT_REVIEW_REQUIRED','The signed-in employee changed. Review the original account again.');const paid=paidGuard?.assertCurrent?.();if(paid&&typeof paid.then==='function'){Promise.resolve(paid).catch(()=>{});fail('ACCOUNT_CHECK_REQUIRED','The original paid-source check must finish first.');}if(session.managerLeaseId!==ownerLease||shippingSourceReview(job).sourceBinding!==sourceReview.sourceBinding)fail('ORIGINAL_ACCOUNT_REVIEW_REQUIRED','The owner approval or original source changed. Review it again.');};const updated=await update(id,{status:job.status==='purchased'?'purchased':payload.outcome==='not_created'?'purchase_not_created':'handled_on_carrier',message:text(payload.note,300),originalAccountReviews:[...(job.originalAccountReviews||[]),sourceReview]},'manager_account_check',assertReview);
        await paymentLedger?.fulfillmentResult?.(updated,payload.outcome==='not_created'?'rejected':job.status==='purchased'?'purchased':'completed');
        await clearPurchaseHold(id);return send(200,publicJob(updated));
      });
      if(action==='void')return locked(id,async()=>{
        const ownerProof=()=>{const recovery=store.read();if(recovery.restoreReviewRequired||recovery.maintenanceRestorePending)fail('RESTORE_REVIEW_REQUIRED','Finish the owner recovery review before requesting unused-postage cancellation. No cancellation was sent.');security.requireManager(session);const actor=session?.counterPermissionCheckNow?.('owner');if(actor&&typeof actor.then==='function'){actor.catch?.(()=>{});fail('VOID_OWNER_REQUIRED','Unlock owner access again before cancelling postage.',401);}if(typeof session?.counterPermissionCheckNow==='function'&&(actor?.kind!=='owner'||actor.authenticated!==true))fail('VOID_OWNER_REQUIRED','Unlock owner access again before cancelling postage.',401);if(session?.counterPermissionCheck&&!session?.counterPermissionCheckNow)fail('VOID_OWNER_REQUIRED','Reopen owner access before cancelling postage.',401);const counter=session?.counterPermissionCheckNow?.('counter');if(counter&&typeof counter.then==='function'){counter.catch?.(()=>{});fail('VOID_OWNER_REQUIRED','Sign in again before cancelling postage.',401);}return fingerprint({owner:actor?{kind:actor.kind,authenticated:actor.authenticated,name:actor.name}:null,counter:counter?{kind:counter.kind,staffId:counter.staffId,name:counter.name,role:counter.role,signedInAt:counter.signedInAt,authGeneration:counter.authGeneration}:null,managerLeaseId:session?.managerLeaseId||null,managerCredentialEpoch:session?.managerCredentialEpoch||0});};
        const ownerBinding=ownerProof(),assertSameOwner=()=>{if(ownerProof()!==ownerBinding)fail('VOID_OWNER_CHANGED','The signed-in owner changed. Review the saved shipment before requesting cancellation.',409);};const assertOwner=()=>{assertSameOwner();if(accountProof!==fingerprint(credentialsFor(store.read(),job.carrier,provider)))fail('VOID_ORIGINAL_ACCOUNT_REQUIRED','The carrier connection changed. Reopen this shipment and check its original account.');};const job=await get(id);assertSameOwner();
        if(job.voidReview&&job.voidReview.requestId===payload.requestId){if(fingerprint(job.voidReview)!==fingerprint({requestId:payload.requestId,reason:payload.reason?.trim(),unusedConfirmed:payload.unusedConfirmed,labelsRemovedConfirmed:payload.labelsRemovedConfirmed,carrierAccountChecked:payload.carrierAccountChecked,packageSequenceNumbers:job.voidReview.packageSequenceNumbers})||payload.confirmed!==true)fail('VOID_REQUEST_CONFLICT','This cancellation request was saved with different checks. Open the saved shipment status.');return send(200,publicJob(job));}
        const provider=job.shipment?.carrierOptions?.provider,data=store.read(),credentials=credentialsFor(data,job.carrier,provider),accountProof=fingerprint(credentials);
        assertOriginalShippingCredentials(job,credentials);if(provider!=='easypost'&&(job.carrierCredentialFingerprint?job.carrierCredentialFingerprint!==accountProof:job.configFingerprint!==fingerprint({settings:data.settings,shipping:config(),credentials})))fail('VOID_ORIGINAL_ACCOUNT_REQUIRED','The original carrier account cannot be confirmed. Use the account that created these labels to request cancellation.');
        const handedOver=await isShipmentHandedOver(id);
        // Check the declarations before contacting the provider. EasyPost needs a
        // fresh original-account tracker read, even when optional tracking is off.
        validateUnusedPostageDeclarations(job,payload,{fail,handedOver});
        let evidence;if(provider==='easypost'){try{evidence=await readEasyPostTracking(job,credentials,{fetchImpl,timeoutMs:10000});}catch{fail('VOID_CARRIER_CHECK_REQUIRED','Current tracking for every original box could not be confirmed. Check the carrier account. No cancellation was sent.');}}
        assertOwner();
        if(accountProof!==fingerprint(credentialsFor(store.read(),job.carrier,provider)))fail('VOID_ORIGINAL_ACCOUNT_REQUIRED','The carrier connection changed. Reopen this shipment and check its original account.');
        const review=validateUnusedPostageVoid(job,payload,{fail,handedOver:await isShipmentHandedOver(id),carrierEvidence:evidence});
        assertOwner();await update(id,{status:'void_requested',voidReview:review,message:'Unused-postage request started. The paid receipt is unchanged. Check the carrier account if interrupted.'},'void_started',assertOwner);
        const adapter=await adapterFor(job.carrier,provider);assertOwner();await checkpointContinuityEffect('carrier-void',job.id);assertOwner();
        try{const result=await adapter.voidShipment(job,credentials,{fetchImpl,timeoutMs:30000});return send(200,publicJob(await update(id,{status:result.status==='voided'?'voided':'void_requested',warnings:result.warnings||[],message:result.message||(result.status==='voided'?'Carrier confirmed cancellation. Check the original account for any credit; this does not refund the customer receipt.':'Cancellation/refund requested. Carrier approval is pending; the customer receipt is unchanged.')},'void_result')));}catch(error){return send(200,publicJob(await update(id,{status:error?.code==='VOID_UNSUPPORTED'?'purchased':'void_requested',message:error?.name==='CarrierError'?error.message:'The cancellation result is uncertain. Check the original carrier account. Do not submit another request or assume a refund.'},'void_check_required')));}
      });
    }
    return false;
  }
  async function withCredentialChange({provider,carrier,nextData},work){
    if(credentialChanging||purchaseBusy||locks.size)fail('CARRIER_SOURCE_IN_USE','Wait for the current original carrier action to finish before changing its connection.');credentialChanging=true;
    try{
      const before=fingerprint({easypost:store.read().easypost,carriers:store.read().carriers}),recordsMetadata=await(await jobs()).listAll();
      if(recordsMetadata.some(row=>row.storageStatus==='incomplete'))fail('CARRIER_SOURCE_IN_USE','An incomplete original shipment needs owner recovery before changing carrier access.');
      // Old EasyPost order voids used a first-child response. Inspect those
      // additional originals one at a time, without retaining full label jobs.
      for(const row of recordsMetadata.filter(row=>['purchasing','purchase_unknown','void_requested'].includes(row.status)||provider==='easypost'&&row.status==='voided')){
        if(carrier&&row.carrier!==carrier)continue;const original=await(await jobs()).get(row.id);if(!original)fail('CARRIER_SOURCE_IN_USE','An unresolved original shipment is missing. Keep carrier access unchanged.');
        assertShippingSourceChange([original],provider,carrier,name=>credentialsFor(nextData,name,provider==='easypost'?'easypost':undefined));
      }
      if(store.read().shippingHold&&!recordsMetadata.some(row=>row.id===store.read().shippingHold.id))fail('CARRIER_SOURCE_IN_USE','The held shipment source needs owner review before changing this connection.');
      const assertCurrent=()=>{if(!credentialChanging||purchaseBusy||locks.size||fingerprint({easypost:store.read().easypost,carriers:store.read().carriers})!==before)fail('CARRIER_SOURCE_IN_USE','The original carrier source changed during this review. Show its saved status before changing the key.');};assertCurrent();return await work(assertCurrent);
    }finally{credentialChanging=false;}
  }
  return {handle,publicState:policy,getStore:jobs,assertPreparedCurrent,prepareUnpaidHandoff,withCredentialChange,withJobLock:(id,action)=>{if(typeof action!=='function')fail('INVALID_SHIPMENT_ACTION','The saved shipment action could not be confirmed.');return locked(id,action);}};
}
