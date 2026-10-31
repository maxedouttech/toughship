// Shared address help for the customer return address and the delivery address.
// Contact names, phone numbers, email and apartment numbers never enter lookup payloads.
import {normalizePostalCode} from './postal-core.mjs';
const node=(tag,copy,css)=>{const el=document.createElement(tag);if(copy!==undefined)el.textContent=copy;if(css)el.className=css;return el;};
const clean=value=>String(value||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function createAddressFields({street,unit,city,state,postal,country,status,postalStatusId,api,enabled,onChange,onApply,announce}){
  const countryCode=()=>typeof country==='string'?country:country.value;
  const postalKey=()=>normalizePostalCode(postal.value,countryCode());
  const values=()=>({query:street.value.trim(),postalCode:postal.value.trim(),city:city.value.trim(),state:state.value.trim(),country:countryCode()});
  const fingerprint=()=>JSON.stringify(values());
  const postalFingerprint=()=>JSON.stringify([postal.value.trim(),countryCode(),city.value.trim(),state.value.trim()]);
  const wrap=node('div',undefined,'suggestion-anchor');street.after(wrap);wrap.append(street);
  const list=node('ul',undefined,'counter-suggestions');list.id=street.id+'-suggestions';list.setAttribute('role','listbox');list.hidden=true;wrap.append(list);
  street.setAttribute('role','combobox');street.setAttribute('aria-autocomplete','list');street.setAttribute('aria-controls',list.id);street.setAttribute('aria-expanded','false');
  const streetStatus=status||node('p',undefined,'counter-status');if(!status){streetStatus.id=street.id+'-search-status';street.closest('label').append(streetStatus);}streetStatus.setAttribute('role','status');
  street.setAttribute('aria-describedby',[street.getAttribute('aria-describedby'),streetStatus.id].filter(Boolean).join(' '));
  const postalStatus=node('p',undefined,'counter-status');postalStatus.id=postalStatusId;postalStatus.setAttribute('role','status');postal.closest('label').append(postalStatus);postal.setAttribute('aria-describedby',[postal.getAttribute('aria-describedby'),postalStatus.id].filter(Boolean).join(' '));
  const placeLabel=node('label','Choose the city for this ZIP / postal code'),placeSelect=node('select');placeSelect.id=postal.id+'-city-choice';placeLabel.append(placeSelect);placeLabel.hidden=true;postal.closest('label').after(placeLabel);
  let streetTimer,postalTimer,streetSequence=0,postalSequence=0,candidates=[],places=[],postalResult=null,active=-1,generated={city:null,state:null},generatedPostal='',preference=!!enabled();

  function defaults(){streetStatus.textContent=countryCode()==='US'?'Enter the ZIP code first, then the street number and name. Choose a matching address below.':'Enter the postal code or city first, then choose a matching street address.';postalStatus.textContent=countryCode()==='US'?'Enter ZIP code first to fill city and state from this PC.':countryCode()==='CA'?'Enter the full postal code to fill city and province from this PC.':'Enter the postal code, city and state / province from the address.';}
  function closeStreet(){clearTimeout(streetTimer);streetSequence++;list.hidden=true;street.setAttribute('aria-expanded','false');street.removeAttribute('aria-activedescendant');active=-1;}
  function closePostal(){clearTimeout(postalTimer);postalSequence++;placeLabel.hidden=true;places=[];}
  function close(){closeStreet();closePostal();}
  const entryAllowed=()=>document.body.dataset.staffEntryRequired!=='true'&&!street.closest('main')?.inert;
  const stillCurrent=(kind,own,key)=>entryAllowed()&&own===(kind==='street'?streetSequence:postalSequence)&&key===(kind==='postal'?postalFingerprint():fingerprint())&&(kind==='postal'||!!enabled());
  async function request(path,payload,current){
    try{return await api(path,payload,'POST',{timeoutMs:9000});}catch(error){
      if(error.status!==429||!current())throw error;
      await new Promise(resolve=>setTimeout(resolve,1250));if(!current())return null;
      return api(path,payload,'POST',{timeoutMs:9000});
    }
  }
  function attribution(target,result){if(!result?.attribution?.text)return;try{const url=new URL(result.attribution.url);if(url.protocol!=='https:')return;const link=node('a',result.attribution.text);link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';target.append(document.createTextNode(' '),link);}catch{}}
  function changed(){for(const field of [street,city,state,postal]){field.removeAttribute('aria-invalid');const error=document.getElementById(field.id+'-error');if(error)error.textContent='';}onChange?.();onApply?.();}
  function chooseAddress(index){
    const candidate=candidates[index],address=candidate?.address;if(!address)return;
    const oldUnit=unit.value.trim(),newUnit=address.streetLines?.slice(1).join(', ')||'';
    if(oldUnit&&newUnit&&oldUnit!==newUnit&&!confirm(`This address already has apartment / suite “${oldUnit}”. Replace it with “${newUnit}”?`))return;
    close();street.value=address.streetLines[0]||'';unit.value=newUnit||oldUnit;city.value=address.city||'';state.value=address.state||'';postal.value=address.postalCode||'';
    generated={city:city.value,state:state.value};generatedPostal=postalKey();changed();streetStatus.textContent='Address filled in. Check the street, apartment / suite, city and ZIP before making the label.';postalStatus.textContent='City and state filled from the address you chose. Check them before shipping.';announce?.('Address filled in. Check the apartment or suite and delivery details.');
  }
  function highlight(index){active=index;[...list.children].forEach((option,i)=>option.setAttribute('aria-selected',String(i===index)));if(index>=0){street.setAttribute('aria-activedescendant',list.id+'-'+index);list.children[index]?.scrollIntoView({block:'nearest'});}else street.removeAttribute('aria-activedescendant');}
  const candidateKey=candidate=>JSON.stringify([candidate.address.streetLines.map(clean),clean(candidate.address.city),candidate.address.state,candidate.address.postalCode]);
  function renderAddresses(items){const selected=active>=0&&candidates[active]?candidateKey(candidates[active]):null;candidates=items;active=-1;list.replaceChildren();for(const[index,candidate]of items.entries()){const address=candidate.address,option=node('li');option.id=list.id+'-'+index;option.setAttribute('role','option');option.setAttribute('aria-selected','false');option.append(node('strong',address.streetLines[0]));if(address.streetLines[1])option.append(node('span',address.streetLines.slice(1).join(', '),'address-suggestion-unit'));option.append(node('span',[address.city,address.state,address.postalCode,address.countryCode].filter(Boolean).join(' · ')),node('small',candidate.source==='local'?'Saved customer address':['offline-database','local-database'].includes(candidate.source)?'Offline address suggestion · check before shipping':'Online suggestion · check before shipping'));option.addEventListener('pointerdown',event=>event.preventDefault());option.addEventListener('click',()=>chooseAddress(index));list.append(option);}list.hidden=!items.length;street.setAttribute('aria-expanded',String(!!items.length));if(selected)highlight(items.findIndex(candidate=>candidateKey(candidate)===selected));else street.removeAttribute('aria-activedescendant');}
  function localityReady(fields){return fields.country==='US'?!!normalizePostalCode(fields.postalCode,'US')||!!(fields.city&&fields.state):!!(fields.postalCode||fields.city);}
  async function searchStreet(){
    const fields=values(),own=++streetSequence,key=fingerprint();if(fields.query.length<5){streetStatus.textContent=fields.country==='US'?'Enter ZIP code first, then the street number and street name.':'Enter the postal code or city, then the street number and name.';return;}
    if(!localityReady(fields)){streetStatus.textContent=fields.country==='US'?'Enter the ZIP code first so street suggestions stay in the right area.':'Enter a postal code or city first so suggestions stay in the right area.';return;}
    streetStatus.textContent='Looking for a matching address…';
    const online=!!enabled(),current=()=>entryAllowed()&&own===streetSequence&&key===fingerprint()&&online===!!enabled();
    let saved=[],offline=[],remote=null,offlineResult=null;
    const entered=fields.query.length>=5&&!!fields.city&&(!['US','CA'].includes(fields.country)||!!fields.state&&!!normalizePostalCode(fields.postalCode,fields.country));
    function render({finished=false}={}){if(!current())return;const seen=new Set(),unique=[...saved,...offline,...(remote?.suggestions||[]).map(candidate=>({...candidate,source:'online'}))].filter(candidate=>candidate.address?.streetLines?.[0]&&candidate.address.countryCode===fields.country).filter(candidate=>{const key=candidateKey(candidate);if(seen.has(key))return false;seen.add(key);return true;}).slice(0,8);renderAddresses(unique);streetStatus.textContent=unique.length?`${unique.length} matching address${unique.length===1?'':'es'}. Choose one to fill the complete address.`:!finished?'Looking for a matching address…':entered?'Address entered. Check it before shipping.':remote?.available===false?'Online address help is unavailable. Enter the full address, city and state yourself.':'No matching address found in this area. Enter the full address, city and state yourself.';attribution(streetStatus,offline.length?offlineResult:remote);}
    // Saved customer addresses and the offline index can appear independently.
    // A slow provider must never hold up a useful local result.
    await Promise.allSettled([
      (async()=>{try{const value=await api('/api/counter/suggest',{...fields,addressOnly:true});if(!current())return;saved=(value.contacts||[]).map(contact=>({...contact,source:'local'}));render();}catch{}})(),
      (async()=>{try{offlineResult=await api('/api/address/local-suggest',fields,'POST',{timeoutMs:4500});if(!current())return;offline=(offlineResult.suggestions||[]).map(candidate=>({...candidate,source:'offline-database'}));render();}catch{}})()
    ]);
    if(!current())return;
    if(!saved.length&&!offline.length&&online){streetStatus.textContent='No saved match. Looking for an online suggestion…';try{remote=await request('/api/address/suggest',fields,current);}catch{remote={available:false};}if(!current())return;}
    render({finished:true});
  }
  function scheduleStreet(){closeStreet();if(street.value.trim())streetTimer=setTimeout(searchStreet,350);}
  function applyPlace(place,{explicit=false}={}){
    const before=fingerprint();let kept=false,filled=false;for(const[key,field]of [['city',city],['state',state]]){const current=field.value.trim();if(explicit||!current||current===generated[key]){field.value=place[key]||'';generated[key]=field.value;filled=true;}else kept=true;}
    generatedPostal=postalKey();closePostal();if(fingerprint()!==before)changed();const noun=countryCode()==='CA'?'Postal code':'ZIP code';postalStatus.textContent=kept?`${noun} found. Kept the city / state you entered. Check that they match.`:filled?`City and state / province filled from ${noun.toLowerCase()}. Check them before shipping.`:'Check the city and state / province for this code.';attribution(postalStatus,postalResult);scheduleStreet();
  }
  async function lookupPostal(){
    const postalCode=postalKey(),country=countryCode(),own=++postalSequence,key=postalFingerprint();if(!postalCode)return;
    postalStatus.textContent='Looking up city on this PC…';const current=()=>stillCurrent('postal',own,key);
    try{let result=await request('/api/address/postal/local',{postalCode,country},current);if(!current()||!result)return;
      if(!result.places?.length&&country==='US'&&enabled()){result=await request('/api/address/postal',{postalCode,country},current);if(!current()||!result)return;}
      postalResult=result;places=(result.places||[]).filter(place=>place.countryCode===country&&normalizePostalCode(place.postalCode||'',country)===postalCode&&place.city&&place.state);
      if(places.length===1){applyPlace(places[0]);return;}
      if(places.length>1){placeSelect.replaceChildren(new Option('Choose the correct city…',''),...places.map((place,index)=>new Option(`${place.city}, ${place.state}`,String(index))));placeLabel.hidden=false;postalStatus.textContent='This code has more than one city. Choose the correct city below.';attribution(postalStatus,result);return;}
      postalStatus.textContent=result.available===false?'City lookup is unavailable. Enter the city and state / province yourself.':'Code not found. Enter the city and state / province yourself.';attribution(postalStatus,result);
    }catch{if(current())postalStatus.textContent='City lookup is unavailable. Enter the city and state yourself.';}
  }
  function postalChanged(){closePostal();postalResult=null;const next=postalKey();if(generatedPostal&&generatedPostal!==next){for(const[key,field]of [['city',city],['state',state]])if(generated[key]!==null&&field.value.trim()===generated[key])field.value='';generated={city:null,state:null};generatedPostal='';}
    scheduleStreet();if(!['US','CA'].includes(countryCode())){defaults();return;}if(!next){postalStatus.textContent=countryCode()==='US'?'Enter all 5 ZIP-code digits to fill city and state.':'Enter the full 6-character postal code to fill city and province.';return;}postalTimer=setTimeout(lookupPostal,300);
  }
  street.addEventListener('input',scheduleStreet);postal.addEventListener('input',postalChanged);postal.addEventListener('change',postalChanged);
  for(const[key,field]of [['city',city],['state',state]])field.addEventListener('input',()=>{generated[key]=null;closePostal();scheduleStreet();postalStatus.textContent='Using the city and state you entered. Check them before shipping.';});
  if(typeof country!=='string')country.addEventListener('change',()=>{close();generated={city:null,state:null};generatedPostal='';defaults();postalChanged();});
  placeSelect.addEventListener('change',()=>{const place=places[Number(placeSelect.value)];if(placeSelect.value!==''&&place)applyPlace(place,{explicit:true});});
  street.addEventListener('keydown',event=>{if(event.key==='Escape'){closeStreet();return;}if(list.hidden)return;if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();highlight(active<0?(event.key==='ArrowDown'?0:candidates.length-1):(active+(event.key==='ArrowDown'?1:-1)+candidates.length)%candidates.length);}else if(event.key==='Enter'){event.preventDefault();if(active>=0)chooseAddress(active);else streetStatus.textContent='Click a matching address, or use the arrow keys and Enter.';}else if(event.key==='Tab')closeStreet();});
  street.addEventListener('blur',()=>setTimeout(()=>{if(!wrap.contains(document.activeElement))closeStreet();},0));
  function reset(){close();generated={city:null,state:null};generatedPostal='';postalResult=null;defaults();}
  function refresh(){const next=!!enabled();if(next!==preference){preference=next;reset();postalChanged();}}
  document.addEventListener('shipsimple:staff-needed',close);document.addEventListener('shipsimple:staff-entry',event=>{if(event.detail?.required)close();});
  defaults();return {close,reset,refresh};
}
