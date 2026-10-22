/** These functions run in the carrier isolated world and must remain self-contained. */
export function fillQuoteFields(shipment,target={scope:'shipment'}){
  const verify=false;
  const returnAddressNote=shipment?.customReturnAddress===true?'Enter/check store ship-from and customer return address separately on carrier website.':'';

  const visible=el=>{if(!el.getClientRects().length||el.closest('[hidden],[aria-hidden="true"],[inert]'))return false;for(let node=el;node;node=node.parentElement){const style=getComputedStyle(node);if(style.visibility==='hidden'||style.visibility==='collapse'||style.display==='none'||style.opacity==='0')return false;}return true;};
  const fail=error=>({error,filled:[],skipped:[],complete:false});
  if([...document.querySelectorAll('input[type="password"]')].some(visible))return fail('Sign in directly on the carrier site, then open its quote form or results.');
  if(/\/(?:login|logon|signin|checkout|payment|billing|purchase)(?:[/.?#-]|$)/i.test(location.pathname))return fail('Open a carrier quote page. The helper does not work on login or checkout pages.');
  const boxes=Array.isArray(shipment?.packages)?shipment.packages:[shipment],count=boxes.length,scope=target?.scope||'shipment',sequence=target?.packageSequenceNumber;
  if(!shipment||count<1||count>20||!['shipment','box'].includes(scope)||scope==='box'&&(!Number.isInteger(sequence)||sequence<1||sequence>count))return fail('Choose all boxes together or one valid numbered box.');
  const group=count>1,norm=value=>String(value??'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/([a-z])(\d)/gi,'$1 $2').replace(/(\d)([a-z])/gi,'$1 $2').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const describe=el=>norm([el.id,el.name,el.getAttribute('aria-label'),el.getAttribute('placeholder'),...[...(el.labels||[])].map(label=>label.innerText)].filter(Boolean).join(' '));
  const denied=d=>/\b(password|email|phone|login|username|account|card|payment|cvv|credit|debit|coupon|discount|declared|insurance|value|signature|pickup|tracking|reference|tax)\b/.test(d);
  const fields=[...document.querySelectorAll('input,select')].filter(el=>visible(el)&&(verify||!el.disabled&&!el.readOnly)&&(el.tagName==='SELECT'||['text','number','date','search','tel'].includes(el.type)));
  const kind=el=>{const d=describe(el);if(denied(d)||/\b(unit|units|uom|measure)\b/.test(d))return null;if(/\b(length|width|height)\b/.test(d))return d.match(/\b(length|width|height)\b/)[1];if(/\b(ounce|ounces|oz)\b/.test(d))return 'weightOz';if(/\b(weight|pounds|lbs|lb)\b/.test(d))return 'weightLb';return null;};
  const packageFields=fields.filter(el=>kind(el)),numbers=text=>[...norm(text).matchAll(/\b(?:package|box|piece)\s*(?:(?:no|number|sequence)\s*)?(\d{1,2})\b/g)].map(match=>Number(match[1]));
  const candidates=new Map(),numbered=[];
  for(const el of document.querySelectorAll('fieldset,section,article,[role="group"],div,[data-package-number],[data-box-number],[data-piece-number],[data-package-sequence-number]')){
    if(!visible(el)||!packageFields.some(field=>el.contains(field)))continue;
    const attrs=['data-package-number','data-box-number','data-piece-number','data-package-sequence-number'].map(name=>el.getAttribute(name)).filter(value=>value!==null).map(Number),heading=el.querySelector(':scope > legend,:scope > h2,:scope > h3,:scope > h4,:scope > h5,:scope > [role="heading"]');
    const found=[...new Set([...attrs,...numbers([el.id,el.getAttribute('data-testid'),el.getAttribute('aria-label'),heading?.innerText].filter(Boolean).join(' '))])];
    if(found.length>1)return fail('A carrier box row has conflicting numbers. Use clearly numbered rows or quote one box at a time.');
    if(found.length){candidates.set(el,found[0]);numbered.push({el,number:found[0]});}
  }
  const roots=numbered.filter(row=>!numbered.some(other=>other!==row&&other.number===row.number&&other.el.contains(row.el))),rootCounts=new Map();
  for(const row of roots)rootCounts.set(row.number,(rootCounts.get(row.number)||0)+1);
  if([...rootCounts.values()].some(value=>value>1))return fail('The carrier form repeats a box number. Check the numbered rows before using the helper.');
  const rows=new Map(),unmapped=[];
  for(const el of packageFields){
    const own=[...new Set(numbers(describe(el)))];if(own.length>1)return fail('A package field refers to multiple box numbers. Enter this form manually.');
    let parent=el.parentElement,rowNumber=null,root=null;
    while(parent){if(candidates.has(parent)){rowNumber=candidates.get(parent);root=parent;break;}parent=parent.parentElement;}
    if(own.length&&rowNumber!==null&&own[0]!==rowNumber)return fail('Carrier field numbers conflict with their box row. Check the form manually.');
    const number=own[0]??rowNumber;if(number===null){unmapped.push(el);continue;}
    if(!rows.has(number))rows.set(number,[]);rows.get(number).push({el,kind:kind(el),root});
  }
  if(scope==='box'&&rows.size>1)return fail('Several carrier box rows are visible. Choose All boxes together, or open a separate one-box quote form before filling or reading this box.');
  let selected=[];
  if(group&&scope==='shipment'){
    const expected=Array.from({length:count},(_,i)=>i+1);
    if(unmapped.length||rows.size!==count||expected.some(number=>!rows.has(number))||[...rows.keys()].some(number=>!expected.includes(number)))return fail('This shipment has '+count+' boxes. Add exactly '+count+' clearly numbered carrier box rows (Box 1 through Box '+count+') yourself, then Fill. The helper never adds rows or guesses a first-box price.');
    selected=expected.map(number=>({number,box:boxes[number-1],fields:rows.get(number)}));
  }else{
    if(rows.size>1)return fail('More than one carrier box row is visible. Match the shipment box count or use one separate quote form.');
    if(rows.size&&unmapped.length)return fail('Some package fields are outside the numbered box row. Check the form manually.');
    const number=scope==='box'?sequence:1;selected=[{number,box:boxes[number-1],fields:rows.size?[...rows.values()][0]:unmapped.map(el=>({el,kind:kind(el),root:null}))}];
  }
  function units(el,category,root){
    const pattern=category==='weight'?/\b(lb|lbs|pound|pounds|oz|ounce|ounces|kg|kilogram|kilograms)\b/:/\b(in|inch|inches|cm|centimeter|centimeters)\b/,own=describe(el);if(pattern.test(own))return own;
    let parent=el.parentElement;for(let i=0;parent&&i<5;i++,parent=parent.parentElement){
      const selectors=[...parent.querySelectorAll('select')].filter(select=>visible(select)&&/\b(unit|units|measure|uom)\b/.test(describe(select))),radios=[...parent.querySelectorAll('input[type="radio"]:checked')].filter(visible).map(input=>describe(input));
      const value=norm([...selectors.map(select=>select.selectedOptions[0]?.textContent||select.value),...radios].join(' '));if(pattern.test(value))return value;if(parent===root)break;
    }return '';
  }
  const tasks=[],skipped=[],checkedFields=[],coverage={packageCount:count,matchedSequenceNumbers:[]};
  for(const row of selected){
    const byKind=new Map();for(const field of row.fields){if(!byKind.has(field.kind))byKind.set(field.kind,[]);byKind.get(field.kind).push(field);}
    const separateOunces=byKind.has('weightOz'),box=row.box||{},weight=separateOunces?box.weightLb||'0':String(Math.ceil((Number(box.weightLb||0)+Number(box.weightOz||0)/16)*10000)/10000);
    const values={weightLb:weight,weightOz:box.weightOz||'0',length:box.length,width:box.width,height:box.height},required=['weightLb','length','width','height',...(separateOunces?['weightOz']:[])];let complete=true;
    for(const key of required){
      const matches=byKind.get(key)||[],label='Box '+row.number+' '+key;if(matches.length!==1){complete=false;skipped.push(label+' (one clearly labeled field required)');continue;}
      const field=matches[0],value=values[key],u=units(field.el,key.startsWith('weight')?'weight':'size',field.root);
      const compatible=key==='weightOz'?/\b(oz|ounce|ounces)\b/.test(u)&&!/\b(kg|kilogram|kilograms)\b/.test(u):key==='weightLb'?/\b(lb|lbs|pound|pounds)\b/.test(u)&&!/\b(kg|kilogram|kilograms|oz|ounce|ounces)\b/.test(u):/\b(in|inch|inches)\b/.test(u)&&!/\b(cm|centimeter|centimeters)\b/.test(u);
      if(value===undefined||value===''||!Number.isFinite(Number(value))||Number(value)<0||!key.startsWith('weight')&&Number(value)<=0||!compatible){complete=false;skipped.push(label+' (confirm '+(key.startsWith('weight')?'pounds/ounces':'inches')+')');continue;}
      tasks.push({el:field.el,value:String(value),label,numeric:true});
    }
    if(complete)coverage.matchedSequenceNumbers.push(row.number);
  }
  if(group&&coverage.matchedSequenceNumbers.length!==selected.length)return fail('Every selected box needs one visible pounds field and length, width and height fields with explicit inch units. Confirm carrier units and fields, then Fill again. Nothing was changed.');
  function area(el){let parent=el.parentElement;for(let i=0;parent&&i<4;i++,parent=parent.parentElement){const heading=parent.querySelector(':scope > legend,:scope > h2,:scope > h3,:scope > h4,:scope > [role="heading"]'),value=norm([parent.id,parent.getAttribute('data-testid'),heading?.innerText].filter(Boolean).join(' '));if(/\b(from|origin|sender|shipper|to|destination|recipient|receiver)\b/.test(value))return value;}return '';}
  const origin=shipment.originDetails||{},addressValues={originZip:shipment.origin,originStreet:origin.streetLines?.[0],originCity:origin.city,originState:origin.state,destinationZip:shipment.destination,destinationStreet:shipment.destinationStreet,destinationStreet2:shipment.destinationStreet2,destinationCity:shipment.destinationCity,destinationState:shipment.destinationState,country:shipment.country,shipDate:shipment.shipDate},used=new Set();
  for(const el of fields){
    if(kind(el))continue;const d=describe(el);if(denied(d))continue;const context=area(el),from=/\b(from|origin|sender|shipper)\b/.test(d+' '+context),to=/\b(to|destination|recipient|receiver)\b/.test(d+' '+context);if(from&&to)continue;if(returnAddressNote&&/\b(from|origin|sender|shipper|return)\b/.test(d+' '+context))continue;let key=null;
    if(/\b(ship|shipping|shipment)\s*date\b/.test(d))key='shipDate';
    else if(/\b(zip|postal|postcode)\b/.test(d)&&from)key='originZip';else if(/\b(zip|postal|postcode)\b/.test(d)&&to)key='destinationZip';
    else if(/\b(city|town)\b/.test(d)&&from)key='originCity';else if(/\b(city|town)\b/.test(d)&&to)key='destinationCity';
    else if(/\b(state|province)\b/.test(d)&&from)key='originState';else if(/\b(state|province)\b/.test(d)&&to)key='destinationState';
    else if(/\b(country)\b/.test(d)&&to)key='country';else if(/\b(address|street)\b/.test(d)&&from)key='originStreet';
    else if(/\b(address|street)\b/.test(d)&&to)key=/\b(2|second|suite|unit|apartment)\b/.test(d)?'destinationStreet2':'destinationStreet';
    if(!key||used.has(key)||addressValues[key]===undefined||addressValues[key]==='')continue;if(key==='shipDate'&&el.type!=='date'){skipped.push('ship date (enter carrier format)');continue;}
    used.add(key);tasks.push({el,value:String(addressValues[key]),label:key,numeric:false});
  }
  if(verify){
    const mismatched=[];for(const task of tasks){const actual=String(task.el.value??'').trim();if(task.numeric?actual===''||!Number.isFinite(Number(actual))||Math.abs(Number(actual)-Number(task.value))>0.0001:norm(actual)!==norm(task.value))mismatched.push(task.label);else checkedFields.push(task.label);}
    if(mismatched.length)return fail('Visible carrier details differ: '+[...new Set(mismatched)].join(', ')+'. Fill this selection again and request fresh carrier prices before reading.');
    const blocks=[];for(const el of document.querySelectorAll('[data-testid*="rate" i],[data-testid*="service" i],[class*="rate" i],[class*="service" i],[class*="quote" i],[role="row"],article,li,tr,section')){if(blocks.length>=250)break;if(!visible(el))continue;const text=(el.innerText||'').trim();if(text.length>=10&&text.length<=1600&&/\bUSD\b|US\$/.test(text)&&/\d[.,]\d{2}/.test(text))blocks.push(text);}
    return {pageUrl:location.origin+location.pathname,blocks,checkedFields,coverage,complete:coverage.matchedSequenceNumbers.length===selected.length,...(returnAddressNote?{message:returnAddressNote}:{})};
  }
  const filled=[];function set(el,value){if(el.tagName==='SELECT'){const option=[...el.options].find(item=>norm(item.value)===norm(value)||norm(item.textContent)===norm(value));if(!option)return false;el.value=option.value;}else{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set;if(!setter)return false;setter.call(el,value);}el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return true;}
  for(const task of tasks){if(set(task.el,task.value))filled.push(task.label);else skipped.push(task.label);}
  const complete=coverage.matchedSequenceNumbers.length===selected.length&&tasks.filter(task=>task.numeric).every(task=>task.el.isConnected&&visible(task.el)&&String(task.el.value).trim()!==''&&Number.isFinite(Number(task.el.value))&&Math.abs(Number(task.el.value)-Number(task.value))<=0.0001);
  if(group&&!complete)return {error:'The carrier form did not retain every selected box value. Check the form and Fill again; reading prices is blocked.',filled,skipped,coverage,complete:false};
  return {filled,skipped,coverage,complete,message:(returnAddressNote?returnAddressNote+' ':'')+(filled.length?'Filled '+(scope==='box'?'Box '+sequence+' of '+count:count>1?'all '+count+' boxes':'the package')+'. Check every field, unit, service and extra, then use the carrier’s own Get Quote button. Nothing was submitted.'+(skipped.length?' Enter/check manually: '+skipped.join(', ')+'.':''):'No supported, clearly labeled quote fields were found. Enter this form manually; nothing was submitted.')};
}

export function collectVisibleRateBlocks(shipment,target={scope:'shipment'}){
  const verify=true;
  const returnAddressNote=shipment?.customReturnAddress===true?'Enter/check store ship-from and customer return address separately on carrier website.':'';

  const visible=el=>{if(!el.getClientRects().length||el.closest('[hidden],[aria-hidden="true"],[inert]'))return false;for(let node=el;node;node=node.parentElement){const style=getComputedStyle(node);if(style.visibility==='hidden'||style.visibility==='collapse'||style.display==='none'||style.opacity==='0')return false;}return true;};
  const fail=error=>({error,filled:[],skipped:[],complete:false});
  if([...document.querySelectorAll('input[type="password"]')].some(visible))return fail('Sign in directly on the carrier site, then open its quote form or results.');
  if(/\/(?:login|logon|signin|checkout|payment|billing|purchase)(?:[/.?#-]|$)/i.test(location.pathname))return fail('Open a carrier quote page. The helper does not work on login or checkout pages.');
  const boxes=Array.isArray(shipment?.packages)?shipment.packages:[shipment],count=boxes.length,scope=target?.scope||'shipment',sequence=target?.packageSequenceNumber;
  if(!shipment||count<1||count>20||!['shipment','box'].includes(scope)||scope==='box'&&(!Number.isInteger(sequence)||sequence<1||sequence>count))return fail('Choose all boxes together or one valid numbered box.');
  const group=count>1,norm=value=>String(value??'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/([a-z])(\d)/gi,'$1 $2').replace(/(\d)([a-z])/gi,'$1 $2').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const describe=el=>norm([el.id,el.name,el.getAttribute('aria-label'),el.getAttribute('placeholder'),...[...(el.labels||[])].map(label=>label.innerText)].filter(Boolean).join(' '));
  const denied=d=>/\b(password|email|phone|login|username|account|card|payment|cvv|credit|debit|coupon|discount|declared|insurance|value|signature|pickup|tracking|reference|tax)\b/.test(d);
  const fields=[...document.querySelectorAll('input,select')].filter(el=>visible(el)&&(verify||!el.disabled&&!el.readOnly)&&(el.tagName==='SELECT'||['text','number','date','search','tel'].includes(el.type)));
  const kind=el=>{const d=describe(el);if(denied(d)||/\b(unit|units|uom|measure)\b/.test(d))return null;if(/\b(length|width|height)\b/.test(d))return d.match(/\b(length|width|height)\b/)[1];if(/\b(ounce|ounces|oz)\b/.test(d))return 'weightOz';if(/\b(weight|pounds|lbs|lb)\b/.test(d))return 'weightLb';return null;};
  const packageFields=fields.filter(el=>kind(el)),numbers=text=>[...norm(text).matchAll(/\b(?:package|box|piece)\s*(?:(?:no|number|sequence)\s*)?(\d{1,2})\b/g)].map(match=>Number(match[1]));
  const candidates=new Map(),numbered=[];
  for(const el of document.querySelectorAll('fieldset,section,article,[role="group"],div,[data-package-number],[data-box-number],[data-piece-number],[data-package-sequence-number]')){
    if(!visible(el)||!packageFields.some(field=>el.contains(field)))continue;
    const attrs=['data-package-number','data-box-number','data-piece-number','data-package-sequence-number'].map(name=>el.getAttribute(name)).filter(value=>value!==null).map(Number),heading=el.querySelector(':scope > legend,:scope > h2,:scope > h3,:scope > h4,:scope > h5,:scope > [role="heading"]');
    const found=[...new Set([...attrs,...numbers([el.id,el.getAttribute('data-testid'),el.getAttribute('aria-label'),heading?.innerText].filter(Boolean).join(' '))])];
    if(found.length>1)return fail('A carrier box row has conflicting numbers. Use clearly numbered rows or quote one box at a time.');
    if(found.length){candidates.set(el,found[0]);numbered.push({el,number:found[0]});}
  }
  const roots=numbered.filter(row=>!numbered.some(other=>other!==row&&other.number===row.number&&other.el.contains(row.el))),rootCounts=new Map();
  for(const row of roots)rootCounts.set(row.number,(rootCounts.get(row.number)||0)+1);
  if([...rootCounts.values()].some(value=>value>1))return fail('The carrier form repeats a box number. Check the numbered rows before using the helper.');
  const rows=new Map(),unmapped=[];
  for(const el of packageFields){
    const own=[...new Set(numbers(describe(el)))];if(own.length>1)return fail('A package field refers to multiple box numbers. Enter this form manually.');
    let parent=el.parentElement,rowNumber=null,root=null;
    while(parent){if(candidates.has(parent)){rowNumber=candidates.get(parent);root=parent;break;}parent=parent.parentElement;}
    if(own.length&&rowNumber!==null&&own[0]!==rowNumber)return fail('Carrier field numbers conflict with their box row. Check the form manually.');
    const number=own[0]??rowNumber;if(number===null){unmapped.push(el);continue;}
    if(!rows.has(number))rows.set(number,[]);rows.get(number).push({el,kind:kind(el),root});
  }
  if(scope==='box'&&rows.size>1)return fail('Several carrier box rows are visible. Choose All boxes together, or open a separate one-box quote form before filling or reading this box.');
  let selected=[];
  if(group&&scope==='shipment'){
    const expected=Array.from({length:count},(_,i)=>i+1);
    if(unmapped.length||rows.size!==count||expected.some(number=>!rows.has(number))||[...rows.keys()].some(number=>!expected.includes(number)))return fail('This shipment has '+count+' boxes. Add exactly '+count+' clearly numbered carrier box rows (Box 1 through Box '+count+') yourself, then Fill. The helper never adds rows or guesses a first-box price.');
    selected=expected.map(number=>({number,box:boxes[number-1],fields:rows.get(number)}));
  }else{
    if(rows.size>1)return fail('More than one carrier box row is visible. Match the shipment box count or use one separate quote form.');
    if(rows.size&&unmapped.length)return fail('Some package fields are outside the numbered box row. Check the form manually.');
    const number=scope==='box'?sequence:1;selected=[{number,box:boxes[number-1],fields:rows.size?[...rows.values()][0]:unmapped.map(el=>({el,kind:kind(el),root:null}))}];
  }
  function units(el,category,root){
    const pattern=category==='weight'?/\b(lb|lbs|pound|pounds|oz|ounce|ounces|kg|kilogram|kilograms)\b/:/\b(in|inch|inches|cm|centimeter|centimeters)\b/,own=describe(el);if(pattern.test(own))return own;
    let parent=el.parentElement;for(let i=0;parent&&i<5;i++,parent=parent.parentElement){
      const selectors=[...parent.querySelectorAll('select')].filter(select=>visible(select)&&/\b(unit|units|measure|uom)\b/.test(describe(select))),radios=[...parent.querySelectorAll('input[type="radio"]:checked')].filter(visible).map(input=>describe(input));
      const value=norm([...selectors.map(select=>select.selectedOptions[0]?.textContent||select.value),...radios].join(' '));if(pattern.test(value))return value;if(parent===root)break;
    }return '';
  }
  const tasks=[],skipped=[],checkedFields=[],coverage={packageCount:count,matchedSequenceNumbers:[]};
  for(const row of selected){
    const byKind=new Map();for(const field of row.fields){if(!byKind.has(field.kind))byKind.set(field.kind,[]);byKind.get(field.kind).push(field);}
    const separateOunces=byKind.has('weightOz'),box=row.box||{},weight=separateOunces?box.weightLb||'0':String(Math.ceil((Number(box.weightLb||0)+Number(box.weightOz||0)/16)*10000)/10000);
    const values={weightLb:weight,weightOz:box.weightOz||'0',length:box.length,width:box.width,height:box.height},required=['weightLb','length','width','height',...(separateOunces?['weightOz']:[])];let complete=true;
    for(const key of required){
      const matches=byKind.get(key)||[],label='Box '+row.number+' '+key;if(matches.length!==1){complete=false;skipped.push(label+' (one clearly labeled field required)');continue;}
      const field=matches[0],value=values[key],u=units(field.el,key.startsWith('weight')?'weight':'size',field.root);
      const compatible=key==='weightOz'?/\b(oz|ounce|ounces)\b/.test(u)&&!/\b(kg|kilogram|kilograms)\b/.test(u):key==='weightLb'?/\b(lb|lbs|pound|pounds)\b/.test(u)&&!/\b(kg|kilogram|kilograms|oz|ounce|ounces)\b/.test(u):/\b(in|inch|inches)\b/.test(u)&&!/\b(cm|centimeter|centimeters)\b/.test(u);
      if(value===undefined||value===''||!Number.isFinite(Number(value))||Number(value)<0||!key.startsWith('weight')&&Number(value)<=0||!compatible){complete=false;skipped.push(label+' (confirm '+(key.startsWith('weight')?'pounds/ounces':'inches')+')');continue;}
      tasks.push({el:field.el,value:String(value),label,numeric:true});
    }
    if(complete)coverage.matchedSequenceNumbers.push(row.number);
  }
  if(group&&coverage.matchedSequenceNumbers.length!==selected.length)return fail('Every selected box needs one visible pounds field and length, width and height fields with explicit inch units. Confirm carrier units and fields, then Fill again. Nothing was changed.');
  function area(el){let parent=el.parentElement;for(let i=0;parent&&i<4;i++,parent=parent.parentElement){const heading=parent.querySelector(':scope > legend,:scope > h2,:scope > h3,:scope > h4,:scope > [role="heading"]'),value=norm([parent.id,parent.getAttribute('data-testid'),heading?.innerText].filter(Boolean).join(' '));if(/\b(from|origin|sender|shipper|to|destination|recipient|receiver)\b/.test(value))return value;}return '';}
  const origin=shipment.originDetails||{},addressValues={originZip:shipment.origin,originStreet:origin.streetLines?.[0],originCity:origin.city,originState:origin.state,destinationZip:shipment.destination,destinationStreet:shipment.destinationStreet,destinationStreet2:shipment.destinationStreet2,destinationCity:shipment.destinationCity,destinationState:shipment.destinationState,country:shipment.country,shipDate:shipment.shipDate},used=new Set();
  for(const el of fields){
    if(kind(el))continue;const d=describe(el);if(denied(d))continue;const context=area(el),from=/\b(from|origin|sender|shipper)\b/.test(d+' '+context),to=/\b(to|destination|recipient|receiver)\b/.test(d+' '+context);if(from&&to)continue;if(returnAddressNote&&/\b(from|origin|sender|shipper|return)\b/.test(d+' '+context))continue;let key=null;
    if(/\b(ship|shipping|shipment)\s*date\b/.test(d))key='shipDate';
    else if(/\b(zip|postal|postcode)\b/.test(d)&&from)key='originZip';else if(/\b(zip|postal|postcode)\b/.test(d)&&to)key='destinationZip';
    else if(/\b(city|town)\b/.test(d)&&from)key='originCity';else if(/\b(city|town)\b/.test(d)&&to)key='destinationCity';
    else if(/\b(state|province)\b/.test(d)&&from)key='originState';else if(/\b(state|province)\b/.test(d)&&to)key='destinationState';
    else if(/\b(country)\b/.test(d)&&to)key='country';else if(/\b(address|street)\b/.test(d)&&from)key='originStreet';
    else if(/\b(address|street)\b/.test(d)&&to)key=/\b(2|second|suite|unit|apartment)\b/.test(d)?'destinationStreet2':'destinationStreet';
    if(!key||used.has(key)||addressValues[key]===undefined||addressValues[key]==='')continue;if(key==='shipDate'&&el.type!=='date'){skipped.push('ship date (enter carrier format)');continue;}
    used.add(key);tasks.push({el,value:String(addressValues[key]),label:key,numeric:false});
  }
  if(verify){
    const mismatched=[];for(const task of tasks){const actual=String(task.el.value??'').trim();if(task.numeric?actual===''||!Number.isFinite(Number(actual))||Math.abs(Number(actual)-Number(task.value))>0.0001:norm(actual)!==norm(task.value))mismatched.push(task.label);else checkedFields.push(task.label);}
    if(mismatched.length)return fail('Visible carrier details differ: '+[...new Set(mismatched)].join(', ')+'. Fill this selection again and request fresh carrier prices before reading.');
    const blocks=[];for(const el of document.querySelectorAll('[data-testid*="rate" i],[data-testid*="service" i],[class*="rate" i],[class*="service" i],[class*="quote" i],[role="row"],article,li,tr,section')){if(blocks.length>=250)break;if(!visible(el))continue;const text=(el.innerText||'').trim();if(text.length>=10&&text.length<=1600&&/\bUSD\b|US\$/.test(text)&&/\d[.,]\d{2}/.test(text))blocks.push(text);}
    return {pageUrl:location.origin+location.pathname,blocks,checkedFields,coverage,complete:coverage.matchedSequenceNumbers.length===selected.length,...(returnAddressNote?{message:returnAddressNote}:{})};
  }
  const filled=[];function set(el,value){if(el.tagName==='SELECT'){const option=[...el.options].find(item=>norm(item.value)===norm(value)||norm(item.textContent)===norm(value));if(!option)return false;el.value=option.value;}else{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set;if(!setter)return false;setter.call(el,value);}el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return true;}
  for(const task of tasks){if(set(task.el,task.value))filled.push(task.label);else skipped.push(task.label);}
  const complete=coverage.matchedSequenceNumbers.length===selected.length&&tasks.filter(task=>task.numeric).every(task=>task.el.isConnected&&visible(task.el)&&String(task.el.value).trim()!==''&&Number.isFinite(Number(task.el.value))&&Math.abs(Number(task.el.value)-Number(task.value))<=0.0001);
  if(group&&!complete)return {error:'The carrier form did not retain every selected box value. Check the form and Fill again; reading prices is blocked.',filled,skipped,coverage,complete:false};
  return {filled,skipped,coverage,complete,message:(returnAddressNote?returnAddressNote+' ':'')+(filled.length?'Filled '+(scope==='box'?'Box '+sequence+' of '+count:count>1?'all '+count+' boxes':'the package')+'. Check every field, unit, service and extra, then use the carrier’s own Get Quote button. Nothing was submitted.'+(skipped.length?' Enter/check manually: '+skipped.join(', ')+'.':''):'No supported, clearly labeled quote fields were found. Enter this form manually; nothing was submitted.')};
}
