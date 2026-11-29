import {formatMoney,parseMoneyToCents} from './quote-core.mjs';
import {calculateBoxDimWeight} from './dim-weight-core.mjs';
import {renderPackingBenchSlipHtml} from './packing-slip-core.mjs';
import {getPackingSelection} from './packing-state.mjs';
// Shared DOM access only: quoting modules consume the same ordered box list.
const $=id=>document.getElementById(id);
const FIELDS=['weightLb','weightOz','length','width','height','declaredValue'];
for(const name of FIELDS.filter(name=>name!=='declaredValue'))$(name).step='any';
const extra=[];
let nextKey=2;
const node=(tag,text,css)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(css)el.className=css;return el;};
const first=node('fieldset',undefined,'package-box');first.id='box-1';
first.append(node('legend','Box 1','box-legend'));
const measurements=document.querySelector('.measurements');measurements.before(first);first.append(measurements);
const declared=$('declaredValue').closest('label');declared.classList.add('box-value');declared.childNodes[0].textContent='Declared value for this box (USD) ';first.append(declared);
const firstDim=node('div',undefined,'box-dim-summary');firstDim.id='box-1-dim';firstDim.setAttribute('role','status');firstDim.hidden=true;first.append(firstDim);
const group=node('div',undefined,'package-boxes');group.id='package-boxes';first.before(group);group.append(first);
const controls=node('div',undefined,'package-box-controls'),add=node('button','+ Add another box','secondary-button');add.id='add-package-box';add.type='button';
const same=node('button','+ Add same-size box','secondary-button');same.id='add-same-size-box';same.type='button';same.disabled=true;same.setAttribute('aria-describedby','same-size-box-hint');
const benchSlip=node('button','Print packing slip','secondary-button');benchSlip.id='print-packing-bench-slip';benchSlip.type='button';benchSlip.title='Print a 4 × 6 packing-bench work ticket for the back table';
const summary=node('span','1 box · one recipient','box-count');summary.id='package-count';summary.setAttribute('role','status');
const hint=node('p','Each box needs its own packed weight and outside size. All boxes use the same recipient, ship date and service.','field-hint');
const sameHint=node('span','Same size copies Box 1 measurements only. Weigh each new box.','field-hint');sameHint.id='same-size-box-hint';hint.append(document.createTextNode(' '),sameHint);
const error=node('p',undefined,'field-error');error.id='packages-error';error.setAttribute('role','alert');controls.append(add,same,benchSlip,summary);group.after(controls,hint,error);
benchSlip.addEventListener('click',()=>{
  const packing=getPackingSelection?.()||{packingLines:[]};
  const html=renderPackingBenchSlipHtml({
    businessName:$('business-name-badge')?.textContent?.trim()||document.title.split('—')[0].trim()||'ShipSimple',
    recipient:{name:$('counter-recipient-name')?.value?.trim()||'',city:$('destinationCity')?.value?.trim()||'',state:$('destinationState')?.value?.trim()||'',postalCode:$('destination')?.value?.trim()||'',country:$('country')?.value||''},
    packages:getPackageInputs(),
    packingLines:packing.packingLines||[],
  });
  const win=window.open('','shipsimple-packing-slip','width=440,height=640');
  if(!win)return;
  win.document.open();win.document.write(html);win.document.close();
  win.focus();setTimeout(()=>{try{win.print();}catch{}},150);
});

export function getPackageInputs(){return [Object.fromEntries(FIELDS.map(key=>[key,$(key).value.trim()])),...extra.map(box=>Object.fromEntries(FIELDS.map(key=>[key,box.inputs[key].value.trim()])))];}
export function packageCount(){return extra.length+1;}
export function packageLabel(count=packageCount()){return `${count} box${count===1?'':'es'}`;}
export function packageDetailsLines(packages=getPackageInputs()){return packages.map((box,index)=>`Box ${index+1}: ${box.weightLb||0} lb ${box.weightOz||0} oz · ${box.length} × ${box.width} × ${box.height} inches${box.declaredValue?` · declared value ${formatMoney(parseMoneyToCents(box.declaredValue))}`:''}`);}
export function packageField(path){const match=/^packages\.(\d+)\.(\w+)$/.exec(path);return match?(Number(match[1])===0?$(match[2]):extra[Number(match[1])-1]?.inputs[match[2]]):$(path);}
export function showPackageErrors(errors={}){error.textContent=errors.packages||'';for(const box of extra)for(const[key,input]of Object.entries(box.inputs)){const message=errors[`packages.${extra.indexOf(box)+1}.${key}`]||'';box.errors[key].textContent=message;input.setAttribute('aria-invalid',String(Boolean(message)));}for(const key of FIELDS){const message=errors[`packages.0.${key}`];if(message){$(key+'-error').textContent=message;$(key).setAttribute('aria-invalid','true');}}}
function renderBoxDim(container,box){
  if(!container)return;
  const info=calculateBoxDimWeight(box);
  if(!info){container.hidden=true;container.replaceChildren();return;}
  container.hidden=false;container.replaceChildren();
  const line=node('span',`DIM weight: ${info.upsFedexDimLb} lb (UPS/FedEx)${info.uspsDimLb?` · ${info.uspsDimLb} lb (USPS)`:''} · L+girth: ${info.lengthPlusGirth}"${info.actualLb>0?` · Billable: ${info.billableUpsFedexLb} lb`:''}`,'box-dim-metrics');
  container.append(line);
  for(const w of info.warnings)container.append(node('small',w.text,'box-dim-note is-'+w.level));
}
function refreshDimSummaries(){
  const all=getPackageInputs();
  renderBoxDim(firstDim,all[0]);
  extra.forEach((box,index)=>renderBoxDim(box.dim,all[index+1]));
}
const canCopySize=()=>['length','width','height'].every(name=>$(name).value.trim()&&Number.isFinite(Number($(name).value))&&Number($(name).value)>0&&Number($(name).value)<=1000);
function refreshSame(){same.disabled=add.disabled||!canCopySize();refreshDimSummaries();}
function changed(){summary.textContent=`${packageLabel()} · one recipient`;add.disabled=packageCount()>=20;refreshSame();document.dispatchEvent(new CustomEvent('shipsimple:boxes-changed'));}
function addBox({copySize=false}={}){
  if(packageCount()>=20)return;
  const key=nextKey++,row=node('fieldset',undefined,'package-box'),legend=node('legend',`Box ${packageCount()+1}`,'box-legend');row.id=`box-${key}`;row.append(legend);
  const tools=node('div',undefined,'box-tools'),copy=node('button','Use Box 1 size','text-button'),remove=node('button','Remove box','text-button');copy.type=remove.type='button';tools.append(copy,remove);row.append(tools);
  const copiedMeasurements=measurements.cloneNode(true),copiedValue=declared.cloneNode(true),dim=node('div',undefined,'box-dim-summary'),inputs={},errors={};dim.id=`box-${key}-dim`;dim.setAttribute('role','status');dim.hidden=true;row.append(copiedMeasurements,copiedValue,dim);
  for(const name of FIELDS){
    const owner=name==='declaredValue'?copiedValue:copiedMeasurements,input=owner.querySelector(`#${name}`),message=owner.querySelector(`#${name}-error`);input.id=`box-${key}-${name}`;input.name=input.id;input.dataset.boxField=name;input.value='';input.removeAttribute('aria-invalid');message.id=input.id+'-error';message.textContent='';input.setAttribute('aria-describedby',message.id);inputs[name]=input;errors[name]=message;
  }
  const box={row,legend,inputs,errors,dim};extra.push(box);group.append(row);
  copy.addEventListener('click',()=>{for(const name of ['length','width','height'])inputs[name].value=$(name).value;changed();document.dispatchEvent(new CustomEvent('shipsimple:box-size-copied'));inputs.weightLb.focus();});
  remove.addEventListener('click',()=>{const index=extra.indexOf(box);extra.splice(index,1);row.remove();extra.forEach((item,index)=>item.legend.textContent=`Box ${index+2}`);changed();add.focus();});
  if(copySize)for(const name of ['length','width','height'])inputs[name].value=$(name).value;
  row.addEventListener('input',changed);changed();inputs.weightLb.focus();
}
add.addEventListener('click',addBox);
same.addEventListener('click',()=>{if(!same.disabled&&canCopySize())addBox({copySize:true});});
group.addEventListener('input',refreshSame);
for(const name of ['shipsimple:state','shipsimple:box-size-copied','shipsimple:fast-counter-ready'])document.addEventListener(name,()=>queueMicrotask(refreshSame));
export function resetPackages(){for(const box of extra)box.row.remove();extra.length=0;showPackageErrors();changed();}
/** Recover editable typing, including incomplete measurements, without rating it. */
export function replacePackageDraftInputs(packages){
  if(!Array.isArray(packages)||packages.length<1||packages.length>20||packages.some(box=>!box||typeof box!=='object'||Array.isArray(box)||Object.keys(box).some(key=>!FIELDS.includes(key))||FIELDS.some(key=>typeof(box[key]??'')!=='string'||String(box[key]??'').length>32)))throw Error('This shipment draft has unsupported box details.');
  for(const box of extra)box.row.remove();extra.length=0;
  for(let index=1;index<packages.length;index++)addBox();
  packages.forEach((box,index)=>{const inputs=index===0?Object.fromEntries(FIELDS.map(key=>[key,$(key)])):extra[index-1].inputs;for(const key of FIELDS)inputs[key].value=box[key]||'';});
  showPackageErrors();changed();
}
/** Replace only measurements after an explicit carrier review, retaining each existing Box N value. */
export function replacePackageMeasurements(packages){
  if(!Array.isArray(packages)||packages.length<1||packages.length>20)throw Error('Use between one and twenty reviewed boxes.');
  const fields=['weightLb','weightOz','length','width','height'];
  for(const box of packages)if(!box||fields.some(key=>typeof box[key]!=='number'||!Number.isFinite(box[key])||box[key]<0||!/^\d+(?:\.\d{1,6})?$/.test(String(box[key])))||box.weightOz>=16||box.weightLb+box.weightOz/16<=0||box.weightLb+box.weightOz/16>10000||['length','width','height'].some(key=>box[key]<=0||box[key]>1000))throw Error('Check the reviewed box weights and sizes.');
  const previous=getPackageInputs();
  for(const box of extra)box.row.remove();extra.length=0;
  for(let index=1;index<packages.length;index++)addBox();
  packages.forEach((box,index)=>{const inputs=index===0?Object.fromEntries(FIELDS.map(key=>[key,$(key)])):extra[index-1].inputs;for(const key of fields)inputs[key].value=String(box[key]);inputs.declaredValue.value=previous[index]?.declaredValue||'';});
  showPackageErrors();changed();
}
$('confirm-reset').addEventListener('click',resetPackages);
