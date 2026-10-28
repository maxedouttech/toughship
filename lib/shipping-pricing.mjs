import {validateShippingPriceRules,PricingRulesError} from '../dist/shipping-pricing-core.mjs';
export const publicShippingPricing=store=>structuredClone(store.read().shippingPricing||{revision:0,rules:[]});
export async function saveShippingPricing(store,payload,now=Date.now){
  if(!payload||!Number.isSafeInteger(payload.expectedRevision)||!Array.isArray(payload.rules))throw new PricingRulesError('Reload the carrier price rules before saving.');
  const rules=validateShippingPriceRules(payload.rules);
  await store.update(data=>{const current=data.shippingPricing||{revision:0,rules:[]};if(data.shippingHold)throw new PricingRulesError('Resolve the held label purchase before changing prices.');if(current.revision!==payload.expectedRevision)throw new PricingRulesError('Another window changed the price rules. Reopen them before saving.');data.shippingPricing={revision:current.revision+1,rules,updatedAt:now()};});
  return publicShippingPricing(store);
}
