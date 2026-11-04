import {staffOwnerReadScope} from './staff-owner-read-scope.mjs';
import path from 'node:path';
import {createStaffStore} from './staff-store.mjs';
import {createStaffService,StaffError,staffReportCsv} from './staff.mjs';
import {stationFromSession} from './station-context.mjs';
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
export function createStaffApi({store,security,staffStore,memory=false,cipher,restrictPermissions=true,now=Date.now,identityRequired=false}={}){
  if(!store||!security)throw new TypeError('Staff API requires the local store and security service.');let pending,readyService;
  const getStore=()=>pending??=(async()=>readyService=createStaffService(staffStore||await createStaffStore({directory:store.directory?path.join(store.directory,'staff'):undefined,memory,cipher,restrictPermissions}),{now,timeZone:()=>store.read().settings.origin?.timeZone||'America/Los_Angeles',isOwner:session=>session?.managerUnlocked===true&&Number.isFinite(session.managerUntil)&&session.managerUntil>now(),onLock:session=>security.lock(session),identityRequired}))();
  return {getStore,getStoreNow:()=>readyService,publicState:async session=>(await getStore()).publicState(session),authorize:async(session,permission,options)=>(await getStore()).authorize(session,permission,options),actor:async(session,options)=>(await getStore()).actor(session,options),recordAction:async(actor,metadata)=>(await getStore()).recordAction(actor,metadata),async handle(req,res,url,session,payload={},options={}){
    if(url.pathname!=='/api/staff'&&!url.pathname.startsWith('/api/staff/'))return false;const receiptRoute=req.method==='GET'&&/^\/api\/staff\/requests\/[a-f0-9-]{36}$/.test(url.pathname),receiptCheck=receiptRoute?(options.authorizeNow||staffOwnerReadScope({session,security,staffEngineNow:()=>readyService})):null;receiptCheck?.();const service=await getStore(),route=url.pathname,method=req.method;receiptCheck?.();
    if(method==='GET'){
      if(route==='/api/staff'||route==='/api/staff/state')return send(res,200,service.publicState(session));
      if(receiptRoute){if([...url.searchParams.keys()].length)throw new StaffError('STAFF_REQUEST_LOOKUP_INVALID','Open the original saved staff request.',400);const receipt=service.mutationReceipt(session,{requestId:route.split('/').at(-1)});receiptCheck();return send(res,200,receipt);}
      if(route==='/api/staff/approvers')return send(res,200,{people:service.approvalPeople(session)});
      const receipt=route.match(/^\/api\/staff\/clock\/requests\/([a-f0-9-]{36})$/);if(receipt){if([...url.searchParams.keys()].some(k=>!['action','expectedShiftId'].includes(k))||url.searchParams.getAll('action').length!==1||url.searchParams.getAll('expectedShiftId').length!==1)throw new StaffError('STAFF_CLOCK_CONTEXT_REQUIRED','Use the original action and shift to check your clock result.',409);return send(res,200,service.clockReceipt(session,{requestId:receipt[1],action:url.searchParams.get('action'),expectedShiftId:url.searchParams.get('expectedShiftId')==='none'?null:url.searchParams.get('expectedShiftId')}));}
      if(route==='/api/staff/time')return send(res,200,service.ownTime(session));
      if(route==='/api/staff/admin'){security.requireManager(session);return send(res,200,service.admin(session));}
      if(route==='/api/staff/history'){security.requireManager(session);return send(res,200,service.storageMetrics());}
      if(route==='/api/staff/report'||route==='/api/staff/export'){security.requireManager(session);const report=service.report(session,{from:url.searchParams.get('from'),to:url.searchParams.get('to'),staffId:url.searchParams.get('staffId')||undefined});return send(res,200,route.endsWith('/export')?{filename:`ShipSimple-time-${report.from}-${report.to}.csv`,csvText:staffReportCsv(report)}:report);}
    }
    if(method!=='POST')throw new StaffError('STAFF_ROUTE_NOT_FOUND','This staff action was not found.',404);
    security.assertMutation(req,session);security.rateLimit(session,'staff-action',{limit:120,windowMs:60000});
    if(route==='/api/staff/history'){security.requireManager(session);if(payload.confirmed!==true||Object.keys(payload).some(key=>!['requestId','expectedHistoryRevision','confirmed'].includes(key)))throw new StaffError('STAFF_HISTORY_INVALID','Review employee history, then choose Keep earlier history and make room.',400);const authorizeNow=()=>{security.requireManager(session);stationFromSession(session);if(store.read().shippingHold||store.read().maintenanceRestorePending)throw new StaffError('STAFF_HISTORY_BUSY','Finish the current shipping or recovery action before keeping earlier history.',409);return true;};authorizeNow();return send(res,200,await service.archiveHistory(session,payload,{authorizeNow}));}
    if(route==='/api/staff/sign-in'){security.rateLimit(session,'staff-sign-in',{limit:30,windowMs:15*60000});return send(res,200,await service.signIn(session,payload));}
    if(route==='/api/staff/sign-out'||route==='/api/staff/lock'){security.lock(session);return send(res,200,await service.signOut(session));}
    if(route==='/api/staff/clock')return send(res,200,await service.clock(session,payload,options));
    if(['/api/staff/settings','/api/staff/people','/api/staff/corrections','/api/staff/permissions'].includes(route))security.requireManager(session);
    if(route==='/api/staff/permissions')return send(res,200,await service.configurePermissions(session,payload,options));
    if(route==='/api/staff/settings')return send(res,200,await service.configure(session,payload,options));
    if(route==='/api/staff/people')return send(res,200,await service.savePerson(session,payload,options));
    if(route==='/api/staff/corrections')return send(res,200,await service.correctShift(session,payload,options));
    throw new StaffError('STAFF_ROUTE_NOT_FOUND','This staff action was not found.',404);
  }};
}
