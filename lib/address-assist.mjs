const PHOTON='https://photon.komoot.io/structured';
const POSTAL='https://api.zippopotam.us/';
const STATES={Alabama:'AL',Alaska:'AK',Arizona:'AZ',Arkansas:'AR',California:'CA',Colorado:'CO',Connecticut:'CT',Delaware:'DE','District of Columbia':'DC',Florida:'FL',Georgia:'GA',Hawaii:'HI',Idaho:'ID',Illinois:'IL',Indiana:'IN',Iowa:'IA',Kansas:'KS',Kentucky:'KY',Louisiana:'LA',Maine:'ME',Maryland:'MD',Massachusetts:'MA',Michigan:'MI',Minnesota:'MN',Mississippi:'MS',Missouri:'MO',Montana:'MT',Nebraska:'NE',Nevada:'NV','New Hampshire':'NH','New Jersey':'NJ','New Mexico':'NM','New York':'NY','North Carolina':'NC','North Dakota':'ND',Ohio:'OH',Oklahoma:'OK',Oregon:'OR',Pennsylvania:'PA','Rhode Island':'RI','South Carolina':'SC','South Dakota':'SD',Tennessee:'TN',Texas:'TX',Utah:'UT',Vermont:'VT',Virginia:'VA',Washington:'WA','West Virginia':'WV',Wisconsin:'WI',Wyoming:'WY','Puerto Rico':'PR','Guam':'GU','Virgin Islands':'VI','Northern Mariana Islands':'MP','American Samoa':'AS'};
const PROVINCES={Alberta:'AB','British Columbia':'BC',Manitoba:'MB','New Brunswick':'NB','Newfoundland and Labrador':'NL','Northwest Territories':'NT','Nova Scotia':'NS',Nunavut:'NU',Ontario:'ON','Prince Edward Island':'PE',Quebec:'QC','Québec':'QC',Saskatchewan:'SK',Yukon:'YT'};
export class AddressAssistError extends Error{
  constructor(code,message,status=400,retryAfterMs){super(message);this.name='AddressAssistError';this.code=code;this.status=status;if(retryAfterMs)this.retryAfterMs=retryAfterMs;}
}
const clean=(v,max=120)=>typeof v==='string'&&!/[\u0000-\u001f\u007f<>]/.test(v)?v.trim().slice(0,max):'';
const folded=v=>String(v||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
const region=(value,country)=>{
  const table=country==='US'?STATES:country==='CA'?PROVINCES:null,raw=clean(value,80);
  if(!table)return raw;
  return Object.entries(table).find(([name,code])=>folded(name)===folded(raw)||code===raw.toUpperCase())?.[1]||'';
};
const attribution={text:'Address suggestions: Photon · © OpenStreetMap contributors',url:'https://www.openstreetmap.org/copyright',providerUrl:'https://photon.komoot.io/'};
const postalAttribution={text:'City and state suggestions: Zippopotam.us · GeoNames',url:'https://docs.zippopotam.us/docs/getting-started/',providerUrl:POSTAL};
const TOKENS={street:'st',avenue:'ave',road:'rd',boulevard:'blvd',drive:'dr',lane:'ln',court:'ct',circle:'cir',parkway:'pkwy',highway:'hwy',place:'pl',terrace:'ter',trail:'trl',square:'sq',expressway:'expy',north:'n',south:'s',east:'e',west:'w',northeast:'ne',northwest:'nw',southeast:'se',southwest:'sw',first:'1st',second:'2nd',third:'3rd',fourth:'4th',fifth:'5th',sixth:'6th',seventh:'7th',eighth:'8th',ninth:'9th',tenth:'10th',eleventh:'11th',twelfth:'12th'};
const streetTokens=value=>folded(value).split(' ').filter(Boolean).map(token=>TOKENS[token]||token);
const completeStreetTokens=new Set(Object.values(TOKENS));
function streetParts(query){
  const text=clean(query,200),start=text.match(/^(\d+[a-z]?(?:-\d+[a-z]?)?)\s+(.+)$/i);
  if(start)return {house:start[1],street:start[2]};
  const end=text.match(/^(.+?)\s+(\d+[a-z]?(?:-\d+[a-z]?)?)$/i);
  return end?{house:end[2],street:end[1]}:null;
}
function streetMatches(query,street){
  const wanted=streetTokens(query),actual=streetTokens(street);
  // Only the last word may be incomplete while typing; no fuzzy replacement of a street name.
  return wanted.length>0&&wanted.length<=actual.length&&wanted.every((word,i)=>{
    if(i!==wanted.length-1||completeStreetTokens.has(word)||/^\d+(?:st|nd|rd|th)$/.test(word))return actual[i]===word;
    return actual[i].startsWith(word)||Object.entries(TOKENS).some(([full,canonical])=>full.startsWith(word)&&canonical===actual[i]);
  });
}
function matchesContext(address,context){
  if(!context?.query)return true;
  const parts=streetParts(context.query);
  if(!parts||folded(parts.house)!==folded(context.house)||!streetMatches(parts.street,context.street))return false;
  if(context.state&&folded(region(context.state,address.countryCode))!==folded(address.state))return false;
  if(context.postalCode){
    const expected=address.countryCode==='US'?context.postalCode.slice(0,5):folded(context.postalCode).replaceAll(' ',''),actual=address.countryCode==='US'?address.postalCode.slice(0,5):folded(address.postalCode).replaceAll(' ','');
    if(expected!==actual)return false;
  }else if(context.city&&!folded(address.city).startsWith(folded(context.city)))return false;
  return true;
}
/** Exact house and street-prefix matching, scoped to entered locality; no contact identity is inspected. */
export function matchesAddressContext(address,context={}){
  if(!address||!context.query||context.country&&address.countryCode!==context.country)return false;
  const actual=streetParts(address.streetLines?.[0]);
  return !!actual&&matchesContext(address,{...context,house:actual.house,street:actual.street});
}
export function normalizeAddressSuggestions(response,country,context={}){
  const result=[],seen=new Set();
  for(const feature of (Array.isArray(response?.features)?response.features:[]).slice(0,30)){
    const p=feature?.properties||{},cc=clean(p.countrycode,2).toUpperCase(),house=clean(p.housenumber,25),street=clean(p.street,100),city=clean(p.city||p.town||p.village||p.locality,80),postalCode=clean(p.postcode,20),state=region(p.state,country);
    if(cc!==country||!house||!street||!city||!postalCode||(['US','CA'].includes(country)&&!state))continue;
    if(country==='US'&&!/^\d{5}(?:-\d{4})?$/.test(postalCode))continue;
    const line=`${house} ${street}`;if(line.length>100)continue;
    const address={streetLines:[line],city,state:state.slice(0,30),postalCode,countryCode:cc};
    if(context.query&&!matchesAddressContext(address,{...context,country}))continue;
    const label=[line,city,state,postalCode,cc].filter(Boolean).join(', '),id=Buffer.from(label).toString('base64url');
    if(seen.has(id))continue;seen.add(id);result.push({id,label,address});if(result.length===5)break;
  }
  return result;
}
export function normalizePostalPlaces(response,postalCode){
  if(clean(response?.['country abbreviation'],2).toUpperCase()!=='US'||clean(response?.['post code'],10)!==postalCode)return [];
  const places=[],seen=new Set();
  for(const place of (Array.isArray(response?.places)?response.places:[]).slice(0,30)){
    const city=clean(place?.['place name'],80),state=region(place?.['state abbreviation']||place?.state,'US');
    if(!city||!state)continue;
    const key=folded(city)+':'+state;if(seen.has(key))continue;seen.add(key);
    places.push({city,state,postalCode,countryCode:'US'});if(places.length===20)break;
  }
  return places;
}
async function readJson(response){
  if(!response.ok)throw Error('Unavailable');
  if(Number(response.headers?.get('content-length')||0)>250000)throw Error('Large response');
  const reader=response.body?.getReader();let body='';
  if(reader){let size=0;const decoder=new TextDecoder();try{while(true){const{done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>250000){await reader.cancel();throw Error('Large response');}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}finally{reader.releaseLock();}}
  else{body=await response.text();if(Buffer.byteLength(body)>250000)throw Error('Large response');}
  return JSON.parse(body);
}
/** Optional public services. Names, phones, emails, credentials and unit fields are never sent. */
export function createAddressAssist({fetchImpl=fetch,now=Date.now}={}){
  const caches={street:new Map(),postal:new Map()},nextAllowed={street:0,postal:0};
  function enabledCheck(enabled){if(!enabled)throw new AddressAssistError('ONLINE_SUGGESTIONS_DISABLED','Online address suggestions are off. A manager can enable them; manual entry and saved recipients still work.',409);}
  function cached(kind,key){const item=caches[kind].get(key);return item&&item.expires>now()?structuredClone(item.result):null;}
  function remember(kind,key,result,ttl){caches[kind].set(key,{expires:now()+ttl,result});if(caches[kind].size>100)caches[kind].delete(caches[kind].keys().next().value);return structuredClone(result);}
  function throttle(kind){const wait=nextAllowed[kind]-now();if(wait>0)throw new AddressAssistError('ADDRESS_LOOKUP_BUSY','Address suggestions will be ready in a moment. You can keep typing.',429,wait);nextAllowed[kind]=now()+1100;}
  async function request(url,signal){const timeout=AbortSignal.timeout(6000);return fetchImpl(url.href,{method:'GET',headers:{Accept:'application/json','User-Agent':'ShipSimple address assistance'},redirect:'error',signal:signal?AbortSignal.any([timeout,signal]):timeout});}
  return {
    async suggest(payload,{enabled=false,signal}={}){
      enabledCheck(enabled);
      const raw=payload?.query,country=clean(payload?.country,2).toUpperCase();
      if(typeof raw!=='string'||raw.length>200||/[\u0000-\u001f\u007f<>]/.test(raw)||!/^[A-Z]{2}$/.test(country))throw new AddressAssistError('INVALID_ADDRESS_QUERY','Enter a plain-text street address and choose a country.');
      for(const [field,max]of [['postalCode',20],['city',80],['state',80]])if(payload?.[field]!==undefined&&(typeof payload[field]!=='string'||payload[field].length>max||/[\u0000-\u001f\u007f<>]/.test(payload[field])))throw new AddressAssistError('INVALID_ADDRESS_QUERY','Enter the ZIP / postal code, city and state as plain text.');
      const query=raw.trim(),postalCode=clean(payload?.postalCode,20),city=clean(payload?.city,80),state=clean(payload?.state,80),parts=streetParts(query);
      if(!parts||folded(parts.street).length<2)return {suggestions:[],attribution,message:'Enter the street number and street name. You can always type the full address yourself.'};
      if(country==='US'&&postalCode&&!/^\d{5}(?:-\d{4})?$/.test(postalCode))return {suggestions:[],attribution,message:'Finish the 5-digit ZIP code to narrow the street suggestions.'};
      if(country==='US'&&!postalCode&&(!city||!region(state,country)))return {suggestions:[],attribution,message:'Enter the delivery ZIP code first, or a city and state, to find the right street.'};
      if(country!=='US'&&!postalCode&&city.length<2)return {suggestions:[],attribution,message:'Enter the destination postal code or city first to narrow the street suggestions.'};
      const context={query,postalCode,country,city,state},key=JSON.stringify([country,folded(query),folded(postalCode),folded(city),folded(state)]),hit=cached('street',key);if(hit)return hit;throttle('street');
      const url=new URL(PHOTON),params={housenumber:parts.house,street:parts.street,countrycode:country,layer:'house',limit:'10',lang:'en'};
      if(postalCode)params.postcode=country==='US'?postalCode.slice(0,5):postalCode;
      else if(city)params.city=city;
      if(state)params.state=region(state,country)||state;
      url.search=new URLSearchParams(params);
      let result;
      try{result={suggestions:normalizeAddressSuggestions(await readJson(await request(url,signal)),country,context),attribution,message:'Choose an address and check it, including apartment or suite. Suggestions do not verify postal delivery.'};}
      catch{result={suggestions:[],attribution,available:false,message:'Online suggestions are unavailable. You can keep entering the address or use a saved recipient.'};}
      return remember('street',key,result,60000);
    },
    async postal(payload,{enabled=false,signal}={}){
      enabledCheck(enabled);
      const country=clean(payload?.country,2).toUpperCase(),raw=payload?.postalCode;
      if(country!=='US'||typeof raw!=='string'||!/^\d{5}(?:-\d{4})?$/.test(raw.trim()))throw new AddressAssistError('INVALID_POSTAL_QUERY','Enter a complete United States 5-digit ZIP code.');
      const postalCode=raw.trim().slice(0,5),hit=cached('postal',postalCode);if(hit)return hit;throttle('postal');
      const url=new URL('us/'+postalCode,POSTAL);let result;
      try{const response=await request(url,signal),places=response.status===404?[]:normalizePostalPlaces(await readJson(response),postalCode);result={places,attribution:postalAttribution,message:places.length?'Check the suggested city and state. A ZIP code can have more than one valid city name.':'No city was found for this ZIP code. Enter the city and state yourself.'};}
      catch{result={places:[],attribution:postalAttribution,available:false,message:'City lookup is unavailable. You can enter the city and state yourself.'};}
      return remember('postal',postalCode,result,result.places.length?86400000:60000);
    }
  };
}
