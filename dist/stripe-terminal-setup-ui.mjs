import {icon} from './counter-icons.mjs';
import {formatMoney} from './quote-core.mjs';
import {privateViewAllowed,privateViewCurrent,privateViewIdentity} from './private-view-scope.mjs';

const ROOT='/api/stripe-terminal';
const TASK='stripe-terminal';
const OWNER={owner:true};

export function initStripeTerminalSetup({api,getState,manager,anchor,refresh}){
  const section=document.createElement('section');
  section.id=TASK;
  section.className='square-terminal-settings stripe-terminal-settings';
  section.hidden=true;
  section.innerHTML=`
    <header class="square-terminal-banner">
      <span class="square-terminal-art" aria-hidden="true"></span>
      <div><h4 id="stripe-terminal-heading">Take card payments at this register</h4>
      <p id="stripe-terminal-intro">Connect Stripe, then choose the reader next to this register.</p></div>
    </header>
    <p id="stripe-terminal-status" class="square-terminal-status" role="status"></p>
    <p id="stripe-terminal-error" class="field-error" role="alert"></p>
    <button id="stripe-terminal-reload" class="secondary-button" type="button" hidden>Check setup again</button>
    <div id="stripe-terminal-saved" hidden>
      <dl id="stripe-terminal-summary" class="square-terminal-summary">
        <div><dt>Stripe location</dt><dd id="stripe-terminal-location-name"></dd></div>
        <div><dt>This register</dt><dd id="stripe-terminal-register-name"></dd></div>
        <div><dt>Card reader</dt><dd id="stripe-terminal-device-name"></dd></div>
      </dl>
      <section id="stripe-terminal-device" hidden>
        <h4>Choose this register’s reader</h4>
        <p class="field-hint">Connect a compatible smart reader to the internet and register it at this location in Stripe Dashboard.</p>
        <div class="square-terminal-actions">
          <button id="stripe-terminal-find" class="primary-button" type="button">Find Stripe readers</button>
          <button id="stripe-terminal-remove" class="secondary-button" type="button" hidden>Remove reader from this register</button>
        </div>
        <div id="stripe-terminal-confirm" class="square-terminal-confirm" hidden>
          <p>Remove this reader’s assignment from this register?</p>
          <div class="square-terminal-actions">
            <button id="stripe-terminal-remove-yes" class="secondary-button" type="button">Remove assignment</button>
            <button id="stripe-terminal-remove-no" class="secondary-button" type="button">Keep reader</button>
          </div>
        </div>
        <form id="stripe-terminal-reader-form" hidden>
          <label for="stripe-terminal-reader">Stripe reader</label>
          <select id="stripe-terminal-reader" required></select>
          <div class="square-terminal-actions">
            <button id="stripe-terminal-assign" class="primary-button" type="submit">Use this reader</button>
            <button id="stripe-terminal-reader-back" class="secondary-button" type="button">Back</button>
          </div>
        </form>
        <a href="https://docs.stripe.com/terminal/fleet/register-readers" target="_blank" rel="noopener noreferrer">How to register a Stripe reader</a>
      </section>
      <div class="square-terminal-actions">
        <button id="stripe-terminal-connect-button" class="secondary-button" type="button">Connect Stripe</button>
        <button id="stripe-terminal-test" class="secondary-button" type="button">Try a test payment</button>
      </div>
    </div>
    <form id="stripe-terminal-connect" autocomplete="off" hidden>
      <h4 id="stripe-terminal-connect-title" tabindex="-1"></h4>
      <p id="stripe-terminal-connect-hint" class="field-hint"></p>
      <div id="stripe-terminal-credentials">
        <label for="stripe-terminal-token">Stripe API key</label>
        <input id="stripe-terminal-token" type="password" maxlength="512" autocomplete="off" spellcheck="false" aria-describedby="stripe-terminal-connect-hint">
        <a href="https://docs.stripe.com/keys" target="_blank" rel="noopener noreferrer">Find your API key in Stripe</a>
      </div>
      <div id="stripe-terminal-location-step" hidden>
        <label for="stripe-terminal-location">Stripe Terminal location</label>
        <select id="stripe-terminal-location"></select>
      </div>
      <div class="square-terminal-actions">
        <button id="stripe-terminal-next" class="primary-button" type="submit">Find Stripe locations</button>
        <button id="stripe-terminal-back" class="secondary-button" type="button">Back</button>
      </div>
    </form>`;
  section.querySelector('.square-terminal-art').append(icon('register',38));
  anchor.before(section);

  const part=name=>section.querySelector('#stripe-terminal-'+name);
  const form=part('connect'),token=part('token'),location=part('location'),next=part('next');
  const reader=part('reader'),readerForm=part('reader-form');
  let identity=null,visible=false,request=null,model=null;
  let mode=null,setupId=null,samplePending=false,confirmRemoval=false;

  function setMessage(text='',failed=false){
    part('status').textContent=failed?'':text;
    part('error').textContent=failed?text:'';
  }

  function render(){
    const connection=model?.connection,device=model?.device,ready=!!model&&!mode;
    const sandbox=mode==='sandbox',choosingReader=!readerForm.hidden;
    const testOnly=model?.testOnly===true;
    part('heading').textContent=testOnly?'Stripe Terminal · Test mode':'Take card payments at this register';
    part('intro').textContent=testOnly?'Run a simulated $1.00 payment with a Stripe test key. No card or reader is needed.':'Connect Stripe, then choose the reader next to this register.';
    part('saved').hidden=!ready;
    part('summary').hidden=testOnly;
    part('location-name').textContent=connection?.locationName||'Connect Stripe';
    part('register-name').textContent=model?.station?.name||'This register';
    part('device-name').textContent=device?.name||(connection?'Choose a reader':'Connect Stripe first');
    part('device').hidden=!ready||!connection;
    part('connect-button').textContent=connection?'Change Stripe connection':'Connect Stripe';
    part('connect-button').hidden=testOnly;
    part('connect-button').className=connection?'secondary-button':'primary-button';
    part('test').className=testOnly?'primary-button':'secondary-button';
    part('find').hidden=choosingReader||confirmRemoval;
    part('find').textContent=device?'Choose a different reader':'Find Stripe readers';
    part('remove').hidden=!device||choosingReader||confirmRemoval;
    part('confirm').hidden=!confirmRemoval;
    form.hidden=!mode;
    form.dataset.mode=mode||'';
    part('connect-title').textContent=sandbox?'Stripe test payment':'Connect your Stripe account';
    part('connect-hint').textContent=sandbox
      ?'Use a Stripe test key and a test Terminal location. Stripe will simulate a $1.00 payment. Your register balance stays the same.'
      :'Use the live secret or restricted API key for the Stripe account this store owns.';
    part('credentials').hidden=!!setupId;
    part('location-step').hidden=!setupId;
    token.required=!!mode&&!setupId;
    location.required=!!mode&&!!setupId;
    next.textContent=setupId?sandbox?(samplePending?'Check test payment':'Run $1.00 test payment'):'Save Stripe location':'Find Stripe locations';
    part('reload').hidden=!!model||!!request;
    for(const control of section.querySelectorAll('button,input,select'))control.disabled=!!request;
    token.disabled=!!request||!!setupId;
    location.disabled=!!request||!setupId||samplePending;
    next.disabled=!!request||(!!setupId&&!location.value);
    part('assign').disabled=!!request||!reader.value;
    section.setAttribute('aria-busy',String(!!request));
  }

  function closeReaderList(){
    readerForm.hidden=true;
    reader.replaceChildren();
  }

  function clearDraft(){
    token.value='';
    location.replaceChildren();
    setupId=null;
    mode=null;
    samplePending=false;
    confirmRemoval=false;
    closeReaderList();
  }

  async function run(message,action){
    if(request||!visible||!privateViewCurrent(getState(),identity,OWNER))return;
    const controller=new AbortController();
    request=controller;
    const current=()=>request===controller&&visible&&privateViewCurrent(getState(),identity,OWNER);
    const call=(path,payload,method='POST')=>api(ROOT+path,payload,method,{signal:controller.signal});
    setMessage(message);
    render();
    try{await action(call,current);}
    catch(cause){
      if(current()){
        if(cause?.code==='STRIPE_SETUP_EXPIRED'){
          setupId=null;
          samplePending=false;
        }
        setMessage(cause?.message||'Open Stripe Terminal settings to try again.',true);
      }
    }
    finally{if(request===controller){request=null;render();}}
  }

  function reload(){
    return run('Checking Stripe Terminal setup…',async(call,current)=>{
      const result=await call('/setup',undefined,'GET');
      if(!current())return;
      model=result;
      setMessage('');
    });
  }

  function sync(){
    const state=getState();
    const nextIdentity=manager.open&&state?.manager?.configured&&!state.practice&&privateViewAllowed(state,OWNER)?privateViewIdentity(state):null;
    const nextVisible=!!nextIdentity&&manager.dataset.settingsTask===TASK;
    section.hidden=!nextIdentity;
    if(nextIdentity===identity&&nextVisible===visible)return;
    identity=nextIdentity;
    visible=nextVisible;
    request?.abort();
    request=null;
    model=null;
    clearDraft();
    setMessage('');
    render();
    if(visible)void reload();
  }

  function begin(nextMode){
    if(model?.testOnly&&nextMode!=='sandbox')return;
    clearDraft();
    mode=nextMode;
    setMessage('');
    render();
    part('connect-title').focus();
  }

  part('reload').addEventListener('click',reload);
  part('connect-button').addEventListener('click',()=>begin('production'));
  part('test').addEventListener('click',()=>begin('sandbox'));
  part('back').addEventListener('click',()=>{
    const target=mode==='sandbox'?'test':'connect-button';
    clearDraft();
    setMessage('');
    render();
    part(target).focus();
  });
  location.addEventListener('change',render);
  reader.addEventListener('change',render);

  form.addEventListener('submit',event=>{
    event.preventDefault();
    if(!mode||request)return;
    if(!setupId){
      const accessToken=token.value.trim();
      token.value='';
      if(!accessToken){setMessage('Paste the Stripe API key to find locations.',true);token.focus();return;}
      void run('Finding Stripe locations…',async(call,current)=>{
        const result=await call('/locations',{mode,accessToken});
        if(!current())return;
        if(!result.locations.length){setMessage('Create a US Terminal location in Stripe Dashboard, then try again.',true);return;}
        setupId=result.setupId;
        location.replaceChildren(new Option('Choose a Stripe location',''));
        for(const item of result.locations)location.add(new Option(item.name,item.id));
        if(result.locations.length===1)location.value=result.locations[0].id;
        setMessage('Choose the Stripe location for this store.');
      });
      return;
    }
    if(!location.value)return;
    const payload={setupId,locationId:location.value};
    if(mode==='sandbox'){
      void run(samplePending?'Checking the test payment…':'Starting a simulated Stripe payment…',async(call,current)=>{
        const sample=await call('/test',payload);
        if(!current())return;
        if(sample.status==='completed'){
          clearDraft();
          setMessage(`Stripe confirmed the ${formatMoney(sample.amountCents)} test payment.`);
        }else{
          samplePending=true;
          setMessage('Stripe is still checking the test payment. Choose Check test payment in a moment.');
        }
      });
      return;
    }
    void run('Saving the Stripe connection…',async(call,current)=>{
      const result=await call('/setup',payload);
      if(!current())return;
      model=result.station?result:await call('/setup',undefined,'GET');
      if(!current())return;
      clearDraft();
      setMessage('Stripe connected. Choose the reader beside this register.');
      await refresh?.().catch(()=>{});
    });
  });

  part('find').addEventListener('click',()=>void run('Looking for Stripe readers…',async(call,current)=>{
    const {readers}=await call('/readers',undefined,'GET');
    if(!current())return;
    if(!readers.length){setMessage('No compatible readers were found. Register the reader at this location in Stripe Dashboard and try again.',true);return;}
    reader.replaceChildren(new Option('Choose a reader',''));
    for(const item of readers){
      const status={online:'Online',offline:'Offline'}[item.status];
      reader.add(new Option(item.name+(status?' · '+status:''),item.id));
    }
    if(readers.length===1)reader.value=readers[0].id;
    readerForm.hidden=false;
    setMessage('Choose the reader beside this register.');
  }));
  part('reader-back').addEventListener('click',()=>{
    closeReaderList();
    setMessage('');
    render();
    part('find').focus();
  });
  readerForm.addEventListener('submit',event=>{
    event.preventDefault();
    if(!reader.value)return;
    void run('Saving this register’s reader…',async(call,current)=>{
      const result=await call('/device',{readerId:reader.value});
      if(!current())return;
      model=result;
      closeReaderList();
      setMessage('Reader assigned. Use Pay by card in the register.');
      await refresh?.().catch(()=>{});
    });
  });
  part('remove').addEventListener('click',()=>{confirmRemoval=true;render();part('remove-no').focus();});
  part('remove-no').addEventListener('click',()=>{confirmRemoval=false;render();part('remove').focus();});
  part('remove-yes').addEventListener('click',()=>void run('Removing this register’s reader…',async(call,current)=>{
    const result=await call('/device',{},'DELETE');
    if(!current())return;
    model=result;
    confirmRemoval=false;
    setMessage('Reader assignment removed.');
    await refresh?.().catch(()=>{});
  }));

  for(const event of ['shipsimple:manager','shipsimple:state'])document.addEventListener(event,sync);
  manager.addEventListener('close',sync);
  new MutationObserver(sync).observe(manager,{attributes:true,attributeFilter:['open','data-settings-task']});
  sync();
  return section;
}
