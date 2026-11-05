import {USD_CASH_DENOMINATIONS,cashDenominationTotal} from './cash-denominations-core.mjs';
import {formatMoney} from './quote-core.mjs';

// One current form owns these quantities. Nothing is stored outside its DOM.
export function createCashDenominationCalculator({document:doc=globalThis.document,isCurrent,blockedReason,onUse}){
  if(!doc||typeof isCurrent!=='function'||typeof blockedReason!=='function'||typeof onUse!=='function')throw new TypeError('A cash calculator needs its current form callbacks.');
  const el=(tag,text,css)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;if(css)node.className=css;return node;};
  const root=el('details',undefined,'register-cash-calculator register-no-print');root.id='register-cash-calculator';
  root.append(el('summary','Bills & coins (optional)'));
  const help=el('p','Count each bill and coin, then use the total to fill the cash counted amount.','field-hint');help.id='register-cash-calculator-help';
  const grid=el('div',undefined,'register-cash-denominations'),fields=[],groups=new Map();
  for(const[kind,title]of [['bill','Bills'],['coin','Coins']]){const group=el('fieldset');group.append(el('legend',title));groups.set(kind,group);grid.append(group);}
  for(const row of USD_CASH_DENOMINATIONS){
    const label=el('label',undefined,'register-cash-denomination'),field=el('input');field.id='register-cash-quantity-'+row.id;field.type='text';field.inputMode='numeric';field.pattern='[0-9]*';field.maxLength=9;field.autocomplete='off';field.spellcheck=false;field.placeholder='0';
    field.setAttribute('aria-label','Number of '+formatMoney(row.cents)+' '+(row.kind==='bill'?'bills':'coins'));field.setAttribute('aria-describedby',help.id);label.htmlFor=field.id;
    label.append(el('span',formatMoney(row.cents)+' '+row.kind),field);groups.get(row.kind).append(label);fields.push(field);
  }
  const footer=el('div',undefined,'register-cash-calculator-footer'),totalBox=el('div'),total=el('output',formatMoney(0));total.id='register-cash-calculator-total';total.setAttribute('aria-live','polite');
  totalBox.append(el('span','Calculator total'),total);const use=el('button','Use this total','secondary-button');use.id='register-cash-use-total';use.type='button';use.disabled=true;footer.append(totalBox,use);
  const message=el('p',undefined,'register-cash-calculator-message');message.id='register-cash-calculator-message';message.setAttribute('role','status');message.hidden=true;
  root.append(help,grid,footer,message);let retired=false;
  const synchronous=result=>{if(result&&typeof result.then==='function'){Promise.resolve(result).catch(()=>{});return false;}return result;};
  const current=()=>{if(retired||!root.isConnected)return false;try{return synchronous(isCurrent())===true;}catch{return false;}};
  const say=text=>{message.textContent=text;message.hidden=!text;};
  function dispose(){retired=true;root.open=false;for(const field of fields){field.value='';field.disabled=true;field.removeAttribute('aria-invalid');}use.disabled=true;total.textContent='—';say('Reopen the cash drawer to use the calculator.');}
  function refresh(){
    if(!current()){dispose();return false;}
    let reason;try{const value=synchronous(blockedReason());reason=typeof value==='string'?value:value===null||value===undefined?'':'Finish the current drawer action first.';}catch{reason='Check the current cash drawer before using this total.';}
    for(const field of fields)field.removeAttribute('aria-invalid');
    try{total.textContent=formatMoney(cashDenominationTotal(fields.map(field=>field.value)));}
    catch(error){total.textContent='Check quantities';if(Number.isInteger(error.index))fields[error.index]?.setAttribute('aria-invalid','true');use.disabled=true;say(error.message);return false;}
    use.disabled=!!reason;say(reason||'');return !reason;
  }
  for(const field of fields)field.addEventListener('input',refresh);
  root.addEventListener('toggle',()=>{if(root.open)refresh();});
  use.addEventListener('click',event=>{
    event.preventDefault();if(!refresh())return;
    const cents=cashDenominationTotal(fields.map(field=>field.value));
    // Recheck after validation; the callback is a trusted synchronous field copy.
    if(!current()){dispose();return;}let copied;try{copied=synchronous(onUse(cents));}catch{copied=false;}
    if(!current()){dispose();return;}if(copied!==true){refresh();return;}say('Total copied. Check the cash counted amount, then save the count.');
  });
  return {element:root,refresh,dispose};
}
