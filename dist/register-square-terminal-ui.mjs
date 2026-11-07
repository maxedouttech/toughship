import {formatMoney} from './quote-core.mjs';

const START_KEY='shipsimple-square-start-v1';
const UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const CLOSED=new Set(['canceled','cancelled']);
const WAITING=new Set(['starting','pending','in_progress','cancel_requested']);

export function readSquareStart(){
  try{
    const value=JSON.parse(sessionStorage.getItem(START_KEY)||'null');
    if(UUID.test(value?.cartId||'')&&UUID.test(value?.requestId||'')&&Number.isSafeInteger(value?.expectedRevision)&&value.expectedRevision>=0)return value;
  }catch{}
  return null;
}

export function saveSquareStart(value){
  try{if(value)sessionStorage.setItem(START_KEY,JSON.stringify(value));else sessionStorage.removeItem(START_KEY);}catch{}
}

export function activeSquarePayment(cart){
  const payment=cart?.squarePayment;
  return cart?.status==='open'&&payment?.id&&!CLOSED.has(payment.status)?payment:null;
}

export const squarePaymentWaiting=payment=>WAITING.has(payment?.status);

function el(tag,text,className){
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  if(className)node.className=className;
  return node;
}

function button(id,text,action,className){
  const control=el('button',text,className);
  control.id=id;
  control.type='button';
  control.dataset.registerFocus=id==='register-square-check'?'register-square-start':id;
  control.addEventListener('click',action);
  return control;
}

export function renderSquareTerminal({payment,uncertain,amountCents,deviceName,canStart,onStart,onCheck,onCancel}){
  const box=el('section',null,'register-square-terminal');
  box.id='register-square-terminal';
  box.setAttribute('aria-labelledby','register-square-title');
  const title=el('h4',payment||uncertain?'Square Terminal payment':'Card payment');
  title.id='register-square-title';
  box.append(title);
  const terminal=deviceName||'the Square Terminal';
  if(!payment&&!uncertain){
    box.append(el('p',`Send ${formatMoney(amountCents)} to ${terminal}.`,'field-hint'));
    const start=button('register-square-start','Pay by card',onStart,'secondary-button full-width');
    start.disabled=!canStart;
    box.append(start);
    return box;
  }

  const status=el('p',null,'register-square-status');
  status.id='register-square-status';
  status.setAttribute('role','status');
  const detail=el('p',null,'field-hint');
  if(uncertain&&!payment){
    status.textContent='The request needs a check';
    detail.textContent='Check the original request. If it hasn’t reached Square, this sends the same amount to the terminal.';
  }else if(payment.status==='cancel_requested'){
    status.textContent='Waiting for Square to confirm cancellation';
    detail.textContent='The sale stays locked until Square confirms the result.';
  }else if(squarePaymentWaiting(payment)){
    status.textContent=payment.status==='starting'?'Sending payment to Square':'Waiting for the customer';
    detail.textContent=`Ask the customer to follow the prompts on ${terminal}. The sale stays locked until Square confirms the result.`;
  }else{
    status.textContent='The payment needs a check';
    detail.textContent='Check the payment before collecting money again. If it still needs review, ask a supervisor to check Square.';
  }
  box.append(status,detail);
  const controls=el('div',null,'register-square-actions');
  controls.append(button('register-square-check','Check payment',onCheck,'secondary-button'));
  if(squarePaymentWaiting(payment)&&payment.status!=='cancel_requested')controls.append(button('register-square-cancel','Cancel card request',onCancel,'text-button'));
  box.append(controls);
  return box;
}
