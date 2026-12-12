import test from 'node:test';
import assert from 'node:assert/strict';
import {createServiceHandoff} from '../dist/service-cart.mjs';

const charge={name:'Packing',amountCents:1250};
const openCart={id:'sample-cart',revision:4,status:'open'};

test('adding to an existing cart never creates a different sale on a failed lookup',async()=>{
  const calls=[];
  const add=createServiceHandoff({
    getActiveCartId:()=>openCart.id,
    api:async(path,payload,method)=>{
      calls.push(method);
      if(calls.length===1) throw Error('temporarily unavailable');
      if(method==='GET') return {cart:openCart};
      assert.equal(path,'/api/register/carts/sample-cart/service');
      assert.equal(payload.expectedRevision,4);
      return {...openCart,revision:5};
    }
  });
  await assert.rejects(add(charge),/unavailable/);
  assert.equal((await add(charge)).revision,5);
  assert.deepEqual(calls,['GET','GET',undefined]);
});

test('a service handoff replays both lost replies with the original request IDs and revision',async()=>{
  const creations=[],lines=[];
  const add=createServiceHandoff({api:async(path,body)=>{
    const list=path.endsWith('/service')?lines:creations;
    list.push(structuredClone(body));
    if(list.length===1) throw Object.assign(Error('connection lost'),{ambiguous:true});
    return {...openCart,revision:list===lines?5:4};
  }});
  await assert.rejects(add(charge),/connection lost/);
  await assert.rejects(add(charge),/connection lost/);
  await assert.rejects(add({...charge,amountCents:1300}),/previous charge/);
  assert.equal((await add(charge)).revision,5);
  assert.equal(creations.length,2);
  assert.equal(lines.length,2);
  assert.deepEqual(creations[0],creations[1]);
  assert.deepEqual(lines[0],lines[1]);
  assert.notEqual(creations[0].requestId,lines[0].requestId);
  await add(charge);
  assert.notEqual(creations[0].requestId,creations[2].requestId);
  assert.notEqual(lines[0].requestId,lines[2].requestId);
});

test('a stale cart or employee change stops the handoff before the service write',async()=>{
  for(const change of ['employee','sale','closed']) {
    let active=openCart.id, current=true, calls=0;
    const add=createServiceHandoff({
      current:()=>current, getActiveCartId:()=>active,
      api:async()=>{
        calls++;
        if(change==='employee') current=false;
        if(change==='sale') active='other';
        return {...openCart,status:change==='closed'?'paid':'open'};
      }
    });
    await assert.rejects(add(charge),/signing in|current sale changed/);
    assert.equal(calls,1);
  }
});

test('double clicks cannot make parallel writes and a confirmed refusal permits correction',async()=>{
  let calls=0;
  const add=createServiceHandoff({
    getActiveCartId:()=>openCart.id,
    api:async(path,payload,method)=>{
      if(method==='GET') return openCart;
      if(++calls===1) throw Object.assign(Error('invalid charge'),{status:400});
      assert.equal(payload.amountCents,1150);
      return {...openCart,revision:5};
    }
  });
  const results=await Promise.allSettled([add(charge),add(charge)]);
  assert.match(results[0].reason.message,/invalid charge/);
  assert.match(results[1].reason.message,/Wait/);
  assert.equal(calls,1);
  assert.equal((await add({...charge,amountCents:1150})).revision,5);
});
