import assert from 'node:assert/strict';
import {once} from 'node:events';
import {test} from 'node:test';
import {createApi} from '../lib/api.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createMemoryStore} from '../lib/store.mjs';
import {createAppServer} from '../server.mjs';

const root='/api/stripe-terminal/';
const locationId='tml_TestLocation',deviceId='tmr_LiveReader',simulatorId='tmr_TestReader',intentId='pi_TestSale';
const testKey='rk_test_FixtureOnlyKey',liveKey='rk_live_FixtureOnlyKey';

test('Stripe setup protects keys, verifies a sandbox payment separately, and assigns a live smart reader',async t=>{
  const store=createMemoryStore(),security=createSecurity({store}),register=await createRegisterStore({memory:true});
  await security.setupManager('824691');
  const calls=[];
  let readerAction=null,intent;
  const fetchImpl=async (input,options)=>{
    const url=new URL(input),form=options.body;
    assert.equal(url.origin,'https://api.stripe.com');
    const mode=options.headers.Authorization==='Bearer '+liveKey?'live':'test';
    const livemode=mode==='live';
    assert.equal(options.headers.Authorization,'Bearer '+(livemode?liveKey:testKey));
    const reader={
      object:'terminal.reader',id:livemode?deviceId:simulatorId,location:locationId,livemode,status:'online',
      device_type:livemode?'stripe_s700':'simulated_wisepos_e',label:livemode?'Front card reader':'Stripe test reader',
      action:livemode?null:readerAction
    };
    const list=data=>Response.json({object:'list',data,has_more:false});
    calls.push({mode,path:url.pathname,method:options.method});
    if(url.pathname==='/v1/terminal/locations'){
      return list([{object:'terminal.location',id:locationId,livemode,display_name:'Fixture shop',address:{country:'US'}}]);
    }
    if(url.pathname==='/v1/terminal/readers'&&options.method==='GET')return list([reader]);
    if(url.pathname==='/v1/terminal/readers/'+reader.id)return Response.json(reader);
    assert.equal(livemode,false);
    if(url.pathname==='/v1/terminal/readers'){
      assert.equal(form.get('registration_code'),'simulated-wpe');
      return Response.json(reader);
    }
    if(url.pathname==='/v1/payment_intents'){
      assert.equal(form.get('amount'),'100');
      intent={object:'payment_intent',id:intentId,currency:'usd',livemode,amount:100,amount_received:0,
        payment_method_types:['card_present'],status:'requires_payment_method',capture_method:'automatic',confirmation_method:'automatic',
        metadata:Object.fromEntries(['reference','reader','location'].map(key=>['shipsimple_'+key,form.get('metadata[shipsimple_'+key+']')]))};
      return Response.json(intent);
    }
    if(url.pathname.endsWith('/process_payment_intent')){
      assert.equal(form.get('payment_intent'),intentId);
      readerAction={status:'in_progress',type:'process_payment_intent',process_payment_intent:{payment_intent:intentId}};
      return Response.json({...reader,action:readerAction});
    }
    if(url.pathname.endsWith('/present_payment_method')){
      assert.equal(form.get('type'),'card_present');
      readerAction={...readerAction,status:'succeeded'};
      intent={...intent,status:'succeeded',amount_received:100,latest_charge:{object:'charge',id:'ch_TestSale',
        payment_intent:intentId,livemode,currency:'usd',amount:100,amount_captured:100,amount_refunded:0,
        refunded:false,disputed:false,status:'succeeded',paid:true,captured:true,payment_method_details:{type:'card_present'}}};
      return Response.json({...reader,action:readerAction});
    }
    assert.equal(url.pathname,'/v1/payment_intents/'+intentId);
    return Response.json(intent);
  };
  const apiHandler=createApi({store,security,registerStore:register,fetchImpl});
  const server=await createAppServer({store,security,apiHandler});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await server.closeResources();});
  const origin='http://127.0.0.1:'+server.address().port;
  let cookie,csrf;
  async function call(path,body,{method=body===undefined?'GET':'POST',status=200,token=csrf}={}){
    const headers={...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{'X-CSRF-Token':token,Origin:origin,'Content-Type':'application/json'})};
    const response=await fetch(origin+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
    if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
    const data=await response.json();
    csrf=data.csrfToken||csrf;
    assert.equal(response.status,status,JSON.stringify(data));
    assert.ok(!JSON.stringify(data).includes(testKey)&&!JSON.stringify(data).includes(liveKey));
    return data;
  }

  await call('/api/session');
  await call(root+'setup',undefined,{status:401});
  await call('/api/unlock',{pin:'824691'});
  await call(root+'locations',{mode:'sandbox',accessToken:liveKey},{status:400});
  await call(root+'locations',{mode:'sandbox',accessToken:testKey},{status:403,token:'invalid'});
  assert.equal(calls.length,0);

  const sandbox=await call(root+'locations',{mode:'sandbox',accessToken:testKey});
  const sandboxChoice={setupId:sandbox.setupId,locationId};
  await call(root+'setup',sandboxChoice,{status:400});
  assert.deepEqual(await call(root+'test',sandboxChoice),{status:'completed',amountCents:100});
  assert.deepEqual(await call(root+'test',sandboxChoice),{status:'completed',amountCents:100});
  assert.equal(calls.filter(row=>row.path.endsWith('/present_payment_method')).length,1);
  assert.equal(register.publicState().saleCount,0);
  assert.equal(store.read().stripeTerminal,undefined);

  const live=await call(root+'locations',{mode:'production',accessToken:liveKey});
  const liveChoice={setupId:live.setupId,locationId};
  await call(root+'test',liveChoice,{status:400});
  const setup=await call(root+'setup',liveChoice);
  assert.equal(setup.connection.locationName,'Fixture shop');
  assert.equal(setup.device,null);
  assert.deepEqual((await call(root+'readers')).readers,[{id:deviceId,name:'Front card reader',status:'online',deviceType:'stripe_s700'}]);
  const device=await call(root+'device',{readerId:deviceId});
  assert.equal(device.device.id,deviceId);
  const {register:state}=await call('/api/session');
  assert.equal(state.stripeTerminal.available,true);
  assert.equal(state.paymentMethods.filter(method=>method==='card').length,1);
  assert.equal((await call(root+'device',{},{method:'DELETE'})).device,null);
  assert.equal((await call('/api/session')).register.stripeTerminal.available,false);
  assert.equal(calls.filter(row=>row.mode==='live'&&row.method==='POST').length,0);
});
