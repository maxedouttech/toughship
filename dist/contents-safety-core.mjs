// A contents screen records what staff checked; it never grants hazmat approval.
export const CONTENTS_SCREENING_CATEGORIES=Object.freeze([
 {id:'batteries',label:'Batteries & electronics',examples:'Phones, laptops, power banks, loose batteries, vapes',picture:'battery'},
 {id:'liquids-aerosols',label:'Liquids, sprays & perfume',examples:'Aerosols, nail polish, perfume, cleaners',picture:'spray'},
 {id:'chemicals-fuel',label:'Chemicals, fuel & paint',examples:'Fuel, solvents, adhesives, chemicals, compressed gas',picture:'flame'},
 {id:'dry-ice',label:'Dry ice & cold packs',examples:'Dry ice, refrigerants, temperature-sensitive contents',picture:'cold'},
 {id:'food-plants-animals',label:'Food, plants & animals',examples:'Food, seeds, plants, animal products, live animals',picture:'leaf'},
 {id:'medicine-biological',label:'Medicine & biological items',examples:'Medicines, medical samples, infectious material',picture:'medical'},
 {id:'regulated-goods',label:'Other restricted items',examples:'Alcohol, tobacco, cannabis/CBD, weapons, ammunition, ashes',picture:'restricted'}
]);
export const CONTENTS_GUIDES=Object.freeze([
 {id:'dot',label:'U.S. DOT contents help',url:'https://www.transportation.gov/check-the-box'},
 {id:'ups',label:'UPS restricted & hazardous items',url:'https://www.ups.com/us/en/support/shipping-support/shipping-special-care-regulated-items/hazardous-materials-guide'},
 {id:'fedex',label:'FedEx dangerous goods',url:'https://www.fedex.com/en-us/service-guide/dangerous-goods/how-to-ship.html'},
 {id:'usps',label:'USPS domestic restrictions',url:'https://www.usps.com/ship/shipping-restrictions.htm'},
 {id:'usps-international',label:'USPS international restrictions',url:'https://www.usps.com/international/shipping-restrictions.htm'},
 {id:'dhl',label:'DHL restricted items',url:'https://express-resource.dhl.com/onboarding-prohibited-and-restricted-items.html'}
]);
const categoryIds=new Set(CONTENTS_SCREENING_CATEGORIES.map(row=>row.id));
export class ContentsSafetyError extends Error{
 constructor(message,code='CONTENTS_SCREENING_INVALID'){super(message);this.name='ContentsSafetyError';this.code=code;this.status=400;this.errors={contentsScreening:message};}
}
const invalid=()=>{throw new ContentsSafetyError('Check the package contents with the shipper, then choose Ordinary items, a restricted item, or Not sure.');};
export function normalizeContentsScreening(input,{required=false}={}){
 if(input===undefined){if(required)invalid();return undefined;}
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!['version','answer','categories','confirmed'].includes(key))||input.version!==1||!['ordinary','review','unsure'].includes(input.answer)||input.confirmed!==true||!Array.isArray(input.categories)||input.categories.length>CONTENTS_SCREENING_CATEGORIES.length||new Set(input.categories).size!==input.categories.length||input.categories.some(id=>!categoryIds.has(id)))invalid();
 if(input.answer==='ordinary'&&input.categories.length)invalid();
 return {version:1,answer:input.answer,categories:CONTENTS_SCREENING_CATEGORIES.filter(row=>input.categories.includes(row.id)).map(row=>row.id),confirmed:true};
}
export function assertOrdinaryContents(input,{required=false}={}){
 const checked=normalizeContentsScreening(input,{required});
 if(checked&&checked.answer!=='ordinary')throw new ContentsSafetyError('This package needs a carrier specialist before shipping. Automatic prices and labels are unavailable for flagged or uncertain contents. Use the carrier’s approved process; do not mark the package as ordinary to continue.','CONTENTS_REVIEW_REQUIRED');
 return checked;
}
const signals=[
 ['batteries',/\b(?:lithium|batter(?:y|ies)|power[\s-]?banks?|vapes?|vaping|e[\s-]?cig(?:arettes?)?)\b/i],
 ['liquids-aerosols',/\b(?:aerosols?|perfume|nail[\s-]?polish|spray[\s-]?paint)\b/i],
 ['chemicals-fuel',/\b(?:gasoline|petrol|diesel fuel|lighter fluid|flammable|solvents?|propane|butane|compressed gas|pesticides?|bleach|corrosive|mercury)\b/i],
 ['dry-ice',/\bdry[\s-]?ice\b/i],
 ['medicine-biological',/\b(?:prescription medic(?:ine|ation)|medical specimen|blood sample|infectious material|biological sample)\b/i],
 ['regulated-goods',/\b(?:fireworks?|ammunition|gunpowder|firearms?|cannabis|marijuana|hemp|cbd|nicotine|tobacco|vodka|whisk(?:e)?y)\b/i]
];
/** Obvious words trigger a human check, never an inferred hazard class. This is
 * deliberately not a complete content classifier or a list of accepted items. */
export function automaticContentsFindings(shipment={}){
 const descriptions=[];const add=value=>{if(typeof value==='string')descriptions.push(value.slice(0,2000));};
 add(typeof shipment.contents==='string'?shipment.contents:shipment.contents?.description);
 for(const box of Array.isArray(shipment.customs?.boxes)?shipment.customs.boxes.slice(0,100):[])for(const item of Array.isArray(box?.items)?box.items.slice(0,100):[])add(item?.description);
 for(const item of Array.isArray(shipment.customs?.items)?shipment.customs.items.slice(0,100):[])add(item?.description);
 const text=descriptions.join('\n').replace(/\bbattery[- ]free\b|\bwithout batteries\b|\bno batteries\b/gi,'');
 return signals.filter(([,test])=>test.test(text)).map(([id])=>id);
}
const specialRegions=new Set(['AS','FM','GU','MH','MP','PW','VI']);
const militaryRegions=new Set(['AA','AE','AP']);
/** This is a supported-route boundary, not a decision about which legal form
 * applies. USPS domestic treatment does not remove route-specific paperwork. */
export function customsRouteReview(shipment={}){
 const rawDestination={countryCode:shipment.country,state:shipment.destinationState,city:shipment.destinationCity};
 for(const [side,address] of [['origin',shipment.origin],['destination',typeof shipment.destination==='object'?shipment.destination:rawDestination]]){
  if(!address||typeof address!=='object')continue;
  const country=String(address.countryCode||address.country||'').trim().toUpperCase(),state=String(address.state||'').trim().toUpperCase(),city=String(address.city||'').trim().toUpperCase().replace(/[.\s]/g,'');
  const military=country==='US'&&(militaryRegions.has(state)||['APO','FPO','DPO'].includes(city));
  if(military||specialRegions.has(country)||(country==='US'&&specialRegions.has(state)))return {side,kind:military?'military':'territory',code:'CUSTOMS_ROUTE_REVIEW_REQUIRED',message:'This address needs a carrier check. Military, territory and freely associated routes can have different paperwork and service rules. ShipSimple’s automatic labels do not support this route yet. Use the carrier website or ask experienced staff to check the exact route.'};
 }
 return undefined;
}
export function assertAutomaticCustomsRoute(shipment={}){const review=customsRouteReview(shipment);if(review){const error=new ContentsSafetyError(review.message,review.code);error.errors={customs:review.message};throw error;}return undefined;}
export function assertAutomaticContents(shipment={},options={}){
 assertAutomaticCustomsRoute(shipment);
 const screening=assertOrdinaryContents(shipment.contentsScreening,options),findings=automaticContentsFindings(shipment);
 if(findings.length)throw new ContentsSafetyError('The contents description mentions an item that needs a carrier specialist. Check the exact item, carrier and destination before shipping. Automatic prices and labels cannot continue for this description.','CONTENTS_REVIEW_REQUIRED');
 return screening;
}
export function contentsScreeningSummary(input){
 const checked=normalizeContentsScreening(input);
 if(!checked)return {status:'not-recorded',automaticAllowed:false,label:'Check what is inside',detail:'Ask the shipper about batteries, liquids, restricted or uncertain contents.'};
 if(checked.answer==='ordinary')return {status:'ordinary',automaticAllowed:true,label:'Ordinary contents checked',detail:'Staff confirmed no listed restricted contents. Carrier and destination rules still apply.'};
 return {status:'review',automaticAllowed:false,label:checked.answer==='unsure'?'Ask for help before shipping':'Carrier specialist needed',detail:checked.categories.length?checked.categories.map(id=>CONTENTS_SCREENING_CATEGORIES.find(row=>row.id===id).label).join(' · '):'The contents need a trained person’s review.'};
}
