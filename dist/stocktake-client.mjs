const clone=value=>value==null?value:structuredClone(value);
const fail=(code,message)=>{throw Object.assign(Error(message),{code});};
/** Volatile transport state only; business data lives in the protected count store. */
export function createStocktakeClient({api,identity}){
 let epoch=null,active=null,pending=null,busy=false,generation=0;
 const key=()=>JSON.stringify(identity()),current=()=>({session:clone(active),pending:clone(pending),busy});
 const same=(who,seq)=>{if(who!==key()||seq!==generation)fail('STOCKTAKE_EMPLOYEE_CHANGED','The employee changed. Your original saved count is kept.');};
 async function read(path){const who=key(),seq=generation,value=await api('/api/stocktakes'+path,undefined,'GET');same(who,seq);if(value?.epoch)epoch=value.epoch;return value;}
 async function send(action,payload,{retry=false}={}){
  if(busy)fail('STOCKTAKE_BUSY','Wait for the current count to save. Your typing stays here.');
  if(pending&&!retry)fail('STOCKTAKE_SAVE_UNCERTAIN','Check the original save before making another change.');
  const who=key(),seq=generation,request=retry?pending:{action,payload:clone(payload)};pending=request;busy=true;
  try{const result=await api('/api/stocktakes/'+request.action,request.payload);same(who,seq);pending=null;if(result?.epoch)epoch=result.epoch;if(result?.id&&result.revision)active=clone(result);else if(result.session)active=clone(result.session);return result;}
  catch(error){same(who,seq);if(error.status>=400&&error.status<500){pending=null;error.reviewRequired=true;}throw error;}
  finally{if(seq===generation)busy=false;}
 }
 return {
  current,read,
  async open(id){const s=await read('/'+id);active=clone(s);pending=null;return s;},
  async create(blind){return send('create',{epoch,requestId:crypto.randomUUID(),blind});},
  async claim(s){return send('claim',{epoch:s.epoch||epoch,requestId:crypto.randomUUID(),sessionId:s.id,expectedRevision:s.revision,confirmed:true});},
  mutate(action,extra={}){if(!active)fail('STOCKTAKE_NOT_OPEN','Open your saved count first.');return send(action,{epoch:active.epoch||epoch,requestId:crypto.randomUUID(),sessionId:active.id,expectedRevision:active.revision,leaseId:active.leaseId,...clone(extra)});},
  async recover(){
   if(!pending)return active;
   const original=clone(pending);
   if(original.action==='post'){
    const review=await read('/'+original.payload.sessionId+'/review');
    if(review.receipt)return send(original.action,original.payload,{retry:true});
    active=clone(review.session);pending=null;return {session:clone(active),needsReview:true};
   }
   try{const result=await read('/requests/'+original.payload.requestId);active=clone(result.result);pending=null;return active;}
   catch(error){if(error.status===404)return send(original.action,original.payload,{retry:true});throw error;}
  },
  reset(){generation++;epoch=null;active=null;pending=null;busy=false;}
 };
}
