import {createHash} from 'node:crypto';
import {verifyEasyPostAddress,normalizeVerificationAddress,readEasyPostTracking,easyPostCredentials} from './easypost.mjs';
export class ShippingAssistanceError extends Error{constructor(code,message,status=409){super(message);this.name='ShippingAssistanceError';this.code=code;this.status=status;}}
const fail=(code,message,status)=>{throw new ShippingAssistanceError(code,message,status);};
export function shippingAssistanceState(store){const data=store.read(),settings=data.shippingAssistance||{revision:0,verifyDeliveryAddress:false,tracking:false};return {...structuredClone(settings),automaticTracking:settings.automaticTracking===true,providerConnected:!!data.easypost?.apiKey,environment:data.easypost?.environment||'sandbox'};}
export function createShippingAssistance({store,getShipmentStore,fetchImpl=fetch,now=Date.now}){
  const addressCache=new Map(),trackingCache=new Map(),pendingAddress=new Map(),pendingTracking=new Map();
  const key=()=>{const c=store.read().easypost;if(!c?.apiKey)fail('PROVIDER_NOT_CONNECTED','Connect the store’s EasyPost account in Store setup first.');return c;};
  const prune=cache=>{for(const[id,item]of cache)if(item.until<=now())cache.delete(id);if(cache.size>200)cache.clear();};
  const configurationFingerprint=()=>createHash('sha256').update(JSON.stringify(store.read().easypost||{})).digest('hex');
  return {
    async save(payload){
      if(typeof payload?.verifyDeliveryAddress!=='boolean'||typeof payload?.tracking!=='boolean'||payload.automaticTracking!==undefined&&typeof payload.automaticTracking!=='boolean'||!Number.isSafeInteger(payload.expectedRevision))fail('INVALID_ASSISTANCE_SETTINGS','Choose the address and tracking options.',400);
      if(payload.verifyDeliveryAddress||payload.tracking)key();
      await store.update(data=>{
        const old=data.shippingAssistance||{revision:0};
        if(old.revision!==payload.expectedRevision)fail('ASSISTANCE_SETTINGS_CHANGED','Another window changed these options. Reopen them before saving.');
        if(payload.automaticTracking===true&&(!payload.tracking||data.easypost?.environment!=='production'||!data.easypost.apiKey))fail('AUTOMATIC_TRACKING_CONNECTION_REQUIRED','Connect live EasyPost and allow staff tracking before turning on automatic checks.');
        const automaticTracking=payload.tracking&&data.easypost?.environment==='production'&&!!data.easypost.apiKey&&(payload.automaticTracking??old.automaticTracking)===true;
        data.shippingAssistance={revision:old.revision+1,verifyDeliveryAddress:payload.verifyDeliveryAddress,tracking:payload.tracking,...(automaticTracking?{automaticTracking:true}:{})};
      });
      addressCache.clear();trackingCache.clear();return shippingAssistanceState(store);
    },
    async verify(input){if(!shippingAssistanceState(store).verifyDeliveryAddress)fail('ADDRESS_VERIFICATION_DISABLED','Online delivery-address checks are off. A manager can enable them in Store setup.');const c=key(),original=normalizeVerificationAddress(input),config=configurationFingerprint(),id=config+JSON.stringify(original);prune(addressCache);if(addressCache.has(id))return structuredClone(addressCache.get(id).value);if(pendingAddress.has(id))return pendingAddress.get(id);const work=(async()=>{const value=await verifyEasyPostAddress(original,c,{fetchImpl,timeoutMs:10000});if(configurationFingerprint()!==config||!shippingAssistanceState(store).verifyDeliveryAddress)fail('ASSISTANCE_SETTINGS_CHANGED','The address-check connection changed. Check the current address again.');const result={...value,checkedAt:now()};addressCache.set(id,{until:now()+10*60*1000,value:result});return structuredClone(result);})();pendingAddress.set(id,work);try{return await work;}finally{pendingAddress.delete(id);}},
    async tracking(id,{authorizeNow=()=>true}={}){
      const check=()=>{const value=authorizeNow();if(value?.then){Promise.resolve(value).catch(()=>{});fail('TRACKING_READ_ACCESS_REQUIRED','The original employee check must finish before reading tracking.',401);}if(value!==true)fail('TRACKING_READ_ACCESS_REQUIRED','Reopen tracking with the original employee access.',401);return true;};check();
      if(!shippingAssistanceState(store).tracking)fail('TRACKING_UPDATES_DISABLED','Carrier tracking updates are off. Use the carrier tracking link or ask a manager to enable updates.');
      const records=await getShipmentStore();check();const job=await records.get(id);check();if(!job)fail('SHIPMENT_NOT_FOUND','Open a saved shipment first.',404);if(job.kind==='untracked_postage')fail('TRACKING_NOT_INCLUDED','This USPS postage does not include tracking. A postage reference is not a tracking number.');
      const c=easyPostCredentials(store.read(),job.carrier);if(!c||job.shipment?.carrierOptions?.provider!=='easypost')fail('TRACKING_NOT_SUPPORTED','Use the carrier tracking link for this shipment. Automatic updates use the account that bought its original EasyPost labels.');
      const config=configurationFingerprint(),cacheKey=config+id;prune(trackingCache);if(trackingCache.has(cacheKey)){check();return structuredClone(trackingCache.get(cacheKey).value);}if(pendingTracking.has(cacheKey)){const result=await pendingTracking.get(cacheKey);check();return structuredClone(result);}
      // The optional check is supplied only by the explicit tracking read. It
      // never gates persistence of an accepted payment, label or native result.
      const trackingFetch=async(...args)=>{check();const response=await fetchImpl(...args);check();return response;},work=(async()=>{let tracking;try{tracking=await readEasyPostTracking(job,c,{fetchImpl:trackingFetch,timeoutMs:10000});}catch(error){check();throw error;}const result={...tracking,checkedAt:now()};check();if(configurationFingerprint()!==config||!shippingAssistanceState(store).tracking)fail('ASSISTANCE_SETTINGS_CHANGED','The tracking connection changed. Reopen the saved shipment.');trackingCache.set(cacheKey,{until:now()+60000,value:result});return structuredClone(result);})();
      pendingTracking.set(cacheKey,work);try{const result=await work;check();return result;}finally{pendingTracking.delete(cacheKey);}
    }

  };
}
