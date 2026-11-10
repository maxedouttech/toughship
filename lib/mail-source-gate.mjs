import {activeCardAttempt} from './register-card-state.mjs';
import {AsyncLocalStorage} from 'node:async_hooks';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {RegisterError} from './register.mjs';
import {openFinancialReader} from './financial-reader.mjs';
import {capturePaymentEffectAccess} from './payment-access-context.mjs';
import {currentStation,assertStationCurrent} from './station-context.mjs';

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const clone=value=>structuredClone(value),hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail=(code,message,status=409)=>{throw new RegisterError(code,message,status);};
export const MAIL_SOURCE_GATE_LIMITS=Object.freeze({operations:64,keys:1024,keysPerOperation:201,uncertain:64});
const keyCheck=value=>{if(typeof value!=='string'||!/^\/(?:package|lease)\/[a-f0-9-]{36}$/.test(value)||!UUID.test(value.slice(value.lastIndexOf('/')+1)))fail('MAIL_SOURCE_REFERENCE_INVALID','Open the original package or mailbox charge again.');return value;};

/** One original store process owns this bounded gate. It is not a distributed
 * lock. A lease never expires into permission while its native write is pending. */
export function createMailSourceGate({root,limits=MAIL_SOURCE_GATE_LIMITS}={}){
 if(typeof root!=='string'||!root)throw TypeError('Original mail source storage is required.');const namespace=path.resolve(root).toLowerCase(),scope=new AsyncLocalStorage(),tails=new Map(),uncertain=new Map();let operations=0,overflow=false;
 for(const [name,max]of Object.entries(MAIL_SOURCE_GATE_LIMITS))if(!Number.isSafeInteger(limits[name])||limits[name]<1||limits[name]>max)throw TypeError('Unsupported mail admission limits.');
 const normalize=keys=>{if(!Array.isArray(keys)||!keys.length||keys.length>limits.keysPerOperation)fail('MAIL_SOURCE_GATE_CAPACITY','This sale has too many original mail charges. Keep it saved and ask the owner to review it.',413);return [...new Set(keys.map(keyCheck))].sort();};
 function checkHolds(permit,keys){if(!permit||permit.closed||permit.namespace!==namespace||keys.some(key=>!permit.keys.has(key)))fail('MAIL_SOURCE_GATE_REQUIRED','The original package payment check is unavailable. Reopen its saved charge.',503);permit.authorizeNow();return true;}
 function active(keys){const held=scope.getStore();if(!held)return null;checkHolds(held,keys);return held;}
 async function withKeys(keys,{authorizeNow=()=>true,request=null,resolveUncertain}={},work){
  keys=normalize(keys);const nested=scope.getStore();if(nested){authorizeNow();checkHolds(nested,keys);return work(nested);}
  authorizeNow();if(overflow)fail('MAIL_SOURCE_RESULT_REVIEW_REQUIRED','An earlier payment needs original-result review. Keep these packages here and ask the owner to check Saved sales.');if(operations>=limits.operations||new Set([...tails.keys(),...keys]).size>limits.keys)fail('MAIL_SOURCE_GATE_BUSY','Another package payment or charge review is finishing. Wait a moment, then try again.');
  operations++;const leases=[];let permit;
  try{
   for(const key of keys){const previous=tails.get(key)||Promise.resolve();let release;const own=new Promise(resolve=>release=resolve);tails.set(key,own);leases.push({key,own,release});await previous;authorizeNow();}
   for(const key of keys){const held=uncertain.get(key);if(held){let known=false;if(typeof resolveUncertain==='function')known=await resolveUncertain(clone(held));authorizeNow();if(known===true){for(const [other,value]of uncertain)if(value.id===held.id)uncertain.delete(other);}else fail('MAIL_SOURCE_RESULT_REVIEW_REQUIRED','An earlier mail payment needs its original saved-result check. Keep this package here. Open Saved sales; do not charge, waive or replace its source again.');}}
   permit={namespace,keys:new Set(keys),closed:false,authorizeNow,request:request?clone(request):null,prepared:new Map(),assertCurrent(){return checkHolds(permit,keys);},markUncertain(){if(!request)return;if(uncertain.size+keys.filter(key=>!uncertain.has(key)).length>limits.keys||new Set([...uncertain.values()].map(value=>value.id)).size>=limits.uncertain){overflow=true;return;}const note={id:hash([namespace,request]),request:clone(request)};for(const key of keys)uncertain.set(key,note);}};
   return await scope.run(permit,()=>work(permit));
  }finally{if(permit)permit.closed=true;for(const lease of [...leases].reverse()){lease.release();if(tails.get(lease.key)===lease.own)tails.delete(lease.key);}operations--;}
 }
 return Object.freeze({namespace,withKeys,current(){const held=scope.getStore();if(held)checkHolds(held,[...held.keys]);return held||null;},active,assertHeld(keys){if(!active(normalize(keys)))fail('MAIL_SOURCE_GATE_REQUIRED','Reopen this original mail charge before continuing.',503);return true;},get pending(){return operations;},metrics:()=>({operations,keys:tails.size,uncertainKeys:uncertain.size,uncertainRequests:new Set([...uncertain.values()].map(value=>value.id)).size,overflow})});
}

const sourceSet=cart=>(cart.lines||[]).filter(line=>line.sourceType).map(line=>[line.sourceType,line.sourceId]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
// Preserve a definite source refusal through the existing Register storage
// error boundary; it must not become a fabricated storage-unknown result.
function preparedCurrent(proof){try{return proof.assertCurrent();}catch(error){if(error?.name==='MailServicesError')fail(error.code,error.message,error.status||409);throw error;}}
function requestAccess(session){const original=capturePaymentEffectAccess(),station=currentStation();const check=()=>{original?.check();assertStationCurrent(station);const proof=session?.counterPermissionCheckNow?.('counter');if(proof?.then){proof.catch?.(()=>{});fail('MAIL_SOURCE_ACCESS_REQUIRED','The original employee check must finish before changing mail charges.',401);}return true;};check();return check;}

export function createMailSourceAdmission({root,getMail,getRegister}={}){
 const gate=createMailSourceGate({root});
 async function absence(sourceIds,session,check){if(!sourceIds.length)return null;check();const register=await getRegister();check();const reader=await openFinancialReader(register,{session,authorizeNow:check}),ids=new Set(sourceIds);for await(const page of reader.scan('carts',{predicate:cart=>activeCardAttempt(cart)?.frozen.lines.some(line=>line.sourceType==='mail-services'&&ids.has(line.sourceId))}))if(page.length){reader.checkCurrent();fail('REGISTER_SOURCE_PAYMENT_PENDING','Check the original card payment before changing this mailbox or package charge.');}for await(const page of reader.scan('sales',{predicate:sale=>sale.status==='paid'&&sale.lines.some(line=>line.sourceType==='mail-services'&&ids.has(line.sourceId))}))if(page.length){reader.checkCurrent();fail('MAIL_SERVICE_SOURCE_HAS_RECEIPT','An original payment already uses this charge or an earlier unresolved charge for this same package or mailbox. Choose Find original payment in the Payment section. Keep the package here; do not collect payment again, waive or replace its source.');}reader.checkCurrent();return reader;}
 async function originalRequestKnown(note,session,check){check();const register=await getRegister(),reader=await openFinancialReader(register,{session,authorizeNow:check});check();const {requestId,cartId,action,requestFingerprint}=note.request;if(action==='pay'){const result=await reader.requestReceipt(requestId);reader.checkCurrent();return result.records.some(row=>row.map==='sales'&&row.record.cartId===cartId&&row.record.requestId===requestId&&row.record.requestFingerprint===requestFingerprint);}if(['square-reserve','stripe-reserve'].includes(action)){const cart=await reader.get('carts',cartId),attempt=action==='stripe-reserve'?cart?.stripeAttempt:cart?.squareAttempt;reader.checkCurrent();return attempt?.requestId===requestId&&attempt.reservationFingerprint===requestFingerprint;}const result=await reader.cartRequest(cartId,requestId);reader.checkCurrent();return result?.requestFingerprint===requestFingerprint;}
 async function withRegister({register,cartId,action,payload,session},work){
  const check=requestAccess(session),reader=await openFinancialReader(register,{session,authorizeNow:check}),cart=await reader.get('carts',cartId);check();if(!cart)return work(session);const existing=(cart.lines||[]).filter(line=>line.sourceType==='mail-services').map(line=>line.sourceId),incoming=action==='source'&&payload.sourceType==='mail-services'?[payload.sourceId]:[],ids=[...new Set([...existing,...incoming])];if(!ids.length)return work(session);const mail=await getMail();check();const keys=mail.sourceRecordKeys({sourceIds:ids}),original={id:cart.id,revision:cart.revision,sources:sourceSet(cart)},known=cart.status==='paid'||cart.requests?.some(row=>row.requestId===payload.requestId),request={action,cartId,requestId:payload.requestId};
  request.requestFingerprint=hash({scope:action+':'+cartId,...payload,requestId:payload.requestId});return gate.withKeys(keys,{authorizeNow:check,request,resolveUncertain:note=>originalRequestKnown(note,session,check)},async permit=>{
   check();const preparedIds=['pay','square-reserve','stripe-reserve'].includes(action)?existing:incoming;if(!known){const siblings=[...new Set(preparedIds.flatMap(sourceId=>mail.sourceAdmissionIds({action:'siblings',sourceId})))];permit.financial=await absence(siblings,session,check);for(const id of [...new Set(preparedIds)]){const proof=await mail.captureChargeSource({sourceType:'mail-services',sourceId:id});check();permit.prepared.set(id,proof);}}
   const scoped=Object.create(session),originalNow=session?.counterPermissionCheckNow;
   Object.defineProperty(scoped,'mailSourceCartCheckNow',{value:current=>{permit.assertCurrent();if(current.id!==original.id||current.revision!==original.revision||hash(sourceSet(current))!==hash(original.sources))fail('REGISTER_SOURCE_CART_CHANGED','This sale or its mail charges changed while waiting. Review the current sale before taking payment.');return true;}});
   if(typeof originalNow==='function')Object.defineProperty(scoped,'counterPermissionCheckNow',{writable:true,value:permission=>{permit.assertCurrent();permit.financial?.checkCurrent();for(const proof of permit.prepared.values())preparedCurrent(proof);return originalNow.call(session,permission);}});
   try{return await work(scoped);}catch(error){if(!Number.isInteger(error?.status)||error.status>=500)permit.markUncertain();throw error;}
  });
 }
 async function withMail({session,sourceIds=[],packageIds=[],leaseIds=[],admissionSourceIds=[],admission,authorizeNow:external},work){const original=requestAccess(session),check=()=>{original();const result=external?.();if(result===false||result?.then){result?.catch?.(()=>{});fail('MAIL_SOURCE_ACCESS_REQUIRED','Reopen the original owner charge review.',401);}return true;};check();const mail=await getMail();check();const keys=mail.sourceRecordKeys({sourceIds,packageIds,leaseIds});if(!keys.length)return work({authorizeNow:check});return gate.withKeys(keys,{authorizeNow:check,resolveUncertain:note=>originalRequestKnown(note,session,check)},async permit=>{check();if(admission)admissionSourceIds=mail.sourceAdmissionIds(admission);const reader=await absence(admissionSourceIds,session,check),authorizeNow=()=>{check();permit.assertCurrent();reader?.checkCurrent();return true;};authorizeNow();return work({authorizeNow});});}
 return {gate,withRegister,withMail,resolveSource(payload){return currentPrepared(payload.sourceId);}};
 function currentPrepared(id){const held=gate.current();if(!held)fail('MAIL_SOURCE_GATE_REQUIRED','Reopen this original mail charge in the register before payment.',503);const proof=held.prepared.get(id);if(!proof)fail('MAIL_SOURCE_GATE_REQUIRED','This mail source was not checked before the register queue.',503);held.assertCurrent();held.financial?.checkCurrent();preparedCurrent(proof);return clone(proof.source);}
}
