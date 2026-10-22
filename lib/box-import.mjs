import {randomBytes} from 'node:crypto';
import {BrowserHelperError,validateHelperPageUrl} from './browser-helper.mjs';

const TTL=10*60*1000;
const FIELDS=['weightLb','weightOz','length','width','height'];
const CARRIERS=['dhl','fedex','ups','usps'];
const copy=value=>structuredClone(value);
const fail=(code,message,status=400)=>{throw new BrowserHelperError(code,message,status);};
function number(value,max,{zero=false}={}){
  return typeof value==='number'&&Number.isFinite(value)&&value>=(zero?0:0.000001)&&value<=max&&/^\d+(?:\.\d{1,6})?$/.test(String(value));
}
/** Only public carrier source and physical box measurements cross this boundary. */
export function normalizeCarrierBoxImport(payload){
  if(!payload||typeof payload!=='object'||Array.isArray(payload))fail('INVALID_BOX_IMPORT','Read the package weights and sizes from the carrier page again.');
  if(!CARRIERS.includes(payload.carrier))fail('BOX_IMPORT_CARRIER_UNSUPPORTED','Read box details from a supported DHL, FedEx, UPS or USPS page.');
  if(Object.keys(payload).some(key=>!['carrier','pageUrl','packages'].includes(key)))fail('INVALID_BOX_IMPORT','Send only converted carrier box weights in pounds / ounces and dimensions in inches.');
  const pageUrl=validateHelperPageUrl(payload.carrier,payload.pageUrl);
  if(!Array.isArray(payload.packages)||payload.packages.length<1||payload.packages.length>20)fail('INVALID_BOX_IMPORT','Read between one and twenty boxes for this shipment.');
  const packages=payload.packages.map((box,index)=>{
    if(!box||typeof box!=='object'||Array.isArray(box)||Object.keys(box).some(key=>!FIELDS.includes(key))||!number(box.weightLb,10000,{zero:true})||!number(box.weightOz,16,{zero:true})||box.weightOz>=16||!['length','width','height'].every(key=>number(box[key],1000))||box.weightLb+box.weightOz/16<=0||box.weightLb+box.weightOz/16>10000)fail('INVALID_BOX_IMPORT',`Box ${index+1}: check its positive packed weight and outside size. Use pounds / ounces and inches, with at most six decimal places.`);
    return Object.fromEntries(FIELDS.map(key=>[key,box[key]]));
  });
  return{carrier:payload.carrier,pageUrl,packages,packageCount:packages.length};
}

/** The original manual box-review endpoint remains DHL-only for older helpers. */
export function normalizeBoxImport(payload){
  if(payload&&payload.carrier!=='dhl')fail('BOX_IMPORT_CARRIER_UNSUPPORTED','Read box details from the DHL page. Other carriers can still be entered manually.');
  return normalizeCarrierBoxImport(payload);
}

/** One short-lived pending review per local browser session; no customer or account data. */
export function createBoxImport({now=Date.now}={}){
  const sessions=new Map();
  const key=session=>{if(!session?.id||typeof session.id!=='string')fail('HELPER_SESSION_REQUIRED','Open the local ShipSimple tab first.',401);return session.id;};
  const prune=()=>{for(const[id,entry]of sessions)if(entry.expiresAt<=now())sessions.delete(id);};
  return{
    set(session,payload){
      prune();const id=key(session),normalized=normalizeBoxImport(payload);
      if(!sessions.has(id)&&sessions.size>=1000)fail('BOX_IMPORT_BUSY','Close unused counter windows and read the carrier box details again.',429);
      const createdAt=now(),pending={id:randomBytes(24).toString('hex'),...normalized,createdAt,expiresAt:createdAt+TTL};sessions.set(id,pending);return{pending:copy(pending)};
    },
    get(session){prune();return{pending:copy(sessions.get(key(session))||null)};},
    ack(session,payload){
      prune();const sessionId=key(session),current=sessions.get(sessionId);
      if(!payload||typeof payload.id!=='string'||!/^[a-f0-9]{48}$/.test(payload.id)||!['apply','discard'].includes(payload.intent))fail('INVALID_BOX_IMPORT_ACK','Choose Use these box details or Discard for the current carrier capture.');
      if(!current||current.id!==payload.id)fail('BOX_IMPORT_CHANGED','These carrier box details changed or expired. Review the newest capture before using it.',409);
      sessions.delete(sessionId);return{acknowledged:true,id:current.id,intent:payload.intent};
    }
  };
}
