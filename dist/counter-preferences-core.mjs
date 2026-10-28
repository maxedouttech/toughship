export const DISPLAY_PREFERENCES_KEY='shipsimple-counter-display-v1';
export function normalizeDisplayPreferences(value){
  return {theme:value?.theme==='dark'?'dark':'light',largeText:value?.largeText===true,numberPad:value?.numberPad===true,shortcuts:value?.shortcuts===true};
}
export function numberPadEligible(input){
  if(!input||input.tagName!=='INPUT'||input.disabled||input.readOnly||!['number','text'].includes(input.type))return false;
  if(/pin|password|secret|phone|postal|zip|card|terminal|security|tracking|ticket|receipt/i.test([input.id,input.name,input.autocomplete,input.getAttribute('aria-label')].join(' ')))return false;
  return input.type==='number'||input.inputMode==='decimal';
}
export function numberPadEdit(buffer,key,{decimal=true,maxLength=20}={}){
  let value=String(buffer||'');
  if(key==='clear')return '';
  if(key==='backspace')return value.slice(0,-1);
  if(key==='.'&&decimal&&!value.includes('.'))return value?value+'.':'0.';
  if(!/^\d$/.test(key)||value.length>=maxLength)return value;
  return value==='0'?key:value+key;
}
