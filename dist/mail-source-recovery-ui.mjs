import {privateViewIdentity,privateViewCurrent} from './private-view-scope.mjs';

// Recovery reads an existing original receipt. It never creates a sale, opens
// a payment cart, repeats a payment, or links a charge merely by looking at it.
export function createMailSourceRecovery({api,getContext,openRegister,dialog}={}){
 const views=new Set(),events=['shipsimple:state','shipsimple:staff','shipsimple:manager'];
 const current=(identity,box)=>dialog.open&&box.isConnected&&privateViewCurrent(getContext()?.state,identity,{capability:'counter',owner:getContext()?.state?.manager?.unlocked===true});
 const element=(tag,text)=>{const value=document.createElement(tag);if(text!==undefined)value.textContent=text;return value;};
 const button=(text,fn)=>{const value=element('button',text);value.type='button';value.className='ms-button';value.addEventListener('click',fn);return value;};
 function mask(){for(const view of views){if(!view.box.isConnected){clearTimeout(view.timer);views.delete(view);continue;}if(!current(view.identity,view.box)){clearTimeout(view.timer);view.sequence++;view.box.replaceChildren();view.box.hidden=true;views.delete(view);}}}
 for(const event of events)document.addEventListener(event,mask);dialog.addEventListener('close',mask);
 function create(charge){
  const box=element('section');box.className='ms-payment-check';box.dataset.originalPayment=charge.id;
  const view={box,identity:privateViewIdentity(getContext()?.state),sequence:0,timer:null};views.add(view);const deadline=()=>{clearTimeout(view.timer);if(!box.isConnected)return;const state=getContext()?.state,ends=[state?.staff?.current?.expiresAt,...(state?.manager?.unlocked?[state.manager.expiresAt]:[])].filter(Number.isFinite),next=ends.length?Math.min(...ends):null;if(next!==null)view.timer=setTimeout(()=>{mask();if(views.has(view))deadline();},Math.min(2147483647,Math.max(1,next-Date.now()+1)));};queueMicrotask(deadline);
  const status=element('p'),actions=element('div');actions.className='ms-actions';box.append(status,actions);
  const valid=()=>current(view.identity,box),fresh=async()=>{if(!valid())return false;const state=await api('/api/session',undefined,'GET');const accepted=valid()&&privateViewCurrent(state,view.identity,{capability:'counter',owner:getContext()?.state?.manager?.unlocked===true});if(!accepted){view.sequence++;clearTimeout(view.timer);box.replaceChildren();box.hidden=true;views.delete(view);}return accepted;};
  const openReceipt=saleId=>async()=>{if(!valid())return;const original=++view.sequence;try{if(typeof openRegister!=='function')throw Error('The Register is unavailable in this window.');if(!await fresh()||original!==view.sequence)return;await openRegister({saleId,returnLabel:'Return to the original mail-service charge'});}catch(error){if(original===view.sequence&&valid())status.textContent='The original receipt could not be opened. Keep this charge here; use Find original payment to check the same saved receipt again. No new payment was taken. '+(error?.message||'Reconnect this register, then try again.');}};
  const lookup=button('Find original payment',async()=>{
   if(!valid())return;const sequence=++view.sequence;lookup.disabled=true;status.textContent='Checking saved receipts…';actions.replaceChildren(lookup);
   try{
    const proof=await api('/api/register/source/mail-services/'+encodeURIComponent(charge.id)+'/payment',undefined,'GET');
    if(sequence!==view.sequence||!valid())return;
    if(!proof?.saleId){status.textContent='No saved receipt was found for this exact charge. If a payment was interrupted, check Saved sales before taking any more money.';return;}
    status.textContent='Original receipt '+(proof.receiptNumber||proof.saleId)+(proof.requiresReview?' needs owner review. Keep the package here; do not collect payment again.':'. Looking it up does not record or repeat payment.');
    actions.append(button('Open original receipt',openReceipt(proof.saleId)));
    if(charge.status==='pending'&&proof.paid===true&&proof.requiresReview!==true){
     const link=button('Record this original payment',async()=>{
      if(!valid())return;const original=++view.sequence;link.disabled=true;status.textContent='Checking and recording this exact saved payment…';
      try{if(!await fresh()||original!==view.sequence)return;await api('/api/mail-services/charges/'+encodeURIComponent(charge.id)+'/confirm-payment',{saleId:proof.saleId});if(original!==view.sequence||!valid())return;status.textContent='Original payment recorded. Use “Check latest payment status” below to update the package or mailbox. No new payment was taken.';actions.replaceChildren(button('Open original receipt',openReceipt(proof.saleId)));}
      catch(error){if(original===view.sequence&&valid())status.textContent='The original payment needs checking. Do not pay again. '+(error?.message||'Find the same original receipt again.');}
      finally{if(original===view.sequence&&valid()&&link.isConnected)link.disabled=false;}
     });actions.append(link);
    }
   }catch(error){if(sequence===view.sequence&&valid())status.textContent='The original payment could not be checked. Keep the package here; do not collect payment again. '+(error?.message||'Ask the owner to check Saved sales.');}
   finally{if(sequence===view.sequence&&valid())lookup.disabled=false;}
  });actions.append(lookup);return box;
 }
 return {create,mask};
}
