import {pickupPackageIds} from '../dist/mail-pickup-bundle-core.mjs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createMailServices,MailServicesError} from './mail-services.mjs';
import {createMailServicesStore} from './mail-services-store.mjs';
import {stationFromSession} from './station-context.mjs';
import {createSquareMailboxBillingReader} from './square-mailbox-billing.mjs';
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};

export function createMailServicesApi({store,security,mailServicesStore,memory=false,cipher,restrictPermissions=true,now=Date.now,validatePaidSource,validatePaidSources,sourceAdmission,preparePickupDraftGuard,fetchImpl=fetch,practice,getServiceTaxNow}={}){
  let pending;
  const getStore=()=>pending??=(async()=>createMailServices(mailServicesStore||await createMailServicesStore({directory:store.directory?path.join(store.directory,'mail-services'):undefined,memory,cipher,restrictPermissions}),{now,timeZone:()=>store.read().settings.origin?.timeZone||'America/Los_Angeles',validatePaidSource,validatePaidSources}))();
  const manager=session=>session?.managerUnlocked===true;
  function finalRead(session){session?.privateOutputAssertNow?.();if(typeof session?.counterPermissionCheckNow==='function'){const checked=session.counterPermissionCheckNow('counter');if(checked&&typeof checked.then==='function'){checked.catch?.(()=>{});throw new MailServicesError('MAIL_SERVICE_ACCESS_REQUIRED','Sign in again before opening this mailbox.',401);}}let currentManager=false;try{security.requireManager(session);currentManager=manager(session);}catch{}return currentManager;}
  function wallRead(session){session?.privateOutputAssertNow?.();stationFromSession(session);if(typeof session?.counterPermissionCheckNow==='function'){const checked=session.counterPermissionCheckNow('counter');if(checked&&typeof checked.then==='function'){checked.catch?.(()=>{});throw new MailServicesError('MAIL_SERVICE_ACCESS_REQUIRED','Sign in again before opening the mailbox wall.',401);}if(!checked||!(checked.kind==='disabled'&&checked.authenticated===false||['owner','staff'].includes(checked.kind)&&checked.authenticated===true))throw new MailServicesError('MAIL_SERVICE_ACCESS_REQUIRED','Sign in again before opening the mailbox wall.',401);}else if(typeof session?.counterPermissionCheck==='function')throw new MailServicesError('MAIL_SERVICE_ACCESS_REQUIRED','Reopen the mailbox wall to check your access.',401);const main=store.read();if(main.maintenanceRestorePending||main.restoreReviewRequired)throw new MailServicesError('MAILBOX_WALL_RECOVERY_REQUIRED','Finish the owner’s recovery review before opening the mailbox wall.',409);}
  return {getStore,publicState:async()=>(await getStore()).publicState(),getChargeForSale:async payload=>{const service=await getStore(),charge=service.snapshot().charges.find(item=>item.id===payload.sourceId);if(charge&&charge.kind!=='storage')await service.reconcileLeasePayments(charge.recordId);return service.getChargeForSale(payload);},async handle(req,res,url,session,payload={}){
    if(!url.pathname.startsWith('/api/mail-services'))return false;
    session?.privateOutputAssertNow?.();const route=url.pathname,method=req.method,isManager=manager(session);let ownerOutput=isManager;const requireOwner=()=>{session?.privateOutputAssertNow?.(true);ownerOutput=true;security.requireManager(session);};const service=await getStore();session?.privateOutputAssertNow?.();
    const reply=(status,value)=>{session?.privateOutputAssertNow?.(ownerOutput);return send(res,status,value);};
    const ownerNow=()=>{requireOwner();return session.counterPermissionCheckNow?.('owner');};
    const admitted=(options,work)=>sourceAdmission?sourceAdmission.withMail({session,...options},work):work({authorizeNow:options.authorizeNow});
    const billing=route.match(/^\/api\/mail-services\/leases\/([a-f0-9-]{36})\/square-billing(?:-(review|check|link|unlink))?$/);
    if(billing){
      const [,leaseId,action]=billing;
      ownerNow();
      const data=store.read();
      if(practice||data.maintenanceRestorePending||data.restoreReviewRequired||data.rescueReviewRequired)throw new MailServicesError('RENTAL_SQUARE_RECOVERY_REQUIRED','Finish store recovery before checking Square billing.',409);
      const {lease,plan,link}=service.squareBillingContext(leaseId);
      if(method==='GET'&&!action)return reply(200,{link});
      if(method!=='POST'||!action)throw new MailServicesError('MAIL_SERVICE_ROUTE_NOT_FOUND','This mailbox billing action was not found.',404);
      security.assertMutation(req,session);
      security.rateLimit(session,'mailbox-square-billing',{limit:20,windowMs:60000});
      if(action==='link'&&lease.squareBilling?.some(row=>row.requestId===payload.requestId))return reply(200,{link:await service.saveSquareBilling(leaseId,payload,{authorizeNow:ownerNow})});
      if(action==='unlink'&&lease.squareBilling?.some(row=>row.unlinked?.requestId===payload.requestId))return reply(200,{link:await service.unlinkSquareBilling(leaseId,payload,{authorizeNow:ownerNow})});
      const taxNow=await getServiceTaxNow?.(),taxRate=taxNow?.()??null;
      const reader=createSquareMailboxBillingReader({fetchImpl,configurationNow:()=>store.read().squareTerminal,authorizeNow:ownerNow,now});
      if(action==='review'||action==='link'){
        if(link)throw new MailServicesError('RENTAL_SQUARE_ALREADY_LINKED','This rental already has a Square subscription.',409);
        if(lease.status!=='active')throw new MailServicesError('RENTAL_NOT_ACTIVE','Open an active paid rental before linking Square billing.',409);
        const review=await reader.preview(payload.subscriptionId,lease,plan,taxRate);
        if(action==='review')return reply(200,{review});
        const expectedRental=createHash('sha256').update(JSON.stringify({lease,plan})).digest('hex');
        return reply(200,{link:await admitted({leaseIds:[leaseId],authorizeNow:ownerNow},async checks=>{
          await service.reconcileLeasePayments(leaseId);
          return service.saveSquareBilling(leaseId,payload,{review,expectedRental,authorizeNow:()=>{
            checks.authorizeNow();
            if(taxNow?.()!==taxRate)throw new MailServicesError('SQUARE_MAILBOX_TAX_MISMATCH','The store’s Services tax changed. Review the subscription again.',409);
            return ownerNow();
          }});
        })});
      }
      if(!link)throw new MailServicesError('RENTAL_SQUARE_NOT_LINKED','This rental has no linked Square subscription.',409);
      const status=await reader.status(link.terms,taxRate);
      if(action==='check')return reply(200,{status});
      return reply(200,{link:await admitted({leaseIds:[leaseId],authorizeNow:ownerNow},checks=>service.unlinkSquareBilling(leaseId,payload,{status,expectedLink:link.requestId,authorizeNow:()=>{checks.authorizeNow();return ownerNow();}}))});
    }
    const pickupRequest=route.match(/^\/api\/mail-services\/pickups\/requests\/([a-f0-9-]{36})$/);if(method==='GET'&&pickupRequest)return reply(200,{receipt:service.pickupBundleReceipt(pickupRequest[1])});
    if(method==='GET'&&route==='/api/mail-services/mailbox-wall'){wallRead(session);const result=await service.mailboxWall();wallRead(session);return reply(200,result);}
    if(method==='GET'&&route==='/api/mail-services')return reply(200,service.dashboard({manager:isManager}));
    if(method==='GET'&&route==='/api/mail-services/notifications')return reply(200,service.notifications());
    const record=route.match(/^\/api\/mail-services\/(packages|leases)\/([a-f0-9-]{36})(?:\/([a-z-]+))?$/i);
    if(method==='GET'&&record&&!record[3]){if(record[1]==='packages')return reply(200,service.packageDetail(record[2]));await sourceAdmission?.withMail({session,leaseIds:[record[2]]},()=>service.reconcileLeasePayments(record[2]));if(!sourceAdmission)await service.reconcileLeasePayments(record[2]);return reply(200,service.leaseDetail(record[2],{manager:isManager&&finalRead(session)}));}
    if(method!=='POST')throw new MailServicesError('MAIL_SERVICE_ROUTE_NOT_FOUND','This mail-service action was not found.',404);
    security.assertMutation(req,session);security.rateLimit(session,route==='/api/mail-services/search'?'mail-services-search':'mail-services-action',{limit:100,windowMs:60000});
    if(route==='/api/mail-services/mailbox-wall'){wallRead(session);requireOwner();const saved=await service.saveMailboxWall(payload,{authorize:ownerNow});ownerNow();wallRead(session);const result=await service.mailboxWall();ownerNow();wallRead(session);return reply(200,{...result,repeated:saved.repeated});}
    if(['/api/mail-services/pickups/review','/api/mail-services/pickups/prepare','/api/mail-services/pickups/finish'].includes(route)){
      const {staff:_serverStaff,...input}=payload;
      const actorNow=()=>{session?.privateOutputAssertNow?.();stationFromSession(session);return session?.counterPermissionCheckNow?.('counter');};actorNow();
      if(route.endsWith('/review'))return reply(200,service.pickupBundleReview(input));
      if(route.endsWith('/prepare')){const packageIds=pickupPackageIds(input.packageIds);return reply(200,await admitted({packageIds,admission:{action:'prepare',packageIds}},checks=>service.preparePickupBundle(input,{actorNow,authorizeNow:checks.authorizeNow})));}
      let prior=false;try{service.pickupBundleReceipt(input.requestId);prior=true;}catch(error){if(error.code!=='PICKUP_BUNDLE_NOT_FOUND')throw error;}
      // A recorded outcome is a read of its exact actor/fingerprint-checked
      // original, not a new source selection, draft claim or custody action.
      if(prior)return reply(200,await service.finishPickupBundle(input,{actorNow}));
      if(!prior&&(!input.draft||typeof preparePickupDraftGuard!=='function'))throw new MailServicesError('PICKUP_BUNDLE_DRAFT_REQUIRED','Save this package list before finishing its pickup. No package was released.',409);
      const draftGuard=prior?null:await preparePickupDraftGuard(input.draft,session,{requestId:input.requestId,packageIds:input.packageIds,scanReferences:input.scanReferences,pickedUpBy:input.pickedUpBy});actorNow();
      const packageIds=pickupPackageIds(input.packageIds);return reply(200,await admitted({packageIds,authorizeNow:()=>draftGuard?.assertCurrent()??true},checks=>service.finishPickupBundle(input,{actorNow,authorizeNow:checks.authorizeNow})));
    }
    if(route==='/api/mail-services/search')return reply(200,service.search({...payload,manager:isManager}));
    if(route==='/api/mail-services/settings'){requireOwner();return reply(200,{settings:await service.saveSettings(payload,{authorize:ownerNow})});}
    if(route==='/api/mail-services/mailboxes'){requireOwner();return reply(200,{mailbox:await service.saveMailbox(payload,{authorize:ownerNow})});}
    if(route==='/api/mail-services/mailboxes/batch'){requireOwner();return reply(200,await service.addMailboxBatch(payload,{authorize:()=>{requireOwner();return session.counterPermissionCheckNow?.('owner');}}));}
    if(route==='/api/mail-services/mailboxes/change'){requireOwner();return reply(200,await service.changeMailboxDetails(payload,{authorize:()=>{requireOwner();return session.counterPermissionCheckNow?.('owner');}}));}
    if(route==='/api/mail-services/rate-plans'){requireOwner();return reply(200,{ratePlan:await service.saveRatePlan(payload,{authorize:ownerNow})});}
    if(route==='/api/mail-services/packages')return reply(200,{package:await service.receive(payload,{requireLeaseSelection:true})});
    if(route==='/api/mail-services/leases')return reply(200,await service.createLease(payload));
    if(record){const[,type,key,action]=record;if(type==='packages'){
      if(action==='prepare-pickup')return reply(200,await admitted({packageIds:[key],admission:{action:'prepare',packageId:key}},checks=>service.preparePickup(key,payload,checks)));
      if(action==='pickup')return reply(200,{package:await service.pickup(key,payload)});
      if(action==='correct'){requireOwner();return reply(200,{package:await (payload.pricing!==undefined?admitted({packageIds:[key],admission:{action:'pricing',packageId:key},authorizeNow:ownerNow},checks=>service.correctPackage(key,payload,checks)):service.correctPackage(key,payload,{authorizeNow:ownerNow}))});}
    }else{
      if(action==='renew'){const original=service.renewalRequest(key,payload);if(original)return reply(200,original);return reply(200,await admitted({leaseIds:[key]},()=>service.renewLease(key,payload)));}
      if(action==='compliance'){requireOwner();return reply(200,{lease:await service.saveCompliance(key,payload)});}
      if(action==='close'){requireOwner();return reply(200,{lease:await admitted({leaseIds:[key],admission:{action:'close',leaseId:key},authorizeNow:ownerNow},checks=>service.closeLease(key,payload,checks))});}
    }}
    const charge=route.match(/^\/api\/mail-services\/charges\/([a-f0-9-]{36})\/(confirm-payment|waive)$/i);
    if(charge){if(charge[2]==='waive'){requireOwner();return reply(200,{charge:await admitted({sourceIds:[charge[1]],admission:{action:'waive',sourceId:charge[1]},authorizeNow:ownerNow},checks=>service.waiveCharge(charge[1],payload,checks))});}return reply(200,{charge:await admitted({sourceIds:[charge[1]]},()=>service.confirmChargePayment(charge[1],payload))});}
    throw new MailServicesError('MAIL_SERVICE_ROUTE_NOT_FOUND','This mail-service action was not found.',404);
  }};
}
