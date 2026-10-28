import {CARRIER_PACKAGING,normalizePackagingDetails,normalizePackagingChoice,packagingDescription} from './packaging-core.mjs';
const el=(tag,text,css)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);if(css)node.className=css;return node;};
let current;
export function getPackagingInput(){return current?.read();}
export function validatePackagingEntry(){return current?.validate()??true;}
export function initPackaging({getContext,invalidatePackage,announce=()=>{}}={}){
  if(current)return current;
  if(typeof getContext!=='function')throw new TypeError('Packing choices require the local counter state.');
  const groups=new Map(),rows=()=>[...document.querySelectorAll('#package-boxes > .package-box')],enabled=()=>!!getContext()?.state;
  const sheet=el('link');sheet.rel='stylesheet';sheet.href=new URL('./packaging-ui.css',import.meta.url).href;document.head.append(sheet);
  const legacy=document.getElementById('packaging'),legacyLabel=legacy?.closest('label');
  function raw(group,index){const value={sequenceNumber:index+1,kind:group.kind.value};if(['fedex','ups'].includes(value.kind)){value.kind='carrier';value.carrier=group.kind.value;value.predefinedPackage=group.carrierType.value;value.carrierPackagingConfirmed=group.confirm.checked;}else if(value.kind!=='box')value.additionalHandling=group.confirm.checked;return value;}
  function read(){const boxes=rows();if(!boxes.some(row=>groups.has(row.id)&&groups.get(row.id).kind.value!=='box'))return undefined;return {version:1,packages:boxes.map((row,index)=>groups.has(row.id)?raw(groups.get(row.id),index):{sequenceNumber:index+1,kind:'box'})};}
  function changed(group){group.error.textContent='';render(group);invalidatePackage?.();document.dispatchEvent(new CustomEvent('shipsimple:packaging-changed'));}
  function render(group){
    const carrier=['fedex','ups'].includes(group.kind.value)?group.kind.value:null,special=group.kind.value!=='box';group.carrierLabel.hidden=!carrier;group.confirmLabel.hidden=!special;group.help.hidden=!special;
    const signature=carrier||'own';if(group.lastKind!==group.kind.value){group.confirm.checked=false;if(group.lastKind!==undefined)group.carrierType.value='';group.lastKind=group.kind.value;}
    if(group.listCarrier!==signature){group.carrierType.replaceChildren(new Option('Choose the exact name on the packaging',''));for(const item of CARRIER_PACKAGING.filter(item=>item.carrier===carrier))group.carrierType.append(new Option(item.label,item.code));group.listCarrier=signature;}
    const name=carrier?carrier==='fedex'?'FedEx':'UPS':null;group.carrierLabel.firstChild.textContent=name?`Name on the ${name} packaging`:'Carrier packaging name';
    group.help.textContent=carrier?'Use actual matching carrier packaging, not a similar store box. The carrier decides eligible services and price. No flat-rate eligibility is promised.':'This is rated as a measured custom parcel with additional handling requested. It is not letter or flat-rate postage. Check any extra carrier charges and acceptance.';
    group.confirmText.textContent=carrier?`I checked the exact ${name} packaging name on this actual package.`:'I reviewed this non-box package and want additional handling requested.';
    const description=carrier?CARRIER_PACKAGING.find(item=>item.carrier===carrier&&item.code===group.carrierType.value)?.label||name+' packaging':packagingDescription(group.kind.value==='box'?undefined:{kind:group.kind.value});group.summary.textContent='How is it packed? · '+description;
  }
  function add(row){
    const panel=el('details',undefined,'packaging-choice'),summary=el('summary','How is it packed? · Own box'),body=el('div',undefined,'packaging-choice-body'),label=el('label','Packing for this package'),kind=el('select');kind.id=row.id+'-packaging-kind';
    for(const[code,title]of [['box','Own box'],['envelope','Own envelope'],['pouch','Own pouch / bag'],['irregular','Irregular or nonstandard'],['fedex','Actual FedEx packaging'],['ups','Actual UPS packaging']])kind.append(new Option(title,code));label.append(kind);
    const carrierLabel=el('label','Carrier packaging name'),carrierType=el('select');carrierType.id=row.id+'-carrier-packaging';carrierLabel.append(carrierType);
    const help=el('p',undefined,'packaging-choice-help'),confirmLabel=el('label',undefined,'packaging-choice-confirm'),confirm=el('input'),confirmText=el('span');confirm.type='checkbox';confirm.id=row.id+'-packaging-confirm';confirmLabel.append(confirm,confirmText);
    const error=el('p',undefined,'packaging-choice-error');error.id=row.id+'-packaging-error';error.setAttribute('role','alert');error.tabIndex=-1;for(const field of [kind,carrierType,confirm])field.setAttribute('aria-describedby',error.id);body.append(label,carrierLabel,help,confirmLabel,error);panel.append(summary,body);
    const before=row.querySelector('.measurements');before?.before(panel);const group={row,panel,summary,kind,carrierLabel,carrierType,help,confirmLabel,confirm,confirmText,error};groups.set(row.id,group);
    for(const field of [kind,carrierType,confirm]){field.addEventListener('input',event=>event.stopPropagation());field.addEventListener('change',()=>changed(group));}render(group);return group;
  }
  function refresh(){
    const boxes=rows(),ids=new Set(boxes.map(row=>row.id));for(const[id,group]of groups)if(!ids.has(id)){group.panel.remove();groups.delete(id);}for(const row of boxes){const group=groups.get(row.id)||add(row);group.panel.hidden=!enabled();}
    if(legacyLabel)legacyLabel.hidden=enabled();if(enabled()&&legacy&&legacy.value!=='own'){legacy.value='own';invalidatePackage?.();}
  }
  function validate(){
    if(!enabled())return true;refresh();const boxes=rows();for(const[index,row]of boxes.entries()){
      const group=groups.get(row.id);group.error.textContent='';const {sequenceNumber,...choice}=raw(group,index);
      try{normalizePackagingChoice({version:1,...choice});}catch(error){group.error.textContent=error.message;group.panel.open=true;group.error.focus();announce(error.message);return false;}
    }
    try{normalizePackagingDetails(read(),boxes.length);return true;}catch(error){announce(error.message);return false;}
  }
  for(const name of ['shipsimple:boxes-changed','shipsimple:state','shipsimple:manager'])document.addEventListener(name,()=>queueMicrotask(refresh));document.getElementById('mode-select')?.addEventListener('change',()=>queueMicrotask(refresh));
  document.getElementById('confirm-reset')?.addEventListener('click',()=>{for(const group of groups.values()){group.kind.value='box';group.confirm.checked=false;group.error.textContent='';group.panel.open=false;render(group);}queueMicrotask(refresh);});
  current={read,refresh,validate};refresh();return current;
}
