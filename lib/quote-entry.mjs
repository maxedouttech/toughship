import {randomBytes} from 'node:crypto';
import {BrowserHelperError} from './browser-helper.mjs';

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const TOKEN=/^[a-f0-9]{48}$/;
const TTL=10*60*1000;
const MAX_SESSIONS=1000;
const clone=value=>structuredClone(value);
const fail=(code,message,status=409)=>{throw new BrowserHelperError(code,message,status);};
function shape(value,keys){
  if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value))||Object.keys(value).some(key=>!keys.includes(key)))fail('INVALID_QUOTE_ENTRY','Use the current ShipSimple shipment to fill carrier quote forms.',400);
}
function contacts(value){
  if(value===undefined)return;
  shape(value,['name','phone']);const result={};
  for(const[key,max]of [['name',80],['phone',40]]){
    if(!Object.hasOwn(value,key))continue;
    const raw=value[key];
    if(typeof raw!=='string'||raw.length>max||/[\u0000-\u001f\u007f-\u009f<>]/.test(raw))fail('INVALID_QUOTE_ENTRY_CONTACT','Use a short, plain-text recipient name and phone number.',400);
    const normalized=raw.normalize('NFKC').trim();
    if(normalized.length>max||/[\u0000-\u001f\u007f-\u009f<>]/.test(normalized))fail('INVALID_QUOTE_ENTRY_CONTACT','Use a short, plain-text recipient name and phone number.',400);
    if(normalized)result[key]=normalized;
  }
  return Object.keys(result).length?result:undefined;
}

/** Short-lived form-entry instructions only. This service never books, pays or persists a shipment. */
export function createQuoteEntry({now=Date.now,getSyncStatus,getPreparedPackage,assertAllowed=async()=>{},assertCurrent=()=>{}}={}){
  if(typeof getSyncStatus!=='function'||typeof getPreparedPackage!=='function')throw new TypeError('Quote entry requires the current comparison and prepared shipment.');
  const sessions=new Map();let queue=Promise.resolve();
  const serial=operation=>{const result=queue.then(operation);queue=result.catch(()=>{});return result;};
  const key=session=>{if(!session?.id||typeof session.id!=='string')fail('HELPER_SESSION_REQUIRED','Open the local ShipSimple counter first.',401);return session.id;};
  const prune=()=>{for(const[id,plan]of sessions)if(plan.expiresAt<=now())sessions.delete(id);};
  async function current(session,draftId,snapshotId){
    await assertAllowed(session);
    const sync=await getSyncStatus(session);
    if(sync?.comparisonReady!==true)fail('QUOTE_ENTRY_UPDATE_REQUIRED','Reload ShipSimple before filling carrier quote forms together.');
    if(sync.draftId!==draftId)fail('QUOTE_ENTRY_DRAFT_CHANGED','The shipment changed. Start a new carrier quote search from ShipSimple.');
    const prepared=await getPreparedPackage(session);
    if(prepared?.snapshotId!==snapshotId||!TOKEN.test(prepared.snapshotId||'')||!Number.isSafeInteger(prepared.expiresAt)||prepared.expiresAt<=now())fail('QUOTE_ENTRY_PACKAGE_CHANGED','The prepared shipment changed or expired. Start a new carrier quote search.');
    if(!prepared.shipment||typeof prepared.shipment!=='object'||!Number.isInteger(prepared.packageCount)||prepared.packageCount<1||prepared.packageCount>20)fail('QUOTE_ENTRY_PACKAGE_CHANGED','Prepare every box again before filling carrier quote forms.');
    // Recheck the draft after an asynchronous prepared-shipment lookup. A reset must not revive an older customer.
    const latest=await getSyncStatus(session);
    if(latest?.comparisonReady!==true||latest.draftId!==draftId||prepared.expiresAt<=now())fail('QUOTE_ENTRY_DRAFT_CHANGED','The shipment changed. Start a new carrier quote search from ShipSimple.');
    assertCurrent(session,prepared);
    return prepared;
  }
  return{
    create:(session,payload)=>serial(async()=>{
      const sessionId=key(session);prune();shape(payload,['draftId','snapshotId','recipientContact']);
      if(!UUID.test(payload.draftId||'')||!TOKEN.test(payload.snapshotId||''))fail('INVALID_QUOTE_ENTRY','Prepare the current ShipSimple shipment before filling carrier quote forms.',400);
      const contact=contacts(payload.recipientContact);
      let prepared;try{prepared=await current(session,payload.draftId,payload.snapshotId);}catch(error){sessions.delete(sessionId);throw error;}
      if(!sessions.has(sessionId)&&sessions.size>=MAX_SESSIONS)fail('QUOTE_ENTRY_BUSY','Close unused counter windows and try again.',429);
      const createdAt=now(),shipment=clone(prepared.shipment);
      if(prepared.expiresAt<=createdAt){sessions.delete(sessionId);fail('QUOTE_ENTRY_PACKAGE_CHANGED','The prepared shipment expired. Start a new carrier quote search.');}
      if(contact)shipment.recipientContact=contact;
      const plan={id:randomBytes(24).toString('hex'),draftId:payload.draftId,snapshotId:prepared.snapshotId,shipment,packageCount:prepared.packageCount,createdAt,expiresAt:Math.min(createdAt+TTL,prepared.expiresAt)};
      sessions.set(sessionId,plan);return clone(plan);
    }),
    get:(session,payload)=>serial(async()=>{
      const sessionId=key(session);prune();shape(payload,['planId','capability']);
      if(payload.capability!=='enter-once-v1'||!TOKEN.test(payload.planId||''))fail('QUOTE_ENTRY_UPDATE_REQUIRED','Use the current ShipSimple Carrier Helper to fill carrier quote forms.',400);
      const plan=sessions.get(sessionId);
      if(!plan||plan.id!==payload.planId)fail('QUOTE_ENTRY_EXPIRED','This carrier quote search ended. Start a new search from ShipSimple.');
      try{await current(session,plan.draftId,plan.snapshotId);}catch(error){sessions.delete(sessionId);throw error;}
      return clone(plan);
    }),
  };
}
