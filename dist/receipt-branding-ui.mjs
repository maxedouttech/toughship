import {privateViewAllowed,privateViewIdentity} from './private-view-scope.mjs';
// Receipt artwork stays local. Only bounded PNG pixels reach the store.
const MAX_FILE=5*1024*1024,MAX_PNG=32*1024;
const el=(tag,text,css)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(css)node.className=css;return node;};
function safeLogo(logo){return !!logo&&typeof logo.dataUrl==='string'&&logo.dataUrl.length<=43750&&/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(logo.dataUrl)&&Number.isSafeInteger(logo.width)&&logo.width>0&&logo.width<=400&&Number.isSafeInteger(logo.height)&&logo.height>0&&logo.height<=200;}
export function createReceiptLogo(logo){if(!safeLogo(logo))return null;const image=el('img',undefined,'receipt-logo');image.alt='Store logo';image.src=logo.dataUrl;image.width=logo.width;image.height=logo.height;image.decoding='async';return image;}
export async function waitForReceiptLogo(image){if(!image)return;let timer;try{await Promise.race([image.decode(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Logo did not load')),3000);})]);if(!image.naturalWidth)throw Error('Logo did not load');}catch{image.hidden=true;}finally{clearTimeout(timer);}}
function imageSize(bytes){const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);if(bytes.length>=24&&[137,80,78,71,13,10,26,10].every((value,index)=>bytes[index]===value))return {width:view.getUint32(16),height:view.getUint32(20)};if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255){let at=2;while(at+4<=bytes.length){if(bytes[at++]!==255)break;while(at<bytes.length&&bytes[at]===255)at++;if(at+3>bytes.length)break;const marker=bytes[at++];if(marker===217||marker===218)break;if(marker===1||marker>=208&&marker<=215)continue;const length=view.getUint16(at);if(length<2||at+length>bytes.length)break;if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)&&length>=8)return {height:view.getUint16(at+3),width:view.getUint16(at+5)};at+=length;}}throw Error('Choose a PNG or JPG image.');}
export async function prepareReceiptLogo(file){if(!file||file.size===0||file.size>MAX_FILE)throw Error('Choose a PNG or JPG image smaller than 5 MB.');if(file.type&&!['image/png','image/jpeg'].includes(file.type))throw Error('Choose a PNG or JPG image. SVG and other file types are not supported.');const bytes=new Uint8Array(await file.arrayBuffer()),size=imageSize(bytes);if(!size.width||!size.height||size.width>8000||size.height>8000||size.width*size.height>16000000)throw Error('This image is too large. Choose a smaller copy of the logo.');let image;try{image=await createImageBitmap(file);let scale=Math.min(1,400/image.width,200/image.height);for(let attempt=0;attempt<9;attempt++){const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));const context=canvas.getContext('2d',{alpha:false});context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);const dataUrl=canvas.toDataURL('image/png'),encoded=dataUrl.split(',')[1];if(encoded&&atob(encoded).length<=MAX_PNG)return {dataUrl,width:canvas.width,height:canvas.height};scale*=.75;}throw Error('Choose a simpler or smaller logo image.');}catch(error){if(error?.message?.startsWith('Choose '))throw error;throw Error('This image could not be opened. Choose another PNG or JPG.');}finally{image?.close();}}

export function initReceiptBranding({api,getContext}={}){
  const settings=document.getElementById('manager-settings');if(!settings||document.getElementById('receipt-branding-settings'))return;
  const sheet=el('link');sheet.rel='stylesheet';sheet.href=new URL('./receipt-branding-ui.css',import.meta.url).href;document.head.append(sheet);
  const panel=el('section',undefined,'receipt-branding-settings');panel.id='receipt-branding-settings';panel.append(el('h3','Receipt logo'),el('p','Add your logo to the top of register and shipment receipts.','rb-copy'));
  const preview=el('div',undefined,'rb-preview');preview.id='receipt-logo-preview';preview.setAttribute('aria-label','Receipt logo preview');const file=el('input');file.id='receipt-logo-file';file.type='file';file.accept='image/png,image/jpeg';file.hidden=true;file.setAttribute('aria-label','Choose receipt logo image');
  const actions=el('div',undefined,'rb-actions'),choose=el('button','Choose image','secondary-button'),save=el('button','Save logo','primary-button'),remove=el('button','Remove logo','secondary-button'),reload=el('button','Use saved logo','secondary-button');choose.id='receipt-logo-choose';save.id='receipt-logo-save';remove.id='receipt-logo-remove';reload.id='receipt-logo-reload';for(const button of [choose,save,remove,reload])button.type='button';reload.hidden=true;actions.append(choose,save,remove,reload);
  const hint=el('p','PNG or JPG, up to 5 MB. A dark logo on white works best for black-and-white receipts.','rb-help'),status=el('p',undefined,'rb-status'),error=el('p',undefined,'rb-error');status.id='receipt-logo-status';status.setAttribute('role','status');error.id='receipt-logo-error';error.setAttribute('role','alert');error.hidden=true;panel.append(preview,file,actions,error,status,hint);settings.append(panel);
  let saved=null,draft,busy=false,generation=0,expiryTimer,identity=null,needsReload=false;
  const owner=()=>{
    const state=getContext()?.state;
    return document.body.dataset.staffEntryRequired!=='true'&&document.body.dataset.hubOffline!=='true'&&
      privateViewAllowed(state,{owner:true,allowOwnerSetup:true});
  };
  const current=sequence=>sequence===generation&&owner()&&identity===privateViewIdentity(getContext()?.state);
  function render(){
    const pending=draft!==undefined,logo=pending?draft:saved?.logo;
    const locked=busy||!owner();
    choose.disabled=file.disabled=locked||!saved||needsReload;
    save.disabled=choose.disabled||!pending;
    remove.disabled=locked||needsReload||!saved||!logo;
    remove.textContent=pending?'Discard preview':'Remove logo';
    reload.hidden=!needsReload;
    reload.disabled=locked;
    reload.textContent=saved?'Load current logo':'Retry loading';
    preview.replaceChildren();
    if(safeLogo(logo)){
      const image=createReceiptLogo(logo);
      image.className='rb-logo';
      preview.append(image,el('span',pending?'Unsaved preview':'Saved receipt logo'));
    }else preview.append(el('span',!saved?'Receipt logo preview':'No logo. Receipts show your business name.'));
    panel.setAttribute('aria-busy',String(busy));
  }
  function clearError(){
    error.hidden=true;
    error.textContent='';
  }
  function clear(){
    generation++;
    identity=saved=null;
    draft=undefined;
    busy=needsReload=false;
    file.value='';
    clearError();
    status.textContent='';
    clearTimeout(expiryTimer);
    render();
  }
  function fail(e,writing){
    const uncertain=writing&&(!e?.status||e.status>=500);
    if(uncertain||e?.status===409||!saved)needsReload=true;
    if(uncertain)status.textContent='Check the current logo before trying again.';
    else if(needsReload)status.textContent=saved?'Load the current logo before making changes.':'Try loading the saved logo again.';
    else status.textContent=draft!==undefined?'The previous preview is still selected.':'No changes have been made.';
    error.textContent=uncertain?'The receipt logo change could not be confirmed.':e?.message||'The logo could not be saved. Please try again.';
    error.hidden=false;
  }
  async function run(label,action,{writing=false}={}){
    if(busy||!current(generation))return;
    const sequence=++generation;
    busy=true;
    clearError();
    status.textContent=label;
    render();
    try{await action(sequence);}
    catch(e){if(current(sequence))fail(e,writing);}
    finally{
      if(current(sequence)){
        busy=false;
        render();
        if(!error.hidden)error.scrollIntoView({block:'nearest'});
      }
      else if(sequence===generation)sync();
    }
  }
  function load(){
    return run('Loading receipt logo…',async sequence=>{
      const value=await api('/api/receipt-branding',undefined,'GET');
      if(!current(sequence))return;
      saved=value;
      needsReload=false;
      draft=undefined;
      status.textContent=value.logo?'This logo is used on your receipts.':'Adding a logo is optional.';
    });
  }
  function commit(logo){
    if(!saved||needsReload||logo===undefined)return;
    return run(logo?'Saving logo…':'Removing logo…',async sequence=>{
      const value=await api('/api/receipt-branding',{expectedRevision:saved.revision,logo});
      if(!current(sequence))return;
      saved=value;
      draft=undefined;
      status.textContent=value.logo?'Logo saved. New receipt views and printouts will use it.':'Logo removed. Receipts will show your business name.';
    },{writing:true});
  }
  choose.addEventListener('click',()=>file.click());
  save.addEventListener('click',()=>commit(draft));
  remove.addEventListener('click',()=>{
    if(busy||needsReload||!current(generation))return;
    if(draft===undefined)return commit(null);
    draft=undefined;
    clearError();
    status.textContent='Preview discarded. Your saved receipt settings are unchanged.';
    render();
    choose.focus();
  });
  reload.addEventListener('click',load);
  file.addEventListener('change',()=>{
    const selected=file.files?.[0];
    file.value='';
    if(!selected||!saved||needsReload)return;
    run('Preparing logo preview…',async sequence=>{
      const value=await prepareReceiptLogo(selected);
      if(!current(sequence))return;
      draft=value;
      status.textContent='Choose Save logo to use this preview on receipts.';
    });
  });
  function sync(){
    if(!owner())return clear();
    const state=getContext().state,key=privateViewIdentity(state);
    if(key!==identity){
      clear();
      identity=key;
      load();
    }
    clearTimeout(expiryTimer);
    const until=Math.min(...[state.manager?.expiresAt,state.staff?.current?.expiresAt].filter(Number.isFinite));
    if(Number.isFinite(until))expiryTimer=setTimeout(sync,Math.max(0,Math.min(until-Date.now()+5,2147483647)));
  }
  for(const name of ['shipsimple:manager','shipsimple:state','shipsimple:staff'])document.addEventListener(name,sync);
  document.addEventListener('shipsimple:staff-entry',event=>{
    if(event.detail?.required||event.detail?.locking)clear();
    else sync();
  });
  document.addEventListener('click',event=>{
    if(event.target.closest?.('#settings-category-store,#settings-card-store,#settings-task-receipt-logo')&&owner()&&!busy&&draft===undefined)load();
  });
  sync();
  return {reload:load};
}
