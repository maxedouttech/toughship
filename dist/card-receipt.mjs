const brandLabels=Object.freeze({
  visa:'Visa',mastercard:'Mastercard',amex:'American Express',americanexpress:'American Express',
  discover:'Discover',diners:'Diners Club',dinersclub:'Diners Club',jcb:'JCB',
  unionpay:'UnionPay',chinaunionpay:'UnionPay',interac:'Interac',eftposau:'eftpos',
  squaregiftcard:'Square Gift Card'
});
const accountLabels=Object.freeze({checking:'Checking',savings:'Savings',credit:'Credit'});
const hostedReceiptPatterns=Object.freeze({
  stripe:/^https:\/\/pay\.stripe\.com\/receipts\/payment\/[A-Za-z0-9_-]{1,1024}$/,
  square:/^https:\/\/squareup\.com\/receipt\/preview\/[A-Za-z0-9_-]{1,512}$/
});
const preferredApplication=/^[\p{L}\p{N} .,&/()'’+®™-]{1,64}$/u;
const aidPattern=/^(?:[A-F0-9]{2}){5,16}$/;

/** Keep only the card details needed to give the customer their receipt. */
export function normalizeCardPresentReceipt(value,provider){
  if(!value||typeof value!=='object'||Array.isArray(value)||!Object.hasOwn(hostedReceiptPatterns,provider))return undefined;
  const result={};
  const brand=typeof value.brand==='string'?value.brand.toLowerCase().replace(/[ _-]/g,''):'';
  if(Object.hasOwn(brandLabels,brand))result.brand=brand;
  if(typeof value.last4==='string'&&/^[0-9]{4}$/.test(value.last4))result.last4=value.last4;
  if(provider==='stripe'){
    const applicationName=typeof value.applicationName==='string'?value.applicationName.normalize('NFC').trim():'';
    const aid=typeof value.aid==='string'?value.aid.toUpperCase():'';
    const accountType=typeof value.accountType==='string'?value.accountType.toLowerCase():'';
    if(preferredApplication.test(applicationName))result.applicationName=applicationName;
    if(aidPattern.test(aid))result.aid=aid;
    if(Object.hasOwn(accountLabels,accountType))result.accountType=accountType;
  }
  if(typeof value.hostedReceiptUrl==='string'&&hostedReceiptPatterns[provider].test(value.hostedReceiptUrl))result.hostedReceiptUrl=value.hostedReceiptUrl;
  return Object.keys(result).length?result:undefined;
}

export function isCardPresentReceipt(value,provider){
  const normalized=normalizeCardPresentReceipt(value,provider);
  return !!normalized&&Object.keys(value).length===Object.keys(normalized).length&&Object.entries(normalized).every(([name,entry])=>Object.hasOwn(value,name)&&value[name]===entry);
}

export function cardReceiptRows(payment){
  const details=normalizeCardPresentReceipt(payment?.cardPresentReceipt,payment?.provider);
  if(!details)return [];
  const card=[brandLabels[details.brand],details.last4&&'ending in '+details.last4].filter(Boolean).join(' ');
  return [
    ['Card',card],
    ['Card application',details.applicationName],
    ['Application ID (AID)',details.aid],
    ['Account type',accountLabels[details.accountType]]
  ].filter(([,value])=>!!value);
}
