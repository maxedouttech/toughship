import {icon} from './counter-icons.mjs';
import {labelPreviewButton} from './shipping-label-preview.mjs';
import {formatMoney} from './quote-core.mjs';
import {displayServiceName} from './service-label.mjs';
import {privateViewAllowed,privateViewIdentity,privateViewCurrent} from './private-view-scope.mjs';

const ROOT='/api/providers/easypost/test';
const PRINTER_SETUP_ERRORS=new Set([
  'EASYPOST_TEST_PRINTER_REQUIRED','EASYPOST_TEST_PRINTER_CHANGED',
  'STATION_PRINTER_REQUIRED','STATION_PRINTER_CHANGED',
  'PRINTER_NOT_READY','PRINTER_DPI_CHANGED','PRINTER_IDENTITY_CHANGED','PRINTER_OPEN_FAILED','PRINTER_INVENTORY_FAILED',
]);
const el=(tag,value,className)=>{
  const node=document.createElement(tag);
  if(value!==undefined)node.textContent=value;
  if(className)node.className=className;
  return node;
};
const carrierName=carrier=>({fedex:'FedEx',fedexdefault:'FedEx',ups:'UPS',usps:'USPS',dhl:'DHL Express',dhlexpress:'DHL Express'})[String(carrier).toLowerCase()]||carrier;
const serviceName=value=>({GroundAdvantage:'Ground Advantage',SMART_POST:'Ground Economy',Priority:'Priority Mail',Express:'Priority Mail Express'})[value]||displayServiceName(value);

export function openEasyPostTestSetting(id){
  document.dispatchEvent(new CustomEvent('shipsimple:settings-section',{detail:{id}}));
  const heading=document.getElementById(id)?.closest('.settings-task-panel')?.querySelector('.settings-task-title');
  if(!heading?.closest('[hidden]'))heading?.focus();
}

export function initEasyPostTest({api,getState,manager,anchor}){
  const section=el('section',undefined,'easypost-test');
  section.id='easypost-test';
  section.hidden=true;
  section.innerHTML=`<div class="easypost-test-banner">
    <div><p class="easypost-test-badge">TEST MODE</p><h4>Take a sample shipment all the way to the printer</h4>
    <p>Compare EasyPost test rates, create a test label and print it on this register’s Zebra. No postage or payment is charged.</p></div>
    <span class="easypost-test-art" aria-hidden="true"></span>
  </div>
  <div class="easypost-test-sample">
    <strong>Sample box</strong><span>San Francisco, CA → Redondo Beach, CA</span><span>1 lb · 10 × 8 × 6 in</span>
  </div>
  <form id="easypost-test-form" autocomplete="off">
    <label for="easypost-test-key">EasyPost test key</label>
    <input type="password" id="easypost-test-key" maxlength="512" autocomplete="off" spellcheck="false" required placeholder="Paste the key from Test API Keys" aria-describedby="easypost-test-key-help">
    <p id="easypost-test-key-help" class="field-hint">Use the key that starts with EZTK. ToughShip uses it for this test only.</p>
    <button type="submit" id="easypost-test-get-rates" class="primary-button">Get test rates</button>
  </form>
  <form id="easypost-test-choose" hidden>
    <h4 id="easypost-test-rates-title" tabindex="-1">Choose a test rate</h4>
    <p id="easypost-test-markup" class="field-hint"></p>
    <div id="easypost-test-rates" class="easypost-test-rates" role="radiogroup" aria-labelledby="easypost-test-rates-title"></div>
    <button type="submit" id="easypost-test-make-label" class="primary-button">Create test label</button>
  </form>
  <div id="easypost-test-result" hidden>
    <h4 id="easypost-test-label-title" tabindex="-1">Test label ready</h4>
    <p id="easypost-test-selected"></p>
    <p class="field-hint">Use 4 × 6 in label stock. Keep this test label at the counter.</p>
    <p id="easypost-test-printer" class="easypost-test-printer"></p>
    <button type="button" id="easypost-test-print" class="primary-button">Print one test label</button>
    <button type="button" id="easypost-test-printer-setup" class="secondary-button" hidden>Check this register’s Zebra</button>
  </div>
  <p id="easypost-test-status" class="easypost-test-status" role="status"></p>
  <p id="easypost-test-error" class="field-error" role="alert"></p>
  <button type="button" id="easypost-test-reset" class="secondary-button" hidden>Start a new test</button>`;
  section.querySelector('.easypost-test-art').append(icon('label',40));
  anchor.before(section);
  const part=id=>section.querySelector('#easypost-test-'+id);
  const key=part('key'),entry=part('form'),choose=part('choose'),result=part('result');
  const options=part('rates'),status=part('status'),error=part('error'),reset=part('reset');
  const find=part('get-rates'),create=part('make-label'),print=part('print'),setup=part('printer-setup');
  const owner={owner:true};
  let ownerIdentity=null,run=null,selected=null,printer=null,printed=false,labelRequested=false,busy=null,visible=false,expiryTimer,statusRequest=0;
  let stage='entry';

  function active(){return manager.open&&privateViewCurrent(getState(),ownerIdentity,owner);}
  print.before(labelPreviewButton({
    title:'Preview test label',count:1,identity:()=>ownerIdentity,
    current:()=>visible&&active()&&stage==='label'&&!!run&&Date.now()<run.expiresAt,
    load:(_box,signal)=>api(ROOT+'/preview/'+run.runId,undefined,'GET',{signal}),
  }));
  function selectedQuote(){return run?.quotes.find(quote=>quote.id===selected);}
  function render(){
    entry.hidden=stage!=='entry';
    choose.hidden=stage!=='rates';
    result.hidden=stage!=='label';
    reset.hidden=stage==='entry';
    for(const panel of [entry,choose,result])panel.setAttribute('aria-busy',String(!!busy));
    key.disabled=find.disabled=!!busy;
    for(const radio of options.querySelectorAll('input'))radio.disabled=!!busy||labelRequested;
    create.disabled=!!busy||!selectedQuote();
    print.hidden=printed||!printer;
    print.disabled=!!busy;
    setup.hidden=printed||!!printer;
    setup.disabled=!!busy;
    reset.disabled=!!busy;
    if(!result.hidden)part('printer').textContent=printer
      ?`${printer.name} · ${printer.dpi} DPI · 4 × 6 in`
      :'No Zebra is selected for this register. Set it up, then return here to print.';
  }
  function clear(){
    clearTimeout(expiryTimer);
    key.value='';key.removeAttribute('aria-invalid');
    busy?.controller.abort();busy=null;
    run=null;selected=null;printer=null;printed=false;labelRequested=false;stage='entry';
    print.textContent='Print one test label';
    part('label-title').textContent='Test label ready';
    part('selected').textContent=part('printer').textContent='';
    options.replaceChildren();error.textContent=status.textContent='';
    render();
  }
  function showStatus(message){status.textContent=message;error.textContent='';}
  function showError(message){status.textContent='';error.textContent=message;}
  function setExpiry(delay=Math.max(1,run.expiresAt-Date.now())){
    clearTimeout(expiryTimer);
    expiryTimer=setTimeout(()=>{
      if(!active()||!run)return;
      if(busy){setExpiry(1000);return;}
      clear();
      showError('This test expired. Enter the test key to run a new sample shipment.');
    },delay);
  }
  async function perform(message,action,onError){
    if(busy||!active())return;
    const request={controller:new AbortController()};
    busy=request;
    const isCurrent=()=>active()&&busy===request;
    showStatus(message);
    render();
    try{await action(request.controller.signal,isCurrent);}
    catch(cause){if(isCurrent()){if(onError)onError(cause);else showError(cause.message);}}
    finally{if(busy===request){busy=null;render();}}
  }
  function showRates(){
    const label=`${run.markupPercent}% markup`;
    part('markup').textContent=`Sample customer prices include ${label}. Choose a service to make a test label.`;
    for(const quote of run.quotes){
      const row=el('label',undefined,'easypost-test-rate');
      const radio=el('input');
      radio.type='radio';radio.name='easypost-test-service';radio.value=quote.id;
      radio.checked=quote.id===selected;
      radio.addEventListener('change',()=>{selected=quote.id;render();});
      const service=el('span',undefined,'easypost-test-service');
      service.append(el('strong',serviceName(quote.serviceName)),el('small',carrierName(quote.carrier)));
      const breakdown=el('span',undefined,'easypost-test-breakdown');
      breakdown.append(el('small',`Carrier rate ${formatMoney(quote.baseCents)}`),el('small',`${label} ${formatMoney(quote.markupCents)}`));
      const total=el('span',undefined,'easypost-test-total');
      total.append(el('small','Sample price'),el('strong',formatMoney(quote.totalCents)));
      row.append(radio,service,breakdown,total);
      options.append(row);
    }
  }
  function sync(){
    const state=getState();
    const identity=manager.open&&privateViewAllowed(state,owner)&&state?.manager?.configured&&!state.practice?privateViewIdentity(state):null;
    if(identity!==ownerIdentity){
      ownerIdentity=identity;
      statusRequest++;
      visible=false;
      clear();
    }
    section.hidden=!ownerIdentity;
    const nextVisible=!!identity&&manager.dataset.settingsTask==='easypost-test';
    if(visible===nextVisible)return;
    visible=nextVisible;
    if(!visible){key.value='';key.removeAttribute('aria-invalid');return;}
    const sequence=++statusRequest;
    api(ROOT+'/status',undefined,'GET').then(reply=>{
      if(!active()||!visible||sequence!==statusRequest||busy)return;
      printer=reply.printer||null;
      render();
    }).catch(()=>{});
  }

  key.addEventListener('input',()=>{key.removeAttribute('aria-invalid');error.textContent='';});
  entry.addEventListener('submit',event=>{
    event.preventDefault();
    if(busy||!active())return;
    const apiKey=key.value.trim();
    if(!apiKey.startsWith('EZTK')){
      key.value='';
      key.setAttribute('aria-invalid','true');
      showError('Paste an EasyPost Test API Key that starts with EZTK.');
      key.focus();
      return;
    }
    key.value='';
    void perform('Getting rates for the sample box…',async(signal,isCurrent)=>{
      const reply=await api(ROOT+'/rates',{apiKey},'POST',{signal});
      if(!isCurrent())return;
      if(!reply.quotes?.length){
        showError('EasyPost returned no rates for this sample box. Check that your EasyPost account has test rates available.');
        return;
      }
      run=reply;selected=run.quotes[0].id;printer=reply.printer||null;stage='rates';
      showRates();setExpiry();render();
      showStatus(`${run.quotes.length} test ${run.quotes.length===1?'rate':'rates'} found.`);
      if(visible)part('rates-title').focus();
    },cause=>showError(cause.ambiguous?'ToughShip could not load the test rates. Enter the test key again to try a new sample shipment.':cause.message));
  });
  choose.addEventListener('submit',event=>{
    event.preventDefault();
    const quote=selectedQuote();
    if(!quote||busy||!active())return;
    labelRequested=true;
    void perform('Creating an EasyPost test label…',async(signal,isCurrent)=>{
      const reply=await api(ROOT+'/label',{runId:run.runId,quoteId:quote.id},'POST',{signal});
      if(!isCurrent())return;
      printer=reply.printer||null;stage='label';
      part('selected').textContent=`${serviceName(quote.serviceName)} · ${formatMoney(quote.totalCents)} sample price`;
      render();showStatus('The EasyPost test label is ready to print.');
      if(visible)part('label-title').focus();
    },cause=>showError(cause.ambiguous?'ToughShip could not confirm the test label. Choose Create test label again to check the same shipment, or Start a new test to try a different service.':cause.message));
  });
  print.addEventListener('click',()=>{
    if(!run||printed||!printer)return;
    void perform('Sending one test label to Windows…',async(signal,isCurrent)=>{
      const reply=await api(ROOT+'/print',{runId:run.runId,confirmed:true},'POST',{signal});
      if(!isCurrent())return;
      if(reply.status!=='queued')throw Error('ToughShip could not confirm the print. Check the Zebra and its Windows print queue.');
      printed=true;
      part('label-title').textContent='Test label sent';
      showStatus('Windows accepted the test label. Check the Zebra for one clear, complete label.');
      if(visible)part('label-title').focus();
    },cause=>{
      if(cause.code==='EASYPOST_TEST_PRINT_UNKNOWN'){
        printed=true;
        showError('Windows did not confirm whether the label printed. Check the Zebra and its Windows print queue before starting a new test.');
      }else if(cause.ambiguous){
        print.textContent='Check test print';
        showError('ToughShip lost the reply from Windows. Check this test print for its result.');
      }else{
        if(PRINTER_SETUP_ERRORS.has(cause.code))printer=null;
        showError(cause.message);
      }
    });
  });
  setup.addEventListener('click',()=>openEasyPostTestSetting('shipping-setup'));
  reset.addEventListener('click',()=>{
    if(!run||busy||!active())return;
    const runId=run.runId;
    clear();key.focus();
    api(ROOT+'/run',{runId},'DELETE').catch(()=>{});
  });

  for(const event of ['shipsimple:manager','shipsimple:state'])document.addEventListener(event,sync);
  manager.addEventListener('close',sync);
  new MutationObserver(sync).observe(manager,{attributes:true,attributeFilter:['open','data-settings-task']});
  sync();
  return section;
}
