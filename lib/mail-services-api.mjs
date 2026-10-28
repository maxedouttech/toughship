import path from 'node:path';
import {createMailServices,MailServicesError} from './mail-services.mjs';
import {createMailServicesStore} from './mail-services-store.mjs';
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};

export function createMailServicesApi({store,security,mailServicesStore,memory=false,cipher,restrictPermissions=true,now=Date.now,validatePaidSource}={}){
  let pending;
  const getStore=()=>pending??=(async()=>createMailServices(mailServicesStore||await createMailServicesStore({directory:store.directory?path.join(store.directory,'mail-services'):undefined,memory,cipher,restrictPermissions}),{now,timeZone:()=>store.read().settings.origin?.timeZone||'America/Los_Angeles',validatePaidSource}))();
  const manager=session=>session?.managerUnlocked===true;
  return {getStore,publicState:async()=>(await getStore()).publicState(),getChargeForSale:async payload=>(await getStore()).getChargeForSale(payload),async handle(req,res,url,session,payload={}){
    if(!url.pathname.startsWith('/api/mail-services'))return false;
    const route=url.pathname,method=req.method,service=await getStore(),isManager=manager(session);
    const ownerNow=()=>{security.requireManager(session);return session.counterPermissionCheckNow?.('owner');};
    if(method==='GET'&&route==='/api/mail-services')return send(res,200,service.dashboard({manager:isManager}));
    if(method==='GET'&&route==='/api/mail-services/notifications')return send(res,200,service.notifications());
    const record=route.match(/^\/api\/mail-services\/(packages|leases)\/([a-f0-9-]{36})(?:\/([a-z-]+))?$/i);
    if(method==='GET'&&record&&!record[3])return send(res,200,record[1]==='packages'?service.packageDetail(record[2]):service.leaseDetail(record[2],{manager:isManager}));
    if(method!=='POST')throw new MailServicesError('MAIL_SERVICE_ROUTE_NOT_FOUND','This mail-service action was not found.',404);
    security.assertMutation(req,session);security.rateLimit(session,'mail-services-action',{limit:100,windowMs:60000});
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
