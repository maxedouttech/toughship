// Match a payment's original source without changing any cart or money.
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function registerContext(options={}){
 if(options.sources!==undefined){if(options.sourceType||options.sourceId||options.shipmentId||options.manualShipping||!Array.isArray(options.sources)||!options.sources.length||options.sources.length>20||options.sources.some(row=>!row||Object.keys(row).some(key=>!['sourceType','sourceId'].includes(key))||row.sourceType!=='mail-services'||!UUID.test(row.sourceId||'')))throw Error('Choose up to 20 original package storage charges.');const ids=options.sources.map(row=>row.sourceId.toLowerCase()).sort();if(new Set(ids).size!==ids.length)throw Error('Keep each package storage charge once.');return {kind:'mail-services-group',ids};}
 if(options.sourceType&&options.sourceId){if(!['mail-services','customer-accounts'].includes(options.sourceType)||!UUID.test(options.sourceId))throw Error('Open this charge again from its mailbox or invoice.');return {kind:options.sourceType,id:options.sourceId.toLowerCase()};}
 if(options.manualShipping?.manualId){if(!UUID.test(options.manualShipping.manualId))throw Error('Choose the current carrier website price again.');return {kind:'manual-shipping',id:options.manualShipping.manualId.toLowerCase()};}
 if(options.shipmentId){if(!UUID.test(options.shipmentId))throw Error('Open the saved shipment again before taking payment.');return {kind:'shipment',id:options.shipmentId.toLowerCase()};}
 return null;
}
export function contextLineMatches(line,context){return !!context&&(context.kind==='mail-services-group'?line?.sourceType==='mail-services'&&context.ids.includes(line.sourceId):context.kind==='shipment'?line?.shipping?.shipmentId===context.id:context.kind==='manual-shipping'?line?.shipping?.manualId===context.id:line?.sourceType===context.kind&&line.sourceId===context.id);}
export function cartMatchesContext(cart,context){return !!context&&(cart?.lines||[]).some(line=>contextLineMatches(line,context))&&!(cart.lines||[]).some(line=>(line.sourceType||line.shipping)&&!contextLineMatches(line,context))&&(context.kind!=='mail-services-group'||context.ids.every(id=>(cart.lines||[]).some(line=>line.sourceType==='mail-services'&&line.sourceId===id)));}
export function cartCanCompleteContext(cart,context){return context?.kind==='mail-services-group'&&(cart?.lines||[]).some(line=>contextLineMatches(line,context))&&!(cart.lines||[]).some(line=>(line.sourceType||line.shipping)&&!contextLineMatches(line,context));}
export function assertCartContext(cart,options){const context=registerContext(options);if(context&&!cartMatchesContext(cart,context))throw Error('This saved sale no longer matches the selected shipment or charge. No new payment was taken. Return to the original task and open its current payment.');return context;}
export async function currentContextPayment(api,options,saleId){
 const context=registerContext(options);if(!context)return null;let proof;
 if(context.kind==='mail-services-group'){const proofs=[];for(const id of context.ids)proofs.push(await api('/api/register/source/mail-services/'+encodeURIComponent(id)+'/payment',undefined,'GET'));return {paid:proofs.every(proof=>proof?.paid===true&&proof.saleId===saleId&&proof.requiresReview!==true),proofs};}
 if(context.kind==='shipment')proof=await api('/api/register/shipping/'+encodeURIComponent(context.id)+'/payment',undefined,'GET');
 else if(context.kind==='manual-shipping')proof=await api('/api/register/manual-shipping/payment',{manualShipping:options.manualShipping});
 else proof=await api('/api/register/source/'+encodeURIComponent(context.kind)+'/'+encodeURIComponent(context.id)+'/payment',undefined,'GET');
 return {paid:proof?.paid===true&&proof.saleId===saleId&&proof.requiresReview!==true,proof};
}
export async function contextCartRequestId(context){
 if(context?.kind==='mail-services-group'){const checked=registerContext({sources:context.ids.map(sourceId=>({sourceType:'mail-services',sourceId}))});const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('ShipSimple.register-group-context.v1|'+checked.ids.join('|')))).slice(0,16);bytes[6]=(bytes[6]&15)|80;bytes[8]=(bytes[8]&63)|128;const hex=[...bytes].map(v=>v.toString(16).padStart(2,'0')).join('');return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;}
 if(!context||!['mail-services','customer-accounts','manual-shipping','shipment'].includes(context.kind)||!UUID.test(context.id))throw Error('This saved payment source is not valid.');
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('ShipSimple.register-context.v1|'+context.kind+'|'+context.id.toLowerCase()))).slice(0,16);bytes[6]=(bytes[6]&15)|80;bytes[8]=(bytes[8]&63)|128;const hex=[...bytes].map(v=>v.toString(16).padStart(2,'0')).join('');return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}
export async function findContextCart(api,options,current){
 const context=registerContext(options);if(!context)throw Error('Choose the shipment, mailbox charge or invoice payment first.');
 if(current?.status==='open'&&(cartMatchesContext(current,context)||cartCanCompleteContext(current,context))){const value=await api('/api/register/carts/'+encodeURIComponent(current.id),undefined,'GET');if(value.status!=='open'||cartMatchesContext(value,context)||cartCanCompleteContext(value,context))return value;}
 const result=await api('/api/register/carts',undefined,'GET'),candidates=(result.carts||[]).filter(cart=>cart.status==='open'&&(cartMatchesContext(cart,context)||cartCanCompleteContext(cart,context)));
 if(candidates.length){const selected=candidates.sort((a,b)=>(a.createdAt||0)-(b.createdAt||0)||a.id.localeCompare(b.id))[0];const value=await api('/api/register/carts/'+encodeURIComponent(selected.id),undefined,'GET');if(value.status!=='open'||cartMatchesContext(value,context)||cartCanCompleteContext(value,context))return value;throw Error('This saved sale changed. Reopen the original charge before taking payment.');}
 const value=await api('/api/register/carts',{requestId:await contextCartRequestId(context)});
 if((value.lines||[]).some(line=>(line.sourceType||line.shipping)&&!contextLineMatches(line,context)))throw Error('This saved sale belongs to a different payment. Open Resume a sale before continuing.');
 return value;
}

// Only ordinary existing source-line writes; payment always remains deliberate.
export async function populateContextSources(api,options,current){
 const context=registerContext(options);if(context?.kind!=='mail-services-group')throw Error('Choose the original group storage charges.');
 let cart=await findContextCart(api,options,current);if(cart.status==='paid'){assertCartContext(cart,options);return cart;}if(cart.status!=='open')throw Error('This original group sale is closed. Review its saved result before collecting payment.');
 for(const id of context.ids){if((cart.lines||[]).some(line=>line.sourceType==='mail-services'&&line.sourceId===id))continue;cart=await api('/api/register/carts/'+encodeURIComponent(cart.id)+'/source',{requestId:crypto.randomUUID(),expectedRevision:cart.revision,sourceType:'mail-services',sourceId:id});}
 assertCartContext(cart,options);return cart;
}
