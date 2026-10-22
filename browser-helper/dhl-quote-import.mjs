/** Visible MyDHL rate-estimate adapter. Self-contained when injected in the isolated world. */
export function readDhlQuoteDetails(options=null){
  if(options?.mode==='watch'){
    if(typeof options.leaseId!=='string'||typeof options.draftId!=='string'||!Number.isFinite(options.expiresAt)||options.expiresAt<=Date.now())return {error:'Start automatic DHL filling again from the helper.'};
    if(typeof globalThis.chrome?.runtime?.connect!=='function'||typeof globalThis.__shipSimpleDhlReadPackages!=='function')return {error:'Reload the helper before turning automatic DHL prices on.'};
    const allowed=()=>location.hash==='#/rate-and-quote#shipment-type'||location.hash==='#/rate-and-quote#delivery-options';
    if(!allowed())return {error:'Open DHL’s package details or delivery options to copy its prices.'};
    globalThis.__shipSimpleDhlBoxSync?.stop();
    const port=chrome.runtime.connect({name:'shipsimple-dhl-box-sync-v1'}),source=location.origin+location.pathname;
    let stopped=false,sequence=0,lastSeen=null,lastSeenAt=0,lastSent=null,incomplete=false,poll,heartbeat,expiry,observer,lastRoute=location.hash,editorPackages=null,awaitingRateRefresh=false,priorPriceText=null;
    const priceText=()=>[...document.querySelectorAll('[aqa-id="deliveryProductPrice"] > .nowrap')].filter(el=>el.getClientRects().length).map(el=>el.innerText).join('|');
    const stop=()=>{if(stopped)return;stopped=true;clearInterval(poll);clearInterval(heartbeat);clearTimeout(expiry);observer?.disconnect();document.removeEventListener('input',changed,true);document.removeEventListener('change',changed,true);document.removeEventListener('click',clicked,true);globalThis.removeEventListener('hashchange',sample);try{port.disconnect();}catch{}if(globalThis.__shipSimpleDhlBoxSync?.leaseId===options.leaseId)delete globalThis.__shipSimpleDhlBoxSync;};
    const send=value=>{if(stopped)return;try{port.postMessage({leaseId:options.leaseId,draftId:options.draftId,...value});}catch{stop();}};
    const pause=()=>{lastSeen=null;lastSent=null;if(!incomplete){incomplete=true;send({type:'capture',sequence:++sequence,state:'incomplete'});}};
    const sample=()=>{
      if(stopped)return;
      if(Date.now()>=options.expiresAt||location.origin+location.pathname!==source||!allowed()){send({type:'stop'});stop();return;}
      if(lastRoute!==location.hash){lastRoute=location.hash;pause();awaitingRateRefresh=false;priorPriceText=null;}
      const result=location.hash.endsWith('#shipment-type')?globalThis.__shipSimpleDhlReadPackages():readDhlQuoteDetails();
      if(result.error){pause();return;}
      if(!result.quote)editorPackages=JSON.stringify(result.packages);
      else{
        if(editorPackages&&JSON.stringify(result.packages)!==editorPackages){pause();return;}
        if(awaitingRateRefresh){if(priceText()===priorPriceText){pause();return;}awaitingRateRefresh=false;}
      }
      const fingerprint=JSON.stringify(result),now=Date.now();
      if(fingerprint!==lastSeen){if(lastSent!==null)pause();lastSeen=fingerprint;lastSeenAt=now;return;}
      if(now-lastSeenAt<1200||fingerprint===lastSent)return;
      lastSent=fingerprint;incomplete=false;send({type:'capture',sequence:++sequence,...result,...(result.quote?{state:'quote'}:{})});
    };
    function changed(event){if(event.target?.closest?.('[ewf-packaging-row]')){pause();sample();}else if(event.target?.closest?.('.delivery-tabs')){priorPriceText=priceText();awaitingRateRefresh=true;pause();}}
    function clicked(event){if(event.target?.closest?.('.delivery-tabs__item')){priorPriceText=priceText();awaitingRateRefresh=true;pause();}}
    document.addEventListener('input',changed,true);document.addEventListener('change',changed,true);document.addEventListener('click',clicked,true);globalThis.addEventListener('hashchange',sample);
    observer=new MutationObserver(()=>sample());observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['value','hidden','aria-hidden','aria-busy','style','class']});
    port.onDisconnect.addListener(stop);port.onMessage.addListener(message=>{if(message?.type==='stop')stop();});
    globalThis.__shipSimpleDhlBoxSync={leaseId:options.leaseId,stop};
    poll=setInterval(sample,700);heartbeat=setInterval(()=>send({type:'heartbeat'}),15000);expiry=setTimeout(()=>{send({type:'stop'});stop();},Math.min(options.expiresAt-Date.now(),600000));
    pause();sample();return {watching:true};
  }
  const fail=error=>({error});
  let pageUrl;try{const url=new URL(location.href);if(url.protocol!=='https:'||url.hostname!=='mydhl.express.dhl'||url.username||url.password||url.port&&url.port!=='443'||url.hash!=='#/rate-and-quote#delivery-options')return fail('Open the official MyDHL Express delivery options to copy a rate estimate.');pageUrl=url.origin+url.pathname;if(/(?:^|[\/#?=&.-])(?:login|logon|signin|checkout|payment|billing|purchase)(?:[\/#?=&.-]|$)/i.test(url.pathname))return fail('Sign-in, checkout and payment pages are not read.');}catch{return fail('Open the official MyDHL Express delivery options.');}
  const visible=el=>{if(!el||!el.getClientRects().length||el.closest('[hidden],[aria-hidden="true"],[inert]'))return false;for(let node=el;node;node=node.parentElement){const style=getComputedStyle(node);if(style.visibility==='hidden'||style.visibility==='collapse'||style.display==='none'||style.opacity==='0')return false;}return true;};
  const all=(selector,root=document)=>[...root.querySelectorAll(selector)].filter(visible),plain=el=>(el.innerText||'').replace(/\s+/g,' ').trim();
  if(all('input').some(el=>el.type==='password'||/^cc-/i.test(el.autocomplete)||/\b(?:card\s*number|credit|debit|cvv|cvc|security\s*code|password)\b/i.test([el.name,el.id,el.getAttribute('aria-label')].join(' '))))return fail('This is a sign-in or payment form. Open the DHL delivery options instead.');
  if(all('[aria-busy="true"],.is-loading,.loading-spinner,.spinner,.loader').length)return fail('Wait for DHL to finish calculating the rate estimate.');
  const one=(selector,root=document)=>{const found=all(selector,root);return found.length===1?plain(found[0]):null;};
  const bound=(attribute,value,root=document)=>one('['+attribute+'="'+value+'"]',root);
  const number=value=>{if(typeof value!=='string'||!/^\d+(?:\.\d+)?$/.test(value))return null;const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;};
  const money=value=>{if(typeof value!=='string'||!/^\d{1,7}(?:,\d{3})*(?:\.\d{1,2})?$/.test(value))return null;const parsed=Number(value.replaceAll(',',''));return Number.isFinite(parsed)&&parsed>=0&&parsed<=1000000?parsed.toFixed(2):null;};
  const address=kind=>{const base='rnqAddressSynopsisCtrl.model.'+kind+'Contact.addressDetails.';return {countryName:bound('ng-bind',base+'countryCode | countryName'),postalCode:bound('ng-bind',base+'zipOrPostCode'),city:bound('ng-bind',base+'city')};};
  const origin=address('from'),destination=address('to');
  if([origin,destination].some(item=>!item.countryName||!item.postalCode||!item.city||item.countryName.length>100||item.postalCode.length>30||item.city.length>100))return fail('The DHL estimate must visibly show both countries, postal codes and cities. Keep its route summary open.');
  const rows=all('[ng-repeat="row in rnqShipmentDetailsSynopsisCtrl.packageDetailsModel.packagesRows"]');
  if(!rows.length||rows.length>20||rows.some(row=>rows.some(other=>other!==row&&other.contains(row))))return fail('The DHL estimate must show every box’s quantity, pounds and inch dimensions.');
  const packages=[];
  for(const row of rows){
    const quantity=number(bound('bo-bind','row.quantity',row)),weight=number(bound('ng-bind','row.weight | decimalSeparator : decimalSeparatorKey',row));
    const weightUnit=bound('ng-bind','rnqShipmentDetailsSynopsisCtrl.packageDetailsModel.userProfileCountrySom | uom',row),sizeUnit=bound('ng-bind','rnqShipmentDetailsSynopsisCtrl.packageDetailsModel.userProfileCountrySom | uom : true',row);
    if(!Number.isInteger(quantity)||quantity<1||quantity>20||packages.length+quantity>20||weight===null||weight<=0||weight>10000||!/^lbs?\.?$/i.test(weightUnit||'')||!/^in\.?$/i.test(sizeUnit||''))return fail('DHL’s summary needs complete box quantities, packed weights in lb and dimensions in inches.');
    const box={weightLb:weight,weightOz:0};
    for(const axis of ['length','width','height']){const value=number(bound('ng-bind','row.'+axis+' | decimalSeparator : decimalSeparatorKey',row));if(value===null||value<=0||value>1000)return fail('A DHL summary box is missing clear inch dimensions.');box[axis]=value;}
    for(let index=0;index<quantity;index++)packages.push({...box});
  }
  const goodsValueUSD=money(bound('bo-bind','rnqShipmentDetailsSynopsisCtrl.shipmentTypeModel.itemAttributes.totalDeclaredValue')),goodsCurrency=bound('bo-bind','rnqShipmentDetailsSynopsisCtrl.shipmentTypeModel.itemAttributes.currentCurrency');
  if(goodsValueUSD===null||goodsCurrency!=='USD')return fail('DHL must show a clear Total Goods Value in USD before automatic prices can be copied.');
  const protection=all('[ng-if="rnqShipmentDetailsSynopsisCtrl.isNoInsuranceLabelShown"]');
  if(protection.length!==1||plain(protection[0])!=='No Shipment Protection')return fail('Automatic DHL prices currently require the visible No Shipment Protection option. Check insured shipments manually.');
  const activeTabs=all('.delivery-tabs__item.is-active'),estimate=one('[aqa-id="rateEstimate"]');
  if(activeTabs.length!==1||!estimate)return fail('DHL must show one selected shipping day and its rate-estimate date.');
  const monthText=one('.delivery-date__month',activeTabs[0]),dayText=one('.delivery-date__date',activeTabs[0]);
  const months=['january','february','march','april','may','june','july','august','september','october','november','december'];
  const month=months.indexOf((monthText||'').toLowerCase()),stamp=estimate.match(/^DHL rate estimate as of ([A-Za-z]+) (\d{1,2}), (\d{4}),/),day=number(dayText);
  if(month<0||!Number.isInteger(day)||day<1||day>31||!stamp)return fail('The selected DHL ship date or visible rate-estimate year is unclear.');
  const year=Number(stamp[3]),stampMonth=months.findIndex(value=>value===stamp[1].toLowerCase()||value.slice(0,3)===stamp[1].toLowerCase()),stampDay=Number(stamp[2]);
  const selectedDate=new Date(Date.UTC(year,month,day)),asOf=new Date(Date.UTC(year,stampMonth,stampDay));
  if(year<2000||year>2100||stampMonth<0||selectedDate.getUTCMonth()!==month||selectedDate.getUTCDate()!==day||asOf.getUTCMonth()!==stampMonth||asOf.getUTCDate()!==stampDay||selectedDate<asOf||selectedDate-asOf>60*86400000)return fail('The visible DHL dates are inconsistent. Choose and check a supported shipping day.');
  const shipDate=selectedDate.toISOString().slice(0,10),cards=all('.delivery-table__row'),candidates=[],services=new Set();
  if(!cards.length||cards.length>20)return fail('DHL must show between one and twenty clear service estimates.');
  for(const card of cards){
    const rawService=one('[aqa-id="deliveryProductName"]',card);
    if(!rawService||! /^(?:DHL\s+)?EXPRESS\s+(?:DOMESTIC|WORLDWIDE|ENVELOPE|EASY|9:00|10:30|12:00)(?:\s+(?:DOC|NON[- ]?DOC|IMPORT|EXPORT))?$/i.test(rawService))return fail('One DHL estimate has an unrecognized or unclear service name.');
    const serviceName=/^DHL\s/i.test(rawService)?rawService:'DHL '+rawService,prices=all('[aqa-id="deliveryProductPrice"] > .nowrap',card);
    if(prices.length!==1)return fail('A DHL service has more than one possible final price. Enter its quote manually.');
    const price=prices[0],currency=one('sup.delivery-product__currency',price),amount=money(bound('ewf-price','deliveryOptionsCtrl.getProductTotalCost(prod)',price));
    if(currency!=='USD'||amount===null||Number(amount)<=0||all('[ewf-price]',price).length!==1)return fail('A DHL service needs one clear positive final shipment total in USD.');
    const expected=(currency+' '+bound('ewf-price','deliveryOptionsCtrl.getProductTotalCost(prod)',price)).replace(/\s+/g,' ');
    if(plain(price)!==expected)return fail('The DHL final-price field contains extra or ambiguous amounts.');
    const key=serviceName.toUpperCase();if(services.has(key))return fail('DHL repeats a service with different options. Choose the price manually.');services.add(key);
    candidates.push({serviceName,baseAmountUSD:amount,evidenceText:serviceName+' · Whole shipment total '+amount+' USD for '+packages.length+' '+(packages.length===1?'box':'boxes')+'.'});
  }
  return {carrier:'dhl',pageUrl,packages,quote:{origin,destination,shipDate,goodsValueUSD,shipmentProtection:false,scope:'shipment',packageCount:packages.length,pricingBasis:'website',candidates}};
}
