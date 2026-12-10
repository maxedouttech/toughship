/** Paid website workflow checks are repeated in the worker; the local server owns payment. */
export function websiteWorkflowStatus(value,carrier){
  if(!value||value.carrier!==carrier||typeof value.workflowId!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(value.workflowId)||!Number.isInteger(value.revision)||value.revision<1||!['review','ready_to_buy'].includes(value.phase))throw Error('In ToughShip, confirm the customer payment and open the selected carrier’s Buy & print steps.');
  const packageCount=value.packageCount,boxes=value.shipment?.packages;
  if(!Number.isInteger(packageCount)||packageCount<1||packageCount>20||Array.isArray(boxes)&&boxes.length!==packageCount||packageCount>1&&!Array.isArray(boxes)||!value.shipment)throw Error('The paid shipment box count is unclear. Return to ShipSimple and check it.');
  if(![null,'together','separate'].includes(value.shippingMode??null))throw Error('Check whether these boxes will be purchased together or separately in ShipSimple.');
  const purchased=value.purchasedSequenceNumbers??[];
  if(!Array.isArray(purchased)||purchased.some(number=>!Number.isInteger(number)||number<1||number>packageCount)||new Set(purchased).size!==purchased.length)throw Error('The purchased box list is unclear. Check Buy & print in ShipSimple.');
  const separate=value.shippingMode==='separate'||carrier==='usps'&&packageCount>1||purchased.length>0;
  const targets=(separate?Array.from({length:packageCount},(_,index)=>({scope:'box',packageSequenceNumber:index+1})): [{scope:'shipment'},...(packageCount>1&&value.shippingMode===null?Array.from({length:packageCount},(_,index)=>({scope:'box',packageSequenceNumber:index+1})):[])]).filter(target=>target.scope==='shipment'?purchased.length===0:!purchased.includes(target.packageSequenceNumber));
  if(!targets.length)throw Error('All boxes are already recorded as purchased. Return to ShipSimple to print/check the labels; do not buy them again.');
  return {carrier,packageCount,workflowId:value.workflowId,revision:value.revision,phase:value.phase,shippingMode:value.shippingMode??null,purchasedSequenceNumbers:purchased,targets};
}

/** Runs in the carrier isolated world. It must remain self-contained. */
export function checkWebsiteFillPage(){
  const visible=el=>{if(!el.getClientRects().length||el.closest('[hidden],[aria-hidden="true"],[inert]'))return false;for(let node=el;node;node=node.parentElement){const style=getComputedStyle(node);if(style.visibility==='hidden'||style.visibility==='collapse'||style.display==='none'||style.opacity==='0')return false;}return true;};
  if(/\/(?:login|logon|signin|checkout|payment|billing|purchase)(?:[/.?#-]|$)/i.test(location.pathname))return {error:'Use the carrier’s shipment details page. Sign-in, checkout and payment pages stay manual.'};
  const payment=[...document.querySelectorAll('input')].filter(visible).some(el=>el.type==='password'||/^(?:cc-|one-time-code)/i.test(el.autocomplete)||/\b(?:card\s*(?:number|holder)|credit|debit|cvv|cvc|security\s*code|password)\b/i.test([el.name,el.id,el.getAttribute('aria-label'),...[...(el.labels||[])].map(label=>label.innerText)].join(' ')));
  return payment?{error:'This page contains sign-in or payment fields. Complete those directly on the carrier website; the helper will not fill this page.'}:{ok:true};
}

/** Only explicitly identified recipient / physical ship-from / separate return sections. */
export function fillWebsiteAddressFields(shipment){
  const visible=el=>{if(!el.getClientRects().length||el.closest('[hidden],[aria-hidden="true"],[inert]'))return false;for(let node=el;node;node=node.parentElement){const style=getComputedStyle(node);if(style.visibility==='hidden'||style.visibility==='collapse'||style.display==='none'||style.opacity==='0')return false;}return true;};
  const norm=value=>String(value??'').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const describe=el=>norm([el.id,el.name,el.getAttribute('aria-label'),el.getAttribute('placeholder'),...[...(el.labels||[])].map(label=>label.innerText)].filter(Boolean).join(' '));
  const area=el=>{let parent=el.parentElement;for(let index=0;parent&&index<6;index++,parent=parent.parentElement){const heading=parent.querySelector(':scope > legend,:scope > h2,:scope > h3,:scope > h4,:scope > h5,:scope > [role="heading"]'),text=norm([parent.getAttribute('aria-label'),heading?.innerText].filter(Boolean).join(' '));if(/\b(recipient|receiver|ship to|deliver to|destination|ship from|physical origin|return address|return sender)\b/.test(text))return text;}return '';};
  if([...document.querySelectorAll('input')].filter(visible).some(el=>el.type==='password'||/^(?:cc-|one-time-code)/i.test(el.autocomplete)||/\b(?:card\s*(?:number|holder)|credit|debit|cvv|cvc|security\s*code|password)\b/i.test(describe(el)))||/\/(?:login|logon|signin|checkout|payment|billing|purchase)(?:[/.?#-]|$)/i.test(location.pathname))return {error:'Sign-in, checkout and payment pages stay manual.',filled:[]};
  const recipient=shipment.recipientContact||{},origin=shipment.originDetails||{},sender=shipment.sender||{},senderAddress=sender.address||sender;
  const values={recipient:{name:recipient.name,company:recipient.company,phone:recipient.phone,email:recipient.email,street:shipment.destinationStreet,street2:shipment.destinationStreet2,city:shipment.destinationCity,state:shipment.destinationState,postal:shipment.destination,country:shipment.country},origin:{name:origin.contact?.name||origin.name||origin.contactName,company:origin.contact?.company||origin.company||origin.companyName,phone:origin.contact?.phone||origin.phone,street:origin.streetLines?.[0]||origin.street,street2:origin.streetLines?.[1]||origin.street2,city:origin.city,state:origin.state,postal:shipment.origin,country:origin.countryCode||origin.country||'US'},return:{name:sender.name,phone:sender.phone,street:senderAddress.streetLines?.[0]||senderAddress.street,street2:senderAddress.streetLines?.[1]||senderAddress.street2,city:senderAddress.city,state:senderAddress.state,postal:senderAddress.postalCode||senderAddress.postal||senderAddress.zip,country:senderAddress.countryCode||senderAddress.country||'US'}};
  const matches=new Map(),skipped=[];
  for(const el of [...document.querySelectorAll('input,select')].slice(0,600)){
    if(!visible(el)||el.disabled||el.readOnly||el.tagName!=='SELECT'&&!['text','search','tel','email'].includes(el.type))continue;
    const own=describe(el);if(/\b(account|card|credit|debit|billing|payment|login|password|tracking|reference|tax|insurance|declared|value)\b/.test(own))continue;
    const context=area(el),text=own+' '+context;
    const roles=[/\b(recipient|receiver|ship to|deliver to|destination)\b/.test(text)?'recipient':null,/\b(ship from|physical origin)\b/.test(text)?'origin':null,/\b(return address|return sender)\b/.test(text)?'return':null].filter(Boolean);
    if(roles.length!==1)continue;const role=roles[0];
    // Bare sender / shipper / origin labels are intentionally not enough to choose a role.
    let key=null;
    if(/\b(company|business|organization)\b/.test(own))key='company';
    else if(/\b(phone|telephone|mobile)\b/.test(own))key='phone';
    else if(/\b(email|e mail)\b/.test(own))key='email';
    else if(/\b(zip|postal|postcode)\b/.test(own))key='postal';
    else if(/\b(city|town)\b/.test(own))key='city';
    else if(/\b(state|province|region)\b/.test(own))key='state';
    else if(/\b(country)\b/.test(own))key='country';
    else if(/\b(address|street)\b/.test(own))key=/\b(2|second|suite|unit|apartment)\b/.test(own)?'street2':'street';
    else if(/\b(name|contact)\b/.test(own)&&!/\b(first|last|middle|title)\b/.test(own))key='name';
    if(!key)continue;
    // A previous carrier shipment's apartment must not survive a complete new address.
    const clearUnit=key==='street2'&&!!values[role].street;
    if(!clearUnit&&(values[role][key]===undefined||values[role][key]===''))continue;
    const id=role+':'+key;if(!matches.has(id))matches.set(id,[]);matches.get(id).push({el,value:String(values[role][key]??'').slice(0,180)});
  }
  const filled=[];
  for(const[id,items]of matches){
    if(items.length!==1){skipped.push(id+' (more than one field)');continue;}
    const {el,value}=items[0];
    if(el.tagName==='SELECT'){const options=[...el.options].filter(option=>norm(option.value)===norm(value)||norm(option.textContent)===norm(value));if(options.length!==1){skipped.push(id);continue;}el.value=options[0].value;}
    else{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set;if(!setter)continue;setter.call(el,value);}
    el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));filled.push(id);
  }
  return {filled,skipped,message:'Check recipient, physical ship-from store, and any customer return address separately on the carrier page. Ambiguous sender fields stay manual. Nothing was submitted.'};
}

/** Visible confirmation candidates only. No full page text, addresses or card details leave this function. */
export function readPurchasedConfirmation(context,fixture=null){
  const fail=error=>({error,trackingNumbers:[]});
  const {carrier,packageCount,target={scope:'shipment'}}=context||{};
  const hosts={dhl:['mydhl.express.dhl'],fedex:['www.fedex.com'],ups:['www.ups.com','wwwapps.ups.com'],usps:['cns.usps.com','cnsb.usps.com']};
  if(!hosts[carrier]||!Number.isInteger(packageCount)||packageCount<1||packageCount>20||!['shipment','box'].includes(target.scope)||target.scope==='box'&&(!Number.isInteger(target.packageSequenceNumber)||target.packageSequenceNumber<1||target.packageSequenceNumber>packageCount))return fail('Choose the exact paid shipment and box in ShipSimple first.');
  let pageUrl;try{const url=new URL(fixture?.pageUrl||location.href);if(url.protocol!=='https:'||url.username||url.password||url.port&&url.port!=='443'||!hosts[carrier].includes(url.hostname))return fail('Use the selected carrier’s official confirmation page.');pageUrl=url.origin+url.pathname;}catch{return fail('Use the selected carrier’s official confirmation page.');}
  let blocks=[];
  if(fixture)blocks=Array.isArray(fixture.blocks)?fixture.blocks:[];
  else{
    const visible=el=>{if(!el.getClientRects().length||el.closest('[hidden],[aria-hidden="true"],[inert]'))return false;for(let node=el;node;node=node.parentElement){const style=getComputedStyle(node);if(style.visibility==='hidden'||style.visibility==='collapse'||style.display==='none'||style.opacity==='0')return false;}return true;};
    if([...document.querySelectorAll('input[type="password"]')].some(visible))return fail('Sign in directly on the carrier website.');
    for(const el of document.querySelectorAll('h1,h2,h3,[role="heading"],p,dl,li,tr,section,article,fieldset,[data-testid*="confirmation" i],[data-testid*="tracking" i],[class*="confirmation" i],[class*="tracking" i]')){if(blocks.length>=250)break;if(!visible(el))continue;const text=(el.innerText||'').trim();if(text&&text.length<=1200)blocks.push(text);}
  }
  blocks=[...new Set(blocks.slice(0,250).filter(text=>typeof text==='string'&&text.length<=1200).map(text=>text.replace(/[®™]/g,'').trim()))];
  if(blocks.some(text=>/\b(?:shipment|labels?|purchase)\s+(?:is\s+|was\s+|has been\s+)?(?:voided|cancelled|canceled|refunded)\b/i.test(text)))return fail('This page shows a void, cancellation or refund. Check the shipment in ShipSimple before continuing.');
  if(!blocks.some(text=>/\b(?:shipment\s+(?:created|confirmed|confirmation)|labels?\s+(?:purchased|ready|created)|purchase\s+(?:complete|confirmed|confirmation)|payment\s+(?:successful|complete)|thank you for (?:your )?(?:purchase|shipment))\b/i.test(text)))return fail('No clear completed-purchase confirmation is visible. Use the carrier’s confirmation page, or enter tracking in ShipSimple yourself.');
  const valid=value=>carrier==='ups'?/^1Z[A-Z0-9]{16}$/.test(value):carrier==='dhl'?/^\d{10}$/.test(value):carrier==='fedex'?/^(?:\d{12}|\d{15}|\d{20}|\d{22})$/.test(value):/^(?:\d{20,22}|\d{26}|[A-Z]{2}\d{9}[A-Z]{2})$/.test(value);
  const records=[],totals=new Set();
  for(const text of blocks){
    const compact=text.replace(/\s+/g,' ').trim();
    for(const match of compact.matchAll(/\b(?:tracking\s*(?:number|no\.?|#)|air\s*waybill\s*(?:number|no\.?|#)?|awb\s*(?:number|no\.?|#)?)\s*[:#-]?\s*((?:1Z[A-Z0-9]{16}|[A-Z]{2}\d{9}[A-Z]{2})(?![A-Z0-9])|\d(?:[ \t-]?\d){9,33})(?!\d)/gi)){
      const value=match[1].replace(/[ \t-]/g,'').toUpperCase();if(!valid(value))continue;
      const numbers=[...compact.matchAll(/\b(?:box|package|piece)\s*#?\s*(\d{1,2})\b/gi)].map(item=>Number(item[1]));
      const unique=[...new Set(numbers)];records.push({value,sequence:unique.length===1?unique[0]:null});
    }
    if(/\b(?:CAD|AUD|NZD|HKD|SGD|MXN|EUR|GBP|JPY|CHF)\b|[€£¥]|[+−-]\s*(?:USD|US\$)|(?:USD|US\$)\s*[$+−-]*[−-]/i.test(compact))continue;
    for(const match of compact.matchAll(/\b(?:shipment\s+total|shipping\s+total|grand\s+total|amount\s+paid|postage\s+paid|total\s+(?:charged|paid))\s*[:=-]?\s*(?:USD\s*\$?\s*|US\$\s*)(\d{1,6}(?:,\d{3})*\.\d{2})(?!\d)/gi)){
      const amount=match[1].replaceAll(',','');if(Number(amount)>0&&Number(amount)<=1000000)totals.add(amount);
    }
  }
  const unique=new Map();for(const record of records){const old=unique.get(record.value);if(!old||old.sequence===null&&record.sequence!==null)unique.set(record.value,record);else if(old.sequence!==null&&record.sequence!==null&&old.sequence!==record.sequence)return fail('A tracking number appears under different box numbers. Enter it manually in ShipSimple.');}
  const found=[...unique.values()];
  if(target.scope==='box'){
    if(found.length!==1)return fail('A separate-box purchase needs exactly one clearly labeled tracking number. Enter it manually in ShipSimple.');
    if(found[0].sequence!==null&&found[0].sequence!==target.packageSequenceNumber&&!(found[0].sequence===1&&packageCount>1))return fail('The visible box number differs from the selected box. Check it in ShipSimple.');
  }else if(packageCount>1){
    if(found.length!==packageCount||found.some(record=>record.sequence===null)||new Set(found.map(record=>record.sequence)).size!==packageCount||found.some(record=>record.sequence<1||record.sequence>packageCount))return fail('Every box needs its own clearly numbered tracking entry. Enter or map the tracking numbers in ShipSimple yourself.');
    found.sort((left,right)=>left.sequence-right.sequence);
  }else if(found.length!==1)return fail('Exactly one clearly labeled tracking number is required. Enter it manually in ShipSimple.');
  return {pageUrl,trackingNumbers:found.map(record=>record.value),...(totals.size===1?{totalUSD:[...totals][0]}:{}),evidenceText:'Visible carrier purchase confirmation; '+found.length+' clearly labeled tracking number(s).'+(totals.size===1?' One explicitly labeled USD total.':' Final USD cost needs manual review.'),message:'Candidates sent for review. In ShipSimple, match each tracking number to its box and confirm the actual cost. This does not mark labels purchased or printed.'};
}
