import {assertPaymentReplyAccess} from './payment-access-context.mjs';
import path from 'node:path';
import {createCarrierCloseoutStore} from './carrier-closeout-store.mjs';
import {createCarrierCloseout,CloseoutError,closeoutId} from './carrier-closeout.mjs';
const send=(res,status,value)=>{assertPaymentReplyAccess();res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
export function createCarrierCloseoutApi({store,security,getShipmentStore,withShipmentLock,verifyPaidShipment,closeoutStore,memory=false,cipher,restrictPermissions=true,fetchImpl=fetch,now=Date.now}={}){
  let pending,service;
  const getStore=()=>pending??=(async()=>service=createCarrierCloseout({storage:closeoutStore||await createCarrierCloseoutStore({directory:store.directory?path.join(store.directory,'carrier-closeout'):undefined,memory,cipher,restrictPermissions}),store,getShipmentStore,withShipmentLock,verifyPaidShipment,fetchImpl,now}))();
  return {getStore,busy:()=>service?.busy()||false,publicState:async()=>{const s=await getStore();return {settings:s.snapshot().settings,pickupBookingSupported:false,carrierAcceptanceConfirmed:false};},async handle(req,res,url,session,payload={}){
    if(!url.pathname.startsWith('/api/carrier-closeout'))return false;
    try{session?.privateOutputAssertNow?.();const service=await getStore(),route=url.pathname,method=req.method;session?.privateOutputAssertNow?.();
      // Carrier requests and protected reads may outlive the staff session. Save
      // original provider evidence first, then check access before disclosing it.
      const fresh=async(permission='counter')=>{session?.privateOutputAssertNow?.(permission==='owner');if(typeof session?.counterPermissionCheck!=='function')throw new CloseoutError('CLOSEOUT_AUTH_UNAVAILABLE','Sign in again before opening carrier paperwork.',503);session.counterActor=await session.counterPermissionCheck(permission);session?.privateOutputAssertNow?.(permission==='owner');};
      const finalFresh=(permission='counter')=>{session?.privateOutputAssertNow?.(permission==='owner');if(typeof session.counterPermissionCheckNow==='function'){const current=session.counterPermissionCheckNow(permission);if(current?.then){current.catch?.(()=>{});throw new CloseoutError('CLOSEOUT_AUTH_UNAVAILABLE','Fresh access could not be checked before opening carrier paperwork.',503);}session.counterActor=current;}};
      const reply=async(value,permission='counter')=>{await fresh(permission);finalFresh(permission);return send(res,200,value);};
      if(method==='GET'&&route==='/api/carrier-closeout')return await reply(await service.dashboard());
      const form=route.match(/^\/api\/carrier-closeout\/forms\/([a-f0-9-]{36})(?:\/(document|recover))?$/i),pickup=route.match(/^\/api\/carrier-closeout\/pickups\/([a-f0-9-]{36})\/recover$/i);
      if(method==='GET'&&form&&!form[2])return await reply({form:service.get(form[1])});
      if(method==='GET'&&form&&form[2]==='document'){const pdf=service.document(form[1]);await fresh();finalFresh();assertPaymentReplyAccess();res.writeHead(200,{'Content-Type':'application/pdf','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'",'Content-Disposition':`attachment; filename="carrier-paperwork-${closeoutId(form[1])}.pdf"`,'Content-Length':String(pdf.length)});res.end(pdf);return true;}
      if(method!=='POST')throw new CloseoutError('CLOSEOUT_ROUTE_NOT_FOUND','That carrier paperwork action was not found.',404);
      security.assertMutation(req,session);security.rateLimit(session,'carrier-closeout',{limit:30,windowMs:60000});
      if(route==='/api/carrier-closeout/settings'){security.requireManager(session);const result=await service.saveSettings(payload,session);security.requireManager(session);return await reply({settings:result},'owner');}
      if(route==='/api/carrier-closeout/forms')return await reply({form:await service.createForm(payload,session)});
      if(route==='/api/carrier-closeout/pickups/inquire')return await reply({pickup:await service.inquirePickup(payload,session)});
      if(form&&form[2]==='recover')return await reply({form:await service.recover(form[1],session)});
      if(pickup)return await reply({pickup:await service.recover(pickup[1],session,'pickup')});
      throw new CloseoutError('CLOSEOUT_ROUTE_NOT_FOUND','That carrier paperwork action was not found.',404);
    }catch(error){if(error instanceof CloseoutError)return send(res,error.status||409,{error:error.message,code:error.code});throw error;}
  }};
}
