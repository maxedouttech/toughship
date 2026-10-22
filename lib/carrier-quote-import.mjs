import {BrowserHelperError} from './browser-helper.mjs';
import {normalizeCarrierBoxImport} from './box-import.mjs';
import {parseMoneyToCents} from '../dist/quote-core.mjs';

const MAX_CENTS=100000000;
const fail=(message)=>{throw new BrowserHelperError('INVALID_CARRIER_QUOTE',message,400);};
const shape=(value,keys)=>{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!keys.includes(key))||keys.some(key=>!Object.hasOwn(value,key)))fail('Read the complete visible carrier shipment total again.');
};
function text(value,max,label){
  if(typeof value!=='string'||!value.trim()||value.length>max||/[\u0000-\u001f\u007f<>]/.test(value))fail(`Read a clear visible ${label} from carrier.`);
  const normalized=value.normalize('NFKC').trim().replace(/\s+/g,' ');
  if(normalized.length>max||/[\u0000-\u001f\u007f<>]/.test(normalized))fail(`Read a clear visible ${label} from carrier.`);
  return normalized;
}
function money(value,{positive=false}={}){
  if(typeof value!=='string'||!/^\d{1,7}\.\d{2}$/.test(value))fail('Read an explicit USD total with two decimal places from carrier.');
  const cents=parseMoneyToCents(value);
  if(cents===null||cents>MAX_CENTS||positive&&cents<=0)fail('Read a valid complete USD total from carrier.');
  return {cents,amount:`${Math.floor(cents/100)}.${String(cents%100).padStart(2,'0')}`};
}
function endpoint(value){
  shape(value,['countryName','postalCode','city']);
  const countryName=text(value.countryName,100,'country'),postalCode=text(value.postalCode,20,'postal code'),city=text(value.city,100,'city');
  if(!/^[\p{L}\p{N}][\p{L}\p{N} -]*$/u.test(postalCode))fail('Read a clear visible postal code from carrier.');
  return {countryName,postalCode,city};
}
function date(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))fail('Read the visible carrier ship date again.');
  const [year,month,day]=value.split('-').map(Number),check=new Date(0);check.setUTCFullYear(year,month-1,day);check.setUTCHours(0,0,0,0);
  if(year<2000||check.getUTCFullYear()!==year||check.getUTCMonth()!==month-1||check.getUTCDate()!==day)fail('Read a valid visible carrier ship date.');
  return value;
}
const serviceKey=value=>value.replace(/[®™]/g,'').normalize('NFKC').toLocaleLowerCase('en-US').replace(/\s+/g,' ').trim();
function evidence(value,cents){
  const result=text(value,1000,'carrier total evidence');
  if(/\b(?:CAD|AUD|NZD|HKD|SGD|MXN|EUR|GBP|JPY|CNY|INR|Canadian\s+dollars|Australian\s+dollars)\b|[€£¥₹]/i.test(result)||/[+\-−]\s*(?:(?:USD|US\$)\s*\$?\s*|\$\s*)?\d[\d,]*\.\d{2}\b|\(\s*(?:(?:USD|US\$)\s*\$?\s*|\$\s*)?\d[\d,]*\.\d{2}\s*(?:USD\s*)?\)/i.test(result))fail('Read an unambiguous positive USD shipment total from carrier.');
  const amounts=[...result.matchAll(/(?:\bUSD\s*\$?\s*|\bUS\$\s*)(\d{1,7}(?:,\d{3})*\.\d{2})\b|\$?\s*(\d{1,7}(?:,\d{3})*\.\d{2})\s*USD\b/gi)].map(match=>parseMoneyToCents((match[1]||match[2]).replaceAll(',','')));
  if(!amounts.length||amounts.some(amount=>amount!==cents))fail('The visible carrier USD total does not match the copied price. Read fresh results.');
  return result;
}

/** Visible quote evidence only. Carrier totals stay unmarked-up and never create a shipping transaction. */
export function normalizeCarrierQuoteImport(payload){
  shape(payload,['carrier','pageUrl','packages','quote']);
  const boxes=normalizeCarrierBoxImport({carrier:payload.carrier,pageUrl:payload.pageUrl,packages:payload.packages}),raw=payload.quote;
  const addressTypeRequired=payload.carrier!=='dhl';
  shape(raw,['origin','destination','shipDate','goodsValueUSD','shipmentProtection','scope','packageCount','pricingBasis','candidates',...(addressTypeRequired?['addressType']:[])]);
  if(addressTypeRequired&&!['commercial','residential'].includes(raw.addressType))fail('Read whether the carrier is delivering to a business or a home.');
  if(raw.scope!=='shipment'||raw.packageCount!==boxes.packageCount)fail('Read one carrier shipment total covering every box.');
  if(!['account','retail','website'].includes(raw.pricingBasis))fail('Read a clear carrier website price type.');
  if(typeof raw.shipmentProtection!=='boolean')fail('Read whether carrier shipment protection is included.');
  if(!Array.isArray(raw.candidates)||raw.candidates.length<1||raw.candidates.length>20)fail('Read between one and twenty complete carrier service totals.');
  const seen=new Map(),candidates=[];
  for(const candidate of raw.candidates){
    shape(candidate,['serviceName','baseAmountUSD','evidenceText']);
    const serviceName=text(candidate.serviceName,100,'carrier service name'),amount=money(candidate.baseAmountUSD,{positive:true}),evidenceText=evidence(candidate.evidenceText,amount.cents);
    // Strip visible trademark marks before NFKC expands them into ordinary letters.
    const key=serviceKey(candidate.serviceName),previous=seen.get(key);
    if(previous){if(previous.baseCents!==amount.cents)fail('carrier shows conflicting totals for the same service. Read fresh prices.');continue;}
    const normalized={serviceName,baseAmountUSD:amount.amount,baseCents:amount.cents,evidenceText};seen.set(key,normalized);candidates.push(normalized);
  }
  return {...boxes,quote:{origin:endpoint(raw.origin),destination:endpoint(raw.destination),shipDate:date(raw.shipDate),goodsValueUSD:money(raw.goodsValueUSD).amount,shipmentProtection:raw.shipmentProtection,...(addressTypeRequired?{addressType:raw.addressType}:{}),scope:'shipment',packageCount:boxes.packageCount,pricingBasis:raw.pricingBasis,candidates}};
}
