import {CARRIER_PACKAGING,normalizePackagingDetails,normalizePackagingChoice,packagingDescription} from './packaging-core.mjs';
import {postalEligibility} from './mailing-policy.mjs';
import {STANDARD_PACKAGING_CATALOG,PACKAGING_CATALOG_SOURCES,standardPackagingById,catalogPrefillDimensions,catalogSizeLabel} from './standard-packaging-catalog.mjs';
const el=(tag,text,css)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);if(css)node.className=css;return node;};
let current;
export function getPackagingInput(){return current?.read();}
export function getPackagingDraftInput(){return current?.readDraft();}
export function applyPackagingDraftInput(value){return current?.applyDraft(value);}
export function validatePackagingEntry(){return current?.validate()??true;}
export function initPackaging({getContext,invalidatePackage,announce=()=>{}}={}){
  if(current)return current;
  if(typeof getContext!=='function')throw new TypeError('Packing choices require the local counter state.');
  const optional=carrier=>getContext()?.state?.easypost?.optionalCarriers?.[carrier]===true;
  const groups=new Map(),rows=()=>[...document.querySelectorAll('#package-boxes > .package-box')],enabled=()=>!!getContext()?.state;
  const sheet=el('link');sheet.rel='stylesheet';sheet.href=new URL('./packaging-ui.css',import.meta.url).href;document.head.append(sheet);
  const legacy=document.getElementById('packaging'),legacyLabel=legacy?.closest('label');
  function raw(group,index){const value={sequenceNumber:index+1,kind:group.kind.value},postal=['usps-letter','usps-flat','usps-parcel','usps-letter-postage','usps-flat-postage'].includes(value.kind);if(['fedex','ups','usps','dhl'].includes(value.kind)){value.kind='carrier';value.carrier=group.kind.value;value.predefinedPackage=group.carrierType.value;value.carrierPackagingConfirmed=group.confirm.checked;}else if(postal){value.kind='postal';value.carrier='usps';value.predefinedPackage=group.kind.value==='usps-parcel'?'Parcel':group.kind.value.startsWith('usps-letter')?'Letter':'Flat';value.eligibilityConfirmed=group.confirm.checked;if(value.predefinedPackage!=='Parcel')value.machinable=group.machinable.checked;if(group.kind.value.endsWith('-postage'))value.postageOnly=true;}else if(value.kind!=='box')value.additionalHandling=group.confirm.checked;if(group.certified.checked||postal&&value.predefinedPackage!=='Parcel'&&!value.postageOnly)value.uspsMailing={version:1,certifiedMail:true,electronicReturnReceipt:group.returnReceipt.checked,physicalRequirementsConfirmed:group.mailingConfirm.checked};return value;}
  function read(){const boxes=rows();if(!boxes.some(row=>groups.has(row.id)&&(groups.get(row.id).kind.value!=='box'||groups.get(row.id).certified.checked)))return undefined;return {version:1,packages:boxes.map((row,index)=>groups.has(row.id)?raw(groups.get(row.id),index):{sequenceNumber:index+1,kind:'box'})};}
  function changed(group){group.error.textContent='';render(group);invalidatePackage?.();document.dispatchEvent(new CustomEvent('shipsimple:packaging-changed'));}
  function clearCatalog(group){if(!group.catalog)return;group.catalog.search.reset();group.catalog.select.value='';group.catalog.status.replaceChildren();group.catalog.status.hidden=true;}
  const dimension=(group,name)=>group.row.querySelector(group.row.id==='box-1'?'#'+name:'[data-box-field="'+name+'"]');
  const carrierEnabled=carrier=>!['usps','dhl'].includes(carrier)||optional(carrier);
  const labelFor=entry=>{
    const carrier=entry.carrier==='usps'&&!entry.label.includes('USPS')?'USPS ':'';
    const size=catalogSizeLabel(entry);
    return carrier+entry.label+(entry.label.includes(size)?'':' · '+size);
  };
  function catalogSearch(group){
    const {wrap,select}=group.catalog;
    const panel=el('details',undefined,'standard-package-find'),summary=el('summary','Find by name or size');
    const input=el('input'),hint=el('p'),results=el('div');
    input.id=group.row.id+'-package-search';
    input.type='search';
    input.autocomplete='off';
    input.placeholder='Try UPS small or 13 × 11 × 2';
    input.setAttribute('aria-label','Find a standard package for this box');
    hint.id=input.id+'-hint';
    hint.setAttribute('role','status');
    input.setAttribute('aria-describedby',hint.id);
    panel.append(summary,input,hint,results);
    wrap.append(panel);
    function reset(){
      input.value='';
      panel.open=false;
      results.replaceChildren();
      hint.textContent='';
    }
    function search(){
      results.replaceChildren();
      const query=input.value.trim().toLocaleLowerCase().replace(/(\d)\s*[x×]\s*(?=\d)/g,'$1 × ');
      if(!query){hint.textContent='Search the full list by name, carrier or size in inches.';return;}
      const words=query.replace(/\s*×\s*/g,'×').split(/\s+/);
      const matches=STANDARD_PACKAGING_CATALOG.filter(entry=>{
        const text=(entry.group+' '+labelFor(entry)).toLocaleLowerCase().replace(/\s*×\s*/g,'×');
        return words.every(word=>text.includes(word));
      });
      const available=matches.filter(entry=>carrierEnabled(entry.carrier));
      hint.textContent=!matches.length?'No matching package. Try another name or measurement.'
        : !available.length?'These carriers are turned off. Choose another package.'
        : available.length===1?'One match. Press Enter to select it.'
        : (available.length>6?'First 6 of '+available.length:available.length)+' matches. Use the arrow keys to choose.';
      for(const entry of available.slice(0,6)){
        const option=el('button',labelFor(entry),'secondary-button');
        option.type='button';
        option.addEventListener('click',()=>{
          if(!group.row.isConnected||!carrierEnabled(entry.carrier)){search();return;}
          select.value=entry.id;
          select.dispatchEvent(new Event('change',{bubbles:true}));
        });
        results.append(option);
      }
    }
    panel.addEventListener('toggle',()=>{if(panel.open){search();input.focus();}else reset();});
    input.addEventListener('input',event=>{event.stopPropagation();search();});
    input.addEventListener('change',event=>event.stopPropagation());
    panel.addEventListener('keydown',event=>{
      if(!panel.open||event.isComposing)return;
      const buttons=[...results.children],i=buttons.indexOf(event.target);
      if(event.key==='Escape'){reset();summary.focus();}
      else if(event.target===input&&event.key==='Enter'){
        if(buttons.length===1)buttons[0].click();
        else buttons[0]?.focus();
      }else if(event.key==='ArrowDown')buttons[Math.min(i+1,buttons.length-1)]?.focus();
      else if(event.key==='ArrowUp')(buttons[i-1]||input).focus();
      else return;
      event.preventDefault();
      event.stopPropagation();
    });
    return {reset,refresh(){if(panel.open)search();}};
  }
  function resetApproval(group){
    group.confirm.checked=false;
    group.mailingConfirm.checked=false;
    group.machinable.checked=false;
  }
  function watchMeasurements(group){
    const {select,status}=group.catalog;
    for(const name of ['length','width','height']){
      const field=dimension(group,name);
      field?.addEventListener('input',()=>{
        if(group.catalogApplying)return;
        const entry=standardPackagingById(select.value);
        if(group.confirm.checked||group.machinable.checked||group.mailingConfirm.checked){
          resetApproval(group);
          changed(group);
        }
        if(!entry)return;
        const size=catalogPrefillDimensions(entry.id);
        const missing=['length','width','height'].filter(key=>!dimension(group,key)?.value.trim());
        const different=Object.keys(size).some(key=>Number(dimension(group,key)?.value)!==size[key]);
        status.querySelector('span').textContent=missing.length
          ? 'Enter the packed outside measurements in '+missing.join(', ')+'.'
          : different?'Using your edited measurements. Check the packed outside size before quoting.'
          : 'Measurements entered. Check the packed outside size before quoting.';
      });
    }
  }
  function addCatalog(group){
    const wrap=el('div',undefined,'standard-packaging'),label=el('label','Standard boxes & envelopes'),select=el('select'),status=el('div',undefined,'standard-packaging-status');select.id=group.row.id+'-standard-packaging';status.id=select.id+'-status';status.setAttribute('role','status');status.hidden=true;select.setAttribute('aria-describedby',status.id);select.append(new Option('Choose a standard package (optional)',''));
    const sections=new Map();for(const entry of STANDARD_PACKAGING_CATALOG){let section=sections.get(entry.group);if(!section){section=el('optgroup');section.label=entry.group;sections.set(entry.group,section);select.append(section);}const option=new Option(labelFor(entry),entry.id);option.dataset.catalogCarrier=entry.carrier||'';section.append(option);}
    label.append(select);wrap.append(label,status);group.row.querySelector('.measurements').before(wrap);group.catalog={wrap,select,status};
    group.catalog.search=catalogSearch(group);
    select.addEventListener('input',event=>event.stopPropagation());select.addEventListener('change',()=>{
      const entry=standardPackagingById(select.value);if(!entry){clearCatalog(group);return;}
      const kind=entry.carrier||entry.ownKind,available=[...group.kind.options].some(option=>option.value===kind&&!option.disabled);
      if(!available||!carrierEnabled(entry.carrier)){clearCatalog(group);status.hidden=false;status.textContent='This carrier is turned off. Ask the owner to enable its shipping connection, or choose a different actual package. Package details were kept.';announce(status.textContent);return;}
      if(entry.carrier&&!CARRIER_PACKAGING.some(item=>item.carrier===entry.carrier&&item.code===entry.predefinedPackage)){clearCatalog(group);status.hidden=false;status.textContent='This packaging needs a software update before it can be used. Package details were kept.';return;}
      group.catalog.search.reset();
      group.catalogApplying=true;try{
        group.kind.value=kind;group.kind.dispatchEvent(new Event('change',{bubbles:true}));
        group.certified.checked=group.returnReceipt.checked=group.mailingConfirm.checked=group.machinable.checked=false;group.confirm.checked=false;
        if(entry.carrier){group.carrierType.value=entry.predefinedPackage;group.carrierType.dispatchEvent(new Event('change',{bubbles:true}));}
        const size=catalogPrefillDimensions(entry.id);for(const name of ['length','width','height']){const field=dimension(group,name);if(field){field.value=size[name]===undefined?'':String(size[name]);field.dispatchEvent(new Event('input',{bubbles:true}));}}
        select.value=entry.id;status.replaceChildren();status.hidden=false;
        const basis=Object.keys(size).length===3?'Standard size filled in. Check the packed outside size.':Object.keys(size).length===2?'Length and width filled in. Enter the packed thickness in Height.':'Measure the packed outside size and enter Length, Width and Height.';
        const details=el('details');details.append(el('summary','Package details'),el('p',entry.note));status.append(el('span',basis),details);
        const link=el('a','Official package details');link.href=PACKAGING_CATALOG_SOURCES[entry.source].url;link.target='_blank';link.rel='noopener noreferrer';details.append(link);
        group.panel.open=!!entry.carrier||entry.ownKind!=='box';changed(group);document.dispatchEvent(new CustomEvent('shipsimple:standard-package-picked',{detail:{rowId:group.row.id}}));
        const missing=['length','width','height'].find(name=>size[name]===undefined),next=missing||'length',target=missing||!entry.carrier?dimension(group,next):group.confirm;target?.focus();
      }finally{group.catalogApplying=false;}
    });
    for(const field of [group.kind,group.carrierType])field.addEventListener('change',()=>{if(group.catalogApplying)return;const entry=standardPackagingById(select.value);if(entry&&(group.kind.value!==(entry.carrier||entry.ownKind)||entry.carrier&&group.carrierType.value!==entry.predefinedPackage)){clearCatalog(group);status.hidden=false;status.textContent='Package choice changed. Check the existing Length, Width and Height for the new package.';}});
  }
  function render(group){
    const carrier=['fedex','ups','usps','dhl'].includes(group.kind.value)?group.kind.value:null,postal=['usps-letter','usps-flat','usps-letter-postage','usps-flat-postage'].includes(group.kind.value),plain=group.kind.value.endsWith('-postage'),postalParcel=group.kind.value==='usps-parcel',special=group.kind.value!=='box';group.carrierLabel.hidden=!carrier;group.confirmLabel.hidden=!special;group.help.hidden=!special;
    const signature=carrier||'own';if(group.lastKind!==group.kind.value){group.confirm.checked=false;group.mailingConfirm.checked=false;if(group.lastKind!==undefined)group.carrierType.value='';group.lastKind=group.kind.value;}
    if(group.listCarrier!==signature){group.carrierType.replaceChildren(new Option('Choose the exact name on the packaging',''));for(const item of CARRIER_PACKAGING.filter(item=>item.carrier===carrier))group.carrierType.append(new Option(item.label,item.code));group.listCarrier=signature;}
    const name=carrier?({fedex:'FedEx',ups:'UPS',usps:'USPS',dhl:'DHL Express'}[carrier]):null;group.carrierLabel.firstChild.textContent=name?`Name on the ${name} packaging`:'Carrier packaging name';
    group.help.textContent=plain?'USPS First-Class postage for this one letter or large envelope. No tracking, Certified Mail, acceptance scan or return receipt is included. Measure the actual piece and prepare it to USPS requirements. The whole original 4 × 6 postage must fit on the address side.':postalParcel?'USPS parcel in your own box. Enter its actual packed weight and outside measurements. This chooses USPS only; Certified Mail is optional and is never added automatically.':postal?'USPS letter / large envelope: measure actual thickness and weight. Enter envelope thickness in Height. This path requires Certified Mail and USPS physical preparation. It does not verify legal eligibility, a postmark or postal acceptance.':carrier?'Use actual matching carrier packaging, not a similar store box. The carrier decides eligible services and price. No flat-rate eligibility is promised.':'This is rated as a measured custom parcel with additional handling requested. It is not letter or flat-rate postage. Check any extra carrier charges and acceptance.';
    group.confirmText.textContent=postalParcel?'I reviewed this as a USPS parcel in the actual measured store box.':postal?'I checked this actual mailpiece against USPS letter or large-envelope physical requirements.':carrier?`I checked the exact ${name} packaging name on this actual package.`:'I reviewed this non-box package and want additional handling requested.';
    group.mailing.hidden=!!(carrier&&carrier!=='usps')||(!optional('usps')&&!group.certified.checked&&!postal);group.mailing.querySelector('legend').textContent=plain?'USPS plain mailing — no tracking':postal?'USPS Certified mailing — review required':'USPS Certified Mail — optional';group.certifiedLabel.hidden=plain;group.certified.disabled=postal;if(plain)group.certified.checked=false;else if(postal)group.certified.checked=true;group.machinableLabel.hidden=!postal;group.returnReceiptLabel.hidden=group.mailingConfirmLabel.hidden=!group.certified.checked;
    const description=plain?(group.kind.value.startsWith('usps-letter')?'USPS letter postage · No tracking':'USPS large envelope postage · No tracking'):postalParcel?'USPS parcel in own box':postal?(group.kind.value==='usps-letter'?'USPS Certified letter':'USPS Certified large envelope'):carrier?CARRIER_PACKAGING.find(item=>item.carrier===carrier&&item.code===group.carrierType.value)?.label||name+' packaging':packagingDescription(group.kind.value==='box'?undefined:{kind:group.kind.value});group.summary.textContent='How is it packed? · '+description;
  }
  function add(row){
    const panel=el('details',undefined,'packaging-choice'),summary=el('summary','How is it packed? · Own box'),body=el('div',undefined,'packaging-choice-body'),label=el('label','Packing for this package'),kind=el('select');kind.id=row.id+'-packaging-kind';
    for(const[code,title]of [['box','Own box'],['envelope','Own envelope'],['pouch','Own pouch / bag'],['irregular','Irregular or nonstandard'],['fedex','Actual FedEx packaging'],['ups','Actual UPS packaging']])kind.append(new Option(title,code));label.append(kind);
    const carrierLabel=el('label','Carrier packaging name'),carrierType=el('select');carrierType.id=row.id+'-carrier-packaging';carrierLabel.append(carrierType);
    const help=el('p',undefined,'packaging-choice-help'),confirmLabel=el('label',undefined,'packaging-choice-confirm'),confirm=el('input'),confirmText=el('span');confirm.type='checkbox';confirm.id=row.id+'-packaging-confirm';confirmLabel.append(confirm,confirmText);
    const mailing=el('fieldset',undefined,'packaging-mailing');mailing.append(el('legend','USPS Certified Mail — optional'));function check(title,suffix){const label=el('label',undefined,'packaging-choice-confirm'),input=el('input');input.type='checkbox';input.id=row.id+'-'+suffix;label.append(input,el('span',title));return {label,input};}const certifiedField=check('Request USPS Certified Mail (eligible First-Class Mail or Priority Mail only)','usps-certified'),returnField=check('Also request an electronic return receipt — not a green return-receipt card','usps-return-receipt'),mailingField=check('I reviewed USPS Certified Mail physical labels / endorsements and will prepare them correctly. This app does not verify acceptance or provide a postal counter postmark.','usps-mailing-confirm'),machinableField=check('This is flexible, rectangular, uniform-thickness paper mail that meets USPS machine-processing requirements.','usps-machinable');mailing.append(certifiedField.label,machinableField.label,returnField.label,mailingField.label);
    const error=el('p',undefined,'packaging-choice-error');error.id=row.id+'-packaging-error';error.setAttribute('role','alert');error.tabIndex=-1;for(const field of [kind,carrierType,confirm])field.setAttribute('aria-describedby',error.id);body.append(label,carrierLabel,help,confirmLabel,mailing,error);panel.append(summary,body);
    const measurements=row.querySelector('.measurements');measurements?.after(panel);const group={row,panel,summary,kind,carrierLabel,carrierType,help,confirmLabel,confirm,confirmText,error,mailing,certified:certifiedField.input,certifiedLabel:certifiedField.label,returnReceipt:returnField.input,mailingConfirm:mailingField.input,machinable:machinableField.input,returnReceiptLabel:returnField.label,mailingConfirmLabel:mailingField.label,machinableLabel:machinableField.label};groups.set(row.id,group);
    for(const field of [kind,carrierType,confirm,group.certified,group.returnReceipt,group.mailingConfirm,group.machinable]){
      field.addEventListener('input',event=>event.stopPropagation());
      field.addEventListener('change',()=>{
        if(field===kind||field===carrierType)resetApproval(group);
        if(field===kind){
          group.certified.checked=false;
          group.returnReceipt.checked=false;
        }
        if(field===group.certified||field===group.returnReceipt){
          group.mailingConfirm.checked=false;
          if(!group.certified.checked)group.returnReceipt.checked=false;
        }
        changed(group);
      });
    }
    render(group);
    addCatalog(group);
    watchMeasurements(group);
    return group;
  }
  function refresh(){
    const boxes=rows(),ids=new Set(boxes.map(row=>row.id));for(const[id,group]of groups)if(!ids.has(id)||!group.row.isConnected){group.catalog.wrap.remove();group.panel.remove();groups.delete(id);}for(const row of boxes){const group=groups.get(row.id)||add(row);for(const [code,title]of [['usps','Actual USPS packaging'],['dhl','Actual DHL Express packaging'],['usps-parcel','USPS parcel in my own box'],['usps-letter','USPS letter — Certified'],['usps-flat','USPS large envelope — Certified'],['usps-letter-postage','USPS letter postage — no tracking'],['usps-flat-postage','USPS large envelope postage — no tracking']]){const show=optional(code.startsWith('usps')?'usps':'dhl'),existing=[...group.kind.options].find(option=>option.value===code);if(show&&!existing)group.kind.append(new Option(title,code));else if(!show&&existing&&group.kind.value!==code)existing.remove();}render(group);group.panel.hidden=!enabled();}
    for(const group of groups.values()){
      group.catalog.wrap.hidden=!enabled();
      for(const option of group.catalog.select.options)option.disabled=!carrierEnabled(option.dataset.catalogCarrier);
      const availability=[optional('usps'),optional('dhl')].join('/');
      if(group.catalog.availability!==availability){
        group.catalog.availability=availability;
        group.catalog.search.refresh();
      }
    }

    if(legacyLabel)legacyLabel.hidden=enabled();if(enabled()&&legacy&&legacy.value!=='own'){legacy.value='own';invalidatePackage?.();}
  }
  function validate(){
    if(!enabled())return true;refresh();const boxes=rows();for(const[index,row]of boxes.entries()){
      const group=groups.get(row.id);group.error.textContent='';const {sequenceNumber,...choice}=raw(group,index);
      try{if((choice.carrier==='usps'||choice.uspsMailing)&&!optional('usps')||choice.carrier==='dhl'&&!optional('dhl'))throw new Error('This optional carrier is turned off. Ask the owner to review its connection, or explicitly change the packing choice.');const normalized=normalizePackagingChoice({version:1,...choice});if(normalized?.kind==='postal'){const field=name=>row.querySelector(index===0?'#'+name:'[data-box-field='+name+']'),number=name=>Number(field(name)?.value||0);postalEligibility(normalized,{weight:{pounds:(number('weightLb')*16+number('weightOz'))/16},dimensions:{length:number('length'),width:number('width'),height:number('height')}});}}catch(error){group.error.textContent=error.message;group.panel.open=true;group.error.focus();announce(error.message);return false;}
    }
    try{normalizePackagingDetails(read(),boxes.length);return true;}catch(error){announce(error.message);return false;}
  }
  for(const name of ['shipsimple:boxes-changed','shipsimple:state','shipsimple:manager'])document.addEventListener(name,()=>queueMicrotask(refresh));document.getElementById('mode-select')?.addEventListener('change',()=>queueMicrotask(refresh));
  document.addEventListener('shipsimple:box-preset-applied',event=>{const group=groups.get(event.detail?.rowId);if(group)clearCatalog(group);});
  document.getElementById('confirm-reset')?.addEventListener('click',()=>{for(const group of groups.values()){clearCatalog(group);group.kind.value='box';group.certified.checked=false;group.returnReceipt.checked=false;group.mailingConfirm.checked=false;group.machinable.checked=false;group.confirm.checked=false;group.error.textContent='';group.panel.open=false;render(group);}queueMicrotask(refresh);});
  function readDraft(){return {version:1,packages:rows().map(row=>{const group=groups.get(row.id);return {kind:group?.kind.value||'box',predefinedPackage:group?.carrierType.value||'',certifiedMail:group?.certified.checked===true,electronicReturnReceipt:group?.returnReceipt.checked===true};})};}
  function applyDraft(value){refresh();rows().forEach((row,index)=>{const group=groups.get(row.id),item=value?.packages?.[index];if(!group)return;clearCatalog(group);const kind=item?.kind||'box';if(![...group.kind.options].some(option=>option.value===kind))group.kind.append(new Option('Earlier packing choice — review required',kind));group.kind.value=kind;render(group);group.carrierType.value=item?.predefinedPackage||'';group.confirm.checked=group.certified.checked=group.returnReceipt.checked=group.mailingConfirm.checked=group.machinable.checked=false;group.error.textContent='';render(group);});}
  current={read,readDraft,applyDraft,refresh,validate};refresh();return current;
}
