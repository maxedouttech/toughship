// Refresh shared lists when the cashier is idle; never replace a draft or a field being typed.
export function watchSharedList({dialog,content,domains,isSafe,refresh,onDeferred}={}){
 let pending=false,running=false,timer;
 const editing=()=>content.contains(document.activeElement)&&document.activeElement.matches('input,select,textarea,[contenteditable=true]');
 async function drain(){
  clearTimeout(timer);
  if(!pending||running||!dialog.open)return;
  if(!isSafe()||editing()){timer=setTimeout(drain,1200);return;}
  const focused=document.activeElement;
  const values=[...content.querySelectorAll('input[id],select[id]')].map(field=>({id:field.id,value:field.value,checked:field.checked}));
  const filter=content.querySelector('[data-filter][aria-pressed=true]')?.dataset.filter,scroll=dialog.scrollTop;
  const locked=[...content.querySelectorAll('input,select,textarea')].map(field=>({field,disabled:field.disabled}));for(const {field}of locked)field.disabled=true;
  pending=false;running=true;
  try{await refresh();if(!dialog.open)return;for(const saved of values){const field=document.getElementById(saved.id);if(!field||!content.contains(field))continue;field.value=saved.value;if(field.type==='checkbox')field.checked=saved.checked;field.dispatchEvent(new Event(field.tagName==='SELECT'||field.type==='checkbox'?'change':'input',{bubbles:true}));}if(filter)content.querySelector('[data-filter="'+CSS.escape(filter)+'"]')?.click();dialog.scrollTop=scroll;if(focused?.isConnected&&focused!==document.body)focused.focus?.({preventScroll:true});else if(document.activeElement!==focused&&content.contains(document.activeElement)){const heading=dialog.querySelector('h2[tabindex]');if(heading)heading.focus({preventScroll:true});else document.activeElement?.blur();}}
  catch{onDeferred?.();}finally{for(const {field,disabled}of locked)if(field.isConnected)field.disabled=disabled;running=false;if(pending)timer=setTimeout(drain,400);}
 }
 document.addEventListener('shipsimple:shared-update',event=>{const changed=event.detail?.domains||[];if(!changed.includes('all')&&!changed.some(domain=>domains.includes(domain)))return;pending=true;if(dialog.open){if(!isSafe())onDeferred?.();timer=setTimeout(drain,300);}});
 dialog.addEventListener('close',()=>{clearTimeout(timer);pending=false;});
 window.addEventListener('pagehide',()=>clearTimeout(timer),{once:true});
 return {drain};
}
