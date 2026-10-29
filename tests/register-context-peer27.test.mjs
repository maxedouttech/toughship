import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRegisterStore} from '../lib/register-store.mjs';
import {contextCartRequestId,findContextCart} from '../dist/register-context-core.mjs';

const source=async({sourceType,sourceId})=>({sourceType,sourceId,id:sourceId,name:'Synthetic local charge',amountCents:1000,taxCategory:'services',revision:1});
test('canonical context cart recovers a lost successful create response without duplicating a cart or touching an unrelated draft',async()=>{
 const register=await createRegisterStore({memory:true,resolveSource:source}),unrelated=await register.createCart({requestId:randomUUID()}),before=register.cart(unrelated.id),sourceId=randomUUID();let lose=true;
 const api=async(path,body,method)=>{if(path==='/api/register/carts'&&method==='GET')return register.carts();if(path==='/api/register/carts'){const saved=await register.createCart(body);if(lose){lose=false;throw Error('Synthetic lost creation response');}return saved;}if(path.startsWith('/api/register/carts/'))return register.cart(path.split('/').at(-1));throw Error('Unexpected action');};
 await assert.rejects(findContextCart(api,{sourceType:'mail-services',sourceId},unrelated),/Synthetic lost creation response/);
 const recovered=await findContextCart(api,{sourceType:'mail-services',sourceId},unrelated),again=await findContextCart(api,{sourceType:'mail-services',sourceId},unrelated);
 assert.equal(recovered.id,again.id);assert.notEqual(recovered.id,unrelated.id);assert.equal(register.carts().carts.length,2);assert.deepEqual(register.cart(unrelated.id),before);assert.equal(Object.keys(register.read().sales).length,0);
});

test('a deterministic context cart contaminated with another canonical source refuses reuse and leaves every original line intact',async()=>{
 const register=await createRegisterStore({memory:true,resolveSource:source}),sourceId=randomUUID(),other=randomUUID(),requestId=await contextCartRequestId({kind:'mail-services',id:sourceId});let cart=await register.createCart({requestId});
 cart=await register.addSource(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,sourceType:'mail-services',sourceId});cart=await register.addSource(cart.id,{requestId:randomUUID(),expectedRevision:cart.revision,sourceType:'mail-services',sourceId:other});const before=register.cart(cart.id);
 const api=async(path,body,method)=>{if(path==='/api/register/carts'&&method==='GET')return register.carts();if(path==='/api/register/carts')return register.createCart(body);if(path.startsWith('/api/register/carts/'))return register.cart(path.split('/').at(-1));throw Error('Unexpected action');};
 await assert.rejects(findContextCart(api,{sourceType:'mail-services',sourceId},cart),/different payment/);assert.deepEqual(register.cart(cart.id),before);assert.equal(register.carts().carts.length,1);assert.equal(Object.keys(register.read().sales).length,0);
});
