// A single global stop may protect several uncertain shipments. Pending markers
// are committed before their detailed job write, so another subsystem cannot
// finish its own hold and accidentally forget an interrupted website purchase.
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const LIMIT=32;
export class ShippingHoldError extends Error{constructor(message){super(message);this.name='ShippingHoldError';this.code='SHIPPING_HOLD_REVIEW_REQUIRED';this.status=503;}}
const fail=()=>{throw new ShippingHoldError('The saved carrier check queue needs owner review. Keep the original records; no hold was cleared.');};
function reference(value){if(!value||typeof value!=='object'||!UUID.test(value.id||'')||!['dhl','fedex','ups','usps'].includes(value.carrier)||!['string','number'].includes(typeof value.at)||String(value.at).length>100)fail();return {id:value.id.toLowerCase(),carrier:value.carrier,at:value.at,type:'website_workflow',uncertain:true,pendingUnknown:value.pendingUnknown===true};}
function deferred(hold){if(hold?.deferredUnknown===undefined)return [];if(!Array.isArray(hold.deferredUnknown)||hold.deferredUnknown.length>LIMIT)fail();return hold.deferredUnknown.map(reference);}
function merge(...groups){const values=new Map();for(const value of groups.flat()){const clean=reference(value);values.set(clean.id,{...values.get(clean.id),...clean});}if(values.size>LIMIT)fail();return [...values.values()];}
export function unknownShippingHold(data,id){const hold=data.shippingHold;if(hold?.id===id&&hold.uncertain===true)return reference(hold);return deferred(hold).find(value=>value.id===id)||null;}
export function queueUnknownShippingHold(data,input){const value=reference({...input,pendingUnknown:true}),hold=data.shippingHold;if(!hold){data.shippingHold=value;return;}if(hold.id===value.id){Object.assign(hold,{uncertain:true,pendingUnknown:true});return;}hold.deferredUnknown=merge(deferred(hold),[value]);}
export function confirmUnknownShippingHold(data,id){const hold=data.shippingHold;if(hold?.id===id){hold.uncertain=true;hold.pendingUnknown=false;}else if(hold){const values=deferred(hold),found=values.find(value=>value.id===id);if(found){found.pendingUnknown=false;hold.deferredUnknown=values;}}}
export function refreshShippingHold(data,value){if(data.shippingHold&&data.shippingHold.id!==value.id)throw new ShippingHoldError('Another carrier check is still active. Keep its existing hold.');data.shippingHold={...(data.shippingHold||{}),...value};}
export function releaseShippingHold(data,id,{unknown=[]}={}){const hold=data.shippingHold;if(!hold)return;const queued=merge(deferred(hold),unknown).filter(value=>value.id!==id);if(hold.id!==id){if(hold.deferredUnknown!==undefined){if(queued.length)hold.deferredUnknown=queued;else delete hold.deferredUnknown;}return;}if(!queued.length){delete data.shippingHold;return;}const [next,...rest]=queued;data.shippingHold={...next,...(rest.length?{deferredUnknown:rest}:{})};return;}
