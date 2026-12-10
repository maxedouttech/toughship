import {createHash,randomBytes} from 'node:crypto';
import {MAX_PACKAGES,parseMoneyToCents} from '../dist/quote-core.mjs';

const TTL=10*60*1000;
const FIELDS=['origin','destination','country','weightLb','weightOz','length','width','height','shipDate','addressType','packaging','contents','declaredValue','signature','destinationStreet','destinationStreet2','destinationCity','destinationState','contentsKind','customsValue','manufactureCountry'];
const BOX_FIELDS=['weightLb','weightOz','length','width','height','declaredValue'];
const MAX_CAPTURES=MAX_PACKAGES*4;
const HOSTS={dhl:['mydhl.express.dhl'],fedex:['www.fedex.com'],ups:['www.ups.com','wwwapps.ups.com'],usps:['cns.usps.com','cnsb.usps.com']};
const clone=value=>structuredClone(value);
export class BrowserHelperError extends Error{constructor(code,message,status=400){super(message);this.name='BrowserHelperError';this.code=code;this.status=status;}}
const fail=(code,message,status)=>{throw new BrowserHelperError(code,message,status);};
function text(value,max,{optional=false}={}){
  if(optional&&(value===undefined||value===null))return '';
  if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f<>]/.test(value))fail('INVALID_HELPER_DATA','Use plain-text package and carrier details.');
  return value.trim();
}
// The carrier helper only needs to know that return-address fields require manual review.
// Customer identity and their return address never cross the helper boundary.
function hasCustomerReturnDetails(sender){
  if(!sender||typeof sender!=='object'||Array.isArray(sender))return false;
  const entered=value=>typeof value==='string'&&value.trim()!=='';
  const address=sender.address&&typeof sender.address==='object'&&!Array.isArray(sender.address)?sender.address:{};
  return [sender.name,sender.phone,address.city,address.state,address.postalCode,...(Array.isArray(address.streetLines)?address.streetLines:[])].some(entered);
}
/** Explicit allowlist keeps credentials, sender/recipient contacts and receipt and ticket data off the helper. */
export function normalizeHelperShipment(input){
  if(!input||typeof input!=='object'||Array.isArray(input))fail('INVALID_HELPER_PACKAGE','Prepare a package before opening the carrier helper.');
  if(input.packagingDetails!==undefined)fail('HELPER_PACKAGING_UNSUPPORTED','Use automatic shipping for these packaging choices, or enter this package directly on the carrier website. The browser helper cannot safely fill these packaging choices.');
  if(input.packages!==undefined&&(!Array.isArray(input.packages)||input.packages.length<1||input.packages.length>MAX_PACKAGES))fail('INVALID_HELPER_PACKAGE',`Prepare between one and ${MAX_PACKAGES} boxes for the carrier helper.`);
  const result={};for(const key of FIELDS)if(Object.hasOwn(input,key))result[key]=text(input[key],key==='contents'?200:120);
  result.customsConfirmed=input.customsConfirmed===true;
  result.customReturnAddress=input.customReturnAddress===true||hasCustomerReturnDetails(input.sender);
  if(!/^\d{5}(?:-\d{4})?$/.test(result.origin||'')||!/^[A-Z]{2}$/.test(result.country||'')||!result.destination||!/^\d{4}-\d{2}-\d{2}$/.test(result.shipDate||''))fail('INVALID_HELPER_PACKAGE','Check the origin, destination, country and ship date before preparing the helper.');
  const source=input.packages||[input],boxes=source.map((raw,index)=>{
    if(!raw||typeof raw!=='object'||Array.isArray(raw))fail('INVALID_HELPER_PACKAGE',`Check the details for box ${index+1}.`);
    const box={};for(const field of BOX_FIELDS)if(Object.hasOwn(raw,field))box[field]=text(raw[field],120);
    for(const field of ['length','width','height'])if(!/^\d+(?:\.\d+)?$/.test(box[field]||'')||Number(box[field])<=0||Number(box[field])>1000)fail('INVALID_HELPER_PACKAGE',`Enter the packed outside dimensions for box ${index+1} before preparing the helper.`);
    for(const field of ['weightLb','weightOz'])if(box[field]&&!/^\d+(?:\.\d+)?$/.test(box[field]))fail('INVALID_HELPER_PACKAGE',`Enter a valid packed weight for box ${index+1}.`);
    const pounds=Number(box.weightLb||0),ounces=Number(box.weightOz||0);
    if(!Number.isFinite(pounds)||!Number.isFinite(ounces)||pounds<0||ounces<0||ounces>=16||pounds+ounces/16<=0||pounds+ounces/16>10000)fail('INVALID_HELPER_PACKAGE',`Enter a valid positive packed weight for box ${index+1} before preparing the helper.`);
    if(box.declaredValue!==undefined&&box.declaredValue!==''&&(parseMoneyToCents(box.declaredValue)===null||parseMoneyToCents(box.declaredValue)>10000000))fail('INVALID_HELPER_PACKAGE',`Enter a valid declared value of up to $100,000 for box ${index+1}, or leave it blank.`);
    return box;
  });
  if(input.packages)for(const field of BOX_FIELDS){
    if(!Object.hasOwn(input,field))continue;
    const outer=field==='declaredValue'?(result[field]===''?null:parseMoneyToCents(result[field])):Number(result[field]||0);
    const inner=field==='declaredValue'?(boxes[0][field]===undefined||boxes[0][field]===''?null:parseMoneyToCents(boxes[0][field])):Number(boxes[0][field]||0);
    if(outer!==inner)fail('INVALID_HELPER_PACKAGE','The first box details changed. Prepare all boxes again before opening the helper.');
  }
  Object.assign(result,boxes[0]);if(boxes.length>1)result.packages=boxes;
  if(input.originDetails){const origin=input.originDetails;result.originDetails={streetLines:(Array.isArray(origin.streetLines)?origin.streetLines:[]).slice(0,2).map(line=>text(line,100)),city:text(origin.city,80,{optional:true}),state:text(origin.state,30,{optional:true}),postalCode:text(origin.postalCode,20,{optional:true}),countryCode:'US'};}
  return result;
}
export function validateHelperPageUrl(carrier,value){
  if(!HOSTS[carrier]||typeof value!=='string'||value.length>2048)fail('INVALID_CARRIER_PAGE','Open an official supported carrier quote page.');
  let url;try{url=new URL(value);}catch{fail('INVALID_CARRIER_PAGE','Open an official supported carrier quote page.');}
  if(url.protocol!=='https:'||url.username||url.password||url.port&&!['443'].includes(url.port)||!HOSTS[carrier].includes(url.hostname)||/\/(?:login|logon|signin|checkout|payment|billing|purchase)(?:[/.?#-]|$)/i.test(url.pathname))fail('INVALID_CARRIER_PAGE','Use the official carrier quote results page, not a login, checkout or payment page.');
  return url.origin+url.pathname; // Never retain URL tokens, account references or page fragments.
}
function normalizeCandidate(candidate){
  const serviceName=text(candidate?.serviceName,100),amount=candidate?.baseAmountUSD;
  if(!serviceName||typeof amount!=='string'||!/^\d{1,7}\.\d{2}$/.test(amount))fail('INVALID_HELPER_RATE','Choose a clearly named carrier service with an explicit USD total.');
  const baseCents=parseMoneyToCents(amount);if(baseCents===null||baseCents<=0||baseCents>100000000)fail('INVALID_HELPER_RATE','Choose a valid positive USD carrier total.');
  const evidenceText=text(String(candidate.evidenceText||'').replace(/\s+/g,' '),1000);
  if(!evidenceText)fail('INVALID_HELPER_RATE','The helper needs visible carrier evidence for staff review.');
  return {serviceName,baseAmountUSD:`${Math.floor(baseCents/100)}.${String(baseCents%100).padStart(2,'0')}`,baseCents,evidenceText};
}
const serviceKey=value=>value.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('en-US');
const usd=cents=>`${Math.floor(cents/100)}.${String(cents%100).padStart(2,'0')}`;
function captureScope(payload,packageCount){
  const scope=payload.scope??(packageCount===1?'shipment':undefined);
  if(!['shipment','box'].includes(scope))fail('HELPER_SCOPE_REQUIRED','Choose whether these prices cover one box or the complete shipment.',409);
  if(scope==='box'){
    if(!Number.isInteger(payload.packageSequenceNumber)||payload.packageSequenceNumber<1||payload.packageSequenceNumber>packageCount)fail('HELPER_BOX_REQUIRED','Choose the matching box before reading its carrier price.',409);
    return {scope,packageSequenceNumber:payload.packageSequenceNumber,packageCount};
  }
  if(packageCount>1){
    const coverage=payload.coverage,matched=coverage?.matchedSequenceNumbers;
    if(coverage?.packageCount!==packageCount||!Array.isArray(matched)||matched.length!==packageCount||matched.some((sequence,index)=>sequence!==index+1))fail('HELPER_COVERAGE_REQUIRED','A shipment total must visibly match every prepared box. Otherwise read and review each box separately.',409);
    return {scope,packageCount,coverage:{packageCount,matchedSequenceNumbers:[...matched]}};
  }
  return {scope,packageCount};
}
function candidateScope(raw,scope){
  if(scope.scope==='shipment'&&scope.packageCount>1&&(raw?.scope!=='shipment'||raw?.packageCount!==scope.packageCount))fail('HELPER_COVERAGE_REQUIRED','Choose an explicit carrier total covering every prepared box.',409);
  if(raw?.scope!==undefined&&raw.scope!==scope.scope||raw?.packageCount!==undefined&&raw.packageCount!==scope.packageCount||scope.scope==='box'&&raw?.packageSequenceNumber!==undefined&&raw.packageSequenceNumber!==scope.packageSequenceNumber)fail('HELPER_COVERAGE_REQUIRED','The captured price does not match the selected box or shipment.',409);
  return {...normalizeCandidate(raw),...scope};
}

/** In-memory, session-bound review queue. Nothing here buys or books a shipment. */
export function createBrowserHelper({now=Date.now}={}){
  const sessions=new Map();
  function key(session){if(!session?.id||typeof session.id!=='string')fail('HELPER_SESSION_REQUIRED','Open the local ShipSimple counter first.',401);return session.id;}
  function prune(){for(const[id,entry]of sessions)if(entry.package.expiresAt<=now())sessions.delete(id);}
  function current(session){prune();const entry=sessions.get(key(session));if(!entry)fail('HELPER_PACKAGE_EXPIRED','Prepare the current package in ShipSimple. Helper packages expire after 10 minutes.',409);return entry;}
  function snapshot(entry,id){if(typeof id!=='string'||entry.package.snapshotId!==id)fail('HELPER_PACKAGE_CHANGED','The prepared package changed. Fill the carrier form and read fresh prices again.',409);}
  function selections(entry){return [...entry.selections.values()].map(value=>clone(value)).sort((a,b)=>a.carrier.localeCompare(b.carrier)||a.sequenceNumber-b.sequenceNumber);}
  function groups(entry){
    const result=[],count=entry.package.packageCount;if(count<2)return result;
    for(const carrier of Object.keys(HOSTS)){
      const selected=selections(entry).filter(item=>item.carrier===carrier);
      if(selected.length!==count||selected.some((item,index)=>item.sequenceNumber!==index+1))continue;
      const first=selected[0];if(selected.some(item=>serviceKey(item.serviceName)!==serviceKey(first.serviceName)||item.pricingBasis!==first.pricingBasis))continue;
      let baseCents=0;for(const item of selected){baseCents+=item.baseCents;if(!Number.isSafeInteger(baseCents))fail('INVALID_HELPER_RATE','The combined carrier total is too large. Read fresh carrier prices.');}
      const components=selected.map(({sequenceNumber,captureId,candidateIndex,baseCents})=>({sequenceNumber,captureId,candidateIndex,baseCents}));
      const id=createHash('sha256').update(JSON.stringify([entry.package.snapshotId,carrier,serviceKey(first.serviceName),first.pricingBasis,components])).digest('hex');
      result.push({id,snapshotId:entry.package.snapshotId,carrier,scope:'group',packageCount:count,pricingBasis:first.pricingBasis,components,candidate:{serviceName:first.serviceName,baseAmountUSD:usd(baseCents),baseCents,evidenceText:`Sum of ${count} individually reviewed box prices for ${first.serviceName}: ${selected.map(item=>`Box ${item.sequenceNumber} USD ${usd(item.baseCents)}`).join('; ')}.`,scope:'group',packageCount:count},createdAt:Math.max(...selected.map(item=>item.reviewedAt)),expiresAt:entry.package.expiresAt});
    }
    return result;
  }
  function acceptGroup(entry,payload){
    if(payload.confirmedAllBoxes!==true)fail('HELPER_ALL_BOXES_REVIEW_REQUIRED','Check that every box uses this service and the combined total matches before importing.',409);
    const group=groups(entry).find(item=>item.id===payload.groupId);
    if(!group)fail('HELPER_GROUP_CHANGED','The reviewed box prices changed or are incomplete. Check every box and review the new combined total.',409);
    if(payload.pricingBasis!==undefined&&payload.pricingBasis!==group.pricingBasis)fail('HELPER_GROUP_CHANGED','The price basis changed. Review the new combined total.',409);
    if(entry.acceptedGroups.has(group.id))return clone(entry.acceptedGroups.get(group.id));
    const result={...group,groupId:group.id,source:'browser_helper',requiresReview:true,importable:true};entry.acceptedGroups.set(group.id,clone(result));return result;
  }
  return {
    setPackage(session,payload){
      prune();const id=key(session),shipment=normalizeHelperShipment(payload?.shipment),fingerprint=createHash('sha256').update(JSON.stringify(shipment)).digest('hex'),previous=sessions.get(id);
      if(payload?.reset!==true&&previous?.package.fingerprint===fingerprint)return clone(previous.package);
      if(!previous&&sessions.size>=1000)fail('HELPER_BUSY','Too many helper sessions are open. Close unused counters and try again.',429);
      const createdAt=now(),record={snapshotId:randomBytes(24).toString('hex'),fingerprint,shipment,packageCount:shipment.packages?.length||1,createdAt,expiresAt:createdAt+TTL};sessions.set(id,{package:record,captures:[],selections:new Map(),acceptedGroups:new Map()});return clone(record);
    },
    getPackage(session){return clone(current(session).package);},
    capture(session,payload){
      const entry=current(session);snapshot(entry,payload?.snapshotId);
      if(!Array.isArray(payload.candidates)||!payload.candidates.length||payload.candidates.length>20)fail('INVALID_HELPER_RATE','Read between one and twenty clearly identified visible USD rates.');
      if(entry.captures.length>=MAX_CAPTURES)fail('HELPER_CAPTURE_LIMIT','This shipment already has many captures. Prepare a fresh shipment to clear the review list.',429);
      const pageUrl=validateHelperPageUrl(payload.carrier,payload.pageUrl),scope=captureScope(payload,entry.package.packageCount),seen=new Set(),candidates=[];
      for(const raw of payload.candidates){const candidate=candidateScope(raw,scope),id=JSON.stringify([serviceKey(candidate.serviceName),candidate.baseCents]);if(!seen.has(id)){candidates.push(candidate);seen.add(id);}}
      const record={id:randomBytes(24).toString('hex'),snapshotId:entry.package.snapshotId,carrier:payload.carrier,pageUrl,...scope,candidates,createdAt:now(),expiresAt:entry.package.expiresAt,status:'pending_review'};entry.captures.push(record);return {capture:clone(record),message:scope.scope==='box'?'Box price is waiting for staff review in ShipSimple.':'Prices are waiting for staff review in ShipSimple.'};
    },
    list(session){const entry=current(session);return {snapshotId:entry.package.snapshotId,fingerprint:entry.package.fingerprint,packageCount:entry.package.packageCount,expiresAt:entry.package.expiresAt,captures:clone(entry.captures),selections:selections(entry),groups:clone(groups(entry))};},
    accept(session,payload){
      const entry=current(session);snapshot(entry,payload?.snapshotId);if(payload.groupId!==undefined)return acceptGroup(entry,payload);
      if(payload.confirmed!==true)fail('HELPER_REVIEW_REQUIRED','Check the service, final USD total and matching package before importing.',409);
      if(!['account','retail'].includes(payload.pricingBasis))fail('HELPER_PRICE_BASIS_REQUIRED','Confirm whether the carrier showed an account price or a retail/public price.',409);
      const capture=entry.captures.find(item=>item.id===payload.captureId);if(!capture||capture.expiresAt<=now())fail('HELPER_CAPTURE_EXPIRED','Read a fresh carrier price for this package.',409);
      if(!Number.isInteger(payload.candidateIndex)||!capture.candidates[payload.candidateIndex])fail('INVALID_HELPER_RATE','Select one captured service to review.');
      if(capture.scope==='shipment'&&capture.packageCount>1&&payload.confirmedAllBoxes!==true)fail('HELPER_ALL_BOXES_REVIEW_REQUIRED','Check every box and the final total for the entire shipment before importing.',409);
      if(capture.status==='reviewed'){
        if(capture.acceptedCandidateIndex===payload.candidateIndex&&capture.acceptedPricingBasis===payload.pricingBasis)return clone(capture.acceptedResult);
        fail('HELPER_ALREADY_REVIEWED','This capture was reviewed with another service or price basis. Read fresh carrier results to change it.',409);
      }
      const candidate=clone(capture.candidates[payload.candidateIndex]),common={captureId:capture.id,snapshotId:capture.snapshotId,carrier:capture.carrier,scope:capture.scope,packageCount:capture.packageCount,expiresAt:capture.expiresAt,pricingBasis:payload.pricingBasis,source:'browser_helper',requiresReview:true};
      let result;
      if(capture.scope==='box'){
        const selection={carrier:capture.carrier,sequenceNumber:capture.packageSequenceNumber,captureId:capture.id,candidateIndex:payload.candidateIndex,serviceName:candidate.serviceName,baseCents:candidate.baseCents,pricingBasis:payload.pricingBasis,reviewedAt:now()};
        entry.selections.set(`${capture.carrier}:${capture.packageSequenceNumber}`,selection);entry.acceptedGroups.clear();
        result={...common,packageSequenceNumber:capture.packageSequenceNumber,importable:false,selection:clone(selection)};
      }else result={...common,candidate,importable:true};
      capture.status='reviewed';capture.acceptedCandidateIndex=payload.candidateIndex;capture.acceptedPricingBasis=payload.pricingBasis;capture.acceptedResult=clone(result);return result;
    }
  };
}
