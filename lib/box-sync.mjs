import {randomBytes} from 'node:crypto';
import {BrowserHelperError} from './browser-helper.mjs';
import {normalizeCarrierBoxImport} from './box-import.mjs';
import {normalizeDhlQuoteImport} from './dhl-quote-import.mjs';
import {normalizeCarrierQuoteImport} from './carrier-quote-import.mjs';

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const TOKEN=/^[a-f0-9]{48}$/;
const TTL=10*60*1000;
const WATCHDOG=45000;
const CARRIERS=['dhl','fedex','ups','usps'];
const copy=value=>structuredClone(value);
const fail=(code,message,status=409)=>{throw new BrowserHelperError(code,message,status);};
function shape(input,keys){if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!keys.includes(key)))fail('INVALID_BOX_SYNC','Use the current carrier automatic connection and box details.',400);}
function incompleteDetails(payload){
  if(!Object.hasOwn(payload,'reason'))return {};
  if(typeof payload.reason!=='string'||!payload.reason.trim()||payload.reason.length>240||/[\u0000-\u001f\u007f-\u009f<>]/.test(payload.reason))fail('INVALID_BOX_SYNC_REASON','Use a short plain-text explanation of the missing carrier details.',400);
  const reason=payload.reason.normalize('NFKC').trim().replace(/\s+/g,' ');
  if(reason.length>240||/[\u0000-\u001f\u007f-\u009f<>]/.test(reason))fail('INVALID_BOX_SYNC_REASON','Use a short plain-text explanation of the missing carrier details.',400);
  return {reason};
}

/** Opt-in, current-draft visible measurement/quote transport. It never chooses or buys a shipment. */
export function createBoxSync({now=Date.now,assertAllowed=async()=>{},isHeld=()=>false}={}){
  const sessions=new Map();let queue=Promise.resolve();
  const serial=operation=>{const result=queue.then(operation);queue=result.catch(()=>{});return result;};
  const sessionKey=session=>{if(!session?.id||typeof session.id!=='string')fail('HELPER_SESSION_REQUIRED','Open the local ShipSimple tab first.',401);return session.id;};
  const revoke=entry=>{entry.lease=null;entry.pending=null;entry.lastSequence=0;entry.lastHeartbeatAt=0;};
  const prune=()=>{for(const[key,entry]of sessions){if(entry.lease&&(entry.lease.expiresAt<=now()||now()-entry.lastHeartbeatAt>=WATCHDOG||isHeld()))revoke(entry);if(!entry.lease&&entry.touchedAt<now()-24*60*60*1000)sessions.delete(key);}};
  const status=entry=>({draftId:entry?.draftId||null,lease:copy(entry?.lease||null),pending:copy(entry?.pending||null)});
  function current(session){prune();const entry=sessions.get(sessionKey(session));if(entry)entry.touchedAt=now();return entry;}
  function matching(session,payload){
    const entry=current(session);
    if(!entry?.lease||!TOKEN.test(payload.leaseId||'')||payload.leaseId!==entry.lease.id||payload.draftId!==entry.draftId||payload.draftId!==entry.lease.draftId)fail('BOX_SYNC_CONNECTION_CHANGED','Automatic carrier updates stopped or belong to another shipment. Turn the option on again for this customer.');
    return entry;
  }
  async function policy(entry){try{await assertAllowed();}catch(error){revoke(entry);throw error;}if(isHeld()){revoke(entry);fail('BOX_IMPORT_SHIPMENT_HELD','Finish or resolve the paid shipment before automatically changing box details.');}}
  return{
    status:session=>serial(()=>status(current(session))),
    register:(session,payload)=>serial(()=>{
      shape(payload,['previousDraftId','draftId']);if(!UUID.test(payload.draftId||'')||payload.previousDraftId!==null&&!UUID.test(payload.previousDraftId||''))fail('INVALID_BOX_SYNC_DRAFT','Use the current local shipment window.',400);
      const key=sessionKey(session);let entry=current(session);
      if(entry?.draftId===payload.draftId)return status(entry);
      if((entry?.draftId||null)!==payload.previousDraftId)fail('BOX_SYNC_DRAFT_CHANGED','Another shipment window changed the current customer. Reconnect from the current ShipSimple window.');
      if(!entry&&sessions.size>=1000)fail('BOX_SYNC_BUSY','Close unused counter windows and try again.',429);
      entry={draftId:payload.draftId,lease:null,pending:null,lastSequence:0,touchedAt:now()};sessions.set(key,entry);return status(entry);
    }),
    start:(session,payload)=>serial(async()=>{
      shape(payload,['draftId','includeRates','carrier']);if(payload.includeRates!==undefined&&typeof payload.includeRates!=='boolean')fail('INVALID_BOX_SYNC','Choose whether this carrier connection may also copy shipping prices.',400);const carrier=payload.carrier===undefined?'dhl':payload.carrier;if(!CARRIERS.includes(carrier))fail('INVALID_BOX_SYNC_CARRIER','Choose DHL, FedEx, UPS or USPS for this automatic connection.',400);const entry=current(session);if(!entry||payload.draftId!==entry.draftId)fail('BOX_SYNC_DRAFT_CHANGED','Reload the current ShipSimple window before connecting a carrier automatically.');
      await policy(entry);revoke(entry);entry.lease={id:randomBytes(24).toString('hex'),draftId:entry.draftId,carrier,expiresAt:now()+TTL,...(payload.includeRates===true?{includeRates:true}:{})};entry.lastHeartbeatAt=now();return status(entry);
    }),
    capture:(session,payload)=>serial(async()=>{
      const incomplete=payload?.state==='incomplete',quote=payload?.state==='quote';shape(payload,incomplete?['leaseId','draftId','sequence','state','reason']:quote?['leaseId','draftId','sequence','state','carrier','pageUrl','packages','quote']:['leaseId','draftId','sequence','carrier','pageUrl','packages']);
      const entry=matching(session,payload);await policy(entry);matching(session,payload);
      if(!incomplete&&payload.carrier!==entry.lease.carrier){revoke(entry);fail('BOX_SYNC_CARRIER_CHANGED','The carrier does not match this automatic connection. Turn the option on again from the correct carrier page.');}
      if(quote&&entry.lease.includeRates!==true)fail(entry.lease.carrier==='dhl'?'DHL_PRICE_CONSENT_REQUIRED':'CARRIER_PRICE_CONSENT_REQUIRED','Turn on automatic carrier shipping prices in the helper before copying a price.');
      if(!Number.isSafeInteger(payload.sequence)||payload.sequence<1)fail('INVALID_BOX_SYNC_SEQUENCE','Read the current carrier boxes again.',400);
      if(payload.sequence<=entry.lastSequence)return{accepted:false,reason:'out_of_order',...status(entry)};
      let normalized;try{normalized=incomplete?incompleteDetails(payload):quote?(entry.lease.carrier==='dhl'?normalizeDhlQuoteImport:normalizeCarrierQuoteImport)({carrier:payload.carrier,pageUrl:payload.pageUrl,packages:payload.packages,quote:payload.quote}):normalizeCarrierBoxImport({carrier:payload.carrier,pageUrl:payload.pageUrl,packages:payload.packages});}catch(error){if(quote||incomplete)revoke(entry);throw error;}
      entry.lastSequence=payload.sequence;entry.lastHeartbeatAt=now();entry.pending={id:randomBytes(24).toString('hex'),sequence:payload.sequence,state:incomplete?'incomplete':quote?'quote':'ready',...normalized,createdAt:now(),expiresAt:entry.lease.expiresAt};return{accepted:true,...status(entry)};
    }),
    ack:(session,payload)=>serial(async()=>{
      shape(payload,['leaseId','draftId','captureId']);const entry=matching(session,payload);await policy(entry);matching(session,payload);
      if(!entry.pending||!TOKEN.test(payload.captureId||'')||entry.pending.id!==payload.captureId)fail('BOX_SYNC_CAPTURE_CHANGED','Carrier box details changed. Waiting for the newest complete boxes.');
      entry.pending=null;return status(entry);
    }),
    ping:(session,payload)=>serial(()=>{shape(payload,['leaseId','draftId']);const entry=matching(session,payload);entry.lastHeartbeatAt=now();return status(entry);}),
    stop:(session,payload)=>serial(()=>{
      shape(payload,['leaseId','draftId']);const entry=current(session);if(!entry?.lease||payload.leaseId!==entry.lease.id||payload.draftId!==entry.draftId)return{stopped:false,...status(entry)};revoke(entry);return{stopped:true,...status(entry)};
    })
  };
}
