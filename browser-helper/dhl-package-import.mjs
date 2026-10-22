/** Read only visible MyDHL package measurements. Runs self-contained in the isolated world. */
export function readDhlPackageDetails(options=null){
  if(options?.mode==='install'){
    globalThis.__shipSimpleDhlReadPackages=readDhlPackageDetails;
    return {installed:true};
  }
  if(options?.mode==='watch'){
    if(typeof options.leaseId!=='string'||typeof options.draftId!=='string'||!Number.isFinite(options.expiresAt)||options.expiresAt<=Date.now())return {error:'Start automatic filling again from the helper.'};
    if(typeof globalThis.chrome?.runtime?.connect!=='function')return {error:'Reload the helper extension before starting automatic filling.'};
    globalThis.__shipSimpleDhlBoxSync?.stop();
    const port=chrome.runtime.connect({name:'shipsimple-dhl-box-sync-v1'}),source=location.origin+location.pathname+location.hash;
    let stopped=false,sequence=0,lastSeen=null,lastSeenAt=0,lastSent=null,incomplete=false,poll,heartbeat,expiry,observer;
    const stop=()=>{if(stopped)return;stopped=true;clearInterval(poll);clearInterval(heartbeat);clearTimeout(expiry);observer?.disconnect();document.removeEventListener('input',changed,true);document.removeEventListener('change',changed,true);try{port.disconnect();}catch{}if(globalThis.__shipSimpleDhlBoxSync?.leaseId===options.leaseId)delete globalThis.__shipSimpleDhlBoxSync;};
    const send=value=>{if(stopped)return;try{port.postMessage({leaseId:options.leaseId,draftId:options.draftId,...value});}catch{stop();}};
    const pause=()=>{lastSeen=null;lastSent=null;if(!incomplete){incomplete=true;send({type:'capture',sequence:++sequence,state:'incomplete'});}};
    const sample=()=>{
      if(stopped)return;
      if(Date.now()>=options.expiresAt||location.origin+location.pathname+location.hash!==source){send({type:'stop'});stop();return;}
      const result=readDhlPackageDetails();
      if(result.error){pause();return;}
      const fingerprint=JSON.stringify(result.packages),now=Date.now();
      if(fingerprint!==lastSeen){if(lastSent!==null)pause();lastSeen=fingerprint;lastSeenAt=now;return;}
      if(now-lastSeenAt<900||fingerprint===lastSent)return;
      lastSent=fingerprint;incomplete=false;send({type:'capture',sequence:++sequence,carrier:'dhl',pageUrl:result.pageUrl,packages:result.packages});
    };
    function changed(event){if(event.target?.closest?.('[ewf-packaging-row]')&&['quantity','weight','length','width','height'].includes(event.target.name)){pause();sample();}}
    document.addEventListener('input',changed,true);document.addEventListener('change',changed,true);
    observer=new MutationObserver(records=>{if(records.some(record=>record.target?.closest?.('[ewf-packaging-row]')||[...record.addedNodes].some(node=>node.nodeType===1&&(node.matches?.('[ewf-packaging-row]')||node.querySelector?.('[ewf-packaging-row]')))))sample();});
    observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['value','hidden','aria-hidden','style','class']});
    port.onDisconnect.addListener(stop);port.onMessage.addListener(message=>{if(message?.type==='stop')stop();});
    globalThis.__shipSimpleDhlBoxSync={leaseId:options.leaseId,stop};
    poll=setInterval(sample,1000);heartbeat=setInterval(()=>send({type:'heartbeat'}),15000);expiry=setTimeout(()=>{send({type:'stop'});stop();},Math.min(options.expiresAt-Date.now(),600000));
    pause();sample();return {watching:true};
  }
  const fail=error=>({error,packages:[]});
  let pageUrl;try{const url=new URL(location.href);if(url.protocol!=='https:'||url.hostname!=='mydhl.express.dhl'||url.username||url.password||url.port&&url.port!=='443')return fail('Open the official MyDHL Express package form to copy its box details.');pageUrl=url.origin+url.pathname;if(/(?:^|[\/#?=&.-])(?:login|logon|signin|checkout|payment|billing|purchase)(?:[\/#?=&.-]|$)/i.test(url.pathname+url.hash))return fail('Open DHL’s package weight and size form. Sign-in, checkout and payment pages are not read.');}catch{return fail('Open the official MyDHL Express package form.');}
  const visible=el=>{if(!el||!el.getClientRects().length||el.closest('[hidden],[aria-hidden="true"],[inert]'))return false;for(let node=el;node;node=node.parentElement){const style=getComputedStyle(node);if(style.visibility==='hidden'||style.visibility==='collapse'||style.display==='none'||style.opacity==='0')return false;}return true;};
  if([...document.querySelectorAll('input')].filter(visible).some(el=>el.type==='password'||/^cc-/i.test(el.autocomplete)||/\b(?:card\s*number|credit|debit|cvv|cvc|security\s*code|password)\b/i.test([el.name,el.id,el.getAttribute('aria-label')].join(' '))))return fail('This is a sign-in or payment form. Open DHL’s package weight and size form instead.');
  const rows=[...document.querySelectorAll('[ewf-packaging-row]')].filter(visible);
  if(!rows.length)return fail('Open or edit the DHL package details so every box’s weight, quantity and size are visible, then copy again.');
  if(rows.length>20||rows.some(row=>rows.some(other=>other!==row&&other.contains(row))))return fail('DHL’s package rows are unclear. Copy only a form with one complete visible row for each package type.');
  const number=value=>{const text=String(value??'').trim();if(!/^\d+(?:\.\d+)?$/.test(text))return null;const result=Number(text);return Number.isFinite(result)?result:null;};
  const fieldValues=(root,name)=>[...root.querySelectorAll('input')].filter(el=>visible(el)&&el.name===name).map(el=>number(el.value));
  const unit=(root,kind)=>{
    const direct=[...root.querySelectorAll('span.select-units,[data-unit]')].filter(visible).map(el=>(el.innerText||'').trim());
    const selectors=[...root.querySelectorAll('select')].filter(visible).map(el=>el.selectedOptions?.[0]?.textContent||el.value);
    const labels=direct.length||selectors.length?[]:[...root.querySelectorAll('label')].filter(visible).map(el=>el.innerText||'');
    const text=[...direct,...selectors,...labels].join(' ').toLowerCase().replace(/\./g,' ');
    const values=[...text.matchAll(kind==='weight'?/\b(lb|lbs|pound|pounds|oz|ounce|ounces|kg|kgs|kilogram|kilograms|g|gram|grams)\b/g:/\b(in|inch|inches|cm|centimeter|centimeters|mm|millimeter|millimeters|m|meter|meters)\b/g)].map(match=>match[1]);
    if(!values.length)return 'unknown';
    const allowed=kind==='weight'?['lb','lbs','pound','pounds']:['in','inch','inches'];
    return values.every(value=>allowed.includes(value))?'us':values.every(value=>!allowed.includes(value))?'other':'mixed';
  };
  const packages=[];
  for(let index=0;index<rows.length;index++){
    const row=rows[index],label='DHL package row '+(index+1),quantities=fieldValues(row,'quantity');
    if(quantities.length!==1||!Number.isInteger(quantities[0])||quantities[0]<1||quantities[0]>20)return fail(label+' needs one whole-number quantity from 1 to 20. Nothing was copied.');
    if(packages.length+quantities[0]>20)return fail('DHL’s quantities add up to more than 20 boxes. Split the shipment before copying.');
    const weights=[...row.querySelectorAll('[ewf-packaging-row-weight]')].filter(visible),sizes=[...row.querySelectorAll('[ewf-packaging-row-edit-dimensions]')].filter(visible);
    if(weights.length!==1||sizes.length!==1)return fail(label+' needs its own visible weight and dimensions. Choose Edit package details in DHL, then copy again.');
    const weightUnit=unit(weights[0],'weight'),sizeUnit=unit(sizes[0],'size');
    if(weightUnit!=='us'||sizeUnit!=='us')return fail(label+' must show pounds (lb) and inches (in). Switch DHL to lb/in before copying; missing, mixed and metric units are not guessed.');
    const weightValues=fieldValues(weights[0],'weight');
    if(weightValues.length!==1||weightValues[0]===null||weightValues[0]<=0||weightValues[0]>10000)return fail(label+' needs one packed weight greater than zero and no more than 10,000 lb.');
    const dimensions={};
    for(const axis of ['length','width','height']){
      const values=fieldValues(sizes[0],axis);
      // Preset DHL packaging renders dimensions as visible text rather than inputs.
      for(const el of sizes[0].querySelectorAll('strong[ng-bind]'))if(visible(el)&&new RegExp('\\browModel\\.'+axis+'\\b').test(el.getAttribute('ng-bind')||''))values.push(number(el.innerText));
      if(!values.length||values.some(value=>value===null||value<=0||value>1000)||new Set(values).size!==1)return fail(label+' needs a clear '+axis+' greater than zero and no more than 1,000 inches. Check its visible dimensions before copying.');
      dimensions[axis]=values[0];
    }
    for(let count=0;count<quantities[0];count++)packages.push({weightLb:weightValues[0],weightOz:0,...dimensions});
  }
  return {carrier:'dhl',pageUrl,packages};
}
