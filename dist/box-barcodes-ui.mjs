// Saved stock supplies dimensions and, only when reviewed, an exact packaging code.
import {privateViewIdentity,privateViewCurrent} from './private-view-scope.mjs';
import {CARRIER_PACKAGING} from './packaging-core.mjs';
import {validatePresetCarrierPackaging,presetEditSnapshot,presetCarrierPackagingLabel} from './box-preset-core.mjs';
import {validatePresetPackingItem,resolvePresetPackingCharge} from './box-packing-core.mjs';
import {getPackingCatalog,setPackingCatalog,setBoxPackingItem,clearBoxPackingItem,getBoxPackingItems,pruneBoxPackingItems,previewBoxPackingItem} from './packing-state.mjs';
const el=(tag,text,css)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);if(css)node.className=css;return node;};
const dimensions=['length','width','height'];
const safeCode=value=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=80&&/^[\x20-\x7e]+$/.test(value)&&!/[<>]/.test(value);
export function getNewPresetCarrierPackaging(){const choice=document.getElementById('box-preset-carrier-choice');if(!choice?.value)return undefined;const [carrier,predefinedPackage]=choice.value.split(':');return {version:1,carrier,predefinedPackage,actualStockConfirmed:document.getElementById('box-preset-carrier-reviewed')?.checked===true};}
function sizeFields(row){return dimensions.map(name=>row.querySelector(row.id==='box-1'?`#${name}`:`[data-box-field="${name}"]`));}
function rowSnapshot(row){return JSON.stringify([...row.querySelectorAll('input:not([id$="-barcode"]),select')].map(field=>[field.id,field.value,field.type==='checkbox'?field.checked:null]));}
/** All unsupported-state checks precede any change. No weight, stock or price is inferred. */
export function applySavedBoxPreset(row,preset,{state,invalidatePackage,announce=()=>{},includeBoxCharge=false}={}){
  if(!row?.isConnected||preset?.unit!=='IN'||dimensions.some(name=>typeof preset[name]!=='number'||!Number.isFinite(preset[name])||preset[name]<=0||preset[name]>1000))throw Error('This saved box size needs owner review. Enter its outside measurements instead.');
  const alias=validatePresetCarrierPackaging(preset),targets=sizeFields(row);if(targets.some(field=>!field))throw Error('Reopen this package before applying a saved box.');
  const mapping=validatePresetPackingItem(preset),charge=includeBoxCharge&&mapping?resolvePresetPackingCharge(preset,getPackingCatalog()):null;
  if(charge){if(JSON.stringify(charge)!==JSON.stringify(preset.packingCharge))throw Error('Packing prices changed while reading this box. Scan it again to review the current charge.');previewBoxPackingItem(row.id,charge.itemId);}
  let kind,code,confirmed;if(alias){kind=row.querySelector('[id$="-packaging-kind"]');code=row.querySelector('[id$="-carrier-packaging"]');confirmed=row.querySelector('[id$="-packaging-confirm"]');if(!state||['usps','dhl'].includes(alias.carrier)&&state.easypost?.optionalCarriers?.[alias.carrier]!==true||!kind||!code||!confirmed||![...kind.options].some(option=>option.value===alias.carrier&&!option.disabled))throw Error('This carrier packaging is unavailable or turned off. Ask the owner to review its connection, or choose different stock. No package details were changed.');}
  const changed=dimensions.some((name,index)=>Number(targets[index].value)!==preset[name]);
  if(alias){kind.value=alias.carrier;kind.dispatchEvent(new Event('change',{bubbles:true}));code.value=alias.predefinedPackage;code.dispatchEvent(new Event('change',{bubbles:true}));for(const suffix of ['usps-certified','usps-return-receipt','usps-mailing-confirm','usps-machinable']){const field=row.querySelector('[id$="-'+suffix+'"]');if(field){field.checked=false;if(suffix==='usps-certified')field.dispatchEvent(new Event('change',{bubbles:true}));}}confirmed.checked=false;confirmed.dispatchEvent(new Event('change',{bubbles:true}));row.querySelector('.packaging-choice').open=true;}
  if(!alias){const kind=row.querySelector('[id$="-packaging-kind"]');if(kind&&kind.value!=='box'){kind.value='box';kind.dispatchEvent(new Event('change',{bubbles:true}));}for(const suffix of ['packaging-confirm','usps-certified','usps-return-receipt','usps-mailing-confirm','usps-machinable']){const field=row.querySelector('[id$="-'+suffix+'"]');if(field){const wasChecked=field.checked;field.checked=false;if(suffix==='usps-certified'&&wasChecked)field.dispatchEvent(new Event('change',{bubbles:true}));}}}
  dimensions.forEach((name,index)=>targets[index].value=String(preset[name]));if(changed||alias){invalidatePackage?.();targets[0].dispatchEvent(new Event('input',{bubbles:true}));}
  if(charge)setBoxPackingItem(row.id,charge.itemId);else clearBoxPackingItem(row.id);
  document.dispatchEvent(new CustomEvent('shipsimple:box-preset-applied',{detail:{rowId:row.id,presetId:preset.id}}));
  const boxName=row.querySelector('legend')?.textContent||'This box',message=`${preset.name}: ${preset.length} × ${preset.width} × ${preset.height} in applied to ${boxName}. Weigh the packed box; weight was not changed.${charge?' Box charge: 1 × '+charge.name+' — '+money(charge.unitPriceCents)+'. Repeating this scan keeps one charge.':mapping?' Size only. No box charge added.':''}${alias?' Check the actual '+presetCarrierPackagingLabel(preset)+' packaging before getting rates. No packing charge or extra mailing service was added.':''}`;announce(message);return message;
}
const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
export function initBoxBarcodes({api,getContext,refreshContext,invalidatePackage,announce=()=>{}}={}){
  if(typeof api!=='function'||typeof getContext!=='function')throw new TypeError('Box barcodes require the local counter connection.');
  const context=()=>getContext()?.state||{},presets=()=>context().counter?.boxPresets||[],owner=()=>context().manager?.unlocked===true&&Number.isFinite(context().manager.expiresAt)&&context().manager.expiresAt>Date.now();
  const sheet=el('link');sheet.rel='stylesheet';sheet.href=new URL('./box-barcodes-ui.css',import.meta.url).href;document.head.append(sheet);
  let timer;const bound=new Map();
  function clearCharge(row,reason){const existed=clearBoxPackingItem(row.id);bound.delete(row.id);if(existed){const status=row.querySelector('.box-barcode-status');if(status)status.textContent=reason;announce(reason);}renderCharges();}
  function renderCharges(){const slots=getBoxPackingItems(),catalog=getPackingCatalog();for(const row of document.querySelectorAll('#package-boxes > .package-box')){const area=row.querySelector('.box-packing-charge');if(!area)continue;const slot=slots.find(value=>value.boxId===row.id),item=slot&&catalog.items.find(value=>value.id===slot.itemId);area.replaceChildren();area.hidden=!item;if(item){const text=el('strong','Box charge: 1 × '+item.name+' — '+money(item.unitPriceCents)),remove=el('button','Remove box charge','secondary-button');remove.type='button';remove.addEventListener('click',()=>{row.querySelector('.box-barcode-scan')?.supersede();clearCharge(row,'Box charge removed. The entered size and other packing items were kept.');row.querySelector('.box-barcode-controls input')?.focus();});area.append(text,el('p','Included once in Packing charges. Extra materials and labor are separate.'),remove);}else if(bound.has(row.id)){bound.delete(row.id);const status=row.querySelector('.box-barcode-status');if(status)status.textContent='This box charge was cleared. Check the current packing price and scan again if needed.';}}}
  function fields(row){return sizeFields(row);}
  function addScan(row){
    if(row.querySelector('.box-barcode-scan'))return;
    const area=el('div',undefined,'box-barcode-scan'),label=el('label','Scan box barcode (optional)'),input=el('input'),controls=el('div',undefined,'box-barcode-controls'),button=el('button','Use saved box','secondary-button'),status=el('p',undefined,'box-barcode-status');
    input.id=row.id+'-barcode';input.type='text';input.maxLength=80;input.autocomplete='off';input.spellcheck=false;input.placeholder='Scan or type, then press Enter';status.id=input.id+'-status';status.setAttribute('role','status');input.setAttribute('aria-describedby',status.id);button.type='button';label.append(input);controls.append(label,button);const hint=el('p','Using a priced store box adds its saved box charge once. The charge is shown below and can be removed.','box-packing-hint');hint.hidden=!presets().some(value=>value.packingItem);const chargeArea=el('section',undefined,'box-packing-charge');chargeArea.hidden=true;area.append(controls,hint,status,chargeArea);row.querySelector('.measurements')?.before(area);
    let busy=false,sequence=0,applying=false;
    function setBusy(value){
      busy=value;button.disabled=value;controls.setAttribute('aria-busy',String(value));
    }
    function supersede(message=''){
      if(applying)return;
      sequence++;setBusy(false);input.value='';input.removeAttribute('aria-invalid');
      status.textContent=message;
    }
    area.supersede=supersede;
    async function apply(){
      if(busy)return;
      const barcode=input.value.trim();
      if(!safeCode(input.value)){
        status.textContent='Scan or type a saved box barcode first.';
        input.setAttribute('aria-invalid','true');input.focus();input.select();return;
      }
      const targets=fields(row);
      if(targets.some(field=>!field))return;
      const before=targets.map(field=>field.value),beforeRow=rowSnapshot(row),own=++sequence;
      const employee=privateViewIdentity(context());
      const setup=()=>JSON.stringify(presets().find(value=>value.barcode===barcode));
      const original=setup();
      function current(){
        if(own!==sequence||!row.isConnected||!area.isConnected)return false;
        if(!privateViewCurrent(context(),employee)||input.value.trim()!==barcode){
          supersede();return false;
        }
        if(original!==setup())status.textContent='Saved box setup changed. Scan again to check the current box.';
        else if(targets.some((field,index)=>field.value!==before[index]))status.textContent='Measurements changed while looking up the barcode. Check this box and scan again if needed.';
        else if(rowSnapshot(row)!==beforeRow)status.textContent='This package changed while looking up the barcode. Check its weight and packaging, then scan again if needed.';
        else return true;
        return false;
      }
      let packingPricesChanged=false;
      setBusy(true);status.textContent='Looking up saved box size…';
      try{
        const result=await api('/api/counter/presets/barcode?value='+encodeURIComponent(barcode),undefined,'GET');
        if(!current())return;
        const preset=result?.preset;
        if(preset?.barcode!==barcode||preset.unit!=='IN'||dimensions.some(name=>typeof preset[name]!=='number'||!Number.isFinite(preset[name])||preset[name]<=0||preset[name]>1000))throw Error('This saved box size needs owner review. Enter its outside measurements instead.');
        if(preset.packingItem){
          const catalog=await api('/api/packing/catalog',undefined,'GET');
          if(!current())return;
          const previous=getPackingCatalog();
          if(catalog.revision!==preset.packingCharge?.catalogRevision||catalog.revision<previous.revision)throw Error('Packing prices changed while reading this box. Scan it again to review the current charge.');
          packingPricesChanged=catalog.revision!==previous.revision;
          if(JSON.stringify(catalog)!==JSON.stringify(previous))setPackingCatalog(catalog);
        }
        applying=true;
        const message=applySavedBoxPreset(row,preset,{state:context(),invalidatePackage,announce:()=>{},includeBoxCharge:true});
        status.textContent=(packingPricesChanged?'Packing prices changed. Previous packing choices were cleared. Review and add any extra materials again. ':'')+message;
        announce(status.textContent);
        if(preset.packingItem)bound.set(row.id,{presetId:preset.id,binding:JSON.stringify(presetEditSnapshot(preset)),dimensions:dimensions.map((name,index)=>Number(fields(row)[index].value))});
        else bound.delete(row.id);
        renderCharges();
      }catch(error){
        if(own===sequence&&row.isConnected&&privateViewCurrent(context(),employee)){
          status.textContent=error?.message||'The saved box size could not be read. Enter the outside measurements instead.';
          input.setAttribute('aria-invalid','true');
        }else if(own===sequence)supersede();
      }finally{
        applying=false;
        if(own===sequence){
          setBusy(false);
          if(document.activeElement===input)input.select();
        }
      }
    }
    input.addEventListener('input',event=>{
      event.stopPropagation();sequence++;setBusy(false);status.textContent='';input.removeAttribute('aria-invalid');
    });
    input.addEventListener('keydown',event=>{
      if(event.isComposing)return;
      if(event.key==='Enter'){
        event.preventDefault();event.stopPropagation();if(!event.repeat)apply();
      }else if(event.key==='Escape'&&(busy||input.value)){
        event.preventDefault();event.stopPropagation();supersede('Barcode entry cleared. Current box details were kept.');
      }
    });
    button.addEventListener('click',apply);
    row.addEventListener('input',event=>{
      if(applying||!fields(row).includes(event.target))return;
      if(busy)supersede('Measurements changed while looking up the barcode. Check this box and scan again if needed.');
      else if(input.value)supersede();
    });
    row.addEventListener('input',event=>{const old=bound.get(row.id);if(old&&fields(row).includes(event.target)&&fields(row).some((field,index)=>Number(field.value)!==old.dimensions[index]))clearCharge(row,'Box size changed. Its saved box charge was removed; other packing items were kept.');});
    row.addEventListener('change',event=>{if(event.target.matches('[id$="-packaging-kind"],[id$="-carrier-packaging"]')){supersede();clearCharge(row,'Packaging changed. Its saved box charge was removed; other packing items were kept.');}});
    row.querySelector('.box-tools button')?.addEventListener('click',()=>{
      supersede();
      clearCharge(row,'Copied size only. Check this physical box and scan its own barcode to add its box charge.');
    },{capture:true});
    area.clear=()=>{supersede();clearCharge(row,'Box charge cleared for the next shipment.');};
  }
  function addNewPresetField(){
    const form=document.getElementById('box-preset-form');if(!form||document.getElementById('box-preset-barcode'))return;
    const label=el('label','Box barcode (optional)'),input=el('input');input.id='box-preset-barcode';input.type='text';input.maxLength=80;input.autocomplete='off';input.spellcheck=false;input.placeholder='Scan the code printed on this box';label.append(input);const choice=carrierControls();choice.select.id='box-preset-carrier-choice';choice.confirm.id='box-preset-carrier-reviewed';form.querySelector('button[type="submit"]')?.before(label,choice.group);for(const field of [input,...['name','length','width','height'].map(key=>document.getElementById('box-preset-'+key))])field?.addEventListener('input',()=>{choice.confirm.checked=false;});
  }
  function carrierControls(preset){const group=el('fieldset'),legend=el('legend','Carrier packaging (optional)'),label=el('label','Exact name printed on this stock'),select=el('select');select.append(new Option('Own store box — outside size only',''));for(const item of CARRIER_PACKAGING)select.append(new Option(item.label,item.carrier+':'+item.code));select.value=preset?.carrierPackaging?preset.carrierPackaging.carrier+':'+preset.carrierPackaging.predefinedPackage:'';label.append(select);const reviewed=el('label',undefined,'checkbox-label'),confirm=el('input');confirm.type='checkbox';reviewed.append(confirm,el('span','I scanned this actual stock barcode, measured its outside dimensions, and checked the exact carrier packaging name. Similar store packaging does not qualify.'));const note=el('p','This does not save weight, prices or carrier eligibility. Staff must check the actual packaging again before rates. Optional carriers stay off until enabled separately.','field-hint');group.append(legend,label,reviewed,note);const refresh=()=>{reviewed.hidden=!select.value;confirm.checked=false;};select.addEventListener('change',refresh);refresh();return {group,select,confirm};}
  function editCarrierPreset(group,preset){const controls=el('div',undefined,'box-barcode-edit'),codeLabel=el('label','Actual stock barcode'),code=el('input');code.value=preset.barcode||'';code.maxLength=80;code.autocomplete='off';codeLabel.append(code);const sizes=dimensions.map(name=>{const label=el('label',name[0].toUpperCase()+name.slice(1)+' (in)'),input=el('input');input.inputMode='decimal';input.value=String(preset[name]);label.append(input);return {name,label,input};}),choice=carrierControls(preset),status=el('p',undefined,'box-barcode-status'),save=el('button','Save reviewed stock','secondary-button'),cancel=el('button','Cancel','text-button');save.type=cancel.type='button';status.setAttribute('role','status');controls.append(codeLabel,...sizes.map(value=>value.label),choice.group,save,cancel,status);group.replaceChildren(controls);cancel.addEventListener('click',()=>{group.remove();adminControls();});const clearReview=()=>{choice.confirm.checked=false;};for(const field of [code,...sizes.map(value=>value.input)])field.addEventListener('input',clearReview);save.addEventListener('click',async()=>{if(save.disabled||!owner())return adminControls();const [carrier,predefinedPackage]=choice.select.value.split(':');save.disabled=true;try{await api('/api/counter/presets',{id:preset.id,name:preset.name,unit:'IN',...Object.fromEntries(sizes.map(value=>[value.name,value.input.value])),barcode:code.value,carrierPackaging:choice.select.value?{version:1,carrier,predefinedPackage,actualStockConfirmed:choice.confirm.checked}:null,expectedPreset:presetEditSnapshot(preset)});if(!owner())return adminControls();await refreshContext?.({invalidateQuotes:false});if(!owner())return adminControls();refresh();const message=document.getElementById('counter-settings-status');if(message)message.textContent='Reviewed stock saved. Staff still check its actual carrier packaging before rates.';}catch(error){if(owner())status.textContent=error?.message||'Reopen the saved stock before trying again.';else adminControls();}finally{save.disabled=false;}});}
  async function editPackingPreset(group,preset){
    group.replaceChildren(el('p','Loading packing prices…'));let catalog;try{catalog=await api('/api/packing/catalog',undefined,'GET');}catch(error){if(owner())group.replaceChildren(el('p',error.message));return;}if(!owner()||!group.isConnected)return adminControls();
    const form=el('form',undefined,'box-packing-edit'),heading=el('strong','Store box charge for '+preset.name),codeLabel=el('label','Actual store box barcode'),code=el('input');code.value=preset.barcode||'';code.maxLength=80;code.autocomplete='off';code.required=true;codeLabel.append(code);
    const sizes=dimensions.map(name=>{const label=el('label',name[0].toUpperCase()+name.slice(1)+' (in)'),input=el('input');input.inputMode='decimal';input.value=String(preset[name]);input.required=true;label.append(input);return {name,label,input};}),label=el('label','Packing item to charge once for this box'),select=el('select');select.className='box-packing-item-choice';select.append(new Option('No automatic box charge — outside size only',''));for(const item of catalog.items.filter(item=>item.enabled&&Number.isSafeInteger(item.unitPriceCents)))select.append(new Option(item.name+' — '+money(item.unitPriceCents),item.id));if(preset.packingItem&&!catalog.items.some(item=>item.id===preset.packingItem.itemId&&item.enabled&&Number.isSafeInteger(item.unitPriceCents))){const unavailable=new Option('Saved item unavailable — choose an item or remove the link',preset.packingItem.itemId);unavailable.disabled=true;select.append(unavailable);}select.value=preset.packingItem?.itemId||'';label.append(select);
    const review=el('label',undefined,'checkbox-label'),confirmed=el('input');confirmed.type='checkbox';review.append(confirmed,el('span','I checked this exact store box, its barcode and outside dimensions. Using its barcode should add one of this packing item at the current price.'));
    const status=el('p',undefined,'box-barcode-status'),save=el('button','Save box charge','secondary-button'),cancel=el('button','Cancel','text-button');save.type='submit';cancel.type='button';status.setAttribute('role','status');form.append(heading,codeLabel,...sizes.map(value=>value.label),label,review,el('p','Store-owned boxes only. No inventory count is changed. Carrier-supplied packaging cannot have this link. Old receipts keep their original prices.','field-hint'),save,cancel,status);group.replaceChildren(form);
    const change=()=>{confirmed.checked=false;review.hidden=!select.value;};for(const field of [code,...sizes.map(value=>value.input),select])field.addEventListener('input',change);select.addEventListener('change',change);change();cancel.addEventListener('click',()=>{group.remove();adminControls();});
    form.addEventListener('submit',async event=>{event.preventDefault();if(save.disabled)return;if(!owner())return adminControls();if(select.value&&!confirmed.checked){status.textContent='Check the exact box and approve its one-item charge before saving.';confirmed.focus();return;}save.disabled=true;cancel.disabled=true;try{await api('/api/counter/presets',{id:preset.id,name:preset.name,unit:'IN',...Object.fromEntries(sizes.map(value=>[value.name,value.input.value])),barcode:code.value,carrierPackaging:null,packingItem:select.value?{version:1,itemId:select.value,quantity:1,boxChargeConfirmed:confirmed.checked}:null,expectedPackingCatalogRevision:catalog.revision,expectedPreset:presetEditSnapshot(preset)});if(!owner())return adminControls();await refreshContext?.({invalidateQuotes:false});if(!owner())return adminControls();group.remove();refresh();const message=document.getElementById('counter-settings-status');if(message)message.textContent=select.value?'Box charge saved. The counter shows the current packing price once for each scanned physical box.':'Automatic box charge removed. Saved outside size is unchanged.';}catch(error){if(owner())status.textContent=error.message||'Reopen this box before trying again.';else adminControls();}finally{save.disabled=cancel.disabled=false;}});
  }
  function adminControls(){
    clearTimeout(timer);const list=document.getElementById('saved-box-list');if(!list)return;
    if(!owner()){for(const group of list.querySelectorAll('.box-barcode-admin'))group.remove();const field=document.getElementById('box-preset-barcode');if(field)field.value='';const reviewed=document.getElementById('box-preset-carrier-reviewed');if(reviewed)reviewed.checked=false;return;}
    timer=setTimeout(adminControls,Math.min(context().manager.expiresAt-Date.now()+10,2147483647));
    for(const preset of presets()){
      const title=`${preset.name} · ${preset.length} × ${preset.width} × ${preset.height} in`,row=[...list.children].find(child=>child.firstElementChild?.textContent===title);if(!row||row.querySelector('.box-barcode-admin'))continue;
      const group=el('div',undefined,'box-barcode-admin'),saved=el('span',preset.barcode?'Barcode: '+preset.barcode:'No barcode saved'),edit=el('button',preset.carrierPackaging?'Edit barcode & packaging':preset.packingItem?'Edit barcode & box charge':preset.barcode?'Edit barcode':'Add barcode','text-button');edit.type='button';group.append(saved,edit);if(preset.carrierPackaging)group.append(el('span',presetCarrierPackagingLabel(preset)+' · staff review required'));else{const charge=el('button',preset.packingItem?'Edit box charge':'Set box charge','text-button');charge.type='button';charge.addEventListener('click',()=>{if(owner())editPackingPreset(group,preset);});group.append(charge);if(!preset.packingItem){const map=el('button','Map carrier packaging','text-button');map.type='button';map.addEventListener('click',()=>{if(owner())editCarrierPreset(group,preset);});group.append(map);}else group.append(el('span','One linked packing item per scanned box.'));}row.append(group);
      edit.addEventListener('click',()=>{
        if(!owner())return adminControls();const actions=[...group.children],label=el('label','Barcode for '+preset.name),input=el('input'),save=el('button','Save barcode','secondary-button'),cancel=el('button','Cancel','text-button'),status=el('p',undefined,'box-barcode-status'),controls=el('div',undefined,'box-barcode-edit');input.type='text';input.maxLength=80;input.autocomplete='off';input.spellcheck=false;input.value=preset.barcode||'';label.append(input);save.type=cancel.type='button';status.setAttribute('role','status');controls.append(label,save,cancel,status);group.replaceChildren(controls);input.focus();
        if(preset.carrierPackaging){editCarrierPreset(group,preset);return;}if(preset.packingItem){editPackingPreset(group,preset);return;}
        const restore=()=>{group.replaceChildren(...actions);edit.focus();};cancel.addEventListener('click',restore);
        controls.addEventListener('keydown',event=>{if(event.key==='Escape'&&!save.disabled){event.preventDefault();event.stopPropagation();restore();}});
        async function submit(){if(save.disabled)return;if(!owner())return adminControls();if(input.value.trim()&&!safeCode(input.value)){status.textContent='Use up to 80 ordinary barcode characters without line breaks.';return;}input.disabled=save.disabled=cancel.disabled=true;
          try{await api('/api/counter/presets/'+encodeURIComponent(preset.id)+'/barcode',{barcode:input.value.trim(),expectedBarcode:preset.barcode||''});if(!owner())return adminControls();await refreshContext?.({invalidateQuotes:false});if(!owner())return adminControls();refresh();const message=document.getElementById('counter-settings-status');if(message)message.textContent=input.value.trim()?'Box barcode saved. Staff can scan it in Boxes.':'Box barcode removed. The saved outside size is unchanged.';}
          catch(error){if(owner())status.textContent=error?.message||'The save result could not be read. Reopen the box before trying again.';else adminControls();}finally{input.disabled=save.disabled=cancel.disabled=false;}}
        save.addEventListener('click',submit);input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();event.stopPropagation();submit();}});
      });
    }
  }
  function refresh(){addNewPresetField();const rows=[...document.querySelectorAll('#package-boxes > .package-box')],ids=rows.map(row=>row.id);pruneBoxPackingItems(ids);for(const key of bound.keys())if(!ids.includes(key))bound.delete(key);const enabled=presets().some(preset=>preset.barcode);for(const row of rows){addScan(row);row.querySelector('.box-barcode-scan').hidden=!enabled;row.querySelector('.box-packing-hint').hidden=!presets().some(value=>value.packingItem);const old=bound.get(row.id);if(old&&fields(row).some((field,index)=>Number(field.value)!==old.dimensions[index]))clearCharge(row,'Box dimensions changed. Its saved box charge was removed; other packing items were kept.');}renderCharges();adminControls();}
  for(const name of ['shipsimple:box-preset-applied','shipsimple:standard-package-picked'])document.addEventListener(name,event=>{
    document.getElementById(event.detail?.rowId)?.querySelector('.box-barcode-scan')?.supersede();
  });
  document.addEventListener('shipsimple:standard-package-picked',event=>{const row=document.getElementById(event.detail?.rowId);if(row&&bound.has(row.id))clearCharge(row,'Different packaging chosen. Its saved box charge was removed; other packing items were kept.');});
  for(const name of ['shipsimple:boxes-changed','shipsimple:state','shipsimple:manager','shipsimple:staff'])document.addEventListener(name,()=>{if(name==='shipsimple:state')for(const row of document.querySelectorAll('#package-boxes > .package-box')){const old=bound.get(row.id),preset=old&&presets().find(value=>value.id===old.presetId);if(old&&(!preset||JSON.stringify(presetEditSnapshot(preset))!==old.binding))clearCharge(row,'Saved box setup changed. Its box charge was removed; check the current setup and scan again.');}queueMicrotask(refresh);});
  document.addEventListener('shipsimple:packing-changed',renderCharges);
  document.getElementById('confirm-reset')?.addEventListener('click',()=>{for(const area of document.querySelectorAll('.box-barcode-scan'))area.clear?.();});
  refresh();return {refresh};
}
