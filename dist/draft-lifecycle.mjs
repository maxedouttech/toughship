/** Give private typing one bounded chance to finish saving before a deliberate
 * employee change. A failed/offline save must never prevent a secure lock. */
export async function flushPrivateDraftsBeforeEmployeeChange({timeoutMs=2500,announce=()=>{}}={}){
 const pending=[];let accepting=true,timer;
 document.dispatchEvent(new CustomEvent('shipsimple:before-employee-change',{detail:{waitUntil(value){if(accepting)pending.push(Promise.resolve(value));}}}));accepting=false;
 if(!pending.length)return {saved:true,timedOut:false};
 const result=await Promise.race([Promise.allSettled(pending).then(values=>({saved:values.every(value=>value.status==='fulfilled'&&value.value!==false),timedOut:false})),new Promise(resolve=>{timer=setTimeout(()=>resolve({saved:false,timedOut:true}),Math.max(100,Math.min(2500,timeoutMs)));})]);clearTimeout(timer);
 if(!result.saved)announce('Some latest typing was not confirmed saved. The register will still lock.');return result;
}
