import path from 'node:path';
import {createOperationsStore, OperationsError} from './operations.mjs';

const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
export function createOperationsApi({store,security,getShipmentStore,now=Date.now,operationsStore,memory=false,cipher,restrictPermissions=true}={}){
  let pending;
  const operations=()=>operationsStore||(pending??=createOperationsStore({directory:store.directory?path.join(store.directory,'operations'):undefined,memory,cipher,restrictPermissions,now}));
  const manager=session=>session?.managerUnlocked===true;
  const assertReceiveWritable=()=>{const data=store.read();if(data.maintenanceRestorePending||data.restoreReviewRequired)throw new OperationsError('RESTORE_REVIEW_REQUIRED','Finish store recovery and the owner review before receiving more packages.',409);if(data.shippingHold)throw new OperationsError('PURCHASE_ON_HOLD','Finish the shipping purchase or its recovery check before receiving more packages.',409);};
  const publicState=async()=> (await operations()).publicState();
  return {publicState,getStore:operations,async handle(req,res,url,session,payload={}){
    const route=url.pathname,method=req.method;
    if(!route.startsWith('/api/operations'))return false;
    if(method==='POST'&&['/api/operations/intakes','/api/operations/returns'].includes(route))assertReceiveWritable();
    const service=await operations();
    if(method==='GET'&&route==='/api/operations')return send(res,200,await publicState());
    if(method==='POST'&&route==='/api/operations/search')return send(res,200,service.list({...payload,manager:manager(session),timeZone:store.read().settings.origin?.timeZone||'America/Los_Angeles'}));
    if(method==='POST'&&route==='/api/operations/intakes'){security.rateLimit(session,'operations-intake',{limit:60,windowMs:60000});return send(res,200,{record:await service.saveIntake(payload,{assertWritable:assertReceiveWritable})});}
    if(method==='POST'&&route==='/api/operations/returns'){security.rateLimit(session,'operations-intake',{limit:60,windowMs:60000});return send(res,200,{record:await service.saveReturn(payload,{assertWritable:assertReceiveWritable})});}
    if(method==='GET'&&route==='/api/operations/inventory'){security.requireManager(session);return send(res,200,{items:service.inventory()});}
    if(method==='POST'&&route==='/api/operations/inventory'){security.requireManager(session);return send(res,200,{item:await service.adjustInventory(payload)});}
    if(method==='POST'&&route==='/api/operations/staff'){security.requireManager(session);return send(res,200,{staff:await service.saveStaff(payload)});}
    const match=route.match(/^\/api\/operations\/intakes\/([a-f0-9-]{36})(?:\/(link|status|handover|claim|reconcile))?$/i);
    if(match){const key=match[1],action=match[2];if(method==='GET'&&!action)return send(res,200,{record:service.get(key,{manager:manager(session)})});if(method==='POST'){
      security.rateLimit(session,'operations-action',{limit:120,windowMs:60000});
      if(action==='link'){const jobs=await getShipmentStore(),job=await jobs.get(payload.shipmentId);return send(res,200,{record:await service.link(key,payload,job)});}
      if(action==='status')return send(res,200,{record:await service.setStatus(key,payload)});
      if(action==='handover')return send(res,200,{record:await service.handover(key,payload)});
      if(action==='claim')return send(res,200,{record:await service.saveClaim(key,payload)});
      if(action==='reconcile'){security.requireManager(session);return send(res,200,{record:await service.reconcile(key,payload)});}
    }}
    const image=route.match(/^\/api\/operations\/intakes\/([a-f0-9-]{36})\/claims\/([a-f0-9-]{36})\/photos\/([a-f0-9-]{36})$/i);
    if(method==='GET'&&image){security.requireManager(session);const photo=service.photo(image[1],image[2],image[3]);res.writeHead(200,{'Content-Type':photo.mime,'Content-Length':Buffer.byteLength(photo.base64,'base64'),'X-Content-Type-Options':'nosniff','Content-Disposition':'inline','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; sandbox"});res.end(Buffer.from(photo.base64,'base64'));return true;}
    throw new OperationsError('OPERATIONS_ROUTE_NOT_FOUND','This counter action was not found.',404);
  }};
}
