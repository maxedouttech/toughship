import {privateViewIdentity} from './private-view-scope.mjs';

// One navigation intent per document, shared by all deferred workspaces. Public
// identity only: no private records, PINs or unfinished form values are copied.
const coordinators=new WeakMap(),styleStates=new WeakMap();
const navigation='.station-nav-button,#settings-button,#markup-button,#setup-start,#station-staff,#staff-switch,#staff-lock,#manager-close,#manager-lock,#staff-entry-store-settings,#staff-entry-resume-setup,#staff-entry-owner,button[data-settings-task],button[data-settings-group]';
function coordinator(doc){
 let saved=coordinators.get(doc);if(saved)return saved;
 const state={pending:null,sequence:0,buttons:new WeakMap()};
 const cancel=()=>{const current=state.pending;state.pending=null;current?.finish();};
 doc.addEventListener('click',event=>{if(event.target?.closest?.(navigation))cancel();},true);
 doc.addEventListener('change',event=>{if(event.target?.closest?.('#settings-topic-select'))cancel();},true);
 doc.addEventListener('keydown',event=>{if(event.key==='Escape')cancel();},true);
 doc.addEventListener('beforetoggle',event=>{if(event.newState==='open'&&state.pending&&event.target?.id!==state.pending.dialogId)cancel();},true);
 for(const type of ['shipsimple:state','shipsimple:manager','shipsimple:staff','shipsimple:staff-entry'])doc.addEventListener(type,event=>{if(state.pending&&!state.pending.current(event))cancel();},true);
 saved={state,cancel};coordinators.set(doc,saved);return saved;
}
// The Ship tab can navigate without opening a dialog, including from a dialog's own tab strip.
export function cancelPendingWorkspace(doc=globalThis.document){
 coordinators.get(doc)?.cancel();
}
function publicScope(getContext,doc,event){
 const original=getContext?.()?.state;if(!original)return null;
 const state=event?.type==='shipsimple:staff'&&event.detail&&Object.hasOwn(event.detail,'current')?{...original,staff:event.detail}:original;
 const p=state.staff?.current,m=state.manager,now=Date.now();
 const entry=event?.type==='shipsimple:staff-entry'?String(event.detail?.required===true):String(doc.body?.dataset.staffEntryRequired==='true');
 return JSON.stringify([privateViewIdentity(state),entry,state.manager?.configured,state.settings?.configured,state.settings?.origin,!!(p&&Number.isFinite(p.expiresAt)&&p.expiresAt<=now),!!(m?.unlocked&&Number.isFinite(m.expiresAt)&&m.expiresAt<=now)]);
}
function stylesheet(doc, relative, anchor) {
 const href = new URL(relative, import.meta.url).href;
 let states = styleStates.get(doc);
 if (!states) {
  states = new Map();
  styleStates.set(doc, states);
 }
 if (states.has(href)) return states.get(href);

 let link = [...doc.querySelectorAll('link[rel=stylesheet]')].find(node => node.href === href);
 if (link?.sheet) return Promise.resolve();
 if (link?.dataset.workspaceStyleFailed === 'true') {
  link.remove();
  link = null;
 }
 const fresh = !link;
 if (fresh) {
  link = doc.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
 }
 const pending = new Promise((resolve, reject) => {
  const cleanup = () => {
   clearTimeout(timer);
   link.removeEventListener('load', loaded);
   link.removeEventListener('error', failed);
  };
  const loaded = () => {
   cleanup();
   resolve();
  };
  const failed = () => {
   cleanup();
   link.dataset.workspaceStyleFailed = 'true';
   states.delete(href);
   reject(Error('The local workspace stylesheet could not load.'));
  };
  const timer = setTimeout(failed, 15000);
  link.addEventListener('load', loaded, {once: true});
  link.addEventListener('error', failed, {once: true});
  if (fresh) doc.head.insertBefore(link, anchor);
 });
 states.set(href, pending);
 return pending;
}

/** Trusted local configuration only. Existing controllers retain their own
 * access checks, focus, drafts, shared-state listeners and business operations. */
export function createLazyWorkspace({name,module,dialogId,getContext,initialize,styles=[],reserveStyleOrder=false,announce,document:doc=globalThis.document,importModule,readyStyles}={}){
 if(!/^\.\/[a-z0-9-]+\.mjs$/.test(module)||styles.some(path=>!/^\.\/[a-z0-9-]+\.css$/.test(path))||typeof initialize!=='function'||typeof getContext!=='function')throw new TypeError('A local workspace and its existing initializer are required.');
 const nav=coordinator(doc);let namespace,modulePending,instance,attempt=0;
 // Keep later store theme overrides in their original order without fetching the workspace CSS at startup.
 const styleAnchor=reserveStyleOrder?doc.head.appendChild(doc.createComment(name+' styles')):null;
 const load=()=>{if(namespace)return Promise.resolve(namespace);if(!modulePending){const variant=Math.min(attempt,2),url=new URL(module+(variant?'?workspaceRetry='+variant:''),import.meta.url).href;modulePending=Promise.resolve().then(()=>importModule?importModule(url):import(url)).then(value=>namespace=value,error=>{attempt++;modulePending=null;throw error;});}return modulePending;};
 return {async open(options={}, {beforeOpen,trigger=doc.activeElement}={}){
  nav.cancel();const scope=publicScope(getContext,doc);if(scope===null)return false;
  const run={sequence:++nav.state.sequence,dialogId,current:event=>nav.state.pending===run&&scope===publicScope(getContext,doc,event),finish:()=>{if(trigger&&nav.state.buttons.get(trigger)?.run===run){const prior=nav.state.buttons.get(trigger).prior;if(prior===null)trigger.removeAttribute('aria-busy');else trigger.setAttribute('aria-busy',prior);nav.state.buttons.delete(trigger);}}};
  if(trigger?.setAttribute){nav.state.buttons.set(trigger,{run,prior:trigger.getAttribute('aria-busy')});trigger.setAttribute('aria-busy','true');}nav.state.pending=run;
  try{
   const loaded=await load();if(!run.current())return false;
   instance??=initialize(loaded);if(!run.current())return false;
   await(readyStyles?readyStyles():Promise.all(styles.map(path=>stylesheet(doc,path,styleAnchor))));if(!run.current())return false;
   nav.state.pending=null;run.finish();beforeOpen?.();if(nav.state.sequence!==run.sequence||scope!==publicScope(getContext,doc))return false;return await instance.open(options);
  }catch(error){if(run.current())announce?.(name+' could not open. Select '+name+' again to retry; your existing work is kept.');return false;}
  finally{if(nav.state.pending===run)nav.state.pending=null;run.finish();}
 }};
}
