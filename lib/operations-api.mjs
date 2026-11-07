import path from 'node:path';
import {createOperationsStore, OperationsError} from './operations.mjs';
import {buildPackageBoard,PackageBoardError,shipmentTrackingCustodyConflicts,shipmentLabelsReady} from './package-board.mjs';
import {buildPickupScanSource,pickupSubmissionFingerprint,pickupTrackingNeedsAttention} from './pickup-scan.mjs';
import {trackingSummary} from './tracking-observations.mjs';
import {createHash} from 'node:crypto';

const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
export function createOperationsApi({store,security,getShipmentStore,now=Date.now,operationsStore,memory=false,cipher,restrictPermissions=true,getMailServicesStore,getCarrierCloseoutStore,withShipmentLock,preparePickupDraftGuard,getImportedLabelsStore}={}){
  let pending;const boardCache=new Map();
  const operations=()=>operationsStore||(pending??=createOperationsStore({directory:store.directory?path.join(store.directory,'operations'):undefined,memory,cipher,restrictPermissions,now}));
  const manager=session=>session?.managerUnlocked===true;
  const assertReceiveWritable=()=>{const data=store.read();if(data.maintenanceRestorePending||data.restoreReviewRequired)throw new OperationsError('RESTORE_REVIEW_REQUIRED','Finish store recovery and the owner review before receiving more packages.',409);if(data.shippingHold)throw new OperationsError('PURCHASE_ON_HOLD','Finish the shipping purchase or its recovery check before receiving more packages.',409);};
  const publicState=async()=> (await operations()).publicState();
  const packageError=error=>{if(error instanceof PackageBoardError)throw new OperationsError(error.code,error.message,error.status);throw error;};
  async function sourceData({fresh=false,authorizeNow}={}){authorizeNow?.();const engine=await operations();authorizeNow?.();const data=engine.read(),records=await getShipmentStore();authorizeNow?.();const metadata=await records.listAll();authorizeNow?.();const linked=new Set(data.intakes.map(row=>row.shipmentId).filter(Boolean)),activeLinked=data.intakes.filter(row=>!['handed_over','cancelled'].includes(row.status)).map(row=>row.shipmentId).filter(Boolean),recent=metadata.filter(row=>!linked.has(row.id)&&['purchased','external_completed','purchasing','purchase_unknown','void_unknown','void_requested'].includes(row.status)&&(Number.isSafeInteger(row.createdAt)?row.createdAt:Date.parse(row.createdAt||0))>=now()-30*86400000),ids=[...new Set([...activeLinked,...recent.slice(0,1000).map(row=>row.id)])],jobs=[],meta=new Map(metadata.map(row=>[row.id,row]));for(const key of ids){const fingerprint=JSON.stringify(meta.get(key)||{}),cached=boardCache.get(key);if(!fresh&&cached?.fingerprint===fingerprint){jobs.push(structuredClone(cached.job));continue;}const original=await records.get(key);authorizeNow?.();if(!original){if(linked.has(key))throw new OperationsError('PACKAGE_SHIPMENT_MISSING','A checked-in package is missing its linked shipping record. Ask the owner to review it.',409);continue;}const job={id:original.id,status:original.status,kind:original.kind,createdAt:original.createdAt,updatedAt:original.updatedAt,carrier:original.carrier,packageCount:original.packageCount,packages:original.packages?.map(({sequenceNumber,trackingNumber})=>({sequenceNumber,trackingNumber})),trackingNumber:original.trackingNumber,recipientName:original.recipientName,recipientContact:original.recipientContact?{name:original.recipientContact.name}:undefined,customerName:original.customerName,receiptNumber:original.receiptNumber,ticketNumber:original.ticketNumber,printStatus:original.printStatus,physicalLabelConfirmed:original.physicalLabelConfirmed,documentsConfirmed:original.documentsConfirmed,externalCompletionConfirmed:original.externalCompletionConfirmed,documents:(original.documents||[]).map(d=>({type:d.type})),shipment:original.shipment?{sender:original.shipment.sender?{name:original.shipment.sender.name}:undefined,packages:original.shipment.packages?.map(p=>({weight:p.weight,dimensions:p.dimensions}))}:undefined};jobs.push(job);if(boardCache.size>=1000)boardCache.delete(boardCache.keys().next().value);boardCache.set(key,{fingerprint,job:structuredClone(job)});}const mailEngine=getMailServicesStore?await getMailServicesStore():null;authorizeNow?.();const closeoutEngine=getCarrierCloseoutStore?await getCarrierCloseoutStore():null;authorizeNow?.();return {operations:data,mail:mailEngine?.snapshot?.()||mailEngine?.read?.()||{packages:[],mailboxes:[]},shipments:jobs,closeout:closeoutEngine?.snapshot?.()||closeoutEngine?.read?.()||{forms:[],pickups:[]},now:now(),incompleteShipmentHistory:recent.length>1000};}
  async function board(filters,authorizeNow){try{return buildPackageBoard({...await sourceData({authorizeNow}),...filters});}catch(error){packageError(error);}}
  async function lockJobs(ids,work,index=0){if(index===ids.length)return work();if(typeof withShipmentLock!=='function')throw new OperationsError('PICKUP_SHIPMENT_LOCK_REQUIRED','Open the original saved shipment before changing its package custody.',503);return withShipmentLock(ids[index],()=>lockJobs(ids,work,index+1));}
  const sourceError=(error,check)=>{check();if(error?.name==='CapturedPrivateReadError'&&error.code==='SOURCE_SNAPSHOT_CHANGED'&&error.status===409)throw new OperationsError('PICKUP_SOURCE_CHANGED','An original saved box changed. Keep this checklist and review the original records before handover.',409);throw error;};
  async function originalJobs(ids,check){check();const guards=[];if(!ids.length)return {jobs:[],assertCurrent:check};const records=await getShipmentStore();check();if(typeof records.getTrackingReadGuard!=='function')throw new OperationsError('PICKUP_SOURCE_UNAVAILABLE','The original saved box source cannot be verified. Keep the checklist.',503);let hydrated=0;for(const id of ids){if(hydrated+8*1024*1024>32*1024*1024)throw new OperationsError('PICKUP_SOURCE_CAPACITY','These complete original shipments exceed one safe review. Keep fewer complete groups.',413);let guard;try{guard=await records.getTrackingReadGuard(id,{authorizeNow:check});check();guard.assertCurrent();}catch(error){sourceError(error,check);}if(!Number.isSafeInteger(guard.recordBytes)||guard.recordBytes<0||guard.recordBytes>8*1024*1024)throw new OperationsError('PICKUP_SOURCE_UNAVAILABLE','The complete original shipment size cannot be verified.',503);hydrated+=guard.recordBytes;guards.push(guard);}return {jobs:guards.map(row=>row.record),assertCurrent(){check();try{for(const guard of guards)guard.assertCurrent();}catch(error){sourceError(error,check);}return true;}};}
  // Scan review needs only selected original jobs, plus all current custody
  // references for duplicate detection. It never hydrates unrelated label bodies.
  async function scanData(service,intakeIds,check){check();const state=service.read(),ids=[...new Set(intakeIds.map(id=>state.intakes.find(row=>row.id===id)?.shipmentId).filter(Boolean))].sort(),original=await originalJobs(ids,check);check();const mailEngine=getMailServicesStore?await getMailServicesStore():null;check();const readMail=()=>mailEngine?.snapshot?.()||mailEngine?.read?.()||{packages:[],mailboxes:[]},mail=readMail(),mailFingerprint=value=>createHash('sha256').update(JSON.stringify((value.packages||[]).map(row=>({id:row.id,status:row.status,carrier:row.carrier,trackingNumber:row.trackingNumber,forwarding:row.forwarding,events:row.events})))).digest('hex'),mailHead=mailFingerprint(mail);return {original,data:{operations:state,mail,shipments:original.jobs,now:now()},assertCurrent(){check();original.assertCurrent();if(mailFingerprint(readMail())!==mailHead)throw new OperationsError('PICKUP_RECORD_CHANGED','Mail-package custody changed during this review. Keep the checklist and review the current boxes.',409);return true;}};}
  return {publicState,getStore:operations,async handle(req,res,url,session,payload={},access={}){
    const route=url.pathname,method=req.method;
    if(!route.startsWith('/api/operations'))return false;session?.privateOutputAssertNow?.();const isManager=manager(session);let ownerOutput=false;const ownerNow=()=>{session?.privateOutputAssertNow?.(true);ownerOutput=true;security.requireManager(session);};const ownerProjection=()=>{if(!isManager)return false;ownerNow();return true;};const reply=(status,value)=>{session?.privateOutputAssertNow?.(ownerOutput);return send(res,status,value);};
    const receive=method==='POST'&&['/api/operations/intakes','/api/operations/returns'].includes(route),mutation=method==='POST'&&route!=='/api/operations/search';
    // Keep the authorization for this request, independent of another request's
    // mutable session.counterActor. A switch or lock must stop a queued write.
    const checkNow=session?.counterPermissionCheckNow;
    const currentProof=()=>{try{session?.privateOutputAssertNow?.();const proof=checkNow?.call(session,'counter');if(proof&&typeof proof.then==='function'){proof.catch?.(()=>{});throw new OperationsError('OPERATIONS_ACTOR_REQUIRED','Check the current staff sign-in before saving this action.',401);}return proof;}catch(error){if(error instanceof OperationsError)throw error;throw new OperationsError(error.code||'STAFF_SIGN_IN_REQUIRED',error.message||'Sign in before saving this action.',error.status||401);}};
    const proof=mutation?(access.actor??currentProof()):undefined;
    const binding=value=>JSON.stringify([value?.kind,value?.staffId,value?.name,value?.role,value?.signedInAt,value?.authGeneration]);
    const expected=binding(proof);
    const assertWritable=()=>{
      if(mutation&&(checkNow||proof!==undefined)){
        const current=currentProof();
        if(!current||current.kind!=='disabled'&&current.authenticated!==true||binding(current)!==expected)throw new OperationsError('STAFF_SIGN_IN_CHANGED','The person using this counter changed. Check the signed-in name and save this action again.',409);
      }
      if(receive)assertReceiveWritable();
      if(mutation&&(['/api/operations/inventory','/api/operations/staff'].includes(route)||route.endsWith('/reconcile'))){try{ownerNow();}catch(error){throw new OperationsError(error.code||'OPERATIONS_OWNER_REQUIRED',error.message||'Unlock the owner settings before saving this action.',error.status||401);}}
    };
    if(mutation)assertWritable();
    const service=await operations();session?.privateOutputAssertNow?.();
    if(mutation)assertWritable();
    const writeAccess={actor:proof,assertWritable};
    if(method==='GET'&&route==='/api/operations')return reply(200,await publicState());
    if(method==='GET'&&route==='/api/operations/packages'){currentProof();const filters={view:url.searchParams.get('view')||'store',query:url.searchParams.get('query')||'',carrier:url.searchParams.get('carrier')||'',offset:Number(url.searchParams.get('offset')||0),limit:Number(url.searchParams.get('limit')||50)},result=await board(filters,()=>session?.privateOutputAssertNow?.());currentProof();return reply(200,result);}
    const pickupReceipt=route.match(/^\/api\/operations\/pickups\/([a-f0-9-]{36})$/i);if(method==='GET'&&pickupReceipt){currentProof();return reply(200,{pickup:service.pickupReceipt(pickupReceipt[1])});}
    const trackingReceipt=route.match(/^\/api\/operations\/pickups\/([a-f0-9-]{36})\/tracking$/);
    if(method==='GET'&&trackingReceipt){
      const pickup=service.pickupReceipt(trackingReceipt[1]),state=service.read();
      const groups=pickup.records.map(row=>({receiptRow:row,intakeId:row.id,shipmentId:state.intakes.find(record=>record.id===row.id)?.shipmentId||null}));
      const ids=[...new Set(groups.map(row=>row.shipmentId).filter(Boolean))],check=()=>{session?.privateOutputAssertNow?.();currentProof();return true;},original=await originalJobs(ids,check);
      const reports=groups.map(({receiptRow,...group})=>{
        const job=original.jobs.find(row=>row.id===group.shipmentId);
        if(!job?.trackingHistory)return {...group,available:false,notice:'No supported saved carrier report. This remains a staff handover record.'};
        const report=trackingSummary(job),observedAt=report.latest.observedAt,history=job.trackingHistory;
        const matched=history.source.environment==='production'&&job.carrier===pickup.carrier&&observedAt<=now()&&
          report.latest.boxes.length===receiptRow.trackingNumbers.length&&report.latest.boxes.every((box,index)=>box.trackingNumber===receiptRow.trackingNumbers[index]);
        const boxes=report.latest.boxes.map(box=>({
          sequenceNumber:box.sequenceNumber,trackingNumber:box.trackingNumber,kind:box.kind,status:box.status,statusDetail:box.statusDetail,reason:box.reason,scans:box.scans,coverage:box.coverage,
          noCarrierScanAfterHandover:matched&&!report.issues.some(issue=>issue.current&&issue.kind==='carrier_conflict'&&issue.sequenceNumber===box.sequenceNumber)&&pickupTrackingNeedsAttention({box,handoverAt:pickup.at,observedAt,history:history.observations})
        }));
        return {...group,available:true,sourceBinding:history.source.sourceBinding,observedAt,boxes,notice:'Saved carrier facts only. Limited, absent or later scans do not establish this physical collection.'};
      });
      original.assertCurrent();return reply(200,{pickupId:pickup.id,carrierAcceptanceConfirmed:false,groups:reports});
    }
    if(method==='POST'&&route==='/api/operations/pickups/preview'){
      const result=service.pickupPreview(payload),check=()=>{session?.privateOutputAssertNow?.();assertWritable();return true;},scan=payload.scanMode===true?await scanData(service,payload.intakeIds,check):null,data=scan?.data||await sourceData({fresh:true,authorizeNow:check});check();let projected;try{projected=buildPackageBoard({...data,view:'all',limit:100,sourceIds:payload.intakeIds});}catch(error){packageError(error);}if(projected.records.length!==payload.intakeIds.length||projected.records.some(row=>!row.pickable||row.duplicateTracking))throw new OperationsError('PICKUP_RECORD_CHANGED','A selected package needs a label, payment or duplicate-tracking check before pickup.',409);
      let scanSource;if(scan){scanSource=buildPickupScanSource({intakes:service.read().intakes,intakeIds:payload.intakeIds,carrier:payload.carrier,jobs:scan.original.jobs});scan.assertCurrent();}
      return reply(200,{review:{carrier:payload.carrier,packageCount:result.packageCount,fingerprint:result.fingerprint,records:result.records.map(row=>({id:row.id,customerName:row.customerName,packageCount:row.packageCount,trackingNumbers:row.trackingNumbers})),...(scanSource?{scanSource}:{})}});
    }
    if(method==='POST'&&route==='/api/operations/pickups/commit'){
      const prior=(service.read().pickups||[]).find(row=>row.id===(typeof payload.requestId==='string'?payload.requestId.toLowerCase():payload.requestId));
      if(prior){if(prior.requestFingerprint!==pickupSubmissionFingerprint(payload))throw new OperationsError('PICKUP_REQUEST_CHANGED','This original pickup saved different details. Keep its saved receipt.',409);assertWritable();return reply(200,{pickup:prior});}
      if(!Array.isArray(payload.intakeIds)||payload.intakeIds.length>100)throw new OperationsError('PICKUP_SELECTION_REQUIRED','Choose up to 100 complete package groups for one carrier.',409);service.pickupPreview(payload);
      const selected=payload.intakeIds.map(id=>service.read().intakes.find(row=>row.id===id)),ids=[...new Set(selected.map(row=>row?.shipmentId).filter(Boolean))].sort();
      return lockJobs(ids,async()=>{
        const check=()=>{assertWritable();return true;},scan=payload.scanEvidence!==undefined?await scanData(service,payload.intakeIds,check):null;assertWritable();const data=scan?.data||await sourceData({fresh:true,authorizeNow:()=>{session?.privateOutputAssertNow?.();assertWritable();}});let projected;try{projected=buildPackageBoard({...data,view:'all',limit:100,sourceIds:payload.intakeIds});}catch(error){packageError(error);}if(projected.records.length!==payload.intakeIds.length||projected.records.some(row=>!row.pickable||row.duplicateTracking))throw new OperationsError('PICKUP_RECORD_CHANGED','A selected shipment or label changed, or a tracking number needs review. Refresh before pickup.',409);
        let draftGuard;if(scan){if(typeof preparePickupDraftGuard!=='function')throw new OperationsError('PICKUP_SCAN_DRAFT_REQUIRED','Saved scan recovery is unavailable. Keep the original checklist.',503);draftGuard=await preparePickupDraftGuard(payload.draft,session,{requestId:payload.requestId,contentFingerprint:pickupSubmissionFingerprint(payload)});}
        const checked=()=>{assertWritable();if(scan){const state=store.read();if(state.maintenanceRestorePending||state.restoreReviewRequired||state.rescueReviewRequired||state.shippingHold)throw new OperationsError('PICKUP_RECOVERY_REVIEW_REQUIRED','Finish the original recovery or held-purchase review before recording a new scan handover.',409);scan.assertCurrent();}draftGuard?.assertCurrent();};checked();return reply(200,{pickup:await service.recordPickup(payload,{actor:proof,assertWritable:checked,scanJobs:scan?.original.jobs||[]})});
      });
    }
    const receiveShipment=route.match(/^\/api\/operations\/shipments\/([a-f0-9-]{36})\/check-in$/i);if(method==='POST'&&receiveShipment){assertReceiveWritable();return lockJobs([receiveShipment[1]],async()=>{const records=await getShipmentStore(),job=await records.get(receiveShipment[1]),mailEngine=getMailServicesStore?await getMailServicesStore():null,mail=mailEngine?.snapshot?.()||mailEngine?.read?.()||{};assertWritable();assertReceiveWritable();if(!job)throw new OperationsError('SHIPMENT_NOT_FOUND','That saved shipment was not found. Refresh the package list.',404);if(shipmentTrackingCustodyConflicts(job,{operations:service.read(),mail}))throw new OperationsError('PACKAGE_TRACKING_ALREADY_RECEIVED','A tracking number is already checked into this store. Open its original package record instead.',409);if(mail.packages?.some(row=>row.forwarding?.shipmentId===job.id&&row.forwarding?.handedToCarrier===true))throw new OperationsError('PACKAGE_ALREADY_COLLECTED','This forwarding group already has its outgoing carrier handover recorded.',409);return reply(200,{record:await service.receiveSavedShipment(job,payload,writeAccess)});});}
    if(method==='POST'&&route==='/api/operations/search')return reply(200,service.list({...payload,manager:ownerProjection(),timeZone:store.read().settings.origin?.timeZone||'America/Los_Angeles'}));
    const savedReturnRequest=route.match(/^\/api\/operations\/returns\/requests\/([a-f0-9-]{36})$/i);
    if(method==='GET'&&savedReturnRequest){currentProof();const record=service.returnRequest(savedReturnRequest[1],{manager:ownerProjection()});currentProof();return reply(200,{record});}
    if(method==='POST'&&route==='/api/operations/intakes'){security.rateLimit(session,'operations-intake',{limit:60,windowMs:60000});return reply(200,{record:await service.saveIntake(payload,writeAccess)});}
    if(method==='POST'&&route==='/api/operations/returns'){
      security.rateLimit(session,'operations-intake',{limit:60,windowMs:60000});
      if(payload?.labelDocument!==undefined&&getImportedLabelsStore){
        const labels=await getImportedLabelsStore();assertWritable();
        writeAccess.labelDocumentOriginal=labels.returnEvidence?.(payload.labelDocument?.id);
      }
      return reply(200,{record:await service.saveReturn(payload,writeAccess)});
    }
    if(method==='GET'&&route==='/api/operations/inventory'){ownerNow();return reply(200,{items:service.inventory()});}
    if(method==='POST'&&route==='/api/operations/inventory'){ownerNow();return reply(200,{item:await service.adjustInventory(payload,writeAccess)});}
    if(method==='POST'&&route==='/api/operations/staff'){ownerNow();return reply(200,{staff:await service.saveStaff(payload,writeAccess)});}
    const match=route.match(/^\/api\/operations\/intakes\/([a-f0-9-]{36})(?:\/(link|status|handover|claim|reconcile))?$/i);
    if(match){const key=match[1],action=match[2];if(method==='GET'&&!action)return reply(200,{record:service.get(key,{manager:ownerProjection()})});if(method==='POST'){
      security.rateLimit(session,'operations-action',{limit:120,windowMs:60000});
      if(['link','status','handover'].includes(action)){const record=service.get(key),expectedLink=record.shipmentId,linkedAccess={actor:proof,assertWritable(){assertWritable();if(service.get(key).shipmentId!==expectedLink)throw new OperationsError('PICKUP_RECORD_CHANGED','This package was linked to saved labels at another counter. Refresh before changing it.',409);}},ids=[...new Set([expectedLink,...(action==='link'&&payload.shipmentId?[payload.shipmentId]:[])].filter(Boolean))].sort();return lockJobs(ids,async()=>{linkedAccess.assertWritable();const jobs=ids.length?await getShipmentStore():null,job=jobs?await jobs.get(action==='link'?payload.shipmentId:expectedLink):null;linkedAccess.assertWritable();if(action==='link')return reply(200,{record:await service.link(key,payload,job,linkedAccess)});if(expectedLink&&(action==='handover'||action==='status'&&payload.status==='labeled')&&!shipmentLabelsReady(job))throw new OperationsError('PICKUP_RECORD_CHANGED','The saved shipment or its physical label check changed. Open the original saved labels before recording pickup.',409);return reply(200,{record:await service[action==='status'?'setStatus':'handover'](key,payload,linkedAccess)});});}
      if(action==='claim')return reply(200,{record:await service.saveClaim(key,payload,writeAccess)});
      if(action==='reconcile'){ownerNow();return reply(200,{record:await service.reconcile(key,payload,writeAccess)});}
    }}
    const image=route.match(/^\/api\/operations\/intakes\/([a-f0-9-]{36})\/claims\/([a-f0-9-]{36})\/photos\/([a-f0-9-]{36})$/i);
    if(method==='GET'&&image){ownerNow();const photo=service.photo(image[1],image[2],image[3]);ownerNow();res.writeHead(200,{'Content-Type':photo.mime,'Content-Length':Buffer.byteLength(photo.base64,'base64'),'X-Content-Type-Options':'nosniff','Content-Disposition':'inline','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; sandbox"});res.end(Buffer.from(photo.base64,'base64'));return true;}
    throw new OperationsError('OPERATIONS_ROUTE_NOT_FOUND','This counter action was not found.',404);
  }};
}
