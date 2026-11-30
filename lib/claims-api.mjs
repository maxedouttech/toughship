import path from 'node:path';
import {createClaimsStore,ClaimsError,CLAIM_CARRIERS,CLAIM_REASONS,CLAIM_STATUSES} from './claims.mjs';
import {stationFromSession} from './station-context.mjs';

const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};

export function createClaimsApi({store,security,claimsStore,memory=false,cipher,restrictPermissions=true,now=Date.now}={}){
  let pending;
  const getStore=()=>claimsStore||(pending??=createClaimsStore({
    directory:store?.directory?path.join(store.directory,'claims'):undefined,
    memory:memory||!store?.directory,
    cipher,
    restrictPermissions,
    now,
  }));

  return {
    getStore,
    async handle(req,res,url,session,payload={}){
      if(!url.pathname.startsWith('/api/claims'))return false;
      try{
        const engine=await getStore();
        const route=url.pathname;
        if(req.method==='GET'&&route==='/api/claims'){
          const result=engine.list({
            status:url.searchParams.get('status')||'',
            carrier:url.searchParams.get('carrier')||'',
            query:url.searchParams.get('query')||'',
            offset:Number(url.searchParams.get('offset')||0),
            limit:Number(url.searchParams.get('limit')||100),
          });
          return send(res,200,{...result,carriers:CLAIM_CARRIERS,reasons:CLAIM_REASONS,statuses:CLAIM_STATUSES});
        }
        if(req.method==='GET'&&route==='/api/claims/export'){
          const exported=engine.exportCsv();
          return send(res,200,exported);
        }
        if(req.method==='POST'&&route==='/api/claims'){
          security.rateLimit(session,'claims-write',{limit:60,windowMs:60000});
          const station=stationFromSession(session);
          const claim=await engine.createClaim(payload,{actor:session?.counterActor,stationId:station?.stationId,stationName:station?.stationName});
          return send(res,200,{claim});
        }
        const updateMatch=route.match(/^\/api\/claims\/([a-f0-9-]{36})\/update$/i);
        if(req.method==='POST'&&updateMatch){
          security.rateLimit(session,'claims-write',{limit:60,windowMs:60000});
          const claim=await engine.updateClaim(updateMatch[1],payload,{actor:session?.counterActor});
          return send(res,200,{claim});
        }
        return send(res,404,{error:'This carrier claim action was not found.',code:'CLAIMS_ROUTE_NOT_FOUND'});
      }catch(error){
        if(error instanceof ClaimsError)return send(res,error.status||400,{error:error.message,code:error.code});
        throw error;
      }
    },
  };
}
