import {resolveCatalogIdentifier} from './catalog-identifiers-core.mjs';
const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(css)n.className=css;return n;};
/** Selection only: scanning never posts stock or invents a case quantity. */
export function createPurchasingProductPicker({id,catalog,value='',onSelect,allowedIds}={}){
 const items=(catalog?.items||[]).filter(row=>row.trackStock&&['products','packing'].includes(row.category)&&(!allowedIds||allowedIds.includes(row.id)));
 const wrap=el('section',undefined,'ip-product-picker'),label=el('label','Scan a barcode or find a product','ip-field');
 const input=el('input'),selected=el('p',undefined,'ip-small'),list=el('div',undefined,'ip-product-results');
 input.id=id;input.type='search';input.autocomplete='off';input.placeholder='Scan barcode or type an item name';
 input.setAttribute('aria-label','Scan a barcode or find a product');
 input.setAttribute('aria-controls',id+'-results');
 list.id=id+'-results';list.setAttribute('role','group');list.setAttribute('aria-label','Matching stock products');
 selected.setAttribute('role','status');
 let itemId=value;
 const codeLabel=item=>item.barcode?'Barcode '+item.barcode:'No barcode saved';
 function set(id,{resolution=null,notify=false}={}){
  const item=items.find(row=>row.id===id);
  itemId=item?.id||'';
  selected.textContent=item?'Selected: '+item.name+' · '+codeLabel(item)+
   (resolution?.kind==='case'?' · approved case of '+resolution.unitsPerScan+' individual items':''):'Choose a saved stock product.';
  if(item){input.value=item.name;list.replaceChildren();}
  if(notify&&item)onSelect?.(item,resolution);
 }
 function render(){
  const text=input.value.trim();
  list.replaceChildren();
  if(!text)return [];
  // Resolve against the full catalog before restricting a delivery to its
  // outstanding items. A different product's barcode can be a substring.
  const resolved=resolveCatalogIdentifier(catalog,text);
  if(resolved.status==='blocked'){selected.textContent=resolved.message;return [];}
  let matches;
  const knownCode=resolved.status==='not_found'&&catalog?.identifierLookup?.codes?.some(row=>row.code===text);
  if(resolved.status==='matched'||knownCode){
   const item=items.find(row=>row.id===resolved.itemId);
   if(!item){
    selected.textContent=allowedIds?'This barcode is not on the remaining order. Check the product and order number.':'This barcode is not for a stocked product.';
    return [];
   }
   matches=[{item,resolution:resolved}];
  }else{
   const words=text.toLowerCase().split(/\s+/);
   matches=[];
   for(const item of items){
    const codes=(catalog?.identifierLookup?.codes||[]).filter(row=>row.itemId===item.id).map(row=>row.code);
    const searchable=[item.name,item.barcode,...codes].join(' ').toLowerCase();
    if(words.every(word=>searchable.includes(word)))matches.push({item,resolution:null});
    if(matches.length===12)break;
   }
  }
  for(const [index,{item,resolution}] of matches.entries()){
   const button=el('button',item.name,'ip-button');
   button.append(el('span',codeLabel(item)+(resolution?.kind==='case'?' · case of '+resolution.unitsPerScan:''),'ip-product-code'));
   button.type='button';button.dataset.productId=item.id;
   button.addEventListener('click',()=>set(item.id,{resolution,notify:true}));
   button.addEventListener('keydown',event=>{
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){
     event.preventDefault();
     const buttons=list.querySelectorAll('button');
     buttons[(index+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();
    }else if(event.key==='Escape'){
     event.preventDefault();list.replaceChildren();input.focus();
    }
   });
   list.append(button);
  }
  if(!matches.length)list.append(el('p','No stock product matches. Ask the owner to check its saved barcode or choose a different item.','ip-small'));
  return matches;
 }
 input.addEventListener('focus',()=>input.select());
 input.addEventListener('input',()=>{itemId='';selected.textContent='Choose a product from the matching list.';render();});
 input.addEventListener('keydown',event=>{
  if(event.key==='Enter'){
   event.preventDefault();event.stopPropagation();
   if(itemId){onSelect?.(items.find(row=>row.id===itemId),null);return;}
   const matches=render();
   if(matches.length===1)set(matches[0].item.id,{resolution:matches[0].resolution,notify:true});
   else list.querySelector('button')?.focus();
  }else if(event.key==='ArrowDown'){event.preventDefault();list.querySelector('button')?.focus();}
  else if(event.key==='Escape'&&list.childElementCount){event.preventDefault();list.replaceChildren();}
 });
 label.append(input);wrap.append(label,selected,list);set(value);return {wrap,input,get value(){return itemId;},set,focus:()=>input.focus()};
}
