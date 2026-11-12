import {assertPaymentReplyAccess} from './payment-access-context.mjs';
import path from 'node:path';
import {createMailServicesExtrasStore} from './mail-services-extras-store.mjs';
import {MailServicesExtrasError,extrasFail,extrasText,extrasDate,extrasToday,extrasId,extrasDigest,mailboxForwardingReadiness,normalizeForwardingDestination,validateCurrentForwarding,assertForwardingParties,verifyForwardingShipment,renewalWorklist,mailboxCustomerCsv,renewalWorklistCsv,isOpenForwarding,legacyForwardingList,forwardingHistory} from './mail-services-extras.mjs';
const send=(res,status,value)=>{assertPaymentReplyAccess();res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
const historyParams=['q','status','offset','limit','leaseId','packageId'];
export function createMailServicesExtrasApi({store,security,getMailService,verifyPaidShipment,withShipmentLock,extrasStore,memory=false,cipher,restrictPermissions=true,now=Date.now}={}){
  let pending;const getStore=()=>pending??=extrasStore?Promise.resolve(extrasStore):createMailServicesExtrasStore({directory:store.directory?path.join(store.directory,'mail-services-extras'):undefined,memory,cipher,restrictPermissions});
  const business=()=>store.read().settings,origin=()=>business().origin,today=()=>extrasToday(now(),origin()?.timeZone||'America/Los_Angeles');
  const mail=async(session)=>{session?.privateOutputAssertNow?.();if(typeof getMailService!=='function')extrasFail('MAIL_EXTRAS_NOT_CONNECTED','The local mailbox records are not connected.',503);const service=await getMailService();session?.privateOutputAssertNow?.();return service;};
  const actor=session=>extrasText(session?.counterActor?.authenticated?session.counterActor.name.slice(0,40):session?.managerUnlocked?'Owner':session?.extrasStaff||'Counter staff','staff',40,true);
  const authorize=async session=>{if(typeof session?.counterPermissionCheck==='function'){const current=await session.counterPermissionCheck('counter');if(current?.authenticated)session.counterActor=current;}return actor(session);};
  const authorizeNow=session=>{if(typeof session?.counterPermissionCheckNow==='function'){const current=session.counterPermissionCheckNow('counter');if(current&&typeof current.then==='function'){current.catch?.(()=>{});extrasFail('FORWARDING_AUTH_CHECK_UNAVAILABLE','The final staff check is unavailable. Keep the packages in custody.',503);}if(current?.authenticated)session.counterActor=current;}else if(typeof session?.counterPermissionCheck==='function')extrasFail('FORWARDING_AUTH_CHECK_UNAVAILABLE','The final staff check is unavailable. Keep the packages in custody.',503);return actor(session);};
  const getDraft=(state,id)=>{const record=state.forwarding.find(row=>row.id===extrasId(id));if(!record)extrasFail('FORWARDING_NOT_FOUND','This forwarding request was not found.',404);return record;};
  async function current(draft,session){if(draft.expiresDate<today())extrasFail('FORWARDING_APPROVAL_EXPIRED','The customer’s forwarding approval expired. Prepare a new request after reviewing current instructions.',409);return validateCurrentForwarding((await mail(session)).snapshot(),draft,{today:today(),origin:origin()});}
  async function verified(draft,id){if(typeof verifyPaidShipment!=='function')extrasFail('FORWARDING_PAID_SHIPMENT_REQUIRED','The exact paid shipment cannot be verified. Keep these packages in store custody.',409);const result=await verifyPaidShipment({shipmentId:extrasId(id),origin:structuredClone(draft.origin)});const link=verifyForwardingShipment(draft,result);if(link.shipmentId!==id)extrasFail('FORWARDING_SHIPMENT_MISMATCH','The saved shipment reference changed. Keep the packages in custody.',409);if(typeof result.assertPaymentsCurrent==='function')Object.defineProperty(link,'assertPaymentsCurrent',{value:result.assertPaymentsCurrent,enumerable:false});if(typeof result.preparePayments==='function')Object.defineProperty(link,'preparePayments',{value:result.preparePayments,enumerable:false});return link;}
  function reconciledHandoff(snapshot,draft){const packages=draft.packageIds.map(id=>snapshot.packages.find(row=>row.id===id));if(packages.every(row=>row?.status==='forwarded'&&row.forwarding?.id===draft.id&&row.forwarding.shipmentId===draft.link?.shipmentId)){const first=packages[0].forwarding;if(packages.some(row=>row.forwarding.requestId!==first.requestId||row.forwarding.at!==first.at))extrasFail('FORWARDING_RECONCILE_REQUIRED','The saved custody group needs a manager review.',409);return {requestId:first.requestId,at:first.at,staff:first.staff,carrierAcceptanceConfirmed:false};}return null;}
  async function detail(id,session){session?.privateOutputAssertNow?.();const storage=await getStore();session?.privateOutputAssertNow?.();const draft=getDraft(storage.read(),id),snapshot=(await mail(session)).snapshot(),handoff=draft.link?reconciledHandoff(snapshot,draft):null;if(handoff&&draft.status!=='forwarded'){await storage.update(state=>{const current=getDraft(state,id);current.status='forwarded';current.handoff=handoff;current.updatedAt=Math.max(current.updatedAt,handoff.at);});return detail(id,session);}let review=null;if(!['forwarded','cancelled'].includes(draft.status)){try{review=await current(draft,session);}catch(error){review={ready:false,reasons:[error.message]};}}return {forwarding:draft,review,packages:draft.packageIds.map(id=>snapshot.packages.find(row=>row.id===id)).filter(Boolean).map(row=>({id:row.id,trackingNumber:row.trackingNumber,shelf:row.shelf,status:row.status})),message:draft.status==='forwarded'?'Staff recorded the outgoing handoff. This is not a carrier acceptance scan.':'Preparing or linking this request keeps the packages in store custody.'};}
  return {getStore,publicState:async()=>{const state=(await getStore()).read();return {forwardingOpen:state.forwarding.filter(row=>['draft','linked'].includes(row.status)).length,notificationsConnected:false};},async handle(req,res,url,session,payload={}){
    const route=url.pathname;if(!route.startsWith('/api/mail-services-extras'))return false;
    try{
      session?.privateOutputAssertNow?.();let ownerOutput=false;const requireOwner=()=>{session?.privateOutputAssertNow?.(true);ownerOutput=true;security.requireManager(session);};const reply=(status,value)=>{session?.privateOutputAssertNow?.(ownerOutput);return send(res,status,value);};const service=await mail(session);session?.privateOutputAssertNow?.();const storage=await getStore();session?.privateOutputAssertNow?.();
      if(req.method==='GET'){
        if(route==='/api/mail-services-extras/renewals'||route==='/api/mail-services-extras/renewals/export'){const list=renewalWorklist(service.snapshot(),storage.read().reminderNotes,{today:today(),daysAhead:url.searchParams.has('days')?Number(url.searchParams.get('days')):30});if(route.endsWith('/export')){requireOwner();return reply(200,renewalWorklistCsv(list));}return reply(200,{...list,manager:session?.managerUnlocked===true});}
        if(route==='/api/mail-services-extras/customers/export'){requireOwner();return reply(200,mailboxCustomerCsv(service.snapshot(),{includeClosed:url.searchParams.get('includeClosed')==='1'}));}
        if(route==='/api/mail-services-extras/forwarding'){
          const requests=storage.read().forwarding,params=url.searchParams;
          if(!historyParams.some(key=>params.has(key)))return reply(200,legacyForwardingList(requests));
          return reply(200,forwardingHistory(service.snapshot(),requests,{
            query:params.get('q')??'',status:params.get('status')??'all',offset:Number(params.get('offset')??0),limit:Number(params.get('limit')??25),
            leaseId:params.get('leaseId')??'',packageId:params.get('packageId')??''
          }));
        }
        const options=route.match(/^\/api\/mail-services-extras\/leases\/([a-f0-9-]{36})\/forwarding$/);
        if(options){
          const readiness=mailboxForwardingReadiness(service.snapshot(),options[1],{today:today(),origin:origin()});
          const openByPackage=new Map();
          for(const row of storage.read().forwarding){
            if(row.leaseId!==options[1]||!isOpenForwarding(row))continue;
            for(const id of row.packageIds)openByPackage.set(id,openByPackage.has(id)?null:row.id);
          }
          for(const parcel of readiness.packages){
            const openForwardingId=openByPackage.get(parcel.id);
            if(openForwardingId)parcel.openForwardingId=openForwardingId;
          }
          return reply(200,readiness);
        }
        const saved=route.match(/^\/api\/mail-services-extras\/forwarding\/([a-f0-9-]{36})$/);if(saved)return reply(200,await detail(saved[1],session));
      }
      if(req.method!=='POST')extrasFail('MAIL_EXTRAS_ROUTE_NOT_FOUND','This mailbox action was not found.',404);security.assertMutation(req,session);security.rateLimit(session,'mail-services-extras',{limit:60,windowMs:60000});
      if(store.read().restoreReviewRequired)extrasFail('RESTORE_REVIEW_REQUIRED','A manager must review restored custody and payment records before changing forwarding or renewal notes.',409);
      if(route==='/api/mail-services-extras/reminder-notes'){
        const id=extrasId(payload.requestId),leaseId=extrasId(payload.leaseId),endDate=extrasDate(payload.endDate),method=payload.method,outcome=payload.outcome,note=extrasText(payload.note,'manual follow-up note',500,true),followUpDate=payload.followUpDate?extrasDate(payload.followUpDate):'';
        if(!['phone','in_person','other'].includes(method)||!['spoke','left_message','no_answer','note'].includes(outcome))extrasFail('RENEWAL_NOTE_INVALID','Choose how the customer was contacted and what happened.');
        const fingerprint=extrasDigest({leaseId,endDate,method,outcome,note,followUpDate}),staff=await authorize(session);const saved=await storage.update(state=>{const previous=state.reminderNotes.find(row=>row.id===id);if(previous){if(previous.fingerprint!==fingerprint)extrasFail('MAIL_EXTRAS_REQUEST_CHANGED','This saved follow-up request already has different details.',409);return previous;}const lease=service.snapshot().leases.find(row=>row.id===leaseId);if(!lease||lease.status!=='active'||lease.endDate!==endDate)extrasFail('RENEWAL_DATE_CHANGED','This rental renewed or changed. Refresh the renewal list before adding a note.',409);const value={id,leaseId,endDate,method,outcome,note,followUpDate,staff,at:now(),automaticallySent:false,fingerprint};state.reminderNotes.push(value);return value;});return reply(200,{note:saved});
      }
      if(route==='/api/mail-services-extras/forwarding'){
        const id=extrasId(payload.requestId),leaseId=extrasId(payload.leaseId),readiness=mailboxForwardingReadiness(service.snapshot(),leaseId,{today:today(),origin:origin()});if(!readiness.ready)extrasFail('FORWARDING_REVIEW_REQUIRED',readiness.reasons.join(' '),409);
        if(payload.customerApproved!==true||payload.addressReviewed!==true)extrasFail('FORWARDING_APPROVAL_REQUIRED','Check the customer’s current written forwarding instructions and review both addresses.');
        if(!Array.isArray(payload.packageIds)||!payload.packageIds.length||payload.packageIds.length>100||new Set(payload.packageIds).size!==payload.packageIds.length)extrasFail('FORWARDING_PACKAGES_REQUIRED','Choose 1–100 incoming packages held for this mailbox.');const packageIds=payload.packageIds.map(extrasId).sort(),destination=normalizeForwardingDestination(payload.destination,readiness.recipients),approvalReference=extrasText(payload.approvalReference,'the customer’s forwarding instruction reference or note',500,true),expiresDate=payload.expiresDate?extrasDate(payload.expiresDate):new Date(Date.parse(today()+'T00:00:00Z')+7*86400000).toISOString().slice(0,10);
        if(expiresDate<today()||expiresDate>new Date(Date.parse(today()+'T00:00:00Z')+30*86400000).toISOString().slice(0,10))extrasFail('FORWARDING_APPROVAL_DATE','Use a forwarding approval that expires within the next 30 days.');
        const immutable={leaseId,mailboxId:readiness.mailboxId,packageIds,sender:readiness.sender,destination,origin:structuredClone(origin()),authorizationFingerprint:readiness.authorizationFingerprint,approvalReference,expiresDate},fingerprint=extrasDigest(immutable),staff=await authorize(session);
        const saved=await storage.update(state=>{
          const previous=state.forwarding.find(row=>row.id===id);
          if(previous){
            if(previous.fingerprint!==fingerprint)extrasFail('MAIL_EXTRAS_REQUEST_CHANGED','This forwarding request already saved different details. Open it before creating another.',409);
            return previous;
          }
          validateCurrentForwarding(service.snapshot(),immutable,{today:today(),origin:origin()});
          const selected=new Set(packageIds);
          const conflicts=state.forwarding.filter(row=>isOpenForwarding(row)&&row.packageIds.some(key=>selected.has(key)));
          if(conflicts.length){
            const error=new MailServicesExtrasError('FORWARDING_ALREADY_PREPARED','A selected package already has an open forwarding request. Open the original request.',409);
            if(conflicts.length===1)error.fields={forwardingId:conflicts[0].id};
            throw error;
          }
          const value={version:1,id,...immutable,fingerprint,createdAt:now(),updatedAt:now(),staff,status:'draft'};
          state.forwarding.push(value);
          return value;
        });
        return reply(200,{forwarding:saved,prefill:{forwardingId:saved.id,sender:saved.sender,destination:saved.destination,origin:saved.origin}});
      }
      const action=route.match(/^\/api\/mail-services-extras\/forwarding\/([a-f0-9-]{36})\/(prefill|check-details|link|handoff|cancel)$/);
      if(action){const[,id,kind]=action,draft=getDraft(storage.read(),id);
        if(kind==='prefill'){if(!['draft','linked'].includes(draft.status))extrasFail('FORWARDING_CLOSED','This forwarding request is already closed.',409);await current(draft);return reply(200,{prefill:{forwardingId:draft.id,sender:draft.sender,destination:draft.destination,origin:draft.origin}});}
        if(kind==='check-details'){if(draft.status!=='draft')extrasFail('FORWARDING_CLOSED','Open the saved forwarding shipment before starting another label.',409);await current(draft);const raw=payload.shipment;if(!raw||typeof raw!=='object')extrasFail('FORWARDING_ADDRESS_REQUIRED','Review the forwarding addresses before finding prices.');const candidate=raw.destination&&typeof raw.destination==='object'?raw:{origin:draft.origin,sender:raw.sender,destination:{streetLines:[raw.destinationStreet,raw.destinationStreet2].filter(Boolean),city:raw.destinationCity,state:raw.destinationState,postalCode:raw.destination,countryCode:raw.country,contact:raw.recipientContact}};assertForwardingParties(draft,candidate);return reply(200,{ready:true,forwardingId:draft.id});}
        if(kind==='cancel'){
          const access=session.delegatedTaskAssertNow||(()=>{requireOwner();return {delegated:false};});
          const approval=access(),reason=extrasText(payload.reason,'cancellation reason',500,true);
          const staff=approval.staff?extrasText(approval.staff.slice(0,40),'staff',40,true):await authorize(session);
          const result=await storage.update(state=>{
            access();
            const item=getDraft(state,id);
            if(approval.delegated&&(item.link||!['draft','cancelled'].includes(item.status)))extrasFail('FORWARDING_OWNER_REQUIRED','Ask the owner to review forwarding that has a saved shipment or handoff.',403);
            if(item.status==='forwarded'||reconciledHandoff(service.snapshot(),item))extrasFail('FORWARDING_ALREADY_HANDED_OFF','The physical outgoing handoff is already recorded. Keep the original custody history.',409);
            if(item.status==='cancelled')return item;
            item.status='cancelled';item.cancelled={at:now(),staff,reason};item.updatedAt=now();
            return item;
          },{authorizeNow:access});
          access();
          return reply(200,{forwarding:result,message:'Request cancelled. Packages stay in store custody. This does not cancel postage or refund payment.'});
        }
        if(kind==='link'){
          await current(draft);
          if(!['draft','linked'].includes(draft.status))extrasFail('FORWARDING_CLOSED','This forwarding request is already closed.',409);
          const link=await verified(draft,extrasId(payload.shipmentId)),staff=await authorize(session);
          const result=await storage.update(async state=>{
            const item=getDraft(state,id);
            if(!['draft','linked'].includes(item.status))extrasFail('FORWARDING_CLOSED','This forwarding request is already closed. Review the saved shipment and package custody.',409);
            await current(item);
            if(item.link){
              if(item.link.shipmentId!==link.shipmentId||item.link.fingerprint!==link.fingerprint)extrasFail('FORWARDING_SHIPMENT_CHANGED','This request already links another saved shipment. Ask the manager to review it.',409);
              return item;
            }
            if(state.forwarding.some(row=>row.id!==id&&row.status!=='cancelled'&&row.link?.shipmentId===link.shipmentId))extrasFail('FORWARDING_SHIPMENT_ALREADY_USED','This paid shipment already belongs to another forwarding group.',409);
            item.link={...link,linkedAt:now(),staff};item.status='linked';item.updatedAt=now();
            return item;
          });
          return reply(200,{forwarding:result,message:'Paid shipment linked. Packages remain in custody until the outgoing handoff is recorded.'});
        }
        if(kind==='handoff'){
          const requestId=extrasId(payload.requestId);if(payload.allBoxesConfirmed!==true||payload.handedToCarrier!==true)extrasFail('FORWARDING_HANDOFF_CONFIRMATION','Check every outgoing box and confirm the actual handoff to the carrier.');
          const result=await storage.update(async state=>{const item=getDraft(state,id),previous=item.link?reconciledHandoff(service.snapshot(),item):null;if(previous){if(previous.requestId!==requestId&&item.status!=='forwarded')extrasFail('FORWARDING_RECONCILE_REQUIRED','The handoff already happened. Open the saved request to recover its original result.',409);item.status='forwarded';item.handoff=previous;item.updatedAt=Math.max(item.updatedAt,previous.at);return item;}
            if(item.status!=='linked'||!item.link)extrasFail('FORWARDING_PAID_SHIPMENT_REQUIRED','Link the completed, paid shipment before recording its outgoing handoff.',409);
            await current(item);if(typeof withShipmentLock!=='function'&&!memory)extrasFail('FORWARDING_LOCK_UNAVAILABLE','The current shipment could not be locked for its outgoing handoff. Keep the packages in custody.',503);const lock=withShipmentLock||((_id,action)=>action());const completed=await lock(item.link.shipmentId,()=>service.completeForwardingGroup({forwardingId:item.id,requestId,packageIds:item.packageIds,leaseId:item.leaseId,shipmentId:item.link.shipmentId,proofFingerprint:item.link.fingerprint,authorizationFingerprint:item.authorizationFingerprint,allBoxesConfirmed:true,handedToCarrier:true,staff:actor(session)},{validateCurrent:snapshot=>{if(item.expiresDate<today())extrasFail('FORWARDING_APPROVAL_EXPIRED','The forwarding approval expired.',409);return validateCurrentForwarding(snapshot,item,{today:today(),origin:origin()});},verifyPaidShipment:async()=>{const fresh=await verified(item,item.link.shipmentId);if(fresh.fingerprint!==item.link.fingerprint)extrasFail('FORWARDING_SHIPMENT_CHANGED','The saved shipment details changed. Keep the packages in custody until reviewed.',409);return fresh;},authorize:()=>authorize(session),authorizeNow:()=>authorizeNow(session)}));
            item.status='forwarded';item.handoff={requestId,at:completed.at,staff:completed.staff,carrierAcceptanceConfirmed:false};item.updatedAt=now();return item;});return reply(200,{forwarding:result,message:'Staff recorded the outgoing handoff for this group. This is not a carrier acceptance scan.'});
        }
      }
      extrasFail('MAIL_EXTRAS_ROUTE_NOT_FOUND','This mailbox action was not found.',404);
    }catch(error){
      if(!(error instanceof MailServicesExtrasError))throw error;
      if(error.fields)session?.privateOutputAssertNow?.();
      return send(res,error.status||400,{error:error.message,code:error.code,...(error.fields?{fields:error.fields}:{})});
    }
  }};
}
