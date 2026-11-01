import test from'node:test';import assert from'node:assert/strict';import{randomBytes,randomUUID}from'node:crypto';
import{createMemoryStore}from'../lib/store.mjs';import{createSecurity}from'../lib/security.mjs';import{createMailServicesApi}from'../lib/mail-services-api.mjs';import{createCustomerAccountsStore}from'../lib/customer-accounts-store.mjs';import{createCustomerAccounts}from'../lib/customer-accounts.mjs';
test('mail lookups cannot use up the allowance for receiving a real package',async()=>{
 const store=createMemoryStore(),security=createSecurity({store}),api=createMailServicesApi({store,security,memory:true}),session={csrfToken:randomBytes(32).toString('hex'),limits:new Map(),managerUnlocked:false};let reply;
 const req={method:'POST',headers:{host:'127.0.0.1:54321',origin:'http://127.0.0.1:54321','x-csrf-token':session.csrfToken}},res={writeHead(status){reply={status};},end(value){reply.body=JSON.parse(value);}};
 for(let i=0;i<100;i++)assert.equal(await api.handle(req,res,new URL('http://127.0.0.1:54321/api/mail-services/search'),session,{query:'none',view:'packages'}),true);
 await assert.rejects(api.handle(req,res,new URL('http://127.0.0.1:54321/api/mail-services/search'),session,{query:'none',view:'packages'}),e=>e.status===429);
 await api.handle(req,res,new URL('http://127.0.0.1:54321/api/mail-services/packages'),session,{requestId:randomUUID(),staff:'Synthetic employee',kind:'hold',carrier:'ups',trackingNumber:'SYNTHETIC-AFTER-SEARCH',customerName:'Synthetic customer',customerPhone:'2095550100',shelf:'A'});
 assert.equal(reply.status,200);assert.equal(reply.body.package.trackingNumber,'SYNTHETIC-AFTER-SEARCH');assert.equal((await api.getStore()).snapshot().packages.length,1);
});
test('the new mail-search allowance still requires the existing origin and CSRF checks',async()=>{
 const store=createMemoryStore(),security=createSecurity({store}),api=createMailServicesApi({store,security,memory:true}),session={csrfToken:randomBytes(32).toString('hex'),limits:new Map(),managerUnlocked:false},res={writeHead(){throw Error('Unauthorized reply');},end(){}};
 await assert.rejects(api.handle({method:'POST',headers:{host:'127.0.0.1:54321',origin:'https://bad.example'}},res,new URL('http://127.0.0.1:54321/api/mail-services/search'),session,{query:'Jane',view:'mailboxes'}),e=>e.status===403);assert.equal(session.limits.size,0);assert.deepEqual((await api.getStore()).snapshot().mailboxes,[]);
});
test('account search finds formatted phones and retained archived accounts without changing permission or history',async()=>{
 const storage=await createCustomerAccountsStore({memory:true}),accounts=createCustomerAccounts(storage),customer=await accounts.saveCustomer({requestId:randomUUID(),staff:'Synthetic owner',name:'Synthetic archived customer',phone:'+1 (209) 555-0142',consentConfirmed:true});
 await storage.update(state=>{state.customers[0].active=false;state.customers[0].consent.granted=false;});const before=JSON.stringify(storage.read());
 const byPhone=accounts.dashboard({query:'2095550142'}).customers;assert.equal(byPhone.length,1);assert.equal(byPhone[0].id,customer.id);assert.equal(byPhone[0].active,false);assert.equal(accounts.dashboard({query:'archived customer'}).customers.length,1);assert.equal(accounts.lookupCustomers({query:'2095550142'}).length,0);assert.equal(JSON.stringify(storage.read()),before);
});
