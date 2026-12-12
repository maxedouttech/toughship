import {USD_CASH_DENOMINATIONS,cashDenominationBreakdown} from './cash-denominations-core.mjs';
import {formatMoney,parseMoneyToCents} from './quote-core.mjs';

// One current form owns these quantities. Nothing is stored outside its DOM.
export function createCashDenominationCalculator({document:doc=globalThis.document,countField,isCurrent,blockedReason,onUse}){
  if(!doc||typeof isCurrent!=='function'||typeof blockedReason!=='function'||typeof onUse!=='function')throw new TypeError('A cash calculator needs its current form callbacks.');
  const el=(tag,text,css)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;if(css)node.className=css;return node;};
  const root=el('details',undefined,'register-cash-calculator register-no-print');root.id='register-cash-calculator';
  root.append(el('summary','Bills & coins (optional)'));
  const help=el('p','Enter quantities. Press Enter to move to the next one. Only “Use this total” fills Cash counted.','field-hint');help.id='register-cash-calculator-help';
  const grid=el('div',undefined,'register-cash-denominations'),fields=[],groups=new Map();
  const subtotals={};
  for(const [kind,title] of [['bill','Bills'],['coin','Coins']]){
    const group=el('fieldset'),legend=el('legend');
    const subtotal=subtotals[kind]=el('strong',formatMoney(0));
    subtotal.id='register-cash-'+kind+'-total';
    legend.append(el('span',title),subtotal);
    group.append(legend);
    groups.set(kind,group);
    grid.append(group);
  }
  for(const row of USD_CASH_DENOMINATIONS){
    const label=el('label',undefined,'register-cash-denomination'),field=el('input');field.id='register-cash-quantity-'+row.id;field.type='text';field.inputMode='numeric';field.pattern='[0-9]*';field.maxLength=9;field.autocomplete='off';field.spellcheck=false;field.placeholder='0';
    field.setAttribute('aria-label','Number of '+formatMoney(row.cents)+' '+(row.kind==='bill'?'bills':'coins'));field.setAttribute('aria-describedby',help.id);label.htmlFor=field.id;
    label.append(el('span',formatMoney(row.cents)+' '+row.kind),field);groups.get(row.kind).append(label);fields.push(field);
  }
  const footer=el('div',undefined,'register-cash-calculator-footer'),totalBox=el('div'),total=el('output',formatMoney(0));total.id='register-cash-calculator-total';total.setAttribute('aria-live','polite');
  totalBox.append(el('span','Calculator total'),total);const use=el('button','Use this total','secondary-button');use.id='register-cash-use-total';use.type='button';use.disabled=true;footer.append(totalBox,use);
  const message=el('p',undefined,'register-cash-calculator-message');message.id='register-cash-calculator-message';message.setAttribute('role','status');message.hidden=true;
  const comparison=el('p','','register-cash-comparison register-no-print');
  comparison.id='register-cash-comparison';
  comparison.setAttribute('role','status');
  comparison.hidden=true;
  root.append(help,grid,footer,message);
  let retired=false, copiedTotal=false;
  const synchronous=result=>{if(result&&typeof result.then==='function'){Promise.resolve(result).catch(()=>{});return false;}return result;};
  const current=()=>{if(retired||!root.isConnected)return false;try{return synchronous(isCurrent())===true;}catch{return false;}};
  const say=text=>{message.textContent=text;message.hidden=!text;};
  function compare(text=''){
    comparison.hidden=!text;
    comparison.textContent=text;
  }
  function showTotals(value){
    subtotals.bill.textContent=value?formatMoney(value.billCents):'—';
    subtotals.coin.textContent=value?formatMoney(value.coinCents):'—';
    total.textContent=value?formatMoney(value.totalCents):'—';
  }
  function dispose(){
    retired=true;
    root.open=false;
    countField?.removeEventListener('input',refresh);
    for(const field of fields){
      field.value='';
      field.disabled=true;
      field.removeAttribute('aria-invalid');
    }
    use.disabled=true;
    showTotals(null);
    compare();
    say('Reopen the cash drawer to use the calculator.');
  }
  function refresh(){
    if(!current()){dispose();return false;}
    let reason;try{const value=synchronous(blockedReason());reason=typeof value==='string'?value:value===null||value===undefined?'':'Finish the current drawer action first.';}catch{reason='Check the current cash drawer before using this total.';}
    for(const field of fields){
      field.removeAttribute('aria-invalid');
      field.setAttribute('aria-describedby',help.id);
    }
    const values=fields.map(field=>field.value);
    const entered=values.some(value=>value.trim()!=='');
    const counted=countField?.value.trim()||'';
    const manual=parseMoneyToCents(counted);
    let amount;
    compare();
    try{
      amount=cashDenominationBreakdown(values);
      showTotals(amount);
    }catch(error){
      showTotals(null);
      total.textContent='Check quantities';
      const invalid=fields[error.index];
      invalid?.setAttribute('aria-invalid','true');
      invalid?.setAttribute('aria-describedby',message.id);
      use.disabled=true;
      say(error.message);
      if(copiedTotal&&!reason)compare('Check the bill and coin quantities. Cash counted has not been updated.');
      return null;
    }
    if(!reason && !entered && counted)reason='Enter a quantity before replacing Cash counted. For an empty drawer, enter 0.';
    if(!reason && entered && manual!==null && manual!==amount.totalCents)
      compare('Cash counted is '+formatMoney(manual)+'. Bills and coins add up to '+formatMoney(amount.totalCents)+
        '. Use the calculator total or check the manual amount before saving.');
    use.disabled=!!reason;
    say(reason||'');
    return reason?null:amount;
  }
  countField?.addEventListener('input',refresh);
  fields.forEach((field,index)=>{
    field.addEventListener('input',refresh);
    field.addEventListener('keydown',event=>{
      if(event.key!=='Enter'||event.isComposing)return;
      event.preventDefault();
      event.stopPropagation();
      if(!current())return;
      refresh();
      const invalid=fields.find(node=>node.hasAttribute('aria-invalid'));
      const next=event.shiftKey?fields[index-1]:fields[index+1]||use;
      (invalid||next)?.focus();
    });
  });
  root.addEventListener('toggle',()=>{if(root.open)refresh();});
  use.addEventListener('click',event=>{
    event.preventDefault();
    const amount=refresh();
    if(!amount)return;
    // Recheck after validation; the callback is a trusted synchronous field copy.
    if(!current()){dispose();return;}let copied;try{copied=synchronous(onUse(amount.totalCents));}catch{copied=false;}
    copiedTotal=copied===true;
    if(!current()){dispose();return;}if(copied!==true){refresh();return;}say('Total copied. Check the cash counted amount, then save the count.');
  });
  return {element:root,comparison,refresh,dispose};
}
