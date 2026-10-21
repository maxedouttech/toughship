const PHOTON='https://photon.komoot.io/api/';
const STATES={Alabama:'AL',Alaska:'AK',Arizona:'AZ',Arkansas:'AR',California:'CA',Colorado:'CO',Connecticut:'CT',Delaware:'DE','District of Columbia':'DC',Florida:'FL',Georgia:'GA',Hawaii:'HI',Idaho:'ID',Illinois:'IL',Indiana:'IN',Iowa:'IA',Kansas:'KS',Kentucky:'KY',Louisiana:'LA',Maine:'ME',Maryland:'MD',Massachusetts:'MA',Michigan:'MI',Minnesota:'MN',Mississippi:'MS',Missouri:'MO',Montana:'MT',Nebraska:'NE',Nevada:'NV','New Hampshire':'NH','New Jersey':'NJ','New Mexico':'NM','New York':'NY','North Carolina':'NC','North Dakota':'ND',Ohio:'OH',Oklahoma:'OK',Oregon:'OR',Pennsylvania:'PA','Rhode Island':'RI','South Carolina':'SC','South Dakota':'SD',Tennessee:'TN',Texas:'TX',Utah:'UT',Vermont:'VT',Virginia:'VA',Washington:'WA','West Virginia':'WV',Wisconsin:'WI',Wyoming:'WY','Puerto Rico':'PR','Guam':'GU','Virgin Islands':'VI','Northern Mariana Islands':'MP','American Samoa':'AS'};
const PROVINCES={Alberta:'AB','British Columbia':'BC',Manitoba:'MB','New Brunswick':'NB','Newfoundland and Labrador':'NL','Northwest Territories':'NT','Nova Scotia':'NS',Nunavut:'NU',Ontario:'ON','Prince Edward Island':'PE',Quebec:'QC','Québec':'QC',Saskatchewan:'SK',Yukon:'YT'};
export class AddressAssistError extends Error{constructor(code,message,status=400){super(message);this.name='AddressAssistError';this.code=code;this.status=status;}}
const clean=(v,max=120)=>typeof v==='string'&&!/[\u0000-\u001f\u007f<>]/.test(v)?v.trim().slice(0,max):'';
const attribution={text:'Address suggestions: Photon · © OpenStreetMap contributors',url:'https://www.openstreetmap.org/copyright',providerUrl:'https://photon.komoot.io/'};
export function normalizeAddressSuggestions(response,country){
  const result=[],seen=new Set();
  for(const feature of (Array.isArray(response?.features)?response.features:[]).slice(0,20)){
    const p=feature?.properties||{},cc=clean(p.countrycode,2).toUpperCase(),house=clean(p.housenumber,25),street=clean(p.street,100),city=clean(p.city||p.town||p.village||p.locality,80),postalCode=clean(p.postcode,20),rawState=clean(p.state,80);
    if(cc!==country||!house||!street||!city||!postalCode)continue;
    let state=rawState;
    if(country==='US')state=STATES[rawState]||(/^[A-Z]{2}$/.test(rawState)?rawState:'');
    if(country==='CA')state=PROVINCES[rawState]||(/^[A-Z]{2}$/.test(rawState)?rawState:'');
    if(['US','CA'].includes(country)&&!state)continue;
    if(country==='US'&&!/^\d{5}(?:-\d{4})?$/.test(postalCode))continue;
    const line=`${house} ${street}`;if(line.length>100)continue;
    const address={streetLines:[line],city,state:state.slice(0,30),postalCode,countryCode:cc},label=[line,city,state,postalCode,cc].filter(Boolean).join(', '),id=Buffer.from(label).toString('base64url');
    if(seen.has(id))continue;seen.add(id);result.push({id,label,address});if(result.length===5)break;
  }
  return result;
}
/** Optional public service. No recipient names/phones/emails, credentials or unit fields are sent. */
export function createAddressAssist({fetchImpl=fetch,now=Date.now}={}){
  const cache=new Map();let nextAllowed=0;
  return {async suggest(payload,{enabled=false,signal}={}){
    if(!enabled)throw new AddressAssistError('ONLINE_SUGGESTIONS_DISABLED','Online address suggestions are off. A manager can enable them; saved recipients still work offline.',409);
    const raw=payload?.query,country=clean(payload?.country,2).toUpperCase();
    if(typeof raw!=='string'||raw.length>200||/[\u0000-\u001f\u007f<>]/.test(raw)||!/^[A-Z]{2}$/.test(country))throw new AddressAssistError('INVALID_ADDRESS_QUERY','Enter a plain-text street address and choose a country.');
    const query=raw.trim();if(query.length<5)return {suggestions:[],attribution,message:'Keep typing a street number and street name.'};
    const key=`${country}:${query.toLowerCase()}`,cached=cache.get(key);if(cached&&cached.expires>now())return structuredClone(cached.result);
    if(now()<nextAllowed)throw new AddressAssistError('ADDRESS_LOOKUP_BUSY','Keep typing; address suggestions will be ready in a moment.',429);nextAllowed=now()+1100;
    const url=new URL(PHOTON);url.search=new URLSearchParams({q:query,countrycode:country,limit:'5',lang:'en'});
    let result;
    try{
      const timeout=AbortSignal.timeout(6000),combined=signal?AbortSignal.any([timeout,signal]):timeout;
      const response=await fetchImpl(url.href,{method:'GET',headers:{Accept:'application/json','User-Agent':'ShipSimple/1.2 address assistance'},redirect:'error',signal:combined});
      if(!response.ok)throw Error('Unavailable');
      if(Number(response.headers?.get('content-length')||0)>250000)throw Error('Large response');
      const reader=response.body?.getReader();let body='';
      if(reader){let size=0;const decoder=new TextDecoder();try{while(true){const{done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>250000){await reader.cancel();throw Error('Large response');}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}finally{reader.releaseLock();}}
      else{body=await response.text();if(Buffer.byteLength(body)>250000)throw Error('Large response');}
      result={suggestions:normalizeAddressSuggestions(JSON.parse(body),country),attribution,message:'Choose an address and check it, including apartment or suite. Suggestions do not verify postal delivery.'};
    }catch{result={suggestions:[],attribution,message:'Online suggestions are unavailable. You can keep entering the address or use a saved recipient.'};}
    cache.set(key,{expires:now()+60000,result});if(cache.size>100)cache.delete(cache.keys().next().value);return structuredClone(result);
  }};
}
