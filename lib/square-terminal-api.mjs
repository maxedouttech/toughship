import {randomUUID} from 'node:crypto';
import {createSquareTerminalClient,SQUARE_TERMINAL_SANDBOX_DEVICE_ID} from './square-terminal.mjs';
import {squareId,squareUuid,publicSquarePayment} from './square-register-state.mjs';
import {stationFromSession} from './station-context.mjs';
import {RegisterError} from './register.mjs';
import {checkpointContinuityEffect} from './continuity-context.mjs';

export const SQUARE_SETUP_ROOT='/api/square-terminal/';
export const SQUARE_CART_ROUTE=/^\/api\/register\/carts\/([a-f0-9-]{36})\/square\/(start|status|cancel)$/;
const TTL=10*60_000;
const cancelReasons=new Set(['BUYER_CANCELED','SELLER_CANCELED']);
const phases={PENDING:'pending',IN_PROGRESS:'in_progress',CANCEL_REQUESTED:'cancel_requested'};
const fail=(code,message,status=409)=>{throw new RegisterError(code,message,status);};
const reply=(res,value)=>{res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};
const only=(body,keys)=>{if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!keys.includes(key)))fail('SQUARE_INPUT','Review the current Square action and try again.',400);};

export function createSquareTerminalApi({store,security,getRegister,fetchImpl,now=Date.now,practice,checkPrepared}){
 const setups=new Map(),pairings=new Map(),inFlight=new Set();
 const client=(environment,accessToken)=>createSquareTerminalClient({environment,accessToken,fetchImpl,now});
 const live=data=>data.squareTerminal;
 const current=()=>live(store.read());
 const station=session=>stationFromSession(session);
 const owner=session=>{session.ownerCredentialRequestCheckNow?.({owner:true});security.requireManager(session);};
 const canOperate=()=>{
  const data=store.read();
  if(practice||data.maintenanceRestorePending||data.restoreReviewRequired||data.rescueReviewRequired)fail('SQUARE_UNAVAILABLE','Open the store register after finishing recovery to use Square Terminal.');
 };
 function publicRegister(session){
  const data=store.read(),device=live(data)?.devices?.[station(session).stationId];
  const available=!!device&&!practice&&!data.maintenanceRestorePending&&!data.restoreReviewRequired&&!data.rescueReviewRequired;
  return {available,mode:'production',...(available?{deviceName:device.name}:{})};
 }
 function pairingKey(session){return `${session.id}:${session.managerLeaseId}:${station(session).stationId}`;}
 function purge(map){for(const [key,row] of map)if(row.expiresAt<=now())map.delete(key);}
 function putTemporary(map,key,row){purge(map);if(map.size>=32&&!map.has(key))fail('SQUARE_SETUP_BUSY','Wait for another Square setup to finish.',429);const expiresAt=now()+TTL;map.set(key,{...row,expiresAt});setTimeout(()=>{if(map.get(key)?.expiresAt===expiresAt)map.delete(key);},TTL).unref();}
 function ownerState(session){
  owner(session);const config=current(),{stationId,stationName}=station(session);
  purge(pairings);const pair=pairings.get(pairingKey(session));
  return {connection:config?{mode:'production',locationId:config.locationId,locationName:config.locationName}:null,station:{id:stationId,name:stationName},device:config?.devices?.[stationId]||null,pairing:pair&&pair.connectionId===config?.id?{code:pair.code,pairBy:pair.pairBy,status:pair.status}:null};
 }
 async function exclusive(key,action){
  if(inFlight.has(key))fail('SQUARE_BUSY','Square is still checking this action. Wait a moment and check again.',429);
  inFlight.add(key);try{return await action();}finally{inFlight.delete(key);}
 }
 function setupRow(payload,session){
  purge(setups);const row=setups.get(payload.setupId);
  if(!row||row.key!==pairingKey(session))fail('SQUARE_SETUP_EXPIRED','Enter the Square access token again to restart setup.');
  const location=row.locations.find(value=>value.id===payload.locationId);
  if(!location)fail('SQUARE_LOCATION_REQUIRED','Choose a location from the verified Square list.',400);
  return {row,location};
 }
 async function assertSetupAllowed(session){
  owner(session);canOperate();
  if((await getRegister()).squarePending())fail('SQUARE_PAYMENT_ACTIVE','Check the pending Square payment before changing the Square connection.');
  owner(session);
 }
 const expected=row=>({id:row.checkoutId,idempotencyKey:row.id,referenceId:row.id,deviceId:row.deviceId,locationId:row.locationId,amountCents:row.amountCents,startedAt:row.startedAt});
 async function completedPayment(provider,checkout,row){
  if(checkout.paymentIds.length!==1)fail('SQUARE_PAYMENT_REVIEW','Square did not confirm exactly one full payment. Check this original sale in Square.');
  return provider.verifyPayment({...expected(row),id:checkout.paymentIds[0],checkoutId:checkout.id});
 }
 async function verifySavedPayment(sale){
  const payment=sale?.payment;
  if(payment?.provider!=='square')return;
  const config=current();
  if(!config||config.locationId!==payment.locationId)fail('SQUARE_PAYMENT_REVIEW','Restore the original Square connection before using this payment to finish a shipment.');
  try{await client('production',config.accessToken).verifyPayment({id:payment.paymentId,checkoutId:payment.checkoutId,locationId:payment.locationId,referenceId:sale.requestId,deviceId:payment.deviceId,amountCents:payment.cardAppliedCents});}
  catch{fail('SQUARE_PAYMENT_REVIEW','Square could not confirm the original payment is still complete. Check the payment or refund in Square before finishing this shipment.');}
  if(current()?.id!==config.id)fail('SQUARE_PAYMENT_REVIEW','The Square connection changed. Check the original payment again.');
 }
 async function sandbox(payload,session){
  const {row,location}=setupRow(payload,session);
  if(row.mode!=='sandbox')fail('SQUARE_SANDBOX_REQUIRED','Enter a Sandbox access token to run the sample.',400);
  return exclusive('sandbox:'+payload.setupId,async()=>{
   owner(session);
   const amountCents=100;
   const existing=row.sample;
   if(existing&&existing.locationId!==location.id)fail('SQUARE_SAMPLE_LOCATION','Open a new test to check a different location.');
   const sample=row.sample??={id:randomUUID(),startedAt:now(),deviceId:SQUARE_TERMINAL_SANDBOX_DEVICE_ID,locationId:location.id,amountCents};
   if(sample.completed)return {status:'completed',amountCents};
   const provider=client('sandbox',row.accessToken);
   const checkout=existing?(sample.checkoutId?await provider.getCheckout(expected(sample)):await provider.findCheckout(expected(sample))):await provider.createCheckout(expected(sample));
   owner(session);
   if(checkout)sample.checkoutId=checkout.id;
   if(checkout?.status==='COMPLETED'){await completedPayment(provider,checkout,sample);owner(session);sample.completed=true;delete row.accessToken;}
   return {status:sample.completed?'completed':'pending',amountCents};
  });
 }
 async function setup(req,res,url,session,body={}){
  if(!url.pathname.startsWith(SQUARE_SETUP_ROOT))return false;
  owner(session);canOperate();
  const action=url.pathname.slice(SQUARE_SETUP_ROOT.length),method=req.method;
  if(method==='GET'&&action==='setup')return reply(res,ownerState(session));
  security.rateLimit(session,'square-terminal-setup',{limit:40,windowMs:60_000});
  if(method==='POST'&&action==='locations'){
   only(body,['mode','accessToken']);
   const {mode}=body,accessToken=typeof body.accessToken==='string'?body.accessToken.trim():'';
   const locations=await client(mode,accessToken).listLocations();owner(session);
   if(!locations.length)fail('SQUARE_NO_LOCATIONS','Square returned no active US location for this token.');
   const setupId=randomUUID();putTemporary(setups,setupId,{mode,accessToken,locations,key:pairingKey(session)});
   return reply(res,{setupId,locations});
  }
  if(method==='POST'&&action==='test'){only(body,['setupId','locationId']);return reply(res,await sandbox(body,session));}
  if(method==='POST'&&action==='setup')return exclusive('configuration',async()=>{
   only(body,['setupId','locationId']);await assertSetupAllowed(session);
   const {row,location}=setupRow(body,session);
   if(row.mode!=='production')fail('SQUARE_PRODUCTION_REQUIRED','Use the Production access token to connect a physical Square Terminal.',400);
   await store.update(data=>{
    owner(session);const previous=live(data);
    data.squareTerminal={id:randomUUID(),accessToken:row.accessToken,locationId:location.id,locationName:location.name,devices:previous?.locationId===location.id?previous.devices:{}};
   },{authorizeNow:()=>owner(session)});
   setups.delete(body.setupId);pairings.clear();return reply(res,ownerState(session));
  });
  if((method==='POST'&&['pair','pair/check'].includes(action))||(method==='DELETE'&&action==='device'))return exclusive('configuration',async()=>{
   only(body,[]);await assertSetupAllowed(session);
   const {stationId,stationName}=station(session),config=current(),key=pairingKey(session);
   if(!config)fail('SQUARE_NOT_CONNECTED','Connect the store’s Square account before pairing a Terminal.');
   const assertOriginal=()=>{owner(session);if(current()?.id!==config.id||station(session).stationId!==stationId)fail('SQUARE_SETUP_CHANGED','The Square connection or register changed. Open setup again.');};
   if(action==='device'){
    await store.update(data=>{assertOriginal();delete data.squareTerminal.devices[stationId];},{authorizeNow:assertOriginal});pairings.delete(key);
   }else{
    const provider=client('production',config.accessToken);
    if(action==='pair'){
     const pair=await provider.createDeviceCode({locationId:config.locationId,name:stationName,idempotencyKey:randomUUID()});
     assertOriginal();putTemporary(pairings,key,{...pair,connectionId:config.id});
    }else{
     purge(pairings);const pair=pairings.get(key);
     if(!pair||pair.connectionId!==config.id)fail('SQUARE_PAIR_EXPIRED','Get a new pairing code on this register.');
     const checked=await provider.getDeviceCode({id:pair.id,locationId:config.locationId});assertOriginal();
     if(checked.status==='PAIRED'){
      if(checked.deviceId===SQUARE_TERMINAL_SANDBOX_DEVICE_ID)fail('SQUARE_DEVICE_INVALID','Pair the physical Square Terminal assigned to this register.');
      await store.update(data=>{
       assertOriginal();const devices=data.squareTerminal.devices;
       if(Object.entries(devices).some(([id,device])=>id!==stationId&&device.deviceId===checked.deviceId))fail('SQUARE_DEVICE_IN_USE','That Terminal is already assigned to another register.');
       devices[stationId]={name:stationName+' Square Terminal',deviceId:checked.deviceId};
      },{authorizeNow:assertOriginal});pairings.delete(key);
     }else Object.assign(pair,checked);
    }
   }
   return reply(res,ownerState(session));
  });
  fail('SQUARE_ROUTE','This Square setup action is unavailable.',404);
 }

 async function cart(req,res,url,session,body={}){
  const match=SQUARE_CART_ROUTE.exec(url.pathname);
  if(!match)return false;
  if(req.method!=='POST'||url.search)fail('SQUARE_ROUTE','This Square payment action is unavailable.',404);
  canOperate();const [,cartId,action]=match;
  const authorization=()=>session.counterPermissionCheckNow('counter');
  authorization();security.rateLimit(session,'square-terminal-'+action,{limit:action==='status'?45:10,windowMs:60_000});
  return exclusive('cart:'+cartId,async()=>{
   const register=await getRegister();authorization();
   let row=register.readSquare(cartId,session);
   if(action==='start'){
    only(body,['expectedRevision','expectedTotalCents','requestId']);
    if(!squareUuid(body.requestId))fail('SQUARE_INPUT','Reopen the sale before starting a Square payment.',400);
    if(row?.requestId!==body.requestId){
     row=await exclusive('configuration',async()=>{
      const config=current(),device=config?.devices?.[station(session).stationId];
      if(!device)fail('SQUARE_NOT_PAIRED','Ask the owner to pair this register’s Square Terminal.');
      return register.reserveSquare(cartId,body,session,{binding:{connectionId:config.id,deviceId:device.deviceId,locationId:config.locationId},checkPrepared});
     });
    }
   }else{
    only(body,['attemptId']);
    if(!row||row.id!==body.attemptId)fail('REGISTER_SQUARE_ATTEMPT_CHANGED','Open the original Square payment again.');
   }
   if(!row)fail('REGISTER_SQUARE_ATTEMPT_CHANGED','Open the original Square payment again.');
   if(['paid','canceled'].includes(row.status)){
    const cart=register.cart(cartId,session);return reply(res,{cart,squarePayment:publicSquarePayment(row),...(cart.receipt?{receipt:cart.receipt}:{})});
   }
   const config=current();
   if(config?.id!==row.connectionId||config.locationId!==row.locationId)fail('SQUARE_SETUP_CHANGED','Check the original payment with the store owner before collecting payment again.');
   const provider=client('production',config.accessToken);
   let checkout,proof,sending=false;
   try{
    if(!row.dispatchCount&&action==='cancel')return reply(res,await register.reconcileSquare(cartId,row.id,{status:'canceled'},session));
    if(row.dispatchCount)checkout=row.checkoutId?await provider.getCheckout(expected(row)):await provider.findCheckout(expected(row));
    const age=now()-row.startedAt;
    if(action==='start'&&!checkout&&(!row.dispatchCount||row.dispatchCount===1&&age>=0&&age<120_000)){
     row=await register.claimSquareDispatch(cartId,row.id,session);
     await checkpointContinuityEffect('square-terminal',row.id);authorization();sending=true;checkout=await provider.createCheckout(expected(row));sending=false;
    }
    authorization();
    if(action==='cancel'&&checkout&&['PENDING','IN_PROGRESS'].includes(checkout.status)&&row.status!=='cancel_requested'){
     await register.reconcileSquare(cartId,row.id,{status:'cancel_requested',checkoutId:checkout.id},session);
     await checkpointContinuityEffect('square-terminal',row.id);authorization();
     checkout=await provider.cancelCheckout({...expected(row),id:checkout.id});authorization();
    }
    if(checkout?.status==='COMPLETED'){proof=await completedPayment(provider,checkout,row);authorization();}
   }catch(error){
    if(error?.name!=='SquareTerminalError'&&error?.code!=='SQUARE_PAYMENT_REVIEW')throw error;
    authorization();
    if(sending&&row.dispatchCount===1&&error.code==='SQUARE_TERMINAL_AUTH'){
     await register.reconcileSquare(cartId,row.id,{status:'canceled'},session);
     throw error;
    }
    return reply(res,await register.reconcileSquare(cartId,row.id,{status:'review',checkoutId:checkout?.id},session));
   }
   const canceled=checkout?.status==='CANCELED'&&cancelReasons.has(checkout.cancelReason)&&checkout.paymentIds.length===0;
   const status=proof?'paid':canceled?'canceled':phases[checkout?.status]||'review';
   return reply(res,await register.reconcileSquare(cartId,row.id,{status,checkoutId:checkout?.id,payment:proof},session));
  });
 }
 return {setup,cart,publicRegister,verifySavedPayment,close(){setups.clear();pairings.clear();}};
}
