import path from 'node:path';
import {createNotaryLogStore,NotaryLogError,NOTARY_ACT_TYPES,NOTARY_ID_METHODS} from './notary-log.mjs';
import {stationFromSession} from './station-context.mjs';

const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};

export function createNotaryLogApi({store,security,notaryLogStore,memory=false,cipher,restrictPermissions=true,now=Date.now}={}){
  let pending;
  const getStore=()=>notaryLogStore||(pending??=createNotaryLogStore({
    directory:store?.directory?path.join(store.directory,'notary-log'):undefined,
    memory:memory||!store?.directory,
    cipher,
    restrictPermissions,
    now,
  }));

  const timeZone=()=>store?.read?.()?.settings?.origin?.timeZone||'America/Los_Angeles';

  return {
    getStore,
    async handle(req,res,url,session,payload={}){
      if(!url.pathname.startsWith('/api/notary-log'))return false;
      try{
        const log=await getStore();
        const route=url.pathname;
        if(req.method==='GET'&&route==='/api/notary-log'){
          const limitRaw=url.searchParams.get('limit');
          const offsetRaw=url.searchParams.get('offset');
          const limit=limitRaw&&/^\d+$/.test(limitRaw)?Number(limitRaw):100;
          const offset=offsetRaw&&/^\d+$/.test(offsetRaw)?Number(offsetRaw):0;
          const result=log.list({
            query:url.searchParams.get('query')||'',
            from:url.searchParams.get('from')||'',
            to:url.searchParams.get('to')||'',
            limit,
            offset,
            timeZone:timeZone(),
          });
          return send(res,200,{...result,actTypes:NOTARY_ACT_TYPES,idMethods:NOTARY_ID_METHODS,timeZone:timeZone()});
        }
        if(req.method==='GET'&&route==='/api/notary-log/export'){
          const exported=log.exportCsv({
            from:url.searchParams.get('from')||'',
            to:url.searchParams.get('to')||'',
            timeZone:timeZone(),
          });
          return send(res,200,{filename:exported.filename,csvText:exported.csvText,rowCount:exported.rowCount,chainValid:exported.chainValid});
        }
        if(req.method==='POST'&&route==='/api/notary-log/entries'){
          security.rateLimit(session,'notary-log-write',{limit:60,windowMs:60000});
          const station=stationFromSession(session);
          const actor=session?.counterActor;
          const entry=await log.addEntry(payload,{actor,stationId:station?.stationId,stationName:station?.stationName});
          return send(res,200,{entry,chainValid:log.verifyChain()});
        }
        return send(res,404,{error:'This notary logbook action was not found.',code:'NOTARY_ROUTE_NOT_FOUND'});
      }catch(error){
        if(error instanceof NotaryLogError)return send(res,error.status||400,{error:error.message,code:error.code});
        throw error;
      }
    },
  };
}
