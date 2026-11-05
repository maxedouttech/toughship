// Private draft transport. It deliberately has no browser-storage or UI side effects.
const clone=value=>value===undefined?undefined:structuredClone(value);
const problem=(code,message,status=409)=>Object.assign(Error(message),{code,status});
export function createWorkDraftClient({api,kind,identity=()=>null}={}){
  if(typeof api!=='function'||!['shipment','customer_import','inventory_import','identifier_import','mail_pickup','carrier_pickup'].includes(kind))throw TypeError('Choose a supported private draft.');
  let epoch=null,draft=null,pending=null,generation=0,running=null,binding=null,blocked=false,flushHandler=null;
  const who=()=>{const value=identity();return typeof value==='string'?value:JSON.stringify(value);};
  const current=()=>clone({epoch,draft,pending,blocked,busy:!!running});
  function check(){if(binding!==null&&binding!==who())throw problem('WORK_DRAFT_EMPLOYEE_CHANGED','Sign in with your name to continue your private draft.',401);}
  async function exclusive(work){if(running)throw problem('WORK_DRAFT_BUSY','Your draft is still saving. Please wait a moment.');const seq=generation,person=who();const task=(async()=>{check();const value=await work();if(seq!==generation||person!==who())throw problem('WORK_DRAFT_EMPLOYEE_CHANGED','Your private draft is hidden after changing employees.',401);return value;})();running=task;try{return await task;}finally{if(running===task)running=null;}}
  function accept(response,operation){epoch=response.epoch??epoch;const receipt=response.receipt;if(!receipt)throw problem('WORK_DRAFT_RESPONSE_INVALID','The saved-draft reply was incomplete. Check your saved draft before continuing.',502);if(response.draft)draft=clone(response.draft);else if(draft)draft={...draft,...receipt,id:receipt.draftId,data:operation.action==='save'?clone(operation.payload.data):draft.data};if(['complete','discard'].includes(operation.action))draft=null;pending=null;blocked=false;return clone(response);}
  function guard(operation){if(operation.generation!==generation||operation.person!==who())throw problem('WORK_DRAFT_EMPLOYEE_CHANGED','Your private draft is hidden after changing employees.',401);check();}
  async function send(operation){try{const response=await api('/api/work-drafts/'+operation.action,operation.payload,'POST');guard(operation);return accept(response,operation);}catch(error){if(operation.generation===generation&&operation.person===who()&&error?.status&&error.status<500)blocked=true;throw error;}}
  function prepare(action,extra={}){check();if(pending)throw problem('WORK_DRAFT_SAVE_UNCERTAIN','Check the previous draft save before saving more changes.');if(!epoch)throw problem('WORK_DRAFT_LIST_REQUIRED','Show your saved drafts before continuing.');if(blocked)throw problem('WORK_DRAFT_REVIEW_REQUIRED','Show the latest draft before saving again.');const payload={epoch,requestId:crypto.randomUUID(),...extra};if(action!=='claim'){if(!draft)throw problem('WORK_DRAFT_CLAIM_REQUIRED','Continue your draft before saving.');Object.assign(payload,{draftId:draft.id,expectedRevision:draft.revision,leaseId:draft.leaseId});}pending={action,payload:clone(payload),generation,person:who()};return pending;}
  const client={
    current,
    async list({includeExpired=false}={}){return exclusive(async()=>{const operation={generation,person:who()},response=await api('/api/work-drafts/list?kind='+kind+'&includeExpired='+(includeExpired?'1':'0'),undefined,'GET');guard(operation);epoch=response.epoch;return clone(response);});},
    async claim(metadata=null,{confirmed=false,resumeExpired=false}={}){return exclusive(async()=>{if(binding===null)binding=who();const operation=prepare('claim',{kind,...(metadata?{draftId:metadata.id,expectedRevision:metadata.revision,...(metadata.leaseId?{leaseId:metadata.leaseId}:{}),confirmed:confirmed===true,...(resumeExpired?{resumeExpired:true}:{})}:{})});return send(operation);});},
    async save(data){return exclusive(async()=>{const operation=prepare('save',{kind,data:clone(data)});return send(operation);});},
    async discard(){return exclusive(()=>send(prepare('discard',{confirmed:true})));},
    async complete(result){return exclusive(()=>send(prepare('complete',{confirmed:true,result:clone(result)})));},
    async recover(){return exclusive(async()=>{if(!pending)return null;const operation=clone(pending),response=await api('/api/work-drafts/requests/'+encodeURIComponent(operation.payload.requestId),undefined,'GET');guard(operation);if(operation.action==='claim'){const full=await api('/api/work-drafts/'+encodeURIComponent(response.receipt.draftId),undefined,'GET');guard(operation);return accept({...response,draft:full.draft,epoch:full.epoch??response.epoch},operation);}return accept(response,operation);});},
    async retry(){return exclusive(async()=>{if(!pending)throw problem('WORK_DRAFT_NO_PENDING_SAVE','There is no unfinished draft save to check.');if(blocked)throw problem('WORK_DRAFT_REVIEW_REQUIRED','Show the latest draft before saving again.');return send(clone(pending));});},
    setFlushHandler(handler){flushHandler=typeof handler==='function'?handler:null;},
    async flush(){if(running)await running;if(flushHandler)return flushHandler();return current();},
    reset(){generation++;epoch=null;draft=null;pending=null;binding=null;blocked=false;running=null;},
  };
  return client;
}
