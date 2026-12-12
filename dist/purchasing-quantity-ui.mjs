import {purchasingCount,countSummary} from './purchasing-quantity-core.mjs';
const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(css)n.className=css;return n;};
export function createPurchasingQuantity({id,catalog,itemId,receiving=false,value,quantity=receiving?'':1,onChange}={}){
 const wrap=el('section',undefined,'ip-count-editor'),fields={},summary=el('p',undefined,'ip-count-summary');summary.setAttribute('role','status');summary.setAttribute('aria-live','polite');let selectedItem=itemId;
 function field(key,label,{options,value='',required=true}={}){const w=el('label',undefined,'ip-field'),name=el('span',label),input=el(options?'select':'input');input.id=id+'-'+key;if(options)for(const[v,text]of options)input.append(new Option(text,v));else{input.type='number';input.min='0';input.step='1';input.max='1000000';input.inputMode='numeric';}input.value=value;input.required=required&&(!receiving||!!options);w.append(name,input);fields[key]={wrap:w,input};wrap.append(w);return fields[key];}
 const mode=field('mode',receiving?'How did this delivery arrive?':'How many are you ordering?',{options:[['units','Individual items'],['cases','Cases with an approved barcode']],value:value?.mode||'units'}),arrived=field('arrived',receiving?'All individual items that arrived':'Individual items to order',{value:value?.arrivedUnits??quantity}),code=field('code','Approved case barcode',{options:[['','Choose a reviewed case barcode']],value:''}),cases=field('cases',receiving?'Full cases that arrived':'Full cases to order',{value:value?.caseCount??(receiving?'':1)}),loose=field('loose',receiving?'Loose individual items that arrived':'Extra individual items to order',{value:value?.looseUnits??0}),damage=field('damaged','Damaged individual items — part of this delivery, not added',{value:value?.damagedUnits??0});if(!receiving)damage.input.value=0;
 function available(){return (catalog?.identifierLookup?.codes||[]).filter(row=>row.itemId===selectedItem&&row.kind==='case'&&row.unitsPerScan>=2);}
 function refreshCases(selected=value?.caseCode||''){const rows=available();code.input.replaceChildren(new Option('Choose a reviewed case barcode',''));for(const row of rows)code.input.append(new Option(row.code+' · '+row.unitsPerScan+' individual items per case',row.code));code.input.value=rows.some(row=>row.code===selected)?selected:'';}
 function number(input){const text=input.value.trim();if(receiving&&text==='')return 0;if(!/^(?:0|[1-9]\d*)$/.test(text))throw Error('Enter a whole count for every visible quantity.');return Number(text);}
 function evidence(){if(mode.input.value==='units')return purchasingCount({version:1,mode:'units',arrivedUnits:number(arrived.input),damagedUnits:receiving?number(damage.input):0});const current=available().find(row=>row.code===code.input.value);if(!current)throw Error('Choose a current approved case barcode. If it is unavailable, count the actual individual items instead.');return purchasingCount({version:1,mode:'cases',caseCode:current.code,caseCount:number(cases.input),looseUnits:number(loose.input),damagedUnits:receiving?number(damage.input):0,unitsPerCase:current.unitsPerScan,aliasId:current.aliasId,resolutionFingerprint:current.resolutionFingerprint});}
 function sync(){const caseMode=mode.input.value==='cases';for(const[key,visible]of [['arrived',!caseMode],['code',caseMode],['cases',caseMode],['loose',caseMode],['damaged',receiving]]){fields[key].wrap.hidden=!visible;fields[key].input.disabled=!visible;}try{const count=evidence();summary.textContent=receiving?countSummary(count):count.arrivedUnits+(count.arrivedUnits===1?' individual item to order':' individual items to order')+(caseMode?' ('+count.caseCount+' × '+count.unitsPerCase+' + '+count.looseUnits+')':'');summary.classList.remove('ip-warning');}catch(error){summary.textContent=error.message;summary.classList.add('ip-warning');}}
 refreshCases();wrap.append(summary);wrap.addEventListener('input',()=>{sync();onChange?.();});wrap.addEventListener('change',()=>{sync();onChange?.();});sync();
 return {wrap,evidence,raw:()=>({mode:mode.input.value,arrivedUnits:arrived.input.value,caseCode:code.input.value,caseCount:cases.input.value,looseUnits:loose.input.value,damagedUnits:damage.input.value}),restore(raw){if(!raw)return;mode.input.value=raw.mode||'units';arrived.input.value=raw.arrivedUnits??'';cases.input.value=raw.caseCount??'';loose.input.value=raw.looseUnits??0;damage.input.value=receiving?raw.damagedUnits??0:0;refreshCases(raw.caseCode);sync();},setItem(next,{resolution}={}){
   const same=next===selectedItem;
   const caseCode=resolution?.kind==='case'?resolution.code:'';
   // Re-finding the same product is navigation, not a request to replace the
   // quantity. A different product must not inherit either hidden input mode.
   if(same&&(!caseCode||(mode.input.value==='cases'&&code.input.value===caseCode)))return;
   selectedItem=next;
   if(!same){
    arrived.input.value=receiving?'':1;
    damage.input.value=0;
   }
   if(!same||code.input.value!==caseCode){
    cases.input.value=receiving?'':1;
    loose.input.value=0;
   }
   refreshCases(caseCode);
   mode.input.value=caseCode?'cases':'units';
   sync();onChange?.();
  },focus(){(mode.input.value==='cases'?cases.input:arrived.input).focus();}};
}
