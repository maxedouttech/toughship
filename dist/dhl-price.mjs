import {calculateQuote,parseMoneyToCents,formatMoney,validatePackage} from './quote-core.mjs';
import {getPackingSelection} from './packing-state.mjs';
import {getPackageSnapshot,importAutomaticDhlQuote,clearAutomaticDhlQuote} from './app.mjs';
import {getContext} from './connected.mjs';

const $=id=>document.getElementById(id);
const node=(tag,text,css)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(css)e.className=css;return e;};
const key=value=>String(value||'').normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]/gu,'');
const postal=value=>String(value||'').toUpperCase().replace(/[ -]/g,'');
const countryNames=new Intl.DisplayNames(['en'],{type:'region'});
const countryAliases={US:['United States of America','USA'],GB:['United Kingdom of Great Britain and Northern Ireland','Great Britain'],KR:['Korea Republic of','South Korea'],CN:['China Peoples Republic'],TW:['Taiwan China'],HK:['Hong Kong SAR China'],AE:['United Arab Emirates']};
const countryMatches=(name,code)=>[countryNames.of(code),...(countryAliases[code]||[])].some(value=>key(value)===key(name));

/** A visible ZIP-level estimate is usable only for the matching current shipment. */
export function dhlQuoteMismatch(shipment,pending,origin={}){
  const q=pending?.quote,packages=shipment.packages||[shipment];
  if(!q||q.scope!=='shipment'||q.packageCount!==packages.length||pending.packages?.length!==packages.length)return 'The DHL quote must include every box in this shipment.';
  if(!countryMatches(q.origin.countryName,'US')||postal(q.origin.postalCode)!==postal(shipment.origin))return `DHL is quoting from ${q.origin.postalCode}. The store ships from ${shipment.origin}. Get a DHL quote from the store ZIP code.`;
  if(origin.city&&key(origin.city)!==key(q.origin.city))return 'The city DHL is shipping from does not match the store. Check the DHL quote.';
  if(!countryMatches(q.destination.countryName,shipment.country)||!shipment.destination||postal(q.destination.postalCode)!==postal(shipment.destination))return `DHL is quoting to ${q.destination.city} ${q.destination.postalCode}. Enter the same destination in ShipSimple, or get a new DHL quote.`;
  if(!shipment.destinationCity||key(shipment.destinationCity)!==key(q.destination.city))return `Check the destination city: DHL shows ${q.destination.city}.`;
  if(shipment.shipDate!==q.shipDate)return `The DHL ship date is ${q.shipDate}. Use the same date in ShipSimple and DHL.`;
  for(let index=0;index<packages.length;index++){
    const local=packages[index],remote=pending.packages[index];
    if(Math.abs(Number(local.weightLb||0)+Number(local.weightOz||0)/16-Number(remote.weightLb||0)-Number(remote.weightOz||0)/16)>1e-9||['length','width','height'].some(field=>Number(local[field])!==Number(remote[field])))return `Box ${index+1} does not match DHL. Check its weight and size.`;
  }
  const values=packages.map(box=>box.declaredValue===''||box.declaredValue===undefined?0:parseMoneyToCents(box.declaredValue));
  if(values.some(value=>value===null))return 'Check each box’s declared value.';
  const goodsValue=shipment.country!=='US'&&shipment.customsValue?parseMoneyToCents(shipment.customsValue):values.reduce((sum,value)=>sum+value,0);
  if(goodsValue!==parseMoneyToCents(q.goodsValueUSD))return `DHL shows ${formatMoney(parseMoneyToCents(q.goodsValueUSD))} goods value. Check the declared / customs value before using this price.`;
  if(q.shipmentProtection||shipment.signature!=='none'||shipment.contentsKind==='documents'||shipment.addressType==='poBox'||shipment.packaging!=='own')return 'Extra protection, signatures, documents, PO Boxes or carrier packaging need a checked price entered from DHL.';
  if(!validatePackage(shipment).valid||shipment.country!=='US'&&!shipment.customsConfirmed)return 'Finish the shipment details above before using this DHL estimate.';
  return '';
}

let record=null,recordFingerprint='',chosenService=null,root,status,list;
export function clearAutomaticDhlPrices(){record=null;recordFingerprint='';chosenService=null;clearAutomaticDhlQuote();if(root){root.hidden=true;list.replaceChildren();}}
function ensure(){
  if(root)return;root=node('section',undefined,'dhl-auto-price');root.id='dhl-auto-price';root.hidden=true;root.setAttribute('aria-labelledby','dhl-auto-price-title');const title=node('h3','Prices copied from DHL');title.id='dhl-auto-price-title';status=node('p');status.id='dhl-auto-price-status';status.setAttribute('role','status');list=node('div');list.id='dhl-auto-price-options';root.append(title,status,list,node('p','DHL website estimate. Check the final carrier total and extras before buying the label. Silver adds any sales tax.','field-hint'));$('fields-dhl').before(root);
}
export function showAutomaticDhlPrices(pending){
  ensure();const current=getPackageSnapshot();const old=record;
  if(!old||JSON.stringify(old.quote)!==JSON.stringify(pending.quote)){chosenService=null;clearAutomaticDhlQuote();}
  record=pending;recordFingerprint=current.fingerprint;render();
}
function render(){
  if(!record)return;
  const current=getPackageSnapshot(),context=getContext(),settings=context.state?.settings;
  if(current.fingerprint!==recordFingerprint||record.expiresAt<=Date.now()||context.state?.shipping?.hold){clearAutomaticDhlPrices();return;}
  root.hidden=false;list.replaceChildren();const mismatch=dhlQuoteMismatch(current.shipment,record,settings?.origin),candidates=record.quote.candidates;
  status.textContent=mismatch?`Check shipment — ${mismatch}`:candidates.length===1?'DHL cost copied below. Select quote to use the customer price.':'Choose the DHL service the customer wants. Your store markup is already included below.';
  root.dataset.matched=String(!mismatch);
  if(mismatch)clearAutomaticDhlQuote();
  const packing=getPackingSelection().packingTotalCents;
  for(const candidate of candidates){
    const baseCents=parseMoneyToCents(candidate.baseAmountUSD),price=calculateQuote(baseCents,settings?.markupPercent,parseMoneyToCents(settings?.flatFee));if(!price)continue;
    const item=node('article',undefined,'dhl-auto-price-option');item.append(node('strong',candidate.serviceName));
    const breakdown=node('dl');for(const[label,value]of [['DHL cost',baseCents],[`Store markup (${settings.markupPercent}%)`,price.markupCents-(parseMoneyToCents(settings.flatFee)||0)],...(Number(settings.flatFee)?[['Handling fee',parseMoneyToCents(settings.flatFee)]]:[]),...(packing?[['Packing',packing]]:[]),['Customer estimate',price.totalCents+packing]]){const row=node('div');row.append(node('dt',label),node('dd',formatMoney(value)));breakdown.append(row);}item.append(breakdown);
    if(candidates.length>1){const use=node('button',chosenService===candidate.serviceName?'✓ Copied below':`Use ${candidate.serviceName}`,'secondary-button');use.type='button';use.disabled=!!mismatch;use.addEventListener('click',()=>{if(!record||getPackageSnapshot().fingerprint!==recordFingerprint||record.expiresAt<=Date.now()||dhlQuoteMismatch(getPackageSnapshot().shipment,record,getContext().state?.settings?.origin))return;chosenService=candidate.serviceName;apply(candidate);render();});item.append(use);}
    list.append(item);
  }
  if(!mismatch){const candidate=candidates.length===1?candidates[0]:candidates.find(item=>item.serviceName===chosenService);if(candidate)apply(candidate);else clearAutomaticDhlQuote();}
}
function apply(candidate){try{importAutomaticDhlQuote({candidate,pricingBasis:record.quote.pricingBasis,packageFingerprint:recordFingerprint,coveredCount:record.packageCount,expiresAt:record.expiresAt});}catch(error){clearAutomaticDhlQuote();status.textContent=`Check shipment — ${error.message}`;}}
document.addEventListener('shipsimple:packing-changed',render);
document.addEventListener('shipsimple:state',()=>{if(record)render();});
setInterval(()=>{if(record&&record.expiresAt<=Date.now())clearAutomaticDhlPrices();},1000);
