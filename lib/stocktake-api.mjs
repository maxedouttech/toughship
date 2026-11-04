import {readStocktakeItemProof,readStocktakeReceipt} from './financial-proofs.mjs';
import path from 'node:path';
import {createStocktakeStore} from './stocktake-store.mjs';
import {createStocktakes} from './stocktakes.mjs';
import {stocktakeHash,stocktakePostContent,stocktakeFail as fail} from './stocktake-format.mjs';
import {stationFromSession,runWithStation} from './station-context.mjs';

const identity=current=>JSON.stringify(current?[current.id,current.role,current.signedInAt,current.signInKey]:null);
/** Capture before request-body reads or lazy initialization, never after them. */
export function stocktakeRequestAccess({session,staffEngine,security}){
  const original=identity(staffEngine.publicState(session).current),station=stationFromSession(session),stationKey=JSON.stringify(station),ownerLease=session.managerLeaseId??null;
  const authorizeNow=(permission='counter')=>{
    const currentStation=stationFromSession(session);if(JSON.stringify(currentStation)!==stationKey)fail('STOCKTAKE_STATION_CHANGED','This register changed. Open the latest saved count.',401);
    if(permission==='owner'){security.requireManager(session);if((session.managerLeaseId??null)!==ownerLease)fail('STOCKTAKE_OWNER_CHANGED','Owner approval changed. Review this count again.',401);}
    staffEngine.authorize(session,permission==='counter'&&staffEngine.permissionPolicyNow?.()?'stock_count':permission,{touch:false});const current=staffEngine.publicState(session).current;
    if(!current||identity(current)!==original)fail('STOCKTAKE_EMPLOYEE_CHANGED','The employee changed. Your original count is kept for that employee.',401);
    return {staffId:current.id,name:current.name,role:current.role,signInKey:current.signInKey,stationId:station.stationId,stationName:station.stationName};
  };
  return {authorizeNow,targetNow(staffId){authorizeNow('owner');const target=staffEngine.admin(session).people.find(person=>person.id===staffId&&person.active);if(!target)fail('STOCKTAKE_TARGET_INVALID','Choose an active employee to continue this count.');return {staffId:target.id,name:target.name};},station};
}

export async function createStocktakeApi({store,getRegister,cipher,storage,memory=false,restrictPermissions=true,now=Date.now,resolveIdentifier}){
  storage??=await createStocktakeStore({directory:store.directory?path.join(store.directory,'stocktakes'):undefined,memory,cipher,restrictPermissions});
  const engine=await getRegister();
  const service=createStocktakes(storage,{
    now,resolveIdentifier:code=>{const catalog=engine.catalog();if(resolveIdentifier)return resolveIdentifier(catalog,code);if(catalog.identifierLookup?.version===1&&((catalog.identifierLookup.blockedCodes||[]).includes(code)||(catalog.identifierLookup.codes||[]).some(row=>row.code===code)))return {status:'blocked',message:'This code needs the shared barcode resolver. Find the product by name and enter individual units; ask the setup person to finish the barcode connection.'};return null;},getItemProof:(id,access)=>readStocktakeItemProof(engine,id,{authorizeNow:()=>access.authorizeNow('counter')}),getItems:()=>engine.readWorking().catalog.items.filter(row=>row.active&&row.trackStock&&['products','packing'].includes(row.category)).map(({id,name,barcode,stockQuantity})=>({id,name,barcode,stockQuantity})),getPosted:(input,access)=>readStocktakeReceipt(engine,input,{authorizeNow:()=>access.authorizeNow('counter')}),
    postLedger:async(input,access)=>{
      const original=access.authorizeNow('owner'),binding=stocktakeHash(original);
      const check=()=>{const current=access.authorizeNow('owner');if(stocktakeHash(current)!==binding)fail('STOCKTAKE_EMPLOYEE_CHANGED','The employee changed. Check the original posting result.',401);return current;};
      const sourceNow=()=>{check();const saved=storage.read().sessions.find(row=>row.id===input.sessionId&&row.ownerStaffId===original.staffId);return !!saved&&saved.status==='counting'&&saved.pendingPost?.requestId===input.requestId&&saved.pendingPost.contentFingerprint===input.contentFingerprint&&stocktakeHash(stocktakePostContent(saved.rows))===input.contentFingerprint;};
      const session={catalogAuthorizationCheckNow:check,catalogActorNow:()=>{const who=check();return {kind:'staff',staffId:who.staffId,name:who.name,role:who.role};},stocktakeSourceNow:sourceNow};
      return runWithStation(access.station,()=>engine.postStocktake(input,session));
    }
  });
  const send=(res,value)=>{res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
  return {getStore:()=>storage,busy:()=>service.busy(),async handle(req,res,url,access,payload){
    const route=url.pathname;if(!route.startsWith('/api/stocktakes/'))return false;
    access.authorizeNow(['post','handover','recovery','resolve','cleanup'].includes(route.split('/').at(-1))?'owner':'counter');
    if(req.method==='GET'){
      if(route==='/api/stocktakes/list')return send(res,service.list(access,{offset:Number(url.searchParams.get('offset')||0)}));
      if(route==='/api/stocktakes/cleanup')return send(res,service.cleanupPreview(access));
      if(route==='/api/stocktakes/recovery')return send(res,service.recovery(access));
      const request=route.match(/^\/api\/stocktakes\/requests\/([a-f0-9-]{36})$/i);if(request)return send(res,service.request(request[1],access));
      const match=route.match(/^\/api\/stocktakes\/([a-f0-9-]{36})(?:\/(items|review|item)(?:\/([a-f0-9-]{36}))?)?$/i);
      if(match){const [,id,action,itemId]=match;return send(res,await(action==='items'?service.items(id,{query:url.searchParams.get('q')||''},access):action==='item'?service.item(id,itemId,access):action==='review'?service.review(id,access):service.get(id,access)));}
    }
    if(req.method==='POST'){if(store.read().restoreReviewRequired)fail('RESTORE_REVIEW_REQUIRED','Finish the owner recovery review before changing physical stock counts.',409);const action=route.slice('/api/stocktakes/'.length);if(['create','claim','count','editor','remove','discard','post','handover','resolve','cleanup'].includes(action))return send(res,await service[action](payload,access));}
    fail('STOCKTAKE_NOT_FOUND','This stock-count action was not found.',404);
  }};
}
