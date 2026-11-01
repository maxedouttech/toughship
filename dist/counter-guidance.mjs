import {icon} from './counter-icons.mjs';
import {guidanceIdentity,guidanceStorageKey,readGuidancePreference,guidanceNextAction} from './counter-guidance-core.mjs';

const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(css)n.className=css;return n;};
let current;
export function initCounterGuidance({getContext,openSavedShipments,openDevices}={}){
 if(current)return current;
 if(typeof getContext!=='function')throw Error('Counter guidance needs the current signed-in session.');
 const sheet=el('link');sheet.rel='stylesheet';sheet.href=new URL('./counter-guidance.css',import.meta.url).href;document.head.append(sheet);
 const help=document.getElementById('help-dialog'),menu=document.getElementById('cs-tools-content');
 const panel=el('section',undefined,'cg-preferences');panel.id='counter-tip-preferences';
 const title=el('h3','Introductory tips'),copy=el('p','Show extra introductions while you learn. Hide them when you want more room. Instructions and warnings stay visible.');
 const toggle=el('button',undefined,'secondary-button');toggle.id='counter-tips-toggle';toggle.type='button';
 const status=el('p',undefined,'cg-preference-status');status.id='counter-tips-status';status.setAttribute('role','status');
 toggle.setAttribute('aria-describedby',status.id);
 panel.append(title,copy,toggle,status);if(help){const display=help.querySelector('#counter-display-preferences');if(display)display.before(panel);else help.append(panel);}
 const menuToggle=el('button',undefined,'cs-tool-button cg-menu-toggle');menuToggle.id='counter-menu-tips-toggle';menuToggle.type='button';
 menuToggle.append(icon('help',23),el('span',undefined,'cg-menu-label'));menu?.append(menuToggle);
 const next=el('section',undefined,'cg-next-action');next.id='counter-next-action';next.hidden=true;next.setAttribute('aria-label','Next shipping step');
 const nextTitle=el('strong'),nextCopy=el('p'),nextButton=el('button',undefined,'secondary-button'),nextStatus=el('p',undefined,'cg-next-status');nextButton.id='counter-next-action-open';nextButton.type='button';nextStatus.id='counter-next-action-status';nextStatus.setAttribute('role','alert');nextStatus.hidden=true;next.append(nextTitle,nextCopy,nextButton,nextStatus);
 document.getElementById('cs-cart-message')?.before(next);
 let identity=null,hidden=false,busy=false,generation=0,expires=null,activeAction=null,storageNotice='',stopped=false;
 const temporary=new Map(),state=()=>getContext()?.state,offline=()=>document.body.dataset.hubOffline==='true',locked=()=>document.body.dataset.staffEntryRequired==='true';
 const read=key=>{if(temporary.has(key))return temporary.get(key);try{return readGuidancePreference(localStorage.getItem(key));}catch{return false;}};
 function render(){
  document.documentElement.dataset.counterTips=identity&&hidden?'hidden':'shown';
  const label=hidden?'Show tips':'Hide tips';
  toggle.textContent=label;toggle.disabled=!identity;
  menuToggle.querySelector('.cg-menu-label').textContent=label;menuToggle.disabled=!identity;
  status.textContent=identity?(storageNotice||'Your choice is remembered for you on this register.'):'Sign in with your employee PIN to choose your tips.';
  const action=identity&&!locked()?guidanceNextAction(state(),{offline:offline()}):null;
  const callback=action?.kind==='shipping'?openSavedShipments:openDevices;
  if(!action||typeof callback!=='function'){activeAction=null;next.hidden=true;return;}
  if(activeAction?.id!==action.id){nextStatus.hidden=true;nextStatus.textContent='';}
  activeAction=action;next.hidden=false;nextTitle.textContent=action.title;nextCopy.textContent=action.message;nextButton.textContent=action.button;nextButton.disabled=busy;
 }
 function sync(){
  if(stopped)return;const nextIdentity=locked()?null:guidanceIdentity(state());
  if(nextIdentity!==identity){identity=nextIdentity;generation++;busy=false;storageNotice='';nextStatus.textContent='';nextStatus.hidden=true;}
  const key=guidanceStorageKey(identity);hidden=!!key&&read(key);render();
  clearTimeout(expires);const at=state()?.staff?.current?.expiresAt;if(Number.isFinite(at)&&at>Date.now())expires=setTimeout(sync,Math.min(at-Date.now()+5,2147483647));
 }
 function change(){
  sync();if(!identity)return;
  const key=guidanceStorageKey(identity);hidden=!hidden;temporary.set(key,hidden);storageNotice='';
  try{localStorage.setItem(key,JSON.stringify({version:1,hidden}));temporary.delete(key);}catch{storageNotice='This choice is kept while this window is open.';}
  render();document.dispatchEvent(new CustomEvent('shipsimple:guidance',{detail:{hidden}}));
 }
 toggle.addEventListener('click',change);menuToggle.addEventListener('click',change);
 nextButton.addEventListener('click',async()=>{
  sync();if(busy||!activeAction||!identity||offline())return;
  const own=generation,action=activeAction,callback=action.kind==='shipping'?openSavedShipments:openDevices;
  if(typeof callback!=='function')return;
  busy=true;nextStatus.hidden=true;render();
  try{await callback();}catch{if(own===generation){nextStatus.textContent='That screen could not be opened. Try again, or use More tools.';nextStatus.hidden=false;}}
  finally{if(own===generation){busy=false;sync();}}
 });
 const names=['shipsimple:state','shipsimple:staff','shipsimple:manager','shipsimple:staff-entry','shipsimple:shared-update'];for(const name of names)document.addEventListener(name,sync);
 const storage=event=>{if(event.key===null||event.key===guidanceStorageKey(identity)){temporary.delete(guidanceStorageKey(identity));storageNotice='';sync();}};window.addEventListener('storage',storage);
 const observer=new MutationObserver(sync);observer.observe(document.body,{attributes:true,attributeFilter:['data-hub-offline','data-staff-entry-required']});
 function disconnect(){stopped=true;clearTimeout(expires);observer.disconnect();for(const name of names)document.removeEventListener(name,sync);window.removeEventListener('storage',storage);document.documentElement.dataset.counterTips='shown';}
 window.addEventListener('pagehide',disconnect,{once:true});sync();
 return current={refresh:sync,disconnect};
}
