// Preferences contain only opaque register/employee IDs and one boolean.
const PERSON=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const STATION=/^[a-z0-9_-]{1,100}$/i;
export const GUIDANCE_STORAGE_PREFIX='shipsimple-intro-tips-v1:';

export function guidanceIdentity(state,now=Date.now()){
 const person=state?.staff?.current,station=state?.station?.id;
 if(state?.staff?.signInRequired===true||!PERSON.test(person?.id||'')||!STATION.test(station||''))return null;
 if(!Number.isFinite(person.expiresAt)||person.expiresAt<=now)return null;
 return station+':'+person.id.toLowerCase();
}

export function guidanceStorageKey(identity){
 if(typeof identity!=='string')return null;
 const split=identity.lastIndexOf(':');
 if(split<1||!STATION.test(identity.slice(0,split))||!PERSON.test(identity.slice(split+1)))return null;
 return GUIDANCE_STORAGE_PREFIX+identity;
}

export function readGuidancePreference(value){
 try{const parsed=JSON.parse(value);return parsed?.version===1&&parsed.hidden===true;}catch{return false;}
}

export function guidanceNextAction(state,{now=Date.now(),offline=false}={}){
 if(offline||!guidanceIdentity(state,now))return null;
 const shipping=state?.shipping;
 if(shipping?.hold)return {id:'shipping-review',kind:'shipping',title:'Check the earlier shipment',message:'Finish or check its saved result before buying another label.',button:'Review saved shipping'};
 const count=state?.register?.unfulfilledShippingCount;
 if(Number.isSafeInteger(count)&&count>0)return {id:'shipping-unfinished',kind:'shipping',title:'Paid shipping needs a check',message:count===1?'One paid shipping record still needs labels or a completion check.':count+' paid shipping records still need labels or a completion check.',button:'Review saved shipping'};
 if(state?.easypost?.configured===true&&Array.isArray(shipping?.enabledCarriers)&&shipping.enabledCarriers.length>0&&(!shipping.printerName||shipping.verified!==true))return {id:'printer-setup',kind:'devices',title:'Check this register’s label printer',message:'Automatic labels need a chosen printer and a saved test.',button:'Check printer setup'};
 return null;
}
