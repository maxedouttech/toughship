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
  const revoke=(entry,connection)=>{if(connection)entry.connections.delete(connection.lease.carrier);else entry.connections.clear();};
  const prune=()=>{for(const[key,entry]of sessions){if(isHeld())revoke(entry);else for(const connection of entry.connections.values())if(connection.lease.expiresAt<=now()||now()-connection.lastHeartbeatAt>=WATCHDOG)revoke(entry,connection);if(!entry.connections.size&&entry.touchedAt<now()-24*60*60*1000)sessions.delete(key);}};
  const status=entry=>{
    const connections=[...(entry?.connections.values()||[])].map(connection=>({carrier:connection.lease.carrier,lease:copy(connection.lease),pending:copy(connection.pending)})),latest=connections.at(-1);
    // The original fields remain a view of the latest start for older, single-carrier helpers.
    return{protocolVersion:2,comparisonReady:entry?.comparisonReady===true,draftId:entry?.draftId||null,lease:latest?.lease||null,pending:latest?.pending||null,connections};
  };
  function current(session){prune();const entry=sessions.get(sessionKey(session));if(entry)entry.touchedAt=now();return entry;}
  function matching(session,payload){
    const entry=current(session);
    const connection=entry&&TOKEN.test(payload.leaseId||'')?[...entry.connections.values()].find(value=>value.lease.id===payload.leaseId):null;
    if(!connection||payload.draftId!==entry.draftId||payload.draftId!==connection.lease.draftId)fail('BOX_SYNC_CONNECTION_CHANGED','Automatic carrier updates stopped or belong to another shipment. Turn the option on again for this customer.');
    return{entry,connection};
  }
  async function policy(entry){try{await assertAllowed();}catch(error){revoke(entry);throw error;}if(isHeld()){revoke(entry);fail('BOX_IMPORT_SHIPMENT_HELD','Finish or resolve the paid shipment before automatically changing box details.');}}
  return{
    status:session=>serial(()=>status(current(session))),
    register:(session,payload)=>serial(()=>{
      shape(payload,['previousDraftId','draftId','protocolVersion']);if(payload.protocolVersion!==undefined&&payload.protocolVersion!==2)fail('INVALID_BOX_SYNC','Reload ShipSimple before comparing carriers together.',400);if(!UUID.test(payload.draftId||'')||payload.previousDraftId!==null&&!UUID.test(payload.previousDraftId||''))fail('INVALID_BOX_SYNC_DRAFT','Use the current local shipment window.',400);
      const key=sessionKey(session);let entry=current(session);
      if(entry?.draftId===payload.draftId)return status(entry);
      if((entry?.draftId||null)!==payload.previousDraftId)fail('BOX_SYNC_DRAFT_CHANGED','Another shipment window changed the current customer. Reconnect from the current ShipSimple window.');
      if(!entry&&sessions.size>=1000)fail('BOX_SYNC_BUSY','Close unused counter windows and try again.',429);
      entry={draftId:payload.draftId,comparisonReady:payload.protocolVersion===2,connections:new Map(),touchedAt:now()};sessions.set(key,entry);return status(entry);
    }),
    start:(session,payload)=>serial(async()=>{
      shape(payload,['draftId','includeRates','carrier','comparison']);if(payload.includeRates!==undefined&&typeof payload.includeRates!=='boolean'||payload.comparison!==undefined&&typeof payload.comparison!=='boolean'||payload.comparison===true&&payload.includeRates!==true)fail('INVALID_BOX_SYNC','Choose whether this carrier connection may also copy shipping prices. Comparing carriers requires shipping prices.',400);const carrier=payload.carrier===undefined?'dhl':payload.carrier;if(!CARRIERS.includes(carrier))fail('INVALID_BOX_SYNC_CARRIER','Choose DHL, FedEx, UPS or USPS for this automatic connection.',400);const entry=current(session);if(!entry||payload.draftId!==entry.draftId)fail('BOX_SYNC_DRAFT_CHANGED','Reload the current ShipSimple window before connecting a carrier automatically.');
      if(payload.comparison===true&&!entry.comparisonReady)fail('COMPARE_UI_REQUIRED','Reload ShipSimple before comparing carriers together.');
      await policy(entry);if(payload.comparison===true){for(const connection of entry.connections.values())if(!connection.lease.comparison)revoke(entry,connection);entry.connections.delete(carrier);}else revoke(entry);
      entry.connections.set(carrier,{lease:{id:randomBytes(24).toString('hex'),draftId:entry.draftId,carrier,expiresAt:now()+TTL,...(payload.includeRates===true?{includeRates:true}:{}),...(payload.comparison===true?{comparison:true}:{})},pending:null,lastSequence:0,lastHeartbeatAt:now()});return status(entry);
    }),
    capture:(session,payload)=>serial(async()=>{
      const incomplete=payload?.state==='incomplete',quote=payload?.state==='quote';
      try{shape(payload,incomplete?['leaseId','draftId','sequence','state','reason']:quote?['leaseId','draftId','sequence','state','carrier','pageUrl','packages','quote']:['leaseId','draftId','sequence','carrier','pageUrl','packages']);}catch(error){try{const{entry,connection}=matching(session,payload);if(connection.lease.comparison)revoke(entry,connection);}catch{}throw error;}
      const{entry,connection}=matching(session,payload);await policy(entry);matching(session,payload);
      if(!incomplete&&payload.carrier!==connection.lease.carrier){revoke(entry,connection);fail('BOX_SYNC_CARRIER_CHANGED','The carrier does not match this automatic connection. Turn the option on again from the correct carrier page.');}
      if(quote&&connection.lease.includeRates!==true)fail(connection.lease.carrier==='dhl'?'DHL_PRICE_CONSENT_REQUIRED':'CARRIER_PRICE_CONSENT_REQUIRED','Turn on automatic carrier shipping prices in the helper before copying a price.');
      if(!Number.isSafeInteger(payload.sequence)||payload.sequence<1){if(connection.lease.comparison)revoke(entry,connection);fail('INVALID_BOX_SYNC_SEQUENCE','Read the current carrier boxes again.',400);}
      if(payload.sequence<=connection.lastSequence)return{accepted:false,reason:'out_of_order',...status(entry)};
      let normalized;try{normalized=incomplete?incompleteDetails(payload):quote?(connection.lease.carrier==='dhl'?normalizeDhlQuoteImport:normalizeCarrierQuoteImport)({carrier:payload.carrier,pageUrl:payload.pageUrl,packages:payload.packages,quote:payload.quote}):normalizeCarrierBoxImport({carrier:payload.carrier,pageUrl:payload.pageUrl,packages:payload.packages});}catch(error){if(quote||incomplete||connection.lease.comparison)revoke(entry,connection);throw error;}
      connection.lastSequence=payload.sequence;connection.lastHeartbeatAt=now();connection.pending={id:randomBytes(24).toString('hex'),sequence:payload.sequence,state:incomplete?'incomplete':quote?'quote':'ready',...normalized,createdAt:now(),expiresAt:connection.lease.expiresAt};return{accepted:true,...status(entry)};
    }),
    ack:(session,payload)=>serial(async()=>{
      shape(payload,['leaseId','draftId','captureId']);const{entry,connection}=matching(session,payload);await policy(entry);matching(session,payload);
      if(!connection.pending||!TOKEN.test(payload.captureId||'')||connection.pending.id!==payload.captureId)fail('BOX_SYNC_CAPTURE_CHANGED','Carrier box details changed. Waiting for the newest complete boxes.');
      connection.pending=null;return status(entry);
    }),
    ping:(session,payload)=>serial(()=>{shape(payload,['leaseId','draftId']);const{entry,connection}=matching(session,payload);connection.lastHeartbeatAt=now();return status(entry);}),
    stop:(session,payload)=>serial(()=>{
      shape(payload,['leaseId','draftId']);const entry=current(session),connection=entry&&[...entry.connections.values()].find(value=>value.lease.id===payload.leaseId);if(!connection||payload.draftId!==entry.draftId)return{stopped:false,...status(entry)};revoke(entry,connection);return{stopped:true,...status(entry)};
    })
  };
}
