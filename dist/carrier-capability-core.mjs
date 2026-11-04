export const CARRIER_PROGRAMS=Object.freeze({selling:'Selling shipping',automation:'Shipping software or website',dropoff:'Drop-off scanning',qr:'QR-code returns',hold:'Hold for pickup'});
export const CAPABILITY_CARRIERS=Object.freeze({fedex:'FedEx',ups:'UPS',usps:'USPS',dhl:'DHL Express'});
export const CAPABILITY_STATUSES=Object.freeze({unknown:'Unknown',approved:'Owner-recorded approval',not_approved:'Not approved'});
export const emptyCarrierPrograms=()=>Object.fromEntries(Object.keys(CARRIER_PROGRAMS).map(id=>[id,{status:'unknown',system:'',reference:''}]));
// Only public carrier-owned origins. RetailShip's actual access link is supplied
// by its approval email; no guessed RetailShip hostname is a built-in default.
const ORIGINS={fedex:new Set(['https://www.fedex.com','https://fascnet.com','https://www.fascnet.com']),ups:new Set(['https://www.ups.com']),usps:new Set(['https://cns.usps.com','https://www.usps.com','https://tools.usps.com']),dhl:new Set(['https://mydhl.express.dhl','https://www.dhl.com'])};
export function officialCarrierPortal(carrier,value){
 if(value===null||value==='')return null;
 if(typeof value!=='string'||value.length>200)throw Error('Choose a listed official carrier website.');
 let u;try{u=new URL(value);}catch{throw Error('Use an official HTTPS carrier website.');}
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||!['','/'].includes(u.pathname)||!ORIGINS[carrier]?.has(u.origin)||![u.origin,u.origin+'/'].includes(value))throw Error('Use a listed official carrier origin, without a page path, password, query or port.');
 return u.origin;
}
export function portalChoices(carrier){return [...(ORIGINS[carrier]||[])];}
export function carrierCapabilityShortcut(profile,purpose='shipping'){
 const capability=purpose==='qr'?'qr':'selling';
 if(!profile||profile.needsReview||profile.programs?.[capability]?.status!=='approved'||profile.programs?.automation?.status!=='approved'||!profile.portal)return null;
 try{return {url:officialCarrierPortal(profile.carrier,profile.portal),label:profile.portal.includes('fascnet')?'Open FASCnet':'Open '+CAPABILITY_CARRIERS[profile.carrier]+' website',ownerRecorded:true};}catch{return null;}
}
