import path from 'node:path';
import {pickupDraftSubmissionFingerprint} from './pickup-scan.mjs';
import {stationFromSession} from './station-context.mjs';
import {createWorkDraftsStore} from './work-drafts-store.mjs';
import {createWorkDrafts,validateWorkDraftActor,workDraftActorBinding,WorkDraftError,draftFail,draftKind,draftPermission,draftKeys,WORK_DRAFT_LIMITS} from './work-drafts.mjs';
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
export function createWorkDraftsApi({store,security,workDraftsStore,memory=false,cipher,restrictPermissions=true,now=Date.now}={}){
 if(!store||!security)throw TypeError('Draft work needs local storage and counter security.');let pending;
 const getStore=()=>pending??=(async()=>createWorkDrafts(workDraftsStore||await createWorkDraftsStore({directory:store.directory?path.join(store.directory,'work-drafts'):undefined,memory,cipher,restrictPermissions}),{now}))();
 function access(session,permission='counter'){
  if(typeof session?.workDraftActorNow!=='function')draftFail('WORK_DRAFT_ACCESS_REQUIRED','Sign in again before opening private draft work.',401);
  if(permission==='owner')security.requireManager(session);const raw=session.workDraftActorNow(permission);if(raw&&typeof raw.then==='function'){raw.catch?.(()=>{});draftFail('WORK_DRAFT_ACCESS_REQUIRED','The draft access check must finish before continuing.',401);}const actor=validateWorkDraftActor(raw),binding=workDraftActorBinding(actor);
  return {actor,authorizeNow(required=permission){if(required==='owner')security.requireManager(session);const current=session.workDraftActorNow(required);if(current&&typeof current.then==='function'){current.catch?.(()=>{});draftFail('WORK_DRAFT_ACCESS_REQUIRED','The draft access check must finish before saving.',401);}if(workDraftActorBinding(validateWorkDraftActor(current))!==binding)draftFail('WORK_DRAFT_EMPLOYEE_CHANGED','The person using this register changed. Reopen your saved typing.',401);return current;},targetNow:typeof session.workDraftTargetNow==='function'?id=>session.workDraftTargetNow(id):undefined,verifyResultNow:typeof session.workDraftResultNow==='function'?value=>session.workDraftResultNow(value):undefined};
 }
 return {getStore,async captureCarrierPickupGuard(reference,session,expected){const context=access(session,'counter'),service=await getStore();context.authorizeNow('counter');return service.captureEditingGuard(reference,context,{kind:'carrier_pickup',matches:data=>data.pendingCommit?.requestId===expected.requestId&&data.pendingCommit?.contentFingerprint===expected.contentFingerprint&&pickupDraftSubmissionFingerprint(data,reference.draftId)===expected.contentFingerprint});},async captureEditingGuard(reference,session,expected){const context=access(session,'counter'),service=await getStore();context.authorizeNow('counter');return service.captureEditingGuard(reference,context,{kind:'mail_pickup',matches:data=>data.pendingPickupRequestId===expected.requestId&&JSON.stringify(data.packageIds)===JSON.stringify(expected.packageIds)&&JSON.stringify(data.scanReferences)===JSON.stringify(expected.scanReferences)&&data.pickedUpBy===expected.pickedUpBy});},async handle(req,res,url,session,payload={}){
  if(url.pathname!=='/api/work-drafts'&&!url.pathname.startsWith('/api/work-drafts/'))return false;
  try{
   const method=req.method,route=url.pathname;let permission='counter';if(method==='POST'&&['/api/work-drafts/handover','/api/work-drafts/prune'].includes(route))permission='owner';else if(method==='POST'&&['/api/work-drafts/save','/api/work-drafts/claim'].includes(route))permission=draftPermission(payload.kind);else if(method==='GET'&&route==='/api/work-drafts/list'&&url.searchParams.has('kind'))permission=draftPermission(url.searchParams.get('kind'));else if(method==='GET'&&['/api/work-drafts/capacity','/api/work-drafts/recovery'].includes(route))permission='owner';
   if(method==='GET'&&route==='/api/work-drafts/capacity'){
    if([...url.searchParams.keys()].length)draftFail('WORK_DRAFT_INVALID','Open saved draft space without filters.');
    const check=()=>{security.requireManager(session);stationFromSession(session);if(typeof session.workDraftCapacityOwnerNow==='function'){const value=session.workDraftCapacityOwnerNow();if(value&&typeof value.then==='function'){value.catch?.(()=>{});draftFail('WORK_DRAFT_ACCESS_REQUIRED','The owner check must finish before reviewing saved draft space.',401);}if(value===false)draftFail('WORK_DRAFT_ACCESS_REQUIRED','Unlock owner settings to review saved draft space.',401);}};
    check();const service=await getStore();check();const state=service.read(),time=now(),prunableClosedCount=state.closed.filter(row=>row.updatedAt<time-WORK_DRAFT_LIMITS.closedRetentionMs).length;return send(res,200,{epoch:state.epoch,...service.storageMetrics(),eligibleClosedBefore:Math.max(0,time-WORK_DRAFT_LIMITS.closedRetentionMs),prunableClosed:prunableClosedCount,prunableClosedCount});
   }
   const context=access(session,permission),service=await getStore();context.authorizeNow(permission);
   if(method==='GET'){
    if(route==='/api/work-drafts/recovery'){if([...url.searchParams.keys()].length)draftFail('WORK_DRAFT_INVALID','Open the recovery list without filters.');return send(res,200,service.recoveryList(context));}
    if(route==='/api/work-drafts'||route==='/api/work-drafts/list'){if([...url.searchParams.keys()].some(k=>!['kind','includeExpired'].includes(k))||url.searchParams.getAll('kind').length>1||url.searchParams.getAll('includeExpired').length>1||url.searchParams.has('includeExpired')&&!['0','1'].includes(url.searchParams.get('includeExpired')))draftFail('WORK_DRAFT_INVALID','Choose current drafts or include your older drafts.');return send(res,200,service.list({kind:url.searchParams.get('kind')||undefined,includeExpired:url.searchParams.get('includeExpired')==='1'},context));}
    const request=route.match(/^\/api\/work-drafts\/requests\/([a-f0-9-]{36})$/);if(request)return send(res,200,service.request(request[1],context));
    const draft=route.match(/^\/api\/work-drafts\/([a-f0-9-]{36})$/);if(draft)return send(res,200,service.get(draft[1],context));
   }
   if(method!=='POST')draftFail('WORK_DRAFT_ROUTE_NOT_FOUND','This saved draft action was not found.',404);
   security.assertMutation(req,session);security.rateLimit(session,'work-drafts',{limit:240,windowMs:60000});
   if(store.read().maintenanceRestorePending)draftFail('WORK_DRAFT_RESTORE_PENDING','Restart ShipSimple to finish the staged recovery before editing drafts.',409);
   const actions={claim:'claim',save:'save',discard:'discard',complete:'complete',handover:'handover',prune:'prune'},name=actions[route.slice('/api/work-drafts/'.length)];if(!name)draftFail('WORK_DRAFT_ROUTE_NOT_FOUND','This saved draft action was not found.',404);
   return send(res,200,await service[name](payload,context));
  }catch(error){if(error instanceof WorkDraftError||error?.name==='WorkDraftError')return send(res,error.status||400,{error:error.message,code:error.code});throw error;}
 }};
}
