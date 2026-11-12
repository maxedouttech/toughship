import {randomUUID} from 'node:crypto';
import {createStripeTerminalClient} from './stripe-terminal.mjs';
import {RegisterError} from './register.mjs';
import {stationFromSession} from './station-context.mjs';
import {assertTestStoragePath, requireTestStorageScope} from './test-storage-scope.mjs';

export const STRIPE_SETUP_ROOT='/api/stripe-terminal/';
const SETUP_TTL=10*60_000;
const SAMPLE_AMOUNT_CENTS=100;
const fail=(code,message,status=409)=>{throw new RegisterError(code,message,status);};
const reply=(res,body)=>{
  res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(body));
  return true;
};

function only(body,keys){
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!keys.includes(key))){
    fail('STRIPE_SETUP_INPUT','Review the current Stripe Terminal setup step and try again.',400);
  }
}

function readerView({id,name,status,deviceType}){
  return {id,name,status,deviceType};
}

export function createStripeTerminalSetup({store,security,getRegister,fetchImpl,now=Date.now,practice,testOnly=false,demoRegisterConfig=null}){
  if(demoRegisterConfig){
    if(!testOnly)throw new Error('A simulated Stripe reader requires the isolated Stripe demo.');
    requireTestStorageScope();
    if(store.directory)assertTestStoragePath(store.directory);
  }
  const attempts=new Map();
  let configuring=false;
  const configNow=()=>store.read().stripeTerminal;
  const registerConfig=()=>demoRegisterConfig||(testOnly?null:configNow());
  const client=(environment,accessToken,beforeWrite)=>createStripeTerminalClient({environment,accessToken,fetchImpl,beforeWrite});
  const unavailable=data=>practice||data.maintenanceRestorePending||data.restoreReviewRequired||data.rescueReviewRequired;

  function requireOwner(session){
    session.ownerCredentialRequestCheckNow({owner:true});
    security.requireManager(session);
  }
  function canOperate(){
    if(unavailable(store.read()))fail('STRIPE_UNAVAILABLE','Open the store register after finishing recovery to use Stripe Terminal.');
  }
  function requireLive(){
    if(testOnly)fail('STRIPE_TEST_ONLY','This demo only runs simulated Stripe payments. Choose Try a test payment.');
  }
  function requireRegister(){
    if(!demoRegisterConfig)requireLive();
  }
  function publicRegister(session){
    const data=store.read();
    const config=registerConfig();
    const device=config?.mode==='production'?config.devices?.[stationFromSession(session).stationId]:null;
    const available=!!device&&!unavailable(data);
    return {available,...(testOnly?{testOnly:true}:{}),
      ...(available?{mode:demoRegisterConfig?'demo':'production',deviceName:device.name}:{})};
  }
  function ownerState(session){
    requireOwner(session);
    const config=configNow(),{stationId,stationName}=stationFromSession(session);
    const device=config?.devices?.[stationId];
    return {
      ...(testOnly?{testOnly:true}:{}),
      connection:config&&!testOnly?{mode:'production',locationId:config.locationId,locationName:config.locationName}:null,
      station:{id:stationId,name:stationName},
      device:device&&!testOnly?{id:device.deviceId,name:device.name,deviceType:device.deviceType}:null
    };
  }
  async function withConfiguration(action){
    if(configuring)fail('STRIPE_SETUP_BUSY','Stripe Terminal is finishing another setup or payment step. Try again in a moment.',429);
    configuring=true;
    try{return await action();}finally{configuring=false;}
  }
  function key(session){
    return JSON.stringify([session.id,session.managerLeaseId,stationFromSession(session).stationId]);
  }
  function purge(){
    for(const [id,row] of attempts)if(row.expiresAt<=now())attempts.delete(id);
  }
  function setupAttempt(body,session){
    only(body,['setupId','locationId']);
    purge();
    const attempt=attempts.get(body.setupId);
    if(!attempt||attempt.owner!==key(session))fail('STRIPE_SETUP_EXPIRED','Enter the Stripe key again to continue setup.');
    const location=attempt.locations.find(row=>row.id===body.locationId);
    if(!location)fail('STRIPE_LOCATION_REQUIRED','Choose a location from the Stripe list.',400);
    return {attempt,location};
  }

  async function samplePayment({attempt,location},assertOwner){
    if(attempt.mode!=='sandbox')fail('STRIPE_TEST_KEY_REQUIRED','Use a Stripe test key to run a sample payment.',400);
    if(attempt.sample&&attempt.sample.locationId!==location.id)fail('STRIPE_TEST_LOCATION','Start a new test to use a different Stripe location.');
    const sample=attempt.sample??={referenceId:randomUUID(),locationId:location.id,amountCents:SAMPLE_AMOUNT_CENTS};
    if(sample.busy)fail('STRIPE_TEST_BUSY','The sample payment is still being checked. Try again in a moment.',429);
    if(sample.completed)return {status:'completed',amountCents:SAMPLE_AMOUNT_CENTS};
    sample.busy=true;
    try{
      const assertSample=()=>{
        assertOwner();
        if(attempt.expiresAt<=now())fail('STRIPE_SETUP_EXPIRED','Enter the Stripe key again to continue setup.');
      };
      const provider=client('sandbox',attempt.accessToken,assertSample);
      if(!sample.deviceId){
        assertSample();
        const reader=await provider.createSimulatedReader({locationId:location.id,idempotencyKey:sample.referenceId});
        sample.deviceId=reader.id;
      }
      const expected={deviceId:sample.deviceId,locationId:location.id,referenceId:sample.referenceId,
        amountCents:SAMPLE_AMOUNT_CENTS,idempotencyKey:sample.referenceId};
      assertSample();
      let intent=sample.intentId?await provider.getIntent({...expected,id:sample.intentId}):await provider.createIntent(expected);
      sample.intentId=intent.id;
      expected.id=intent.id;
      if(intent.status==='requires_payment_method'){
        assertSample();
        const reader=await provider.processIntent(expected);
        if(reader.action?.intentId===intent.id&&reader.action.status==='in_progress'){
          assertSample();
          await provider.simulatePayment(expected);
        }
        assertSample();
        intent=await provider.getIntent(expected);
      }
      if(intent.status==='succeeded'){
        assertSample();
        await provider.verifyPayment(expected);
        assertSample();
        sample.completed=true;
        delete attempt.accessToken;
      }else if(intent.status==='canceled'){
        fail('STRIPE_TEST_CANCELED','Stripe canceled the test payment. Start a new test to try again.');
      }
      return {status:sample.completed?'completed':'pending',amountCents:SAMPLE_AMOUNT_CENTS};
    }finally{sample.busy=false;}
  }

  async function setup(req,res,url,session,body={}){
    const assertOwner=()=>{requireOwner(session);canOperate();};
    assertOwner();
    if(url.search)fail('STRIPE_SETUP_ROUTE','Open Stripe Terminal settings again.',404);
    const action=url.pathname.slice(STRIPE_SETUP_ROOT.length),method=req.method;
    if(method==='GET'&&action==='setup')return reply(res,ownerState(session));
    security.rateLimit(session,'stripe-terminal-setup',{limit:40,windowMs:60_000});

    if(method==='POST'&&action==='locations'){
      only(body,['mode','accessToken']);
      const {mode}=body,accessToken=typeof body.accessToken==='string'?body.accessToken.trim():'';
      if(mode!=='sandbox')requireLive();
      const locations=await client(mode,accessToken).listLocations();
      assertOwner();
      if(!locations.length)fail('STRIPE_NO_LOCATIONS','Create a US Terminal location in your Stripe Dashboard, then try again.');
      purge();
      if(attempts.size>=32)fail('STRIPE_SETUP_BUSY','Wait for another Stripe Terminal setup to finish.',429);
      const setupId=randomUUID(),expiresAt=now()+SETUP_TTL;
      attempts.set(setupId,{mode,accessToken,locations,owner:key(session),expiresAt});
      setTimeout(()=>attempts.delete(setupId),SETUP_TTL).unref();
      return reply(res,{setupId,locations});
    }
    if(method==='POST'&&action==='test'){
      const result=await samplePayment(setupAttempt(body,session),assertOwner);
      assertOwner();
      return reply(res,result);
    }
    requireLive();
    if(method==='POST'&&action==='setup')return withConfiguration(async()=>{
      const {attempt,location}=setupAttempt(body,session);
      if(attempt.mode!=='production')fail('STRIPE_LIVE_KEY_REQUIRED','Use a live Stripe key to connect this register.',400);
      const register=await getRegister();
      await store.update(data=>{
        assertOwner();
        const previous=data.stripeTerminal,sameLocation=previous?.locationId===location.id;
        if(register.stripePending()&&!sameLocation)fail('STRIPE_PAYMENT_ACTIVE','Check the pending Stripe payment before changing the Stripe location.');
        data.stripeTerminal={id:sameLocation?previous.id:randomUUID(),mode:'production',accessToken:attempt.accessToken,
          locationId:location.id,locationName:location.name,devices:sameLocation?previous.devices:{}};
      },{authorizeNow:assertOwner});
      attempts.delete(body.setupId);
      return reply(res,ownerState(session));
    });

    if(method==='GET'&&action==='readers'){
      const config=configNow();
      if(!config)fail('STRIPE_NOT_CONNECTED','Connect your Stripe account before choosing a reader.');
      const readers=await client('production',config.accessToken).listReaders({locationId:config.locationId});
      assertOwner();
      if(configNow()?.id!==config.id)fail('STRIPE_SETUP_CHANGED','The Stripe connection changed. Reopen Stripe Terminal settings.');
      return reply(res,{readers:readers.filter(reader=>!reader.simulated).map(readerView)});
    }
    if((method==='POST'||method==='DELETE')&&action==='device')return withConfiguration(async()=>{
      only(body,method==='POST'?['readerId']:[]);
      const config=configNow(),{stationId}=stationFromSession(session);
      if(!config)fail('STRIPE_NOT_CONNECTED','Connect your Stripe account before choosing a reader.');
      const register=await getRegister();
      const assertOriginal=()=>{
        assertOwner();
        if(configNow()?.id!==config.id)fail('STRIPE_SETUP_CHANGED','The Stripe connection changed. Reopen Stripe Terminal settings.');
        if(register.stripePending())fail('STRIPE_PAYMENT_ACTIVE','Check the pending Stripe payment before changing reader assignments.');
      };
      assertOriginal();
      const reader=method==='POST'?await client('production',config.accessToken).getReader({deviceId:body.readerId,locationId:config.locationId}):null;
      if(reader?.simulated)fail('STRIPE_READER_REQUIRED','Choose the physical Stripe reader for this register.');
      await store.update(data=>{
        assertOriginal();
        const devices=data.stripeTerminal.devices;
        if(!reader){delete devices[stationId];return;}
        if(Object.entries(devices).some(([id,device])=>id!==stationId&&device.deviceId===reader.id)){
          fail('STRIPE_READER_IN_USE','That Stripe reader is assigned to another register. Choose its own reader here.');
        }
        devices[stationId]={deviceId:reader.id,name:reader.name,deviceType:reader.deviceType};
      },{authorizeNow:assertOriginal});
      return reply(res,ownerState(session));
    });
    fail('STRIPE_SETUP_ROUTE','This Stripe Terminal setup action is unavailable.',404);
  }

  return {setup,publicRegister,registerConfig,requireRegister,requireLive,canOperate,requireOwner,withConfiguration,close:()=>attempts.clear()};
}
