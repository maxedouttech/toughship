import {createHash,randomBytes} from 'node:crypto';
import {parseMoneyToCents} from '../dist/quote-core.mjs';

const TTL=10*60*1000;
const FIELDS=['origin','destination','country','weightLb','weightOz','length','width','height','shipDate','addressType','packaging','contents','declaredValue','signature','destinationStreet','destinationStreet2','destinationCity','destinationState','contentsKind','customsValue','manufactureCountry'];
const HOSTS={dhl:['mydhl.express.dhl'],fedex:['www.fedex.com'],ups:['www.ups.com','wwwapps.ups.com'],usps:['cns.usps.com','cnsb.usps.com']};
const clone=value=>structuredClone(value);
export class BrowserHelperError extends Error{constructor(code,message,status=400){super(message);this.name='BrowserHelperError';this.code=code;this.status=status;}}
const fail=(code,message,status)=>{throw new BrowserHelperError(code,message,status);};
function text(value,max,{optional=false}={}){
  if(optional&&(value===undefined||value===null))return '';
  if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f<>]/.test(value))fail('INVALID_HELPER_DATA','Use plain-text package and carrier details.');
  return value.trim();
}
/** Explicit allowlist keeps credentials, recipient contacts and Silver ticket data off the helper. */
export function normalizeHelperShipment(input){
  if(!input||typeof input!=='object'||Array.isArray(input))fail('INVALID_HELPER_PACKAGE','Prepare a package before opening the carrier helper.');
  if(input.packages!==undefined)fail('MULTI_BOX_HELPER_UNSUPPORTED','For multiple boxes, enter every box on the carrier website and enter its final total for all boxes in ShipSimple. The browser helper currently fills and reads one-box quotes only.',409);
  const result={};for(const key of FIELDS)if(Object.hasOwn(input,key))result[key]=text(input[key],key==='contents'?200:120);
  result.customsConfirmed=input.customsConfirmed===true;
  if(!/^\d{5}(?:-\d{4})?$/.test(result.origin||'')||!/^[A-Z]{2}$/.test(result.country||'')||!result.destination||!/^\d{4}-\d{2}-\d{2}$/.test(result.shipDate||''))fail('INVALID_HELPER_PACKAGE','Check the origin, destination, country and ship date before preparing the helper.');
  for(const key of ['length','width','height'])if(!/^\d+(?:\.\d+)?$/.test(result[key]||'')||Number(result[key])<=0||Number(result[key])>1000)fail('INVALID_HELPER_PACKAGE','Enter the packed outside dimensions before preparing the helper.');
  const pounds=Number(result.weightLb||0),ounces=Number(result.weightOz||0);
  if(!Number.isFinite(pounds)||!Number.isFinite(ounces)||pounds<0||ounces<0||ounces>=16||pounds+ounces/16<=0||pounds+ounces/16>10000)fail('INVALID_HELPER_PACKAGE','Enter a valid positive packed weight before preparing the helper.');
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

/** In-memory, session-bound review queue. Nothing here buys or books a shipment. */
export function createBrowserHelper({now=Date.now}={}){
  const sessions=new Map();
  function key(session){if(!session?.id||typeof session.id!=='string')fail('HELPER_SESSION_REQUIRED','Open the local ShipSimple counter first.',401);return session.id;}
  function prune(){for(const[id,entry]of sessions)if(entry.package.expiresAt<=now())sessions.delete(id);}
  function current(session){prune();const entry=sessions.get(key(session));if(!entry)fail('HELPER_PACKAGE_EXPIRED','Prepare the current package in ShipSimple. Helper packages expire after 10 minutes.',409);return entry;}
  function snapshot(entry,id){if(typeof id!=='string'||entry.package.snapshotId!==id)fail('HELPER_PACKAGE_CHANGED','The prepared package changed. Fill the carrier form and read fresh prices again.',409);}
  return {
    setPackage(session,payload){
      prune();const id=key(session),shipment=normalizeHelperShipment(payload?.shipment),fingerprint=createHash('sha256').update(JSON.stringify(shipment)).digest('hex'),previous=sessions.get(id);
      if(previous?.package.fingerprint===fingerprint)return clone(previous.package);
      if(!previous&&sessions.size>=1000)fail('HELPER_BUSY','Too many helper sessions are open. Close unused counters and try again.',429);
      const createdAt=now(),record={snapshotId:randomBytes(24).toString('hex'),fingerprint,shipment,createdAt,expiresAt:createdAt+TTL};sessions.set(id,{package:record,captures:[]});return clone(record);
    },
    getPackage(session){return clone(current(session).package);},
    capture(session,payload){
      const entry=current(session);snapshot(entry,payload?.snapshotId);
      if(!Array.isArray(payload.candidates)||!payload.candidates.length||payload.candidates.length>20)fail('INVALID_HELPER_RATE','Read between one and twenty clearly identified visible USD rates.');
      if(entry.captures.length>=20)fail('HELPER_CAPTURE_LIMIT','This package already has several captures. Prepare a fresh package to clear the review list.',429);
      const pageUrl=validateHelperPageUrl(payload.carrier,payload.pageUrl),seen=new Set(),candidates=[];
      for(const raw of payload.candidates){const candidate=normalizeCandidate(raw),id=JSON.stringify([candidate.serviceName,candidate.baseCents]);if(!seen.has(id)){candidates.push(candidate);seen.add(id);}}
      const record={id:randomBytes(24).toString('hex'),snapshotId:entry.package.snapshotId,carrier:payload.carrier,pageUrl,candidates,createdAt:now(),expiresAt:entry.package.expiresAt,status:'pending_review'};entry.captures.push(record);return {capture:clone(record),message:'Prices are waiting for staff review in ShipSimple.'};
    },
    list(session){const entry=current(session);return {snapshotId:entry.package.snapshotId,expiresAt:entry.package.expiresAt,captures:clone(entry.captures)};},
    accept(session,payload){
      const entry=current(session);snapshot(entry,payload?.snapshotId);if(payload.confirmed!==true)fail('HELPER_REVIEW_REQUIRED','Check the service, final USD total and matching package before importing.',409);
      if(!['account','retail'].includes(payload.pricingBasis))fail('HELPER_PRICE_BASIS_REQUIRED','Confirm whether the carrier showed an account price or a retail/public price.',409);
      const capture=entry.captures.find(item=>item.id===payload.captureId);if(!capture||capture.expiresAt<=now())fail('HELPER_CAPTURE_EXPIRED','Read a fresh carrier price for this package.',409);
      if(!Number.isInteger(payload.candidateIndex)||!capture.candidates[payload.candidateIndex])fail('INVALID_HELPER_RATE','Select one captured service to review.');
      if(capture.status==='reviewed'){
        if(capture.acceptedCandidateIndex===payload.candidateIndex&&capture.acceptedPricingBasis===payload.pricingBasis)return clone(capture.acceptedResult);
        fail('HELPER_ALREADY_REVIEWED','This capture was reviewed with another service or price basis. Read fresh carrier results to change it.',409);
      }
      const result={captureId:capture.id,snapshotId:capture.snapshotId,carrier:capture.carrier,candidate:clone(capture.candidates[payload.candidateIndex]),pricingBasis:payload.pricingBasis,source:'browser_helper',requiresReview:true};
      capture.status='reviewed';capture.acceptedCandidateIndex=payload.candidateIndex;capture.acceptedPricingBasis=payload.pricingBasis;capture.acceptedResult=clone(result);return result;
    }
  };
}
