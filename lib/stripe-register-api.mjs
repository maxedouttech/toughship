import {createStripeTerminalClient,StripeTerminalError} from './stripe-terminal.mjs';
import {publicStripePayment,stripeReviewReason} from './register-card-state.mjs';
import {squareUuid} from './square-register-state.mjs';
import {stationFromSession} from './station-context.mjs';
import {checkpointContinuityEffect} from './continuity-context.mjs';
import {RegisterError} from './register.mjs';

export const STRIPE_CART_ROUTE=/^\/api\/register\/carts\/([a-f0-9-]{36})\/stripe\/(start|status|cancel)$/;
const CREATE_REPLAY_MS=23*60*60_000;
const PROCESS_REPLAY_MS=120_000;
const REFUND_REPLAY_MS=20*60*60_000;
const ENDED=new Set(['paid','canceled']);
const fail=(code,message,status=409)=>{throw new RegisterError(code,message,status);};
const reply=(res,value)=>{res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));return true;};

function only(body,keys){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!keys.includes(key)))fail('STRIPE_INPUT','Open the original sale to check its Stripe payment.',400);
}

function expected(row){
 return {id:row.intentId,referenceId:row.id,idempotencyKey:row.id,deviceId:row.deviceId,locationId:row.locationId,amountCents:row.amountCents};
}

export function createStripeRegisterApi({getConfig,getRegister,fetchImpl,now=Date.now,security,canOperate,requireOwner,withConfiguration,checkPrepared,withLinkedCharge}){
 const inFlight=new Set();
 const client=(config,beforeWrite)=>createStripeTerminalClient({environment:'production',accessToken:config.accessToken,fetchImpl,beforeWrite});

 async function exclusive(cartId,work){
  if(inFlight.has(cartId))fail('STRIPE_BUSY','Stripe is checking this payment. Wait a moment and check again.',429);
  inFlight.add(cartId);
  try{return await work();}finally{inFlight.delete(cartId);}
 }

 function originalConfig(row){
  const config=getConfig();
  if(config?.mode!=='production'||config.id!==row.connectionId||config.locationId!==row.locationId)fail('STRIPE_SETUP_CHANGED','Reconnect the original Stripe location before checking this payment.');
  return config;
 }

 function unchanged(config){
  const current=getConfig();
  if(current?.id!==config.id||current.locationId!==config.locationId||current.accessToken!==config.accessToken)fail('STRIPE_SETUP_CHANGED','The Stripe connection changed. Check the original payment again.');
 }

 async function verifySavedPayment(sale){
  const payment=sale?.payment;
  if(payment?.provider!=='stripe')return;
  const config=getConfig();
  if(config?.mode!=='production'||config.locationId!==payment.locationId)fail('STRIPE_SETUP_CHANGED','Reconnect the original Stripe location before checking this payment.');
  try{
   await client(config).verifyPayment({id:payment.paymentId,referenceId:sale.requestId,
    deviceId:payment.deviceId,locationId:payment.locationId,amountCents:payment.cardAppliedCents});
  }catch{
   fail('STRIPE_PAYMENT_REVIEW','Stripe could not confirm this original payment is still complete. Check the payment or refund in Stripe before finishing this shipment.');
  }
  unchanged(config);
 }

 async function advance({register,cartId,row,action,session,authorize,recover=false}){
  const settle=(status,payment,reviewReason)=>{
   authorize();canOperate();
   return register.reconcileStripe(cartId,row.id,{status,payment,reviewReason},session,{recover});
  };
  if(ENDED.has(row.status))return settle(row.status);
  // Stripe cannot charge an intent until its verified ID is durably saved here.
  if(!row.intentId&&(action==='cancel'||recover))return settle('canceled');
  const config=originalConfig(row);
  const check=()=>{authorize();canOperate();unchanged(config);};
  let checkpoint;
  const provider=client(config,async()=>{
   check();
   if(checkpoint)await checkpoint.check();
   check();
   checkpoint?.assertCurrent();
  });
  const claim=async effect=>{
   check();
   row=await register.claimStripeEffect(cartId,row.id,effect,session);
   checkpoint=await checkpointContinuityEffect('stripe-terminal',row.id);
   check();
  };
  const age=now()-row.startedAt;
  try{
   let intent,reader;
   if(!row.intentId){
    if(action!=='start'||row.effects.create>=2||row.effects.create&&!(age>=0&&age<CREATE_REPLAY_MS))return settle('review');
    await claim('create');
    intent=await provider.createIntent(expected(row));
    check();
    row=await register.saveStripeIntent(cartId,row.id,intent.id,session);
   }else{
    intent=await provider.getIntent(expected(row));
   }
   check();
   if(action==='cancel'&&!['succeeded','canceled'].includes(intent.status)){
    await claim('cancel');
    const cancellation={...expected(row),idempotencyKey:row.id+':'+row.effects.cancel};
    await provider.cancelReaderAction(cancellation);
    check();
    intent=await provider.cancelIntent(cancellation);
    check();
   }else if(action==='start'&&intent.status==='requires_payment_method'&&!row.effects.cancel&&
      (!row.effects.process||row.effects.process===1&&age>=0&&age<PROCESS_REPLAY_MS)){
    await claim('process');
    reader=await provider.processIntent(expected(row));
    check();
    intent=await provider.getIntent(expected(row));
    check();
   }
   if(intent.status==='succeeded'){
    const payment=await provider.verifyPayment(expected(row));
    check();
    return settle('paid',payment);
   }
   if(intent.status==='canceled')return settle('canceled',intent);
   if(row.effects.cancel)return settle('cancel_requested');
   if(['processing','requires_confirmation','requires_action'].includes(intent.status))return settle('pending');
   if(intent.status==='requires_payment_method'&&row.effects.process){
    reader??=await provider.getReader(expected(row));
    check();
    if(reader.action?.intentId===intent.id&&reader.action.status==='in_progress')return settle('in_progress');
    if(reader.action?.intentId===intent.id&&reader.action.status==='failed'&&stripeReviewReason(reader.action.failureCode))return settle('review',undefined,reader.action.failureCode);
   }
   return settle('review');
  }catch(error){
   if(!(error instanceof StripeTerminalError))throw error;
   check();
   return settle('review');
  }
 }

 async function cart(req,res,url,session,body){
  const match=STRIPE_CART_ROUTE.exec(url.pathname);
  if(!match)return false;
  if(req.method!=='POST'||url.search)fail('STRIPE_ROUTE','Open the original sale to use its Stripe reader.',404);
  canOperate();
  const [,cartId,action]=match;
  const authorize=()=>session.counterPermissionCheckNow('counter');
  authorize();
  security.rateLimit(session,'stripe-terminal-'+action,{limit:action==='status'?45:10,windowMs:60_000});
  return exclusive(cartId,async()=>{
   const register=await getRegister();
   authorize();
   let row=register.readStripe(cartId,session);
   if(action==='start'){
    only(body,['expectedRevision','expectedTotalCents','requestId']);
    if(!squareUuid(body.requestId)||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0||!Number.isSafeInteger(body.expectedTotalCents))fail('STRIPE_INPUT','Review the sale total before taking card payment.',400);
    if(row?.requestId!==body.requestId){
     row=await withConfiguration(async()=>{
      authorize();
      const config=getConfig(),device=config?.devices?.[stationFromSession(session).stationId];
      if(config?.mode!=='production'||!device)fail('STRIPE_NOT_PAIRED','Ask the owner to connect this register’s Stripe reader.');
      const reserve=scoped=>register.reserveStripe(cartId,body,scoped,
       {binding:{connectionId:config.id,deviceId:device.deviceId,locationId:config.locationId},checkPrepared});
      return withLinkedCharge?withLinkedCharge({register,cartId,payload:body,session},reserve):reserve(session);
     });
    }else if(row.amountCents!==body.expectedTotalCents){
     fail('REGISTER_REQUEST_CONFLICT','This request already belongs to a different Stripe payment.');
    }
   }else{
    only(body,['attemptId']);
    if(!row||row.id!==body.attemptId)fail('REGISTER_STRIPE_ATTEMPT_CHANGED','Open the original Stripe payment again.');
   }
   if(ENDED.has(row.status)){
    const cart=register.cart(cartId,session);
    return reply(res,{cart,stripePayment:publicStripePayment(row),...(cart.receipt?{receipt:cart.receipt}:{})});
   }
   return reply(res,await advance({register,cartId,row,action,session,authorize}));
  });
 }

 async function recover(res,body,session){
  canOperate();
  const authorize=()=>requireOwner(session);
  authorize();
  only(body,['cartId','attemptId']);
  const {cartId,attemptId}=body;
  if(!squareUuid(cartId)||!squareUuid(attemptId))fail('STRIPE_INPUT','Open the original unfinished sale before checking its payment.',400);
  security.rateLimit(session,'stripe-terminal-recover',{limit:20,windowMs:60_000});
  return exclusive(cartId,async()=>{
   const register=await getRegister();
   authorize();
   const row=await register.readStripeForRecovery(cartId,session);
   if(row?.id!==attemptId)fail('REGISTER_STRIPE_ATTEMPT_CHANGED','Open the original Stripe payment again.');
   return reply(res,await advance({register,cartId,row,action:'status',session,authorize,recover:true}));
  });
 }

 async function refund(req,res,saleId,session,body){
  const authorize=()=>session.counterPermissionCheckNow('refunds');
  authorize();
  const register=await getRegister();
  const canResume=row=>{
   const age=now()-row.record.createdAt;
   return row.status==='pending'&&!row.refundId&&(!row.dispatches||row.dispatches===1&&age>=0&&age<REFUND_REPLAY_MS);
  };
  const read=()=>register.readCardRefund(saleId,session,'stripe');
  if(req.method==='GET'){
   canOperate();
   const {row}=read();authorize();
   return reply(res,{status:row?.review&&row.status==='pending'?'review':row?.status||'ready',...(row?{amountCents:row.record.totalCents,canResume:canResume(row)}:{})});
  }
  const checking=body?.action==='check',resuming=body?.action==='resume';
  if(checking||resuming)only(body,['method','action']);
  else only(body,['lines','reason','restock','method','requestId','approvalId']);
  security.rateLimit(session,'stripe-terminal-refund',{limit:20,windowMs:60_000});
  return exclusive('refund:'+saleId,async()=>{
   authorize();canOperate();
   const original=read(),payment=original.sale.payment,config=originalConfig(payment);
   const check=()=>{authorize();canOperate();unchanged(config);};
   const result=checking||resuming?original:await withConfiguration(async()=>{
    check();
    return register.reserveCardRefund(saleId,body,session,'stripe');
   });
   check();
   if(result.refund)return reply(res,{status:'completed',refund:result.refund});
   if(result.failed)return reply(res,{status:'failed'});
   let {row}=result;
   if(!row||row.status==='failed')return reply(res,{status:row?.status||'ready'});
   const provider=client(config,()=>check());
   const settle=async outcome=>{
    check();
    const saved=await register.settleCardRefund(saleId,row.record.id,outcome,session,'stripe');
    check();
    return reply(res,{...saved,...(saved.status==='review'?{canResume:canResume(row)&&!outcome.id}:{})});
   };
   const expectedRefund=chargeId=>({paymentId:payment.paymentId,chargeId,amountCents:row.record.totalCents,
    attemptId:row.record.id,idempotencyKey:row.record.id,refundId:row.refundId});
   let proof,external=false;
   try{
    if(row.refundId)proof=await provider.getRefund(expectedRefund(row.chargeId));
    else{
     const captured=await provider.verifyPayment({id:payment.paymentId,referenceId:result.sale.requestId,
      deviceId:payment.deviceId,locationId:payment.locationId,amountCents:payment.cardAppliedCents},{allowRefunds:true});
     if(row.chargeId&&row.chargeId!==captured.chargeId)fail('STRIPE_REFUND_REVIEW','Stripe returned a different original charge. Review it before trying again.');
     const expected=expectedRefund(captured.chargeId);
     const history=await provider.listRefunds(expected);
     const matching=history.filter(item=>item.attemptId===expected.attemptId);
     if(matching.length){
      if(!row.dispatches||matching.length!==1||matching[0].amountCents!==expected.amountCents||matching[0].chargeId!==expected.chargeId)
        return settle({status:'review'});
      [proof]=matching;
     }else if(captured.refundedCents!==result.refundedCents||history.some(item=>!result.knownRefundIds.includes(item.id))){
      if(row.dispatches)return settle({status:'review'});
      external=true;
     }else if(checking||!canResume(row))return settle({status:'review'});
     else{
      check();
      row=await register.claimCardRefund(saleId,row.record.id,{chargeId:captured.chargeId},session,'stripe');
      const checkpoint=await checkpointContinuityEffect('stripe-terminal',row.record.id);
      check();await checkpoint?.check?.();check();
      proof=await provider.createRefund(expected);
     }
    }
   }catch(error){
    if(!(error instanceof StripeTerminalError))throw error;
    return settle({status:'review'});
   }
   if(external){
    check();
    await register.settleCardRefund(saleId,row.record.id,{status:'not_sent'},session,'stripe');
    fail('STRIPE_REFUND_EXTERNAL_REVIEW','Stripe shows a refund outside ShipSimple. Check the original payment before refunding it again.');
   }
   const status={succeeded:'COMPLETED',pending:'PENDING',failed:'FAILED',canceled:'FAILED',requires_action:'review'}[proof.status];
   return settle({id:proof.id,chargeId:proof.chargeId,status});
  });
 }

 return {cart,recover,refund,verifySavedPayment};
}
