// Unit numbers belong to a street and locality, never to the next customer.
const clean=value=>String(value||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const streetAliases={street:'st',avenue:'ave',road:'rd',drive:'dr',court:'ct',lane:'ln',boulevard:'blvd',place:'pl',terrace:'ter',parkway:'pkwy',highway:'hwy',north:'n',south:'s',east:'e',west:'w'};
export function addressUnitBase({query,street,city,state,postalCode,country,countryCode}={}){
 const code=clean(country||countryCode).toUpperCase(),zip=clean(postalCode).replace(/ /g,'');
 return {street:clean(query||street).split(' ').map(part=>streetAliases[part]||part).join(' '),city:clean(city),state:clean(state),postal:code==='US'?/^\d{5}(?:\d{4})?$/.test(zip)?zip.slice(0,5):'':code==='CA'?/^[a-z]\d[a-z]\d[a-z]\d$/.test(zip)?zip:'':zip,country:code};
}
export function sameUnitBase(before,after,{completing=false,editing=false}={}){
 if(!before||!after)return false;
 for(const key of ['country','postal','city','state'])if(before[key]&&after[key]&&before[key]!==after[key])return false;
 if(before.street===after.street||!before.street)return true;
 // Only whole street tokens may be completed: MAIN must never match MANSFIELD.
 const suffixes=Object.values(streetAliases);
 if(completing&&!suffixes.includes(before.street.split(' ').at(-1))&&after.street.startsWith(before.street+' ')&&after.street.slice(before.street.length+1).split(' ').every(part=>suffixes.includes(part)))return true;
 if(editing&&(!after.street||before.street.startsWith(after.street+' ')))return true;
 return false;
}
