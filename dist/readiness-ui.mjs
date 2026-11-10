// Optional owner view. The server remains authoritative for every operation.
const el=(tag,text,css)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);if(css)node.className=css;return node;};
const statuses={ready:'Ready',attention:'Needs attention',optional:'Optional',configured:'Setup saved',review:'Owner review'};
let current;
export function openReadiness(){return current?.open();}
export function initReadiness({api,getContext,actions={},now=Date.now}={}){
  if(current)return current;
  if(typeof api!=='function'||typeof getContext!=='function')throw new TypeError('Store readiness requires the local counter connection.');
  const sheet=el('link');sheet.rel='stylesheet';sheet.href=new URL('./readiness-ui.css',import.meta.url).href;document.head.append(sheet);
  const dialog=el('dialog',undefined,'readiness-dialog');dialog.id='readiness-dialog';dialog.setAttribute('aria-labelledby','readiness-title');
  const header=el('header',undefined,'readiness-heading'),heading=el('div'),title=el('h2','Check store setup');title.id='readiness-title';title.tabIndex=-1;heading.append(el('p','OWNER CHECK','readiness-kicker'),title);
  const close=el('button','Close','readiness-button');close.type='button';close.id='readiness-close';header.append(heading,close);
  const intro=el('p','See your saved setup and unfinished work. Choose an item below to review or finish setting it up.','readiness-intro');
  const message=el('p',undefined,'readiness-message');message.id='readiness-message';message.setAttribute('role','status');
  const content=el('div',undefined,'readiness-content');content.id='readiness-content';
  const refresh=el('button','Refresh saved status','readiness-button readiness-primary');refresh.type='button';refresh.id='readiness-refresh';dialog.append(header,intro,message,content,refresh);document.body.append(dialog);
  if(typeof actions.trial==='function'){const trial=el('button','Walk through the store tests','readiness-button store-trial-shortcut');trial.type='button';trial.id='readiness-store-trial';trial.addEventListener('click',()=>navigate('trial'));refresh.before(trial);}
  let generation=0,timer;
  const context=()=>getContext()?.state||{};
  const owner=()=>context().manager?.unlocked===true&&Number.isFinite(context().manager?.expiresAt)&&context().manager.expiresAt>now();
  function clear(){generation++;content.replaceChildren();content.removeAttribute('aria-busy');clearTimeout(timer);refresh.disabled=false;}
  function expired(){clear();message.textContent='Settings locked. Close this window and unlock Store settings to continue.';refresh.disabled=true;}
  function schedule(){clearTimeout(timer);if(!dialog.open)return;if(!owner())return expired();timer=setTimeout(()=>{if(owner())schedule();else expired();},Math.min(context().manager.expiresAt-now()+10,2147483647));}
  function shut(){clear();dialog.close();}
  async function navigate(id){
    if(!owner())return expired();const callback=actions[id];if(typeof callback!=='function'){message.textContent='Close this window and open the named section from Store settings.';return;}
    if(context().staff?.signInRequired===true&&['trial','register','staff','backups','history'].includes(id)&&typeof actions.resumeSetup==='function'){shut();try{await actions.resumeSetup();}catch{message.textContent='Choose Continue store setup on the sign-in screen.';}return;}
    shut();try{await callback();}catch{if(owner()){message.textContent='That section could not be opened. Close this window and try it from Store settings.';dialog.showModal();schedule();title.focus();}}
  }
  function render(data){
    if(data?.version!==1||!Array.isArray(data.items)||!data.summary)throw Error('Invalid readiness response');
    const summary=el('section',undefined,'readiness-summary');summary.setAttribute('aria-label','Store summary');
    const cash=el('div'),labels=el('div'),methods=data.summary.paymentMethods||[];
    cash.append(el('h3','Local register'),el('strong',data.summary.cashRegister==='ready'?'Ready to record payment':'Finish required setup'),el('p',methods.includes('check')?'Cash and checks are enabled.':'Cash payments are enabled.'),el('p',methods.includes('card')?'A card reader is assigned to this register. Check a payment on the physical reader during the store trial.':'Connect a Square or Stripe card reader in Store settings to accept card payments.'));
    const shipping={configured:'Live setup saved',test:'Test connection only',review:'Review saved work first',not_ready:'Setup still needed'}[data.summary.automaticShipping]||'Setup still needed';labels.append(el('h3','Automatic shipping labels'),el('strong',shipping),el('p','Confirm live carrier rates and a printed label with a test shipment before serving customers.'));summary.append(cash,labels);content.append(summary);
    const count=Number.isSafeInteger(data.summary.attentionCount)?data.summary.attentionCount:0;
    const subtitle=el('h3',count?`${count} ${count===1?'item needs':'items need'} attention`:'Saved checks look good');subtitle.className='readiness-list-title';content.append(subtitle);
    const list=el('ul',undefined,'readiness-list');
    const ordered=[...data.items].sort((a,b)=>Number(['attention','review'].includes(b.status))-Number(['attention','review'].includes(a.status)));
    for(const item of ordered){
      if(!Object.hasOwn(statuses,item.status)||typeof item.title!=='string'||typeof item.detail!=='string')throw Error('Invalid readiness item');
      const row=el('li',undefined,'readiness-item'),body=el('div'),label=el('span',statuses[item.status],'readiness-badge');row.dataset.status=item.status;body.append(el('h4',item.title),label,el('p',item.detail));
      if(Number.isSafeInteger(item.lastSuccessAt))body.append(el('p','Last verified backup: '+new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short'}).format(item.lastSuccessAt),'readiness-small'));
      row.append(body);if(item.action&&typeof actions[item.action.id]==='function'){const button=el('button',item.action.label,'readiness-button');button.type='button';button.addEventListener('click',()=>navigate(item.action.id));row.append(button);}list.append(row);
    }
    content.append(list);message.textContent=Number.isSafeInteger(data.checkedAt)?'Saved status checked '+new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short'}).format(data.checkedAt)+'.':'Saved status checked.';
  }
  async function load(){
    if(!owner())return expired();clear();const own=generation;refresh.disabled=true;message.textContent='Checking saved store records…';content.setAttribute('aria-busy','true');schedule();
    try{const data=await api('/api/readiness',undefined,'GET');if(own!==generation||!dialog.open)return;if(!owner())return expired();render(data);}
    catch(error){if(own!==generation||!dialog.open)return;if(!owner())return expired();content.replaceChildren();message.textContent=error?.status===401||error?.status===403?'Unlock Store settings with the owner PIN to check again.':'The saved status could not be read. Close this window and try Check store setup from Store settings.';}
    finally{if(own===generation){refresh.disabled=!owner();content.removeAttribute('aria-busy');}}
  }
  close.addEventListener('click',shut);dialog.addEventListener('cancel',clear);refresh.addEventListener('click',load);
  for(const event of ['shipsimple:state','shipsimple:manager','shipsimple:staff'])document.addEventListener(event,()=>{if(dialog.open){if(owner())schedule();else expired();}});
  current={async open(){if(!owner()){clear();if(typeof actions.setup==='function'){await actions.setup();return;}message.textContent='Open Store settings and enter the owner PIN to check setup.';refresh.disabled=true;}if(!dialog.open){document.body.append(dialog);dialog.showModal();}title.focus();if(owner())await load();},close:shut};return current;
}
