import path from 'node:path';
import {createMailServices,MailServicesError} from './mail-services.mjs';
import {createMailServicesStore} from './mail-services-store.mjs';
import {stationFromSession} from './station-context.mjs';
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};

export function createMailServicesApi({store,security,mailServicesStore,memory=false,cipher,restrictPermissions=true,now=Date.now,validatePaidSource,validatePaidSources}={}){
  let pending;
  const getStore=()=>pending??=(async()=>createMailServices(mailServicesStore||await createMailServicesStore({directory:store.directory?path.join(store.directory,'mail-services'):undefined,memory,cipher,restrictPermissions}),{now,timeZone:()=>store.read().settings.origin?.timeZone||'America/Los_Angeles',validatePaidSource,validatePaidSources}))();
  const manager=session=>session?.managerUnlocked===true;
  function finalRead(session){if(typeof session?.counterPermissionCheckNow==='function'){const checked=session.counterPermissionCheckNow('counter');if(checked&&typeof checked.then==='function'){checked.catch?.(()=>{});throw new MailServicesError('MAIL_SERVICE_ACCESS_REQUIRED','Sign in again before opening this mailbox.',401);}}let currentManager=false;try{security.requireManager(session);currentManager=manager(session);}catch{}return currentManager;}
  function wallRead(session){stationFromSession(session);if(typeof session?.counterPermissionCheckNow==='function'){const checked=session.counterPermissionCheckNow('counter');if(checked&&typeof checked.then==='function'){checked.catch?.(()=>{});throw new MailServicesError('MAIL_SERVICE_ACCESS_REQUIRED','Sign in again before opening the mailbox wall.',401);}if(!checked||!(checked.kind==='disabled'&&checked.authenticated===false||['owner','staff'].includes(checked.kind)&&checked.authenticated===true))throw new MailServicesError('MAIL_SERVICE_ACCESS_REQUIRED','Sign in again before opening the mailbox wall.',401);}else if(typeof session?.counterPermissionCheck==='function')throw new MailServicesError('MAIL_SERVICE_ACCESS_REQUIRED','Reopen the mailbox wall to check your access.',401);const main=store.read();if(main.maintenanceRestorePending||main.restoreReviewRequired)throw new MailServicesError('MAILBOX_WALL_RECOVERY_REQUIRED','Finish the owner’s recovery review before opening the mailbox wall.',409);}
  return {getStore,publicState:async()=>(await getStore()).publicState(),getChargeForSale:async payload=>{const service=await getStore(),charge=service.snapshot().charges.find(item=>item.id===payload.sourceId);if(charge&&charge.kind!=='storage')await service.reconcileLeasePayments(charge.recordId);return service.getChargeForSale(payload);},async handle(req,res,url,session,payload={}){
    if(!url.pathname.startsWith('/api/mail-services'))return false;
    const route=url.pathname,method=req.method,service=await getStore(),isManager=manager(session);
    const ownerNow=()=>{security.requireManager(session);return session.counterPermissionCheckNow?.('owner');};
    if(method==='GET'&&route==='/api/mail-services/mailbox-wall'){wallRead(session);const result=await service.mailboxWall();wallRead(session);return send(res,200,result);}
    if(method==='GET'&&route==='/api/mail-services')return send(res,200,service.dashboard({manager:isManager}));
    if(method==='GET'&&route==='/api/mail-services/notifications')return send(res,200,service.notifications());
    const record=route.match(/^\/api\/mail-services\/(packages|leases)\/([a-f0-9-]{36})(?:\/([a-z-]+))?$/i);
    if(method==='GET'&&record&&!record[3]){if(record[1]==='packages')return send(res,200,service.packageDetail(record[2]));await service.reconcileLeasePayments(record[2]);return send(res,200,service.leaseDetail(record[2],{manager:finalRead(session)}));}
    if(method!=='POST')throw new MailServicesError('MAIL_SERVICE_ROUTE_NOT_FOUND','This mail-service action was not found.',404);
    security.assertMutation(req,session);security.rateLimit(session,route==='/api/mail-services/search'?'mail-services-search':'mail-services-action',{limit:100,windowMs:60000});
    if(route==='/api/mail-services/mailbox-wall'){wallRead(session);security.requireManager(session);const saved=await service.saveMailboxWall(payload,{authorize:ownerNow});ownerNow();wallRead(session);const result=await service.mailboxWall();ownerNow();wallRead(session);return send(res,200,{...result,repeated:saved.repeated});}
    if(route==='/api/mail-services/search')return send(res,200,service.search({...payload,manager:isManager}));
    if(route==='/api/mail-services/settings'){security.requireManager(session);return send(res,200,{settings:await service.saveSettings(payload,{authorize:ownerNow})});}
    if(route==='/api/mail-services/mailboxes'){security.requireManager(session);return send(res,200,{mailbox:await service.saveMailbox(payload,{authorize:ownerNow})});}
    if(route==='/api/mail-services/mailboxes/batch'){security.requireManager(session);return send(res,200,await service.addMailboxBatch(payload,{authorize:()=>{security.requireManager(session);return session.counterPermissionCheckNow?.('owner');}}));}
    if(route==='/api/mail-services/mailboxes/change'){security.requireManager(session);return send(res,200,await service.changeMailboxDetails(payload,{authorize:()=>{security.requireManager(session);return session.counterPermissionCheckNow?.('owner');}}));}
    if(route==='/api/mail-services/rate-plans'){security.requireManager(session);return send(res,200,{ratePlan:await service.saveRatePlan(payload,{authorize:ownerNow})});}
    if(route==='/api/mail-services/packages')return send(res,200,{package:await service.receive(payload)});
    if(route==='/api/mail-services/leases')return send(res,200,await service.createLease(payload));
    if(record){const[,type,key,action]=record;if(type==='packages'){
      if(action==='prepare-pickup')return send(res,200,await service.preparePickup(key,payload));
      if(action==='pickup')return send(res,200,{package:await service.pickup(key,payload)});
      if(action==='correct'){security.requireManager(session);return send(res,200,{package:await service.correctPackage(key,payload)});}
    }else{
      if(action==='renew')return send(res,200,await service.renewLease(key,payload));
      if(action==='compliance'){security.requireManager(session);return send(res,200,{lease:await service.saveCompliance(key,payload)});}
      if(action==='close'){security.requireManager(session);return send(res,200,{lease:await service.closeLease(key,payload)});}
    }}
    const charge=route.match(/^\/api\/mail-services\/charges\/([a-f0-9-]{36})\/(confirm-payment|waive)$/i);
    if(charge){if(charge[2]==='waive'){security.requireManager(session);return send(res,200,{charge:await service.waiveCharge(charge[1],payload)});}return send(res,200,{charge:await service.confirmChargePayment(charge[1],payload)});}
    throw new MailServicesError('MAIL_SERVICE_ROUTE_NOT_FOUND','This mail-service action was not found.',404);
  }};
}
