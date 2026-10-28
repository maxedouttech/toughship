import {validatePackage,parseMoneyToCents} from './quote-core.mjs';
import {normalizeSender} from './sender-core.mjs';
import {normalizePackagingDetails} from './packaging-core.mjs';
import {normalizeInternationalCustoms} from './customs-core.mjs';
import {postalEligibility} from './mailing-policy.mjs';
const plain=(value,max,required=false)=>typeof value==='string'&&value.length<=max&&!/[\u0000-\u001f\u007f-\u009f<>]/u.test(value)&&(!required||value.trim().length>=2);
/** Quiet validity check only: no errors, focus, dialogs, requests or saved state. */
export function automaticShipmentReady(payload,state,{addressReviewRequired=false,today}={}){
 try{
  if(!state?.settings?.configured||state.staff?.signInRequired||state.restorePending||state.restoreReviewRequired||state.shipping?.hold||addressReviewRequired||!validatePackage(payload,today).valid||!normalizeSender(payload.sender))return false;
  const contact=payload.recipientContact;if(!contact||!plain(contact.name,70,true)||!plain(contact.phone,25,true)||!/^\+?[0-9 ()-]{7,25}$/.test(contact.phone)||contact.phone.replace(/\D/g,'').length<8||!plain(contact.company||'',70)||!plain(contact.email||'',100)||contact.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email))return false;
  if(!plain(payload.destinationStreet,100,true)||!plain(payload.destinationStreet2||'',100)||!plain(payload.destinationCity,80,true)||['US','CA'].includes(payload.country)&&!/^[a-z]{2}$/i.test(payload.destinationState)||payload.packaging!=='own'||!['none','signature','adult'].includes(payload.signature))return false;
  const raw=payload.packages||[payload],pieces=raw.map(box=>({weight:{pounds:Number(box.weightLb||0)+Number(box.weightOz||0)/16},dimensions:Object.fromEntries(['length','width','height'].map(key=>[key,Number(box[key])]))})),choices=normalizePackagingDetails(payload.packagingDetails,pieces.length);
  for(const[index,choice]of choices.entries()){if((choice?.carrier==='usps'||choice?.uspsMailing)&&state.easypost?.optionalCarriers?.usps!==true||choice?.carrier==='dhl'&&state.easypost?.optionalCarriers?.dhl!==true)return false;if(choice?.kind==='postal')postalEligibility(choice,pieces[index]);}
  if(payload.addressType==='poBox'&&!(choices.length===1&&(choices[0]?.carrier==='usps'||choices[0]?.uspsMailing)))return false;
  if(raw.some(box=>box.declaredValue!==undefined&&box.declaredValue!==''&&parseMoneyToCents(box.declaredValue)>10000000))return false;
  if(payload.country!=='US')normalizeInternationalCustoms(payload.customs,pieces);
  return true;
 }catch{return false;}
}
/** Coalesce typing; requests and cancellation belong to the connection owner. */
export function createAutoQuoteScheduler({ready,getKey,run,delay=600,setTimer=setTimeout,clearTimer=clearTimeout}){
 let timer,lastStarted='';const cancel=()=>{if(timer!==undefined)clearTimer(timer);timer=undefined;};
 return {schedule(){cancel();if(!ready())return;const key=getKey();if(!key||key===lastStarted)return;timer=setTimer(()=>{timer=undefined;if(!ready()||getKey()!==key)return;lastStarted=key;Promise.resolve(run()).catch(()=>{});},delay);},reset(){cancel();lastStarted='';},cancel};
}
