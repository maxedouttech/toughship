/**
 * MyDHL QuickQuote only. Self-contained for chrome.scripting's isolated world.
 * Reads and operates visible controls; it never accesses carrier models or
 * performs a shipment purchase. Each mutation rechecks the current local plan.
 */
export async function advanceDhlQuickQuote(shipment, options={}){
  const phase=options?.phase??'fill',boxes=Array.isArray(shipment?.packages)?shipment.packages:[shipment],coverage={packageCount:boxes.length,matchedSequenceNumbers:[]};
  const result=(state,message,extra={})=>({state,message,coverage,complete:false,stage:locationStage(),...extra});
  const attention=message=>result('needs_attention',message);
  function locationStage(){try{return String(location.hash||'').match(/^#\/rate-and-quote#(address-details|shipment-type|delivery-options)$/)?.[1]||'unsupported';}catch{return 'unsupported';}}
  const norm=value=>String(value??'').normalize('NFKC').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const number=(value,min,max)=>{if(!/^\d+(?:\.\d+)?$/.test(String(value??'')))return null;const parsed=Number(value);return Number.isFinite(parsed)&&parsed>=min&&parsed<=max?parsed:null;};
  const origin=shipment?.originDetails||{},expectedDate=String(shipment?.shipDate||''),date=new Date(expectedDate+'T00:00:00Z');
  const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
  if(!shipment||!uuid.test(options.runId||'')||!['fill','submit','finalize'].includes(phase)||options.scope&&options.scope!=='shipment'||boxes.length<1||boxes.length>20)return attention('Start the current DHL shipment again from ShipSimple.');
  if(!origin.city||!shipment.origin||!shipment.destinationCity||!shipment.destination||!shipment.country||!/^\d{4}-\d{2}-\d{2}$/.test(expectedDate)||!Number.isFinite(+date)||date.toISOString().slice(0,10)!==expectedDate||date.getUTCFullYear()<2000||date.getUTCFullYear()>2100)return attention('Complete the store origin, destination and shipping date in ShipSimple first.');
  if(!['commercial','residential'].includes(shipment.addressType)||shipment.packaging!=='own'||shipment.signature&&shipment.signature!=='none'||shipment.shipmentProtection===true||shipment.contentsKind==='documents')return attention('Automatic DHL quotes support your own boxes with no added signature or shipment protection. Check other choices directly on DHL.');
  for(const box of boxes){const pounds=number(box?.weightLb??0,0,10000),ounces=number(box?.weightOz??0,0,15.9999);if(pounds===null||ounces===null||pounds+ounces/16<=0||pounds+ounces/16>10000||['length','width','height'].some(axis=>number(box?.[axis],0.001,1000)===null))return attention('Complete the packed weight and inch dimensions of every box in ShipSimple.');}
  const money=value=>{if(value===''||value===undefined)return 0;if(!/^\d{1,5}(?:\.\d{1,2})?$/.test(String(value)))return null;const cents=Math.round(Number(value)*100);return Number.isSafeInteger(cents)&&cents<=9999900?cents:null;};
  const values=boxes.map(box=>money(box.declaredValue));
  if(values.some(value=>value===null))return attention('Check every box’s declared value in ShipSimple. Use a USD amount with no more than two decimal places.');
  // The legacy outer declaredValue mirrors Box 1. Whole-shipment quotes must
  // instead sum every box, or use the separately confirmed customs value.
  const goodsCents=shipment.country!=='US'&&shipment.customsValue?money(shipment.customsValue):values.reduce((sum,value)=>sum+value,0),goods=goodsCents===null?null:goodsCents/100;
  if(goods===null||goods<=0||goods>99999)return attention('DHL QuickQuote requires a goods value greater than zero and no more than 99,999 USD. Enter the actual declared or customs value in ShipSimple.');
  let url;try{url=new URL(location.href);}catch{return attention('Open the official MyDHL QuickQuote page.');}
  if(url.protocol!=='https:'||url.hostname!=='mydhl.express.dhl'||url.username||url.password||url.port&&url.port!=='443'||!/^\/[a-z]{2}\/[a-z]{2}\/shipment\.html$/i.test(url.pathname)||locationStage()==='unsupported')return attention('Open MyDHL QuickQuote before starting automatic DHL quotes.');
  const visible=el=>{if(!el||!el.getClientRects().length||el.closest('[hidden],[aria-hidden="true"],[inert]'))return false;for(let node=el;node;node=node.parentElement){const style=getComputedStyle(node);if(style.display==='none'||style.visibility==='hidden'||style.visibility==='collapse'||style.opacity==='0')return false;}return true;};
  const all=(selector,root=document)=>[...root.querySelectorAll(selector)].filter(visible),one=(selector,root=document)=>{const found=all(selector,root);return found.length===1?found[0]:null;},text=el=>(el?.innerText||'').replace(/\s+/g,' ').trim();
  const describe=el=>norm([el?.name,el?.id,el?.getAttribute?.('aria-label'),...[...(el?.labels||[])].map(text)].join(' '));
  const safety=()=>{if(!/^#\/rate-and-quote#(?:address-details|shipment-type|delivery-options)$/.test(location.hash)||all('input').some(el=>el.type==='password'||/^(?:cc-|one-time-code)/i.test(el.autocomplete)||/\b(?:password|card number|credit|debit|cvv|cvc|security code|captcha|verification code)\b/.test(describe(el)))||all('iframe[title*="captcha" i],iframe[src*="recaptcha" i],[data-sitekey],[id*="captcha" i]').length)return attention('Complete sign-in or security checks directly on DHL. Quote entry stops before purchasing or printing.');if(all('[aria-busy="true"],[role="progressbar"],.loading-spinner,.spinner').length)return result('waiting','Wait for DHL QuickQuote to finish loading.');return null;};
  const guard=async()=>{const blocked=safety();if(blocked)return blocked;let timer;try{const reply=await Promise.race([chrome.runtime.sendMessage({action:'quote-runner-check',runId:options.runId,carrier:'dhl'}),new Promise(resolve=>{timer=setTimeout(()=>resolve({ok:false}),5000);})]);if(reply?.ok!==true)return attention('The shipment changed or quote entry stopped. Start again in ShipSimple.');return safety();}catch{return attention('The helper stopped. Return to ShipSimple and start DHL quotes again.');}finally{clearTimeout(timer);}};
  const fail=message=>{const error=Error(message);error.safeMessage=true;throw error;};
  const unchanged=el=>el?.isConnected&&visible(el)&&!el.disabled&&!el.readOnly;
  const click=async(el,check)=>{const blocked=await guard();if(blocked)return blocked;if(!unchanged(el)||!check())return attention('DHL changed its quote controls. Check this page before trying again.');el.click();return null;};
  const set=async(el,value,{numeric=false,check=false}={})=>{if(!el||!el.isConnected)return attention('A required DHL quote field is missing or unclear. Open its complete details.');const same=()=>check?el.checked===Boolean(value):numeric?String(el.value).trim()!==''&&Math.abs(Number(el.value)-Number(value))<0.000001:norm(el.value)===norm(value);if(same())return null;if(el.disabled||el.readOnly)return attention('A locked DHL quote field differs from ShipSimple. Correct it on DHL before trying again.');const identity=describe(el),blocked=await guard();if(blocked)return blocked;if(!el.isConnected||el.disabled||el.readOnly||describe(el)!==identity||(!check&&!visible(el)))return attention('A DHL quote field changed. Check the page before trying again.');const property=check?'checked':'value',prototype=el.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype,setter=Object.getOwnPropertyDescriptor(prototype,property)?.set;if(!setter)return attention('This DHL quote control needs a manual check.');setter.call(el,check?Boolean(value):String(value));el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(resolve=>setTimeout(resolve,40));if(!el.isConnected||!same())return attention('DHL did not keep a filled value. Check its address suggestions and package details.');return null;};
  const field=(root,aqa)=>{const host=one('[aqa-id="'+aqa+'"]',root);return host?(host.matches('input,select')?host:one('input,select',host)):null;};
  const countryAliases=code=>{const known={US:['United States of America','United States','US','USA'],CA:['Canada','CA'],MX:['Mexico','MX'],GB:['United Kingdom','GB'],AU:['Australia','AU'],DE:['Germany','DE'],FR:['France','FR'],JP:['Japan','JP'],CN:['China','CN'],IN:['India','IN']};return (known[code]||[code]).map(norm);};
  const states={AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',DC:'District of Columbia',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming'};
  const routeProof=()=>{for(const[kind,expected]of [['from',{country:origin.countryCode||'US',zip:shipment.origin,city:origin.city}],['to',{country:shipment.country,zip:shipment.destination,city:shipment.destinationCity}]]){const base='rnqAddressSynopsisCtrl.model.'+kind+'Contact.addressDetails.',values={country:one('[ng-bind="'+base+'countryCode | countryName"]'),zip:one('[ng-bind="'+base+'zipOrPostCode"]'),city:one('[ng-bind="'+base+'city"]')};if(!values.country||!countryAliases(expected.country).includes(norm(text(values.country)))||!values.zip||norm(text(values.zip))!==norm(expected.zip)||!values.city||norm(text(values.city))!==norm(expected.city))fail('DHL’s visible route must match the store origin and destination in ShipSimple. Open its route details to correct them.');}};
  const nextButton=()=>{const button=one('#nextButton'),stage=locationStage(),container=button?.closest('div[ewf-step]');if(!button||! /^(?:Update|Next)$/i.test(text(button))||!['BUTTON','A','INPUT'].includes(button.tagName)||!container||container.getAttribute('ewf-step')!==stage||stage==='shipment-type'&&(container.getAttribute('aqa-id')!=='rateAndQuoteShipmentTypeStep'||container.getAttribute('ewf-step-next-button-text')!=='Messages.RATE_AND_QUOTE.BUTTON_GET_QUOTE')||/\b(?:buy|pay|print|purchase|ship now|label|checkout)\b/i.test([button.getAttribute('aria-label'),button.getAttribute('title'),button.getAttribute('formaction')].join(' ')))fail('Show the supported MyDHL QuickQuote Update or Next button. Buying and printing remain separate.');return button;};
  const styledCheckbox=(root,name)=>{const inputs=[...root.querySelectorAll('input[type="checkbox"][name="'+name+'"]')].filter(el=>el.isConnected&&!el.disabled&&el.getClientRects().length&&!el.closest('[hidden],[aria-hidden="true"],[inert]'));if(inputs.length!==1)return null;const el=inputs[0];for(let node=el.parentElement;node;node=node.parentElement){const style=getComputedStyle(node);if(style.display==='none'||style.visibility==='hidden'||style.opacity==='0')return null;}return [...(el.labels||[])].some(visible)?el:null;};
  const wait=()=>new Promise(resolve=>setTimeout(resolve,120));
  const marker=()=>globalThis.__shipSimpleDhlQuoteEntry?.runId===options.runId&&globalThis.__shipSimpleDhlQuoteEntry.routeFilled===true;
  function routeEdit(){return all('div[ewf-step="address-details"] > section[ewf-step-synopsis] > a.synopsis__edit[ng-click="stepCtrl.onEditClick()"]',document).filter(el=>text(el)==='Edit');}
  async function citySuggestion(el,expected){
    const owned=el.getAttribute('aria-owns');if(!owned)return null;
    if(!/^[a-zA-Z0-9_-]{1,160}$/.test(owned))return attention('DHL’s address suggestion control is unclear. Check its city and postal code directly.');
    // Only the listbox explicitly owned by this city input may be selected.
    // Visible city AND postal text distinguish identically named cities.
    await new Promise(resolve=>setTimeout(resolve,250));
    const menu=one('ul.dropdown-menu[role="listbox"][id="'+owned+'"]');if(!menu)return null;
    const matches=option=>{const city=one('span[ng-bind-html="(match.label || match.model.fullAddress) | typeaheadHighlight:query"]',option),zip=one('span[ng-bind="match.model.postalCode"]',option);return city&&zip&&norm(text(city))===norm(expected.city)&&norm(text(zip))===norm(expected.zip);};
    const candidates=all('li[role="option"][ng-click="selectMatch($index)"]',menu).filter(matches);
    if(candidates.length!==1)return attention('DHL’s city suggestions do not contain one exact city and postal-code match. Choose the correct suggestion directly.');
    const chosen=candidates[0],denied=await click(chosen,()=>locationStage()==='address-details'&&el.isConnected&&el.getAttribute('aria-owns')===owned&&menu.isConnected&&visible(menu)&&all('li[role="option"][ng-click="selectMatch($index)"]',menu).filter(matches).length===1&&matches(chosen)&&chosen.parentElement===menu);if(denied)return denied;
    await wait();if(norm(el.value)!==norm(expected.city))return attention('DHL did not keep the selected city. Check its destination suggestion.');return null;
  }
  try{
    const blocked=safety();if(blocked)return blocked;
    if(phase==='finalize'){
      if(locationStage()!=='delivery-options')return result('waiting','Waiting for DHL’s delivery options and prices.');
      if(!marker())return attention('DHL’s route has not been filled for this shipment. Start its quote again from ShipSimple.');
      routeProof();
      const estimate=one('[aqa-id="rateEstimate"]'),stamp=text(estimate).match(/^DHL rate estimate as of ([A-Za-z]+) (\d{1,2}), (\d{4}),/),months=['january','february','march','april','may','june','july','august','september','october','november','december'];
      if(!stamp)return result('waiting','Waiting for DHL to show its shipping dates.');
      const year=Number(stamp[3]),dateSelector='.delivery-tabs__item[ng-repeat="date in deliveryDateTabsCtrl.getShipmentDates() track by date.toString()"]',tabs=all(dateSelector);
      if(tabs.length>62||year<2000||year>2100)return attention('DHL’s shipping dates are unclear. Choose and check the requested date on DHL.');
      if(!tabs.length)return result('waiting','Waiting for DHL to show its shipping dates.');
      // Angular creates the visible date rows before their bo-bind labels have
      // rendered. An empty or partial row is loading, not an unavailable day.
      // The separate More control is outside this observed date-row template.
      const rendered=tab=>{const month=norm(text(one('.delivery-date__month',tab))),dayText=text(one('.delivery-date__date',tab));return months.includes(month)&&/^\d{1,2}$/.test(dayText)&&Number(dayText)>=1&&Number(dayText)<=31;};
      if(tabs.some(tab=>!rendered(tab)))return result('waiting','Waiting for DHL to finish showing its shipping dates.');
      const matchesDate=tab=>norm(text(one('.delivery-date__month',tab)))===months[date.getUTCMonth()]&&Number(text(one('.delivery-date__date',tab)))===date.getUTCDate()&&year===date.getUTCFullYear();const matching=tabs.filter(matchesDate);
      if(matching.length!==1)return attention('The requested ShipSimple shipping date is not offered clearly by DHL. Choose the same available date in ShipSimple and DHL.');
      const tab=matching[0],active=all('.delivery-tabs__item.is-active');
      if(active.length===1&&active[0]===tab){coverage.matchedSequenceNumbers=boxes.map((_,index)=>index+1);return result('filled','DHL shows the requested ship date. Checking the complete quote next.',{complete:true});}
      const control=one('.delivery-tabs__item-content',tab);if(!control)return attention('DHL’s shipping date control is unclear. Choose the requested date directly.');
      const denied=await click(control,()=>locationStage()==='delivery-options'&&tabs.includes(tab)&&all(dateSelector).every(rendered)&&all(dateSelector).filter(matchesDate).length===1&&matchesDate(tab)&&all(dateSelector).includes(tab));if(denied)return denied;await wait();return result('progress','DHL is refreshing prices for the requested shipping date.');
    }
    if(locationStage()==='address-details'){
      if(phase!=='fill')return attention('Finish filling DHL’s route before requesting its quote.');
      const from=one('[aqa-id="addressDetailsFromContactForm"]'),to=one('[aqa-id="addressDetailsToContactForm"]');if(!from||!to||from.contains(to)||to.contains(from))return attention('Open one complete MyDHL QuickQuote origin and destination form.');
      const plans=[];
      for(const[root,expected]of [[from,{country:origin.countryCode||'US',zip:shipment.origin,city:origin.city,state:origin.state,street:origin.streetLines?.filter(Boolean).join(', ')||''}],[to,{country:shipment.country,zip:shipment.destination,city:shipment.destinationCity,state:shipment.destinationState,street:[shipment.destinationStreet,shipment.destinationStreet2].filter(Boolean).join(', ')}]]){
        const controls={country:field(root,'country'),zip:field(root,'zip'),city:field(root,'city'),state:field(root,'state'),street:field(root,'address')};if(!controls.country||!controls.zip||!controls.city)return attention('DHL’s country, postal code and city fields must be visible and unambiguous.');
        if(!countryAliases(expected.country).includes(norm(controls.country.value)))return attention('Choose the matching country on DHL first. Its country suggestion needs a direct selection.');
        if(expected.country==='US'&&(!expected.state||!controls.state))return attention('Complete the matching US state in ShipSimple and DHL.');
        for(const key of ['zip','city','state','street'])if(controls[key])plans.push({el:controls[key],value:key==='state'?states[expected.state]||expected.state||'':expected[key]||'',key,expected});
      }
      const residential=styledCheckbox(to,'residentialAddress');if(!residential)return attention('Show DHL’s home or business address checkbox before filling the route.');
      const button=nextButton();
      for(const task of plans){const denied=await set(task.el,task.value);if(denied)return denied;if(task.key==='city'){const suggestion=await citySuggestion(task.el,task.expected);if(suggestion)return suggestion;}}
      const denied=await set(residential,shipment.addressType==='residential',{check:true});if(denied)return denied;
      if(plans.some(task=>!task.el.isConnected||norm(task.el.value)!==norm(task.value)))return attention('DHL changed an address after filling it. Check its route suggestions.');
      for(let attempt=0;attempt<8&&button.disabled;attempt++)await wait();if(button.disabled)return attention('DHL needs a valid address suggestion before continuing. Check the visible city, postal code and state.');
      const moved=await click(button,()=>locationStage()==='address-details'&&nextButton()===button&&plans.every(task=>task.el.isConnected&&norm(task.el.value)===norm(task.value))&&residential.checked===(shipment.addressType==='residential'));if(moved)return moved;globalThis.__shipSimpleDhlQuoteEntry={runId:options.runId,routeFilled:true};await wait();return result('progress','Route filled. Moving to DHL’s package details.');
    }
    if(phase==='fill'&&!marker()){
      const edits=routeEdit();if(edits.length!==1)return attention('Open Edit beside DHL’s route, then start its automatic quote again.');
      const denied=await click(edits[0],()=>['shipment-type','delivery-options'].includes(locationStage())&&routeEdit().length===1&&routeEdit()[0]===edits[0]);if(denied)return denied;await wait();return result('progress','Opening DHL’s route details to fill this shipment.');
    }
    if(locationStage()==='delivery-options')return attention('Open Edit beside DHL’s package details, then start its automatic quote again.');
    if(!marker())return attention('Fill DHL’s route for this shipment before requesting rates.');
    routeProof();
    const packageStep=one('div[ewf-step="shipment-type"][aqa-id="rateAndQuoteShipmentTypeStep"][ewf-step-next-button-text="Messages.RATE_AND_QUOTE.BUTTON_GET_QUOTE"]');if(!packageStep)return attention('Open the supported MyDHL QuickQuote package details.');
    const styledRadio=selector=>{const found=[...packageStep.querySelectorAll(selector)].filter(el=>el.isConnected&&el.getClientRects().length&&!el.disabled&&!el.closest('[hidden],[aria-hidden="true"],[inert]')&&[...(el.labels||[])].filter(visible).length===1);return found.length===1?found[0]:null;};
    const packageRadio=styledRadio('input[type="radio"][value="PACKAGE"][aqa-id="switcherShipmentTypePackage"][ng-model="shipmentTypeSelectorCtrl.shipmentType"]'),documentRadio=styledRadio('input[type="radio"][value="DOCUMENT"][aqa-id="switcherShipmentTypeDocument"]');
    if(!packageRadio||!documentRadio)return attention('Show DHL’s Packages and Documents choice before automatic quote entry.');
    if(!packageRadio.checked||documentRadio.checked){if(phase!=='fill')return attention('DHL’s shipment type changed. Fill the package quote again.');const labels=[...(packageRadio.labels||[])].filter(visible),denied=await click(labels[0],()=>locationStage()==='shipment-type'&&packageStep.isConnected&&packageRadio.isConnected&&documentRadio.isConnected);if(denied)return denied;await wait();return result('progress','Choosing Packages in DHL QuickQuote.');}
    const declared=one('input[name="declaredValue"]'),currency=one('select[name="declaredValueCurrency"]'),protection=styledCheckbox(document,'insureShipment'),accountRates=styledCheckbox(document,'accountRates'),button=nextButton();
    if(!declared||!currency||!protection)return attention('Show DHL’s goods value in USD and shipment protection choice.');
    const usd=[...currency.options].filter(option=>!option.disabled&&(option.value==='USD'||norm(option.textContent)==='usd'));if(usd.length!==1)return attention('DHL’s goods currency must offer one clear USD choice.');
    // Preserve the employee's visible account-rate choice. Signing in and
    // selecting an account are manual; quote entry never changes this option.
    const accountRateChoice=accountRates?.checked;
    let rows=all('[ewf-packaging-row]');if(!rows.length||rows.length>boxes.length||rows.some(row=>rows.some(other=>other!==row&&other.contains(row))))return attention('DHL needs one editable row per box. Extra rows must be removed directly on DHL.');
    const ownPackage=async row=>{
      const own=one('input[name="packagingName"]',row);if(!own)return attention('Show DHL’s packaging choice for every box.');
      if(norm(own.value)==='my own package')return null;
      const blocked=await guard();if(blocked)return blocked;if(!unchanged(own)||!row.isConnected||!visible(row)||locationStage()!=='shipment-type')return attention('DHL’s packaging row changed. Check its boxes before continuing.');own.focus();
      const opened=await click(own,()=>locationStage()==='shipment-type'&&row.isConnected&&row.contains(own)&&one('input[name="packagingName"]',row)===own);if(opened)return opened;await wait();
      const choices=all('li.package-type.package-type_own-package[ng-mousedown="packageSelectorCtrl.pickPackage(package)"]',row).filter(option=>text(one('strong.package-type__name[ng-bind="packageSelectorCtrl.getPackageTypeDescriptionTranslation(package)"]',option))==='My Own Package'&&text(one('em.package-type__dimensions',option))==='Custom Dimensions');
      if(choices.length!==1)return attention('DHL’s My Own Package choice is missing or unclear. Select it directly for this box.');
      const chosen=choices[0],denied=await guard();if(denied)return denied;if(!chosen.isConnected||!visible(chosen)||!row.contains(chosen)||locationStage()!=='shipment-type'||one('input[name="packagingName"]',row)!==own)return attention('DHL’s packaging choices changed. Check this box directly.');
      chosen.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true,view:window}));await wait();if(norm(own.value)!=='my own package')return attention('DHL did not keep My Own Package. Check this box’s packaging choice.');return null;
    };
    const rowPlan=row=>{const own=one('input[name="packagingName"]',row),quantity=one('input[name="quantity"]',row),weightHost=one('[ewf-packaging-row-weight]',row),sizeHost=one('[ewf-packaging-row-edit-dimensions]',row),weight=weightHost?one('input[name="weight"]',weightHost):null,dims=Object.fromEntries(['length','width','height'].map(axis=>[axis,sizeHost?one('input[name="'+axis+'"]',sizeHost):null]));
      if(!own||!['my own package','my own packaging','your own package','your packaging'].includes(norm(own.value))||!quantity||!weight||Object.values(dims).some(el=>!el))fail('Choose My Own Package and open editable weight and dimensions for every DHL box.');
      const weightUnits=all('.select-units,[data-unit],select',weightHost).map(el=>el.tagName==='SELECT'?el.selectedOptions[0]?.textContent:text(el)).join(' '),sizeUnits=all('.select-units,[data-unit],select',sizeHost).map(el=>el.tagName==='SELECT'?el.selectedOptions[0]?.textContent:text(el)).join(' ');
      if(!/\b(?:lb|lbs|pound|pounds)\b/.test(norm(weightUnits))||/\b(?:kg|oz|g|kilogram|ounce)\b/.test(norm(weightUnits))||! /\b(?:in|inch|inches)\b/.test(norm(sizeUnits))||/\b(?:cm|mm|meter|centimeter)\b/.test(norm(sizeUnits)))fail('Switch every DHL box to packed pounds and inches before automatic quote entry.');
      return {row,own,quantity,weight,dims};};
    if(phase==='fill')for(const row of rows){const denied=await ownPackage(row);if(denied)return denied;}
    rows.forEach(rowPlan);
    if(rows.length<boxes.length){if(phase!=='fill')return attention('Fill every DHL box before requesting rates.');for(let index=rows.length;index<boxes.length;index++){const buttons=all('button,input[type="button"]').filter(el=>!el.disabled&&/^Add Another Package$/i.test(el.tagName==='INPUT'?el.value:text(el)));if(buttons.length!==1)return attention('Show DHL’s Add Another Package button to include every box.');const denied=await click(buttons[0],()=>locationStage()==='shipment-type'&&all('[ewf-packaging-row]').length===rows.length);if(denied)return denied;await wait();const added=all('[ewf-packaging-row]');if(added.length!==rows.length+1)return attention('DHL did not add exactly one box. Check its package rows.');rows=added;const selection=await ownPackage(rows.at(-1));if(selection)return selection;rowPlan(rows.at(-1));}}
    const plans=rows.map(rowPlan).map((fields,index)=>({fields,box:boxes[index]}));
    const match=()=>{
      if(!marker()||!packageRadio.isConnected||!documentRadio.isConnected||styledRadio('input[type="radio"][value="PACKAGE"][aqa-id="switcherShipmentTypePackage"][ng-model="shipmentTypeSelectorCtrl.shipmentType"]')!==packageRadio||styledRadio('input[type="radio"][value="DOCUMENT"][aqa-id="switcherShipmentTypeDocument"]')!==documentRadio||!packageRadio.checked||documentRadio.checked||!unchanged(declared)||!unchanged(currency)||Number(declared.value)!==goods||currency.value!==usd[0].value||styledCheckbox(document,'insureShipment')!==protection||protection.checked||accountRates!==styledCheckbox(document,'accountRates')||accountRates&&accountRates.checked!==accountRateChoice)return false;
      const currentRows=all('[ewf-packaging-row]');if(currentRows.length!==plans.length)return false;
      return plans.every(({fields,box},index)=>{
        if(currentRows[index]!==fields.row)return false;
        let current;try{current=rowPlan(fields.row);}catch{return false;}
        // Re-prove own packaging, units and the exact live controls after the
        // asynchronous private guard, immediately before the quote click.
        return current.own===fields.own&&current.quantity===fields.quantity&&current.weight===fields.weight&&[fields.quantity,fields.weight,...Object.values(fields.dims)].every(unchanged)&&Number(fields.quantity.value)===1&&Math.abs(Number(fields.weight.value)-(Number(box.weightLb||0)+Number(box.weightOz||0)/16))<0.000001&&['length','width','height'].every(axis=>current.dims[axis]===fields.dims[axis]&&Number(fields.dims[axis].value)===Number(box[axis]));
      });
    };
    if(phase==='fill'){
      for(const[el,value,configuration]of [[declared,goods.toFixed(2),{numeric:true}],[currency,usd[0].value,{}],[protection,false,{check:true}]]){const denied=await set(el,value,configuration);if(denied)return denied;}
      for(const{fields,box}of plans){for(const[el,value]of [[fields.quantity,1],[fields.weight,Math.round((Number(box.weightLb||0)+Number(box.weightOz||0)/16)*1000000)/1000000],...['length','width','height'].map(axis=>[fields.dims[axis],box[axis]])]){const denied=await set(el,value,{numeric:true});if(denied)return denied;}}
      routeProof();if(!match())return attention('DHL did not keep every box or goods value. Check the complete quote form.');coverage.matchedSequenceNumbers=boxes.map((_,index)=>index+1);return result('filled','DHL’s route, own boxes, goods value and basic options are filled. Ready to request its quote.',{complete:true});
    }
    if(!match())return attention('DHL’s package details changed. Fill the current shipment again before requesting rates.');
    routeProof();for(let attempt=0;attempt<8&&button.disabled;attempt++)await wait();if(button.disabled)return attention('DHL has not accepted every package field. Check its visible validation messages before requesting rates.');const denied=await click(button,()=>locationStage()==='shipment-type'&&nextButton()===button&&match());if(denied)return denied;coverage.matchedSequenceNumbers=boxes.map((_,index)=>index+1);return result('waiting','DHL is calculating a fresh quote. No label is being bought.',{complete:true,submitted:true});
  }catch(error){return attention(error?.safeMessage===true?error.message:'This MyDHL QuickQuote screen needs a manual check. Show its complete route and package details, then try again.');}
}
