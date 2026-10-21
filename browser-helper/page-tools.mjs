/** Executed in the carrier tab's isolated world. DOM only; no credentials or private endpoints. */
export function collectVisibleRateBlocks(shipment){
  const visible=element=>{const style=getComputedStyle(element);return !!element.getClientRects().length&&style.visibility!=='hidden'&&style.display!=='none'&&style.opacity!=='0'&&!element.closest('[hidden],[aria-hidden="true"]');};
  if([...document.querySelectorAll('input[type="password"]')].some(visible))return {error:'Sign in directly on the carrier site, then open its quote results.'};
  if(/\/(?:login|logon|signin|checkout|payment|billing|purchase)(?:[/.?#-]|$)/i.test(location.pathname))return {error:'Open the carrier quote results page. This helper does not work on login or checkout pages.'};
  const checkedFields=[];
  if(shipment){
    const norm=value=>String(value||'').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
    const describe=element=>norm([element.id,element.name,element.getAttribute('aria-label'),...[...(element.labels||[])].map(label=>label.innerText)].filter(Boolean).join(' '));
    const fields=[...document.querySelectorAll('input,select')].filter(element=>visible(element)&&(element.tagName==='SELECT'||['text','number','date','search'].includes(element.type)));
    const separateOunces=fields.some(element=>/\b(ounce|ounces|oz)\b/.test(describe(element))),expectedWeight=separateOunces?Number(shipment.weightLb||0):Math.ceil((Number(shipment.weightLb||0)+Number(shipment.weightOz||0)/16)*10000)/10000,mismatched=[];
    for(const element of fields){
      const d=describe(element);if(/\b(password|email|phone|login|username|account|card|payment|cvv|credit|debit|coupon|discount|declared|insurance|value|signature|pickup|tracking|reference|tax)\b/.test(d))continue;
      let key=null,expected=null,numeric=false;
      const from=/\b(from|origin|sender|shipper)\b/.test(d),to=/\b(to|destination|recipient|receiver)\b/.test(d);if(from&&to)continue;
      if(/\b(zip|postal|postcode)\b/.test(d)&&from){key='origin postal code';expected=shipment.origin;}
      else if(/\b(zip|postal|postcode)\b/.test(d)&&to){key='destination postal code';expected=shipment.destination;}
      else if(/\b(country)\b/.test(d)&&to&&/^[A-Z]{2}$/.test(element.value)){key='destination country';expected=shipment.country;}
      else if(/\b(length|width|height)\b/.test(d)&&/\b(in|inch|inches)\b/.test(d)&&!/\b(cm|centimeter|centimeters)\b/.test(d)){key=d.match(/\b(length|width|height)\b/)[1];expected=shipment[key];numeric=true;}
      else if(/\b(ounce|ounces|oz)\b/.test(d)){key='ounces';expected=shipment.weightOz||'0';numeric=true;}
      else if(/\b(weight|pounds|lb|lbs)\b/.test(d)&&/\b(pounds|lb|lbs)\b/.test(d)&&!/\b(kg|kilogram|kilograms)\b/.test(d)){key='pounds';expected=expectedWeight;numeric=true;}
      else if(element.type==='date'&&/\b(ship|shipping|shipment)\s*date\b/.test(d)){key='ship date';expected=shipment.shipDate;}
      if(!key||expected===undefined||expected===null||expected==='')continue;
      const actual=element.value.trim();if(numeric?actual===''||!Number.isFinite(Number(actual))||Math.abs(Number(actual)-Number(expected))>0.0001:norm(actual)!==norm(expected))mismatched.push(key);else checkedFields.push(key);
    }
    if(mismatched.length)return {error:'Visible carrier package details differ: '+[...new Set(mismatched)].join(', ')+'. Fill the current package again and request fresh carrier prices before reading.'};
  }
  const blocks=[];for(const element of document.querySelectorAll('[data-testid*="rate" i],[data-testid*="service" i],[class*="rate" i],[class*="service" i],[class*="quote" i],[role="row"],article,li,tr,section')){
    if(blocks.length>=250)break;if(!visible(element))continue;const value=(element.innerText||'').trim();if(value.length>=10&&value.length<=1600&&/\bUSD\b|US\$/.test(value)&&/\d[.,]\d{2}/.test(value))blocks.push(value);
  }
  return {pageUrl:location.origin+location.pathname,blocks,checkedFields};
}

/** Fills a narrow quote-field allowlist. Never clicks or submits anything. */
export function fillQuoteFields(shipment){
  const visible=element=>{const style=getComputedStyle(element);return !!element.getClientRects().length&&style.visibility!=='hidden'&&style.display!=='none'&&!element.closest('[hidden],[aria-hidden="true"]');};
  if([...document.querySelectorAll('input[type="password"]')].some(visible))return {error:'Sign in directly on the carrier site before using Fill package details.'};
  if(/\/(?:login|logon|signin|checkout|payment|billing|purchase)(?:[/.?#-]|$)/i.test(location.pathname))return {error:'Open a carrier quote form. The helper does not fill login or checkout pages.'};
  const fields=[...document.querySelectorAll('input,select')].filter(element=>visible(element)&&!element.disabled&&!element.readOnly&&(element.tagName==='SELECT'||['text','number','date','search','tel'].includes(element.type)));
  const normalized=value=>String(value||'').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  function descriptor(element){const labels=[...(element.labels||[])].map(label=>label.innerText).join(' ');return normalized([element.id,element.name,element.getAttribute('aria-label'),element.getAttribute('placeholder'),labels].filter(Boolean).join(' '));}
  function context(element){let parent=element.parentElement;for(let i=0;parent&&i<4;i++,parent=parent.parentElement){const heading=parent.querySelector(':scope > legend,:scope > h2,:scope > h3,:scope > h4,:scope > [role="heading"]');const value=normalized([parent.id,parent.getAttribute('data-testid'),heading?.innerText].filter(Boolean).join(' '));if(/\b(from|origin|sender|shipper|to|destination|recipient|receiver)\b/.test(value))return value;}return '';}
  const filled=[],skipped=[],used=new Set(),origin=shipment.originDetails||{},separateOunces=fields.some(element=>/\b(ounce|ounces|oz)\b/.test(descriptor(element)));
  const values={originZip:shipment.origin,originStreet:origin.streetLines?.[0],originCity:origin.city,originState:origin.state,destinationZip:shipment.destination,destinationStreet:shipment.destinationStreet,destinationStreet2:shipment.destinationStreet2,destinationCity:shipment.destinationCity,destinationState:shipment.destinationState,country:shipment.country,weightLb:separateOunces?shipment.weightLb||'0':String(Math.ceil((Number(shipment.weightLb||0)+Number(shipment.weightOz||0)/16)*10000)/10000),weightOz:shipment.weightOz||'0',length:shipment.length,width:shipment.width,height:shipment.height,shipDate:shipment.shipDate};
  function units(element,kind){let parent=element.parentElement;const own=descriptor(element);if(kind==='weight'&&/\b(lb|lbs|pound|pounds|oz|ounce|ounces|kg|kilogram|kilograms)\b/.test(own))return own;if(kind==='size'&&/\b(in|inch|inches|cm|centimeter|centimeters)\b/.test(own))return own;for(let i=0;parent&&i<3;i++,parent=parent.parentElement){const selectors=[...parent.querySelectorAll('select')].filter(select=>visible(select)&&/unit|measure|uom/i.test(select.id+' '+select.name+' '+descriptor(select)));const active=[...parent.querySelectorAll('input[type="radio"]:checked')].map(input=>descriptor(input));const value=normalized([...selectors.map(select=>select.selectedOptions[0]?.textContent||select.value),...active].join(' '));if(kind==='weight'&&/\b(lb|lbs|pound|pounds|kg|kilogram|kilograms)\b/.test(value))return value;if(kind==='size'&&/\b(in|inch|inches|cm|centimeter|centimeters)\b/.test(value))return value;}return '';}
  function set(element,value){if(element.tagName==='SELECT'){const option=[...element.options].find(item=>normalized(item.value)===normalized(value)||normalized(item.textContent)===normalized(value));if(!option)return false;element.value=option.value;}else{const prototype=element.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;const setter=Object.getOwnPropertyDescriptor(prototype,'value')?.set;if(!setter)return false;setter.call(element,String(value));}element.dispatchEvent(new Event('input',{bubbles:true}));element.dispatchEvent(new Event('change',{bubbles:true}));return true;}
  for(const element of fields){
    const d=descriptor(element),area=context(element);if(/\b(password|email|phone|login|username|account|card|payment|cvv|credit|debit|coupon|discount|declared|insurance|value|signature|pickup|tracking|reference|tax)\b/.test(d))continue;
    const from=/\b(from|origin|sender|shipper)\b/.test(d+' '+area),to=/\b(to|destination|recipient|receiver)\b/.test(d+' '+area);if(from&&to)continue;
    let key=null;
    if(/\b(length|width|height)\b/.test(d))key=d.match(/\b(length|width|height)\b/)[1];
    else if(/\b(ship|shipping|shipment)\s*date\b/.test(d)||/\bshipdate\b/.test(d))key='shipDate';
    else if(/\b(ounce|ounces|oz)\b/.test(d))key='weightOz';
    else if(/\b(weight|pounds|lbs|lb)\b/.test(d))key='weightLb';
    else if(/\b(zip|postal|postcode)\b/.test(d)&&from)key='originZip';
    else if(/\b(zip|postal|postcode)\b/.test(d)&&to)key='destinationZip';
    else if(/\b(city|town)\b/.test(d)&&from)key='originCity';
    else if(/\b(city|town)\b/.test(d)&&to)key='destinationCity';
    else if(/\b(state|province)\b/.test(d)&&from)key='originState';
    else if(/\b(state|province)\b/.test(d)&&to)key='destinationState';
    else if(/\b(country)\b/.test(d)&&to)key='country';
    else if(/\b(address|street)\b/.test(d)&&from)key='originStreet';
    else if(/\b(address|street)\b/.test(d)&&to)key=/\b(2|second|suite|unit|apartment)\b/.test(d)?'destinationStreet2':'destinationStreet';
    if(!key||used.has(key))continue;const value=values[key];if(value===undefined||value===''){skipped.push(key);continue;}
    // Never guess units. Explicit kg/cm fields are not compatible with the snapshot.
    if(['length','width','height'].includes(key)&&(!/\b(in|inch|inches)\b/.test(units(element,'size'))||/\b(cm|centimeter|centimeters)\b/.test(units(element,'size')))){skipped.push(key+' (confirm inches)');continue;}
    if(key==='weightLb'&&(!/\b(lb|lbs|pound|pounds)\b/.test(units(element,'weight'))||/\b(kg|kilogram|kilograms)\b/.test(units(element,'weight')))){skipped.push(key+' (confirm pounds)');continue;}
    if(key==='shipDate'&&element.type!=='date'){skipped.push(key+' (enter site date format)');continue;}
    if(set(element,value)){filled.push(key);used.add(key);}else skipped.push(key);
  }
  return {filled,skipped,message:filled.length?`Filled: ${filled.join(', ')}.${skipped.length?' Enter/check manually: '+skipped.join(', ')+'.':''} Check the entire form, including units, services and extras. Then use the carrier's own Get Quote button. Nothing was submitted.`:'No supported, clearly labeled quote fields were found. Enter this form manually; nothing was submitted.'};
}
