// A saved box barcode supplies outside dimensions only. It is not an inventory sale.
const el=(tag,text,css)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);if(css)node.className=css;return node;};
const dimensions=['length','width','height'];
const safeCode=value=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=80&&/^[\x20-\x7e]+$/.test(value)&&!/[<>]/.test(value);
export function initBoxBarcodes({api,getContext,refreshContext,invalidatePackage,announce=()=>{}}={}){
  if(typeof api!=='function'||typeof getContext!=='function')throw new TypeError('Box barcodes require the local counter connection.');
  const context=()=>getContext()?.state||{},presets=()=>context().counter?.boxPresets||[],owner=()=>context().manager?.unlocked===true&&Number.isFinite(context().manager.expiresAt)&&context().manager.expiresAt>Date.now();
  const sheet=el('link');sheet.rel='stylesheet';sheet.href=new URL('./box-barcodes-ui.css',import.meta.url).href;document.head.append(sheet);
  let timer;
  function fields(row){return dimensions.map(name=>row.querySelector(row.id==='box-1'?`#${name}`:`[data-box-field="${name}"]`));}
  function addScan(row){
    if(row.querySelector('.box-barcode-scan'))return;
    const area=el('div',undefined,'box-barcode-scan'),label=el('label','Scan box barcode (optional)'),input=el('input'),controls=el('div',undefined,'box-barcode-controls'),button=el('button','Use saved size','secondary-button'),status=el('p',undefined,'box-barcode-status');
    input.id=row.id+'-barcode';input.type='text';input.maxLength=80;input.autocomplete='off';input.spellcheck=false;input.placeholder='Scan or type, then press Enter';status.id=input.id+'-status';status.setAttribute('role','status');input.setAttribute('aria-describedby',status.id);button.type='button';label.append(input);controls.append(label,button);area.append(controls,status);row.querySelector('.measurements')?.before(area);
    let busy=false,sequence=0;
    async function apply(){
      if(busy)return;const barcode=input.value.trim();if(!safeCode(input.value)){status.textContent='Scan or type a saved box barcode first.';input.focus();return;}
      const targets=fields(row);if(targets.some(field=>!field))return;const before=targets.map(field=>field.value),own=++sequence;busy=true;button.disabled=true;status.textContent='Looking up saved box size…';
      try{
        const result=await api('/api/counter/presets/barcode?value='+encodeURIComponent(barcode),undefined,'GET');
        if(own!==sequence||!row.isConnected||input.value.trim()!==barcode)return;
        if(targets.some((field,index)=>field.value!==before[index])){status.textContent='Measurements changed while looking up the barcode. Check this box and scan again if needed.';return;}
        const preset=result?.preset;if(preset?.barcode!==barcode||preset.unit!=='IN'||dimensions.some(name=>typeof preset[name]!=='number'||!Number.isFinite(preset[name])||preset[name]<=0||preset[name]>1000))throw Error('This saved box size needs owner review. Enter its outside measurements instead.');
        const changed=dimensions.some((name,index)=>Number(targets[index].value)!==preset[name]);dimensions.forEach((name,index)=>targets[index].value=String(preset[name]));
        if(changed){invalidatePackage?.();targets[0].dispatchEvent(new Event('input',{bubbles:true}));}
        const boxName=row.querySelector('legend')?.textContent||'This box';status.textContent=`${preset.name}: ${preset.length} × ${preset.width} × ${preset.height} in applied to ${boxName}. Weigh the packed box; weight was not changed.`;announce(status.textContent);
      }catch(error){if(own===sequence&&row.isConnected)status.textContent=error?.message||'The saved box size could not be read. Enter the outside measurements instead.';}
      finally{if(own===sequence){busy=false;button.disabled=false;}}
    }
    input.addEventListener('input',event=>{event.stopPropagation();sequence++;busy=false;button.disabled=false;status.textContent='';});input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();event.stopPropagation();apply();}});button.addEventListener('click',apply);
    area.clear=()=>{sequence++;busy=false;button.disabled=false;input.value='';status.textContent='';};
  }
  function addNewPresetField(){
    const form=document.getElementById('box-preset-form');if(!form||document.getElementById('box-preset-barcode'))return;
    const label=el('label','Box barcode (optional)'),input=el('input');input.id='box-preset-barcode';input.type='text';input.maxLength=80;input.autocomplete='off';input.spellcheck=false;input.placeholder='Scan the code printed on this box';label.append(input);form.querySelector('button[type="submit"]')?.before(label);
  }
  function adminControls(){
    clearTimeout(timer);const list=document.getElementById('saved-box-list');if(!list)return;
    if(!owner()){for(const group of list.querySelectorAll('.box-barcode-admin'))group.remove();const field=document.getElementById('box-preset-barcode');if(field)field.value='';return;}
    timer=setTimeout(adminControls,Math.min(context().manager.expiresAt-Date.now()+10,2147483647));
    for(const preset of presets()){
      const title=`${preset.name} · ${preset.length} × ${preset.width} × ${preset.height} in`,row=[...list.children].find(child=>child.firstElementChild?.textContent===title);if(!row||row.querySelector('.box-barcode-admin'))continue;
      const group=el('div',undefined,'box-barcode-admin'),saved=el('span',preset.barcode?'Barcode: '+preset.barcode:'No barcode saved'),edit=el('button',preset.barcode?'Edit barcode':'Add barcode','text-button');edit.type='button';group.append(saved,edit);row.append(group);
      edit.addEventListener('click',()=>{
        if(!owner())return adminControls();const label=el('label','Barcode for '+preset.name),input=el('input'),save=el('button','Save barcode','secondary-button'),cancel=el('button','Cancel','text-button'),status=el('p',undefined,'box-barcode-status'),controls=el('div',undefined,'box-barcode-edit');input.type='text';input.maxLength=80;input.autocomplete='off';input.spellcheck=false;input.value=preset.barcode||'';label.append(input);save.type=cancel.type='button';status.setAttribute('role','status');controls.append(label,save,cancel,status);group.replaceChildren(controls);input.focus();
        const restore=()=>{group.replaceChildren(saved,edit);};cancel.addEventListener('click',restore);
        async function submit(){if(save.disabled)return;if(!owner())return adminControls();if(input.value.trim()&&!safeCode(input.value)){status.textContent='Use up to 80 ordinary barcode characters without line breaks.';return;}save.disabled=cancel.disabled=true;
          try{await api('/api/counter/presets/'+encodeURIComponent(preset.id)+'/barcode',{barcode:input.value.trim(),expectedBarcode:preset.barcode||''});if(!owner())return adminControls();await refreshContext?.({invalidateQuotes:false});if(!owner())return adminControls();refresh();const message=document.getElementById('counter-settings-status');if(message)message.textContent=input.value.trim()?'Box barcode saved. Staff can scan it in Boxes.':'Box barcode removed. The saved outside size is unchanged.';}
          catch(error){if(owner())status.textContent=error?.message||'The save result could not be read. Reopen the box before trying again.';else adminControls();}finally{save.disabled=cancel.disabled=false;}}
        save.addEventListener('click',submit);input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();event.stopPropagation();submit();}});
      });
    }
  }
  function refresh(){addNewPresetField();const enabled=presets().some(preset=>preset.barcode);for(const row of document.querySelectorAll('#package-boxes > .package-box')){addScan(row);row.querySelector('.box-barcode-scan').hidden=!enabled;}adminControls();}
  for(const name of ['shipsimple:boxes-changed','shipsimple:state','shipsimple:manager','shipsimple:staff'])document.addEventListener(name,()=>queueMicrotask(refresh));
  document.getElementById('confirm-reset')?.addEventListener('click',()=>{for(const area of document.querySelectorAll('.box-barcode-scan'))area.clear?.();});
  refresh();return {refresh};
}
