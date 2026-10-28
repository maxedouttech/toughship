import {DISPLAY_PREFERENCES_KEY,normalizeDisplayPreferences,numberPadEligible,numberPadEdit} from './counter-preferences-core.mjs';

const element=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
export function initCounterPreferences({announce=()=>{}}={}){
  let preferences;try{preferences=normalizeDisplayPreferences(JSON.parse(localStorage.getItem(DISPLAY_PREFERENCES_KEY)||'{}'));}catch{preferences=normalizeDisplayPreferences();}
  let pad,field,buffer='',returnFocus,saveFailed=false,padEditing=false;
  const root=document.documentElement;
  const status=element('p','','display-preferences-status');status.id='display-preferences-status';status.setAttribute('role','status');
  function apply(){root.dataset.counterTheme=preferences.theme;root.dataset.counterLarge=String(preferences.largeText);root.dataset.counterShortcuts=String(preferences.shortcuts);if(!preferences.numberPad)closePad(false);}
  function save(){apply();try{localStorage.setItem(DISPLAY_PREFERENCES_KEY,JSON.stringify(preferences));saveFailed=false;}catch{saveFailed=true;}status.textContent=saveFailed?'This choice works now. This browser could not save it for next time.':'Saved on this browser. Your shipping details and prices have not changed.';}
  const section=element('section',undefined,'display-preferences');section.id='counter-display-preferences';section.setAttribute('aria-labelledby','display-preferences-title');const title=element('h3','Make this screen comfortable');title.id='display-preferences-title';section.append(title,element('p','Optional. Change these once; the counter remembers them on this browser.'));
  const theme=element('label','Screen colors');theme.htmlFor='counter-theme';const select=element('select');select.id='counter-theme';select.append(new Option('Light — current colors','light'),new Option('Dark — dim room','dark'));select.value=preferences.theme;select.addEventListener('change',()=>{preferences.theme=select.value;save();});theme.append(select);section.append(theme);
  for(const [key,id,label,copy] of [['largeText','counter-large-text','Make text and buttons larger','More room for reading and clicking.'],['numberPad','counter-enable-number-pad','Show a number pad for weights, sizes and prices','Click a number field, then use the large keys. Your regular keyboard still works.'],['shortcuts','counter-keyboard-shortcuts','Enable keyboard shortcuts','Optional for experienced staff. These never take payment or buy labels.']]){
    const wrapper=element('label',undefined,'display-preference-check'),input=element('input');input.type='checkbox';input.id=id;input.checked=preferences[key];const words=element('span');words.append(element('strong',label),element('small',copy));wrapper.append(input,words);input.addEventListener('change',()=>{preferences[key]=input.checked;save();});section.append(wrapper);
  }
  const keys=element('p','F1: Quick guide · Alt+N: New shipment · Alt+R: Register · Alt+H: Shipment history','display-shortcut-help');keys.id='display-shortcut-help';section.append(keys,status);document.getElementById('help-dialog')?.append(section);
  function closePad(focus=true,{discard=false}={}){const target=field;pad?.remove();pad=null;field=null;buffer='';if(!discard&&target?.isConnected&&!target.disabled&&!target.readOnly&&target.getClientRects().length)target.dispatchEvent(new Event('change',{bubbles:true}));if(focus&&!discard&&target?.isConnected&&target.getClientRects().length){returnFocus=target;target.focus();queueMicrotask(()=>{returnFocus=null;});}}
  function openPad(input){
    if(!preferences.numberPad||!numberPadEligible(input)||returnFocus===input)return;
    if(field===input&&pad?.isConnected)return;
    closePad(false);field=input;buffer=input.value;pad=element('section',undefined,'counter-number-pad');pad.id='counter-number-pad';pad.setAttribute('aria-label','Number pad');
    const heading=element('div',undefined,'counter-number-pad-heading');const label=input.labels?.[0]?.innerText?.replace(/\s+/g,' ').trim()||input.getAttribute('aria-label')||'Number';heading.append(element('strong',label.slice(0,90)));const done=element('button','Done');done.type='button';done.addEventListener('click',()=>closePad());heading.append(done);pad.append(heading);
    const preview=element('output',buffer||'0');preview.setAttribute('aria-live','polite');pad.append(preview);const grid=element('div',undefined,'counter-number-pad-keys');
    for(const [key,label] of [['7','7'],['8','8'],['9','9'],['4','4'],['5','5'],['6','6'],['1','1'],['2','2'],['3','3'],['.','.'],['0','0'],['backspace','⌫'],['clear','Clear number']]){
      const button=element('button',label);button.type='button';if(key==='backspace')button.setAttribute('aria-label','Delete last digit');if(key==='clear')button.className='number-pad-clear';if(key==='.'&&input.step==='1')button.disabled=true;
      button.addEventListener('pointerdown',event=>event.preventDefault());button.addEventListener('click',()=>{if(!field?.isConnected||field.disabled||field.readOnly){closePad(false);return;}buffer=numberPadEdit(buffer,key,{decimal:input.step!=='1',maxLength:input.maxLength>0?input.maxLength:20});input.value=buffer.endsWith('.')&&input.type==='number'?buffer.slice(0,-1):buffer;padEditing=true;try{input.dispatchEvent(new Event('input',{bubbles:true}));}finally{padEditing=false;}preview.textContent=buffer||'0';});grid.append(button);
    }pad.append(grid);(input.closest('dialog[open]')||document.body).append(pad);
  }
  document.addEventListener('focusin',event=>{if(pad?.contains(event.target))return;if(numberPadEligible(event.target))openPad(event.target);else if(pad)closePad(false);});
  document.addEventListener('input',event=>{if(event.target===field&&pad&&!padEditing){buffer=field.value;pad.querySelector('output').textContent=buffer||'0';}});
  // Programmatic edits fire input too; keep the decimal buffer while using the pad.
  document.addEventListener('keydown',event=>{
    if(pad&&event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();closePad();return;}
    if(!preferences.shortcuts||event.repeat||event.ctrlKey||event.metaKey||event.shiftKey)return;
    const typing=event.target?.closest?.('input,textarea,select,[contenteditable=true]'),modal=document.querySelector('dialog[open]');
    if(event.key==='F1'&&!modal){event.preventDefault();document.getElementById('help-button')?.click();return;}
    if(!event.altKey||typing||modal)return;
    const id={n:'station-new-shipment',r:'station-register',h:'station-history'}[event.key.toLowerCase()];const button=id&&document.getElementById(id);if(button&&!button.disabled){event.preventDefault();button.click();}
  },true);
  document.addEventListener('close',()=>{if(pad&&!field?.closest('dialog[open]')&&pad.closest('dialog'))closePad(false);},true);
  // A keypad is a temporary view of its field, including owner-only costs.
  // Discard it immediately whenever access changes or its source disappears.
  for(const event of ['shipsimple:manager','shipsimple:staff','shipsimple:state'])document.addEventListener(event,()=>closePad(false,{discard:true}),true);
  const visibilityObserver=new MutationObserver(()=>{if(pad&&(!field?.isConnected||field.disabled||field.readOnly||!field.getClientRects().length||field.closest('[hidden]')))closePad(false,{discard:true});});visibilityObserver.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','disabled','readonly','open','class','style']});
  window.addEventListener('storage',event=>{if(event.key!==DISPLAY_PREFERENCES_KEY)return;try{preferences=normalizeDisplayPreferences(JSON.parse(event.newValue||'{}'));apply();select.value=preferences.theme;for(const key of ['largeText','numberPad','shortcuts']){const input=section.querySelector(key==='largeText'?'#counter-large-text':key==='numberPad'?'#counter-enable-number-pad':'#counter-keyboard-shortcuts');input.checked=preferences[key];}}catch{announce('Screen choices could not be refreshed.');}});
  apply();return {open(){document.getElementById('help-button')?.click();section.scrollIntoView({block:'start'});select.focus();}};
}
