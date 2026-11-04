import {createReturnCharges,ReturnChargeError,assertReturnChargeAccess} from './return-charges.mjs';
import {createReturnChargesStore} from './return-charges-store.mjs';
import path from 'node:path';
const send=(res,value)=>{res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
export function createReturnChargesApi(options){
 let pending,servicePromise,busy=0;
 const getStore=()=>options.returnChargesStore||(pending??=createReturnChargesStore({directory:options.store.directory?path.join(options.store.directory,'return-charges'):undefined,memory:options.memory===true,cipher:options.returnChargesCipher,restrictPermissions:options.restrictPermissions}));
 const getService=()=>servicePromise??=(async()=>createReturnCharges({...options,chargeStore:await getStore()}))();
 return {getStore,isBusy:()=>busy>0,async handle(req,res,url,session,payload={}){
  const route=url.pathname;if(!route.startsWith('/api/return-charges'))return false;
  assertReturnChargeAccess(options.security,session);const service=await getService();assertReturnChargeAccess(options.security,session);const respond=value=>{assertReturnChargeAccess(options.security,session);return send(res,value);};
  if(req.method==='GET'&&route==='/api/return-charges/options')return respond(await service.options(session));
  if(req.method==='POST'&&route==='/api/return-charges/settings'){busy++;try{return respond(await service.settings(payload,session));}finally{busy--;}}
  const match=route.match(/^\/api\/return-charges\/([a-f0-9-]{36})(?:\/(prepare))?$/i);
  if(match){if(req.method==='GET'&&!match[2])return respond(await service.view(match[1],session));if(req.method==='POST'&&match[2]==='prepare'){options.security.rateLimit(session,'return-charge',{limit:60,windowMs:60000});busy++;try{return respond(await service.prepare(match[1],payload,session));}finally{busy--;}}}
  throw new ReturnChargeError('RETURN_CHARGE_ROUTE','This return-charge action was not found.',404);
 }};
}
