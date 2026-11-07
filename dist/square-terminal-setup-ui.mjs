import {icon} from './counter-icons.mjs';
import {formatMoney} from './quote-core.mjs';
import {privateViewAllowed,privateViewCurrent,privateViewIdentity} from './private-view-scope.mjs';

const ROOT='/api/square-terminal';
const TASK='square-terminal';
const OWNER={owner:true};

export function initSquareTerminalSetup({api,getState,manager,anchor,refresh}){
  const section=document.createElement('section');
  section.id=TASK;
  section.className='square-terminal-settings';
  section.hidden=true;
  section.innerHTML=`
    <header class="square-terminal-banner">
      <span class="square-terminal-art" aria-hidden="true"></span>
      <div><p class="square-terminal-eyebrow">CARD PAYMENTS</p><h4>Square Terminal at your counter</h4>
      <p>Connect your store’s Square account, then pair the Terminal beside this register.</p></div>
    </header>
    <p id="square-terminal-status" class="square-terminal-status" role="status"></p>
    <p id="square-terminal-error" class="field-error" role="alert"></p>
    <button id="square-terminal-reload" class="secondary-button" type="button" hidden>Check setup again</button>
    <div id="square-terminal-saved" hidden>
      <dl class="square-terminal-summary">
        <div><dt>Square location</dt><dd id="square-terminal-location-name"></dd></div>
        <div><dt>This register</dt><dd id="square-terminal-register-name"></dd></div>
        <div><dt>Terminal</dt><dd id="square-terminal-device-name"></dd></div>
      </dl>
      <div class="square-terminal-actions">
        <button id="square-terminal-change" class="secondary-button" type="button">Change Square account or location</button>
        <button id="square-terminal-sandbox" class="secondary-button" type="button">Try a test payment</button>
      </div>
    </div>
    <form id="square-terminal-connect" autocomplete="off" hidden>
      <h4 id="square-terminal-connect-title" tabindex="-1"></h4>
      <p id="square-terminal-connect-hint" class="field-hint"></p>
      <div id="square-terminal-credentials">
        <label for="square-terminal-token">Square access token</label>
        <input id="square-terminal-token" type="password" maxlength="512" autocomplete="off" spellcheck="false" required aria-describedby="square-terminal-connect-hint">
      </div>
      <div id="square-terminal-location-step" hidden>
        <label for="square-terminal-location">Square location</label>
        <select id="square-terminal-location" required></select>
      </div>
      <div class="square-terminal-actions">
        <button id="square-terminal-next" class="primary-button" type="submit">Find Square locations</button>
        <button id="square-terminal-back" class="secondary-button" type="button">Back</button>
      </div>
      <a href="https://developer.squareup.com/docs/build-basics/access-tokens" target="_blank" rel="noopener noreferrer">Find your access token in Square</a>
    </form>
    <section id="square-terminal-device" hidden>
      <h4>Pair this register’s Terminal</h4>
      <p class="field-hint">Connect the Square Terminal to Wi-Fi and open its sign-in screen. Choose <strong>Use a device code</strong> on the Terminal.</p>
      <div id="square-terminal-pairing" class="square-terminal-pairing" hidden>
        <span>Enter this code on the Terminal</span>
        <strong id="square-terminal-code"></strong>
        <span id="square-terminal-expiry"></span>
      </div>
      <div class="square-terminal-actions">
        <button id="square-terminal-pair" class="primary-button" type="button">Get pairing code</button>
        <button id="square-terminal-check" class="primary-button" type="button" hidden>Check pairing</button>
        <button id="square-terminal-remove" class="secondary-button" type="button" hidden>Remove terminal from this register</button>
      </div>
      <div id="square-terminal-confirm" class="square-terminal-confirm" hidden>
        <p>Remove this register’s Terminal assignment? You can pair it again here.</p>
        <div class="square-terminal-actions"><button id="square-terminal-remove-yes" class="secondary-button" type="button">Remove assignment</button><button id="square-terminal-remove-no" class="secondary-button" type="button">Keep it paired</button></div>
      </div>
    </section>`;
  section.querySelector('.square-terminal-art').append(icon('register',38));
  anchor.before(section);

  const part=name=>section.querySelector('#square-terminal-'+name);
  const form=part('connect'),token=part('token'),location=part('location'),next=part('next');
  const status=part('status'),error=part('error');
  let identity=null,visible=false,request=null,model=null,mode=null,setupId=null,samplePending=false,confirmRemoval=false,pairTimer;

  function setMessage(text='',failed=false){
    status.textContent=failed?'':text;
    error.textContent=failed?text:'';
  }

  function render(){
    const connection=model?.connection,device=model?.device,pairing=model?.pairing;
    const code=pairing?.code&&String(pairing.status).toUpperCase()==='UNPAIRED'?pairing.code:'';
    const pairBy=Number.isFinite(pairing?.pairBy)?pairing.pairBy:Date.parse(pairing?.pairBy);
    const codeAvailable=!!code&&(!Number.isFinite(pairBy)||pairBy>Date.now());
    const sandbox=mode==='sandbox';
    const ready=!!model&&!mode;
    part('saved').hidden=!ready;
    part('location-name').textContent=connection?.locationName||connection?.locationId||'Choose a location';
    part('register-name').textContent=model?.station?.name||'This register';
    part('device-name').textContent=device?.name|| (device?'Paired Square Terminal':codeAvailable?'Waiting for pairing':'Pair a terminal');
    part('change').textContent=connection?'Change Square account or location':'Connect Square';
    part('device').hidden=!ready||!connection;
    part('pair').hidden=!!device||codeAvailable;
    part('pair').textContent=code?'Get a new pairing code':'Get pairing code';
    part('pairing').hidden=!codeAvailable;
    part('code').textContent=codeAvailable?code:'';
    part('expiry').textContent=codeAvailable&&Number.isFinite(pairBy)
      ?`Enter by ${new Date(pairBy).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}`:'';
    part('check').hidden=!codeAvailable;
    clearTimeout(pairTimer);
    if(visible&&codeAvailable&&Number.isFinite(pairBy))pairTimer=setTimeout(render,Math.min(2147483647,Math.max(1,pairBy-Date.now()+10)));
    part('remove').hidden=!device||confirmRemoval;
    part('confirm').hidden=!confirmRemoval;

    form.hidden=!mode;
    form.dataset.mode=mode||'';
    part('connect-title').textContent=sandbox?'Square Sandbox test':'Connect your Square account';
    part('connect-hint').textContent=sandbox
      ?'Use the Sandbox token from your Square Developer Console. This sends a $1.00 sample to a simulated terminal.'
      :'Use the Production access token for the Square account this store owns.';
    part('credentials').hidden=!!setupId;
    token.required=!setupId;
    part('location-step').hidden=!setupId;
    location.required=!!setupId;
    next.textContent=setupId?sandbox?(samplePending?'Check test payment':'Run $1.00 test payment'):'Save Square location':'Find Square locations';
    part('reload').hidden=!!model||!!request;
    for(const control of section.querySelectorAll('button,input,select'))control.disabled=!!request;
    location.disabled=!!request||!setupId||samplePending;
    token.disabled=!!request||!!setupId;
    next.disabled=!!request||(!!setupId&&!location.value);
    section.setAttribute('aria-busy',String(!!request));
  }

  function clearDraft(){
    token.value='';
    location.replaceChildren();
    setupId=null;
    mode=null;
    samplePending=false;
    confirmRemoval=false;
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
    catch(cause){if(current())setMessage(cause?.message||'Try opening Square Terminal settings again.',true);}
    finally{if(request===controller){request=null;render();}}
  }

  function reload(){
    return run('Checking Square Terminal setup…',async(call,current)=>{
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
    clearDraft();
    mode=nextMode;
    setMessage('');
    render();
    part('connect-title').focus();
  }

  part('reload').addEventListener('click',reload);
  part('change').addEventListener('click',()=>begin('production'));
  part('sandbox').addEventListener('click',()=>begin('sandbox'));
  part('back').addEventListener('click',()=>{clearDraft();setMessage('');render();part('change').focus();});
  location.addEventListener('change',render);

  form.addEventListener('submit',event=>{
    event.preventDefault();
    if(!mode||request)return;
    if(!setupId){
      const accessToken=token.value.trim();
      token.value='';
      if(!accessToken){setMessage('Paste the Square access token to find locations.',true);token.focus();return;}
      void run('Finding Square locations…',async(call,current)=>{
        const result=await call('/locations',{mode,accessToken});
        if(!current())return;
        setupId=result.setupId;
        location.replaceChildren(new Option('Choose a Square location',''));
        for(const item of result.locations)location.add(new Option(item.name,item.id));
        if(result.locations.length===1)location.value=result.locations[0].id;
        setMessage(result.locations.length?'Choose the Square location for this store.':'Square returned no active locations that use USD.',!result.locations.length);
      });
      return;
    }
    if(!location.value)return;
    if(mode==='sandbox'){
      void run(samplePending?'Checking the sample payment…':'Sending the sample to Square Sandbox…',async(call,current)=>{
        const sample=await call('/test',{setupId,locationId:location.value});
        if(!current())return;
        if(sample.status==='completed'){
          clearDraft();
          setMessage(`Square Sandbox confirmed the ${formatMoney(sample.amountCents)} sample payment.`);
        }else{
          samplePending=true;
          setMessage('Square Sandbox is still processing the sample. Choose Check test payment in a moment.');
        }
      });
      return;
    }
    void run('Saving your Square connection…',async(call,current)=>{
      await call('/setup',{setupId,locationId:location.value});
      if(!current())return;
      clearDraft();
      model=null;
      const result=await call('/setup',undefined,'GET');
      if(!current())return;
      model=result;
      setMessage('Square connected. Pair a Terminal for this register.');
      await refresh?.().catch(()=>{});
    });
  });

  function changeDevice(path,payload,method,message,resultMessage){
    return run(message,async(call,current)=>{
      await call(path,payload,method);
      if(!current())return;
      const result=await call('/setup',undefined,'GET');
      if(!current())return;
      model=result;
      confirmRemoval=false;
      setMessage(resultMessage(result));
      if(path!=='/pair')await refresh?.().catch(()=>{});
    });
  }
  part('pair').addEventListener('click',()=>changeDevice('/pair',{},'POST','Getting a pairing code…',()=> 'Enter the code on your Square Terminal, then choose Check pairing.'));
  part('check').addEventListener('click',()=>changeDevice('/pair/check',{},'POST','Checking pairing…',result=>result.device?'Terminal paired. Staff can now select Square Terminal in the register.':'Square is still waiting for you to enter the code on the Terminal.'));
  part('remove').addEventListener('click',()=>{confirmRemoval=true;render();part('remove-no').focus();});
  part('remove-no').addEventListener('click',()=>{confirmRemoval=false;render();part('remove').focus();});
  part('remove-yes').addEventListener('click',()=>changeDevice('/device',{},'DELETE','Removing this register’s Terminal assignment…',()=> 'Terminal assignment removed.'));

  for(const event of ['shipsimple:manager','shipsimple:state'])document.addEventListener(event,sync);
  manager.addEventListener('close',sync);
  new MutationObserver(sync).observe(manager,{attributes:true,attributeFilter:['open','data-settings-task']});
  sync();
  return section;
}
