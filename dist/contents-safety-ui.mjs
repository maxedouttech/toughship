import {CONTENTS_SCREENING_CATEGORIES,CONTENTS_GUIDES,assertOrdinaryContents,contentsScreeningSummary} from './contents-safety-core.mjs';
import {icon} from './counter-icons.mjs';
const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(css)n.className=css;return n;};
let current;
export const getContentsScreeningInput=()=>current?.read();
export const getContentsDraftInput=()=>current?.readDraft();
export const applyContentsDraftInput=value=>current?.applyDraft(value);
export const validateContentsScreening=options=>current?.validate(options)??true;
const pictures={battery:'<rect x="3" y="6" width="16" height="13" rx="2"/><path d="M19 10h3v5h-3M6 12h5m-2.5-2.5v5M14 12h2"/>',spray:'<path d="M8 8h9v13H8ZM9 8V4h7v4M10 4V2h8M18 3l3-1m-3 3 3 1M10 12h5m-5 4h5"/>',flame:'<path d="M12 2c2 6 7 7 7 13a7 7 0 0 1-14 0c0-3 2-5 4-7 0 3 1 4 2 4 2-2 2-5 1-10Z"/>',cold:'<path d="M12 1v22M2.5 6.5l19 11m-19 0 19-11M8 3l4 4 4-4M8 21l4-4 4 4M3 11l5-1-1-5m14 6-5-1 1-5M3 13l5 1-1 5m14-6-5 1 1 5"/>',leaf:'<path d="M21 3C5 1 1 8 5 15s16 3 16-12ZM4 21l12-12M9 16l-1-5m5 1 5 1"/>',medical:'<rect x="3" y="6" width="18" height="15" rx="2"/><path d="M8 6V2h8v4m-4 4v7m-3.5-3.5h7"/>',restricted:'<path d="m12 2 9 4v6c0 5-5 8-9 10-4-2-9-5-9-10V6Z"/><path d="M12 6v8m0 3h.1"/>'};
function picture(kind){const n=document.createElementNS('http://www.w3.org/2000/svg','svg');n.setAttribute('viewBox','0 0 24 24');n.setAttribute('aria-hidden','true');n.classList.add('csf-picture');n.innerHTML=pictures[kind]||pictures.restricted;return n;}
export function initContentsSafety({getContext=()=>({})}={}){
 if(current)return current;const anchor=document.getElementById('international-note');if(!anchor)return {read:()=>undefined,validate:()=>true};
 const section=el('section',undefined,'contents-safety');section.id='contents-safety';section.setAttribute('aria-labelledby','contents-safety-title');
 const heading=el('div',undefined,'csf-heading'),title=el('h3','What is inside?');title.id='contents-safety-title';heading.append(icon('shield',28),title);section.append(heading,el('p','Ask the shipper about batteries, sprays, perfume, chemicals, dry ice, food, medicine or other restricted items before buying postage.','csf-help'));
 const actions=el('div',undefined,'csf-actions'),ordinary=el('button','Ordinary items','csf-choice'),review=el('button','Check a restricted item','csf-choice'),unsure=el('button','I’m not sure','csf-choice');ordinary.id='contents-ordinary';review.id='contents-review';unsure.id='contents-unsure';
 for(const button of [ordinary,review,unsure]){button.type='button';button.setAttribute('aria-pressed','false');actions.append(button);}section.append(actions);
 const choices=el('fieldset',undefined,'csf-categories');choices.hidden=true;choices.append(el('legend','Choose anything that may be inside'));const checks=new Map();
 for(const item of CONTENTS_SCREENING_CATEGORIES){const label=el('label',undefined,'csf-category'),input=el('input'),text=el('span');input.type='checkbox';input.value=item.id;input.id='contents-category-'+item.id;text.append(el('strong',item.label),el('small',item.examples));label.append(input,picture(item.picture),text);choices.append(label);checks.set(item.id,input);}
 section.append(choices);
 const result=el('div',undefined,'csf-result');result.id='contents-screening-status';result.setAttribute('role','status');result.setAttribute('aria-live','polite');result.hidden=true;section.append(result);
 const guidance=el('div',undefined,'csf-guidance');guidance.hidden=true;guidance.append(el('strong','Pause automatic shipping for this package.'),el('p','A trained person must check the exact item, carrier, destination, packaging and account approval. A warning sticker does not make an item safe or accepted.'));
 const websites=el('button','Use carrier websites','secondary-button');websites.type='button';websites.id='contents-use-websites';websites.addEventListener('click',()=>{const mode=document.getElementById('mode-select');if(mode){mode.value='manual';mode.dispatchEvent(new Event('change',{bubbles:true}));}document.querySelector('.carriers-panel')?.scrollIntoView({block:'nearest'});});guidance.append(websites);
 const links=el('details',undefined,'csf-links');links.append(el('summary','Open official carrier & safety guidance'));for(const item of CONTENTS_GUIDES){const a=el('a',item.label+' ↗');a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';links.append(a);}guidance.append(links);section.append(guidance);
 const error=el('p',undefined,'field-error');error.id='contents-screening-error';error.tabIndex=-1;error.setAttribute('role','alert');section.append(error);anchor.before(section);
 let answer;
 function read(){if(!answer)return undefined;return {version:1,answer,categories:[...checks].filter(([,input])=>input.checked).map(([id])=>id),confirmed:true};}
 function render(){for(const[button,value]of [[ordinary,'ordinary'],[review,'review'],[unsure,'unsure']])button.setAttribute('aria-pressed',String(answer===value));choices.hidden=answer!=='review';const summary=contentsScreeningSummary(read());result.hidden=!answer;result.dataset.state=summary.status;result.replaceChildren(el('strong',summary.label),el('span',summary.detail));guidance.hidden=!answer||answer==='ordinary';websites.hidden=!getContext()?.automatic;}
 function changed(){error.textContent='';render();section.dispatchEvent(new Event('input',{bubbles:true}));document.dispatchEvent(new CustomEvent('shipsimple:contents-screening',{detail:{ordinaryConfirmed:answer==='ordinary',reviewRequired:!!answer&&answer!=='ordinary'}}));}
 ordinary.addEventListener('click',()=>{answer='ordinary';for(const input of checks.values())input.checked=false;changed();});review.addEventListener('click',()=>{answer='review';changed();});unsure.addEventListener('click',()=>{answer='unsure';for(const input of checks.values())input.checked=false;changed();});
 choices.addEventListener('change',()=>{answer='review';changed();});
 function validate({automatic=getContext()?.automatic===true}={}){error.textContent='';if(!automatic||!answer)return true;try{assertOrdinaryContents(read());return true;}catch(e){error.textContent=e.message;error.focus();return false;}}
 document.addEventListener('shipsimple:state',render);document.getElementById('mode-select')?.addEventListener('change',render);document.getElementById('confirm-reset')?.addEventListener('click',()=>{answer=undefined;for(const input of checks.values())input.checked=false;error.textContent='';render();});
 function readDraft(){return {version:1,answer:['review','unsure'].includes(answer)?answer:'',categories:[...checks].filter(([,input])=>input.checked).map(([id])=>id)};}
 function applyDraft(value){answer=value?.categories?.length?'review':['review','unsure'].includes(value?.answer)?value.answer:undefined;for(const[id,input]of checks)input.checked=value?.categories?.includes(id)===true;error.textContent='';render();document.dispatchEvent(new CustomEvent('shipsimple:contents-screening',{detail:{ordinaryConfirmed:false,reviewRequired:!!answer}}));}
 current={read,readDraft,applyDraft,validate,refresh:render};render();return current;
}
