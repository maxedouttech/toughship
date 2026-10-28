import {calculateQuote,parseMoneyToCents,formatMoney} from './quote-core.mjs';

export class PricingRulesError extends Error{constructor(message){super(message);this.name='PricingRulesError';this.code='SHIPPING_PRICE_RULE_INVALID';this.status=400;}}
const carriers=['fedex','ups','dhl','usps'];
export function servicePriceKey(carrier,value){let result=String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'');const prefix=carrier==='dhl'?'dhlexpress':carrier;if(result.startsWith(prefix))result=result.slice(prefix.length);return result;}
const text=(value,max)=>typeof value==='string'&&value.length<=max&&!/[\u0000-\u001f\u007f<>]/.test(value)?value.trim():null;
export function validateShippingPriceRules(input){
  if(!Array.isArray(input)||input.length>200)throw new PricingRulesError('Use no more than 200 carrier price rules.');
  const keys=new Set(),ids=new Set();
  return input.map(raw=>{
    if(!raw||!carriers.includes(raw.carrier)||typeof raw.enabled!=='boolean')throw new PricingRulesError('Choose a carrier and whether its price rule is enabled.');
    const id=text(raw.id,64),service=text(raw.service??'',100),markup=parseMoneyToCents(raw.markupPercent),fee=parseMoneyToCents(raw.flatFee),minimum=raw.minimumPrice===''||raw.minimumPrice===undefined?0:parseMoneyToCents(raw.minimumPrice);
    if(!id||!/^[a-z0-9-]{1,64}$/i.test(id)||ids.has(id)||service===null||markup===null||markup>100000||fee===null||fee>10000000||minimum===null||minimum>10000000)throw new PricingRulesError('Enter a unique rule, a markup from 0 to 1,000%, and valid nonnegative dollar amounts.');
    const serviceKey=servicePriceKey(raw.carrier,service),key=raw.carrier+':'+serviceKey;
    if(service&&!serviceKey||raw.enabled&&keys.has(key))throw new PricingRulesError('Use only one enabled rule for each carrier and service.');
    if(raw.enabled)keys.add(key);ids.add(id);
    return {id,carrier:raw.carrier,service,serviceKey,markupPercent:String(markup/100),flatFee:(fee/100).toFixed(2),minimumPrice:(minimum/100).toFixed(2),enabled:raw.enabled};
  });
}

/** A rule replaces the global markup/fee for this service, exactly once. */
export function calculateShippingPrice(baseCents,carrier,service,settings,ruleState){
  const rules=ruleState?.rules||[],serviceKey=servicePriceKey(carrier,service);
  const eligible=rules.filter(rule=>rule.enabled&&rule.carrier===carrier),rule=eligible.find(rule=>rule.serviceKey&&rule.serviceKey===serviceKey)||eligible.find(rule=>!rule.serviceKey);
  if(!rule)return calculateQuote(baseCents,settings.markupPercent,parseMoneyToCents(settings.flatFee));
  const fee=parseMoneyToCents(rule.flatFee),minimum=parseMoneyToCents(rule.minimumPrice),result=calculateQuote(baseCents,rule.markupPercent,fee);
  if(!result||minimum===null)return null;
  const totalCents=Math.max(result.totalCents,minimum),minimumAddedCents=totalCents-result.totalCents;
  return {...result,totalCents,markupCents:totalCents-baseCents,flatFeeCents:fee,appliedMarkupPercent:rule.markupPercent,pricingRuleId:rule.id,pricingRuleRevision:ruleState.revision,minimumAddedCents,pricingLabel:`Store markup (${rule.markupPercent}%)${minimumAddedCents?' + minimum-price adjustment':''}`};
}
export function describeShippingPriceRule(rule){return `${rule.markupPercent}% markup + ${formatMoney(parseMoneyToCents(rule.flatFee))}${parseMoneyToCents(rule.minimumPrice)?'; minimum shipping price '+formatMoney(parseMoneyToCents(rule.minimumPrice)):''}`;}
