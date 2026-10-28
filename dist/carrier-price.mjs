import {calculateQuote,parseMoneyToCents,formatMoney,validatePackage} from './quote-core.mjs';
import {getPackingSelection} from './packing-state.mjs';
import {getPackageSnapshot,importAutomaticCarrierQuote,clearAutomaticCarrierQuote} from './app.mjs';
import {getContext} from './connected.mjs';

const $=id=>document.getElementById(id);
const carriers={dhl:'DHL',fedex:'FedEx',ups:'UPS',usps:'USPS'};
const node=(tag,text,css)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(css)e.className=css;return e;};
const key=value=>String(value||'').normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]/gu,'');
const postal=value=>String(value||'').toUpperCase().replace(/[ -]/g,'');
const countryNames=new Intl.DisplayNames(['en'],{type:'region'});
const countryAliases={US:['United States of America','USA'],GB:['United Kingdom of Great Britain and Northern Ireland','Great Britain'],KR:['Korea Republic of','South Korea'],CN:['China Peoples Republic'],TW:['Taiwan China'],HK:['Hong Kong SAR China'],AE:['United Arab Emirates']};
const countryMatches=(name,code)=>[countryNames.of(code),...(countryAliases[code]||[])].some(value=>key(value)===key(name));

/** A visible ZIP-level estimate is usable only for the matching current shipment. */
export function carrierQuoteMismatch(shipment,pending,origin={}){
  const name=Object.hasOwn(carriers,pending?.carrier)?carriers[pending.carrier]:null;if(!name)return 'Choose a supported carrier and get a fresh quote.';
  const q=pending?.quote,packages=shipment.packages||[shipment];
  if(!q||q.scope!=='shipment'||q.packageCount!==packages.length||pending.packages?.length!==packages.length)return `The ${name} quote must include every box in this shipment.`;
  if(!countryMatches(q.origin.countryName,'US')||postal(q.origin.postalCode)!==postal(shipment.origin))return `${name} is quoting from ${q.origin.postalCode}. The store ships from ${shipment.origin}. Get a ${name} quote from the store ZIP code.`;
  if(origin.city&&key(origin.city)!==key(q.origin.city))return `The city ${name} is shipping from does not match the store. Check the ${name} quote.`;
  if(!countryMatches(q.destination.countryName,shipment.country)||!shipment.destination||postal(q.destination.postalCode)!==postal(shipment.destination))return `${name} is quoting to ${q.destination.city} ${q.destination.postalCode}. Enter the same destination in ShipSimple, or get a new ${name} quote.`;
  if(!shipment.destinationCity||key(shipment.destinationCity)!==key(q.destination.city))return `Check the destination city: ${name} shows ${q.destination.city}.`;
  if(pending.carrier!=='dhl'&&(!['commercial','residential'].includes(q.addressType)||q.addressType!==shipment.addressType))return `Check the delivery address type: use the same home or business choice in ShipSimple and ${name}.`;
  if(shipment.shipDate!==q.shipDate)return `The ${name} ship date is ${q.shipDate}. Use the same date in ShipSimple and ${name}.`;
  for(let index=0;index<packages.length;index++){
    const local=packages[index],remote=pending.packages[index];
    if(Math.abs(Number(local.weightLb||0)+Number(local.weightOz||0)/16-Number(remote.weightLb||0)-Number(remote.weightOz||0)/16)>1e-9||['length','width','height'].some(field=>Number(local[field])!==Number(remote[field])))return `Box ${index+1} does not match ${name}. Check its weight and size.`;
  }
  const values=packages.map(box=>box.declaredValue===''||box.declaredValue===undefined?0:parseMoneyToCents(box.declaredValue));
  if(values.some(value=>value===null))return 'Check each box’s declared value.';
  const goodsValue=shipment.country!=='US'&&shipment.customsValue?parseMoneyToCents(shipment.customsValue):values.reduce((sum,value)=>sum+value,0);
  if(goodsValue!==parseMoneyToCents(q.goodsValueUSD))return `${name} shows ${formatMoney(parseMoneyToCents(q.goodsValueUSD))} goods value. Check the declared / customs value before using this price.`;
  if(q.shipmentProtection||shipment.signature!=='none'||shipment.contentsKind==='documents'||shipment.addressType==='poBox'||shipment.packaging!=='own')return `Extra protection, signatures, documents, PO Boxes or carrier packaging need a checked price entered from ${name}.`;
  if(!validatePackage(shipment).valid||shipment.country!=='US'&&!shipment.customsConfirmed)return `Finish the shipment details above before using this ${name} estimate.`;
  return '';
}
const records=new Map();
const panels=new Map();
const panelId=carrier=>carrier==='dhl'?'dhl-auto-price':`carrier-auto-price-${carrier}`;
const notify=(carrier,state,message,price={})=>document.dispatchEvent(new CustomEvent('shipsimple:carrier-price-status',{detail:{carrier,state,message,...price}}));
export function clearAutomaticCarrierPrices(carrier){
  for(const id of carrier?[carrier]:Object.keys(carriers)){
    records.delete(id);clearAutomaticCarrierQuote(id);
    const panel=panels.get(id);if(panel){panel.root.hidden=true;panel.list.replaceChildren();}
    notify(id,'waiting','Waiting for a fresh website quote.');
  }
}
function ensure(carrier){
  if(panels.has(carrier))return panels.get(carrier);
  const id=panelId(carrier),name=carriers[carrier],root=node('section',undefined,'dhl-auto-price');root.id=id;root.hidden=true;root.dataset.autoCarrier=carrier;root.setAttribute('aria-labelledby',id+'-title');const title=node('h3',`Prices copied from ${name}`);title.id=id+'-title';const status=node('p');status.id=id+'-status';status.setAttribute('role','status');const list=node('div');list.id=id+'-options';root.append(title,status,list,node('p',`${name} website estimate. Check the final carrier total and extras before buying the label. The ShipSimple register applies approved sales tax.`,'field-hint'));$('fields-'+carrier).before(root);
  const panel={root,status,list};panels.set(carrier,panel);return panel;
}
export function showAutomaticCarrierPrices(pending){
  if(!Object.hasOwn(carriers,pending?.carrier))return;
  const current=getPackageSnapshot(),old=records.get(pending.carrier),unchanged=old&&JSON.stringify([old.pending.quote,old.pending.packages])===JSON.stringify([pending.quote,pending.packages])&&old.fingerprint===current.fingerprint;
  if(!unchanged)clearAutomaticCarrierPrices(pending.carrier);
  records.set(pending.carrier,{pending,fingerprint:current.fingerprint,chosenService:unchanged?old.chosenService:null});renderCarrier(pending.carrier);
}
function renderCarrier(carrier){
  const entry=records.get(carrier);if(!entry)return;
  const {pending:record,fingerprint:recordFingerprint}=entry;
  const current=getPackageSnapshot(),context=getContext(),settings=context.state?.settings;
  if(current.fingerprint!==recordFingerprint||record.expiresAt<=Date.now()||context.state?.shipping?.hold){clearAutomaticCarrierPrices(carrier);return;}
  const {root,status,list}=ensure(record.carrier),name=carriers[record.carrier];
  root.hidden=false;list.replaceChildren();const mismatch=carrierQuoteMismatch(current.shipment,record,settings?.origin),candidates=record.quote.candidates;
  status.textContent=mismatch?`Check shipment — ${mismatch}`:candidates.length===1?`Total for all ${record.packageCount} ${record.packageCount===1?'box':'boxes'}. Select quote to use this price.`:`Choose a service. Every price below includes all ${record.packageCount} ${record.packageCount===1?'box':'boxes'} and your store charges.`;
  root.dataset.matched=String(!mismatch);
  if(mismatch)clearAutomaticCarrierQuote(record.carrier);
  const packing=getPackingSelection().packingTotalCents;
  const priced=candidates.map(candidate=>({candidate,baseCents:parseMoneyToCents(candidate.baseAmountUSD),price:calculateQuote(parseMoneyToCents(candidate.baseAmountUSD),settings?.markupPercent,parseMoneyToCents(settings?.flatFee))})).filter(item=>item.price);
  if(candidates.length>1){
    const label=node('label','Choose '+name+' service'),select=node('select');select.id=panelId(carrier)+'-service';select.dataset.autoService=carrier;label.htmlFor=select.id;select.disabled=!!mismatch;select.append(new Option('Choose a service — customer prices below',''));
    for(const{candidate,price}of priced)select.append(new Option(`${formatMoney(price.totalCents+packing)} — ${candidate.serviceName}`,candidate.serviceName));
    select.value=entry.chosenService||'';select.addEventListener('change',()=>{const live=records.get(carrier);if(live!==entry||getPackageSnapshot().fingerprint!==recordFingerprint||record.expiresAt<=Date.now()||carrierQuoteMismatch(getPackageSnapshot().shipment,record,getContext().state?.settings?.origin))return;entry.chosenService=select.value||null;renderCarrier(carrier);});list.append(label,select);
  }
  const chosen=priced.find(item=>candidates.length===1||item.candidate.serviceName===entry.chosenService);
  if(!chosen&&priced.length){const lowest=Math.min(...priced.map(item=>item.price.totalCents+packing));const preview=node('div',undefined,'carrier-customer-preview');preview.append(node('span','Customer prices from'),node('strong',formatMoney(lowest)),node('small','Choose a service above to compare its full total.'));list.append(preview);}
  if(chosen){
    const {candidate,baseCents,price}=chosen,item=node('article',undefined,'dhl-auto-price-option');item.append(node('strong',candidate.serviceName));
    const breakdown=node('dl');for(const[label,value]of [[`${name} cost`,baseCents],[`Store markup (${settings.markupPercent}%)`,price.markupCents-(parseMoneyToCents(settings.flatFee)||0)],...(Number(settings.flatFee)?[['Handling fee',parseMoneyToCents(settings.flatFee)]]:[]),...(packing?[['Packing',packing]]:[]),['Customer estimate',price.totalCents+packing]]){const row=node('div');row.append(node('dt',label),node('dd',formatMoney(value)));breakdown.append(row);}item.append(breakdown);
    list.append(item);
  }
  let unavailable=mismatch;
  if(!mismatch){if(chosen)unavailable=apply(entry,chosen.candidate);else clearAutomaticCarrierQuote(record.carrier);}
  root.dataset.matched=String(!unavailable);
  notify(carrier,unavailable?'check':'ready',unavailable||`${priced.length} ${priced.length===1?'service':'services'} ready · all ${record.packageCount} ${record.packageCount===1?'box':'boxes'}`,!unavailable&&priced.length?{totalCents:chosen?chosen.price.totalCents+packing:Math.min(...priced.map(item=>item.price.totalCents+packing)),from:!chosen,service:chosen?.candidate.serviceName||'Choose a service below'}:{});
}
function apply(entry,candidate){const record=entry.pending;try{importAutomaticCarrierQuote({carrier:record.carrier,candidate,pricingBasis:record.quote.pricingBasis,packageFingerprint:entry.fingerprint,coveredCount:record.packageCount,expiresAt:record.expiresAt});return '';}catch(error){clearAutomaticCarrierQuote(record.carrier);ensure(record.carrier).status.textContent=`Check shipment — ${error.message}`;return error.message;}}
const render=()=>{for(const carrier of [...records.keys()])renderCarrier(carrier);};
document.addEventListener('shipsimple:packing-changed',render);
document.addEventListener('shipsimple:state',render);
setInterval(()=>{for(const[carrier,entry]of records)if(entry.pending.expiresAt<=Date.now()){clearAutomaticCarrierPrices(carrier);notify(carrier,'expired','Price expired — get a fresh quote.');}},1000);
