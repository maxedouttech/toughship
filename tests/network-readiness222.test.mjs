import test from 'node:test';import assert from 'node:assert/strict';import {buildStoreReadiness} from '../lib/readiness.mjs';
const now=Date.UTC(2026,9,30),day=86400000,items=network=>buildStoreReadiness({now,local:{storeNetwork:network}}).items;
test('owners get advance connection expiry warnings without exposing connection secrets',()=>{
 const result=items({configured:true,certificateExpiresAt:now+29*day,devices:[{expiresAt:now-1,revoked:false},{expiresAt:now+10*day,revoked:true},{expiresAt:now+100*day,revoked:false}],token:'SYNTHETIC_PRIVATE_TOKEN'});
 assert.match(result.find(r=>r.id==='network-certificate').detail,/within 30 days/);assert.match(result.find(r=>r.id==='network-devices').detail,/1 saved register connection needs/);assert.ok(!JSON.stringify(result).includes('SYNTHETIC_PRIVATE_TOKEN'));
});
test('fresh and standalone connections do not create renewal warnings',()=>{
 for(const network of [{configured:false,certificateExpiresAt:now-1},{configured:true,certificateExpiresAt:now+31*day,devices:[{expiresAt:now+31*day,revoked:false}]}])assert.ok(!items(network).some(r=>r.id.startsWith('network-')));
 assert.match(items({configured:true,expiresAt:now+day}).find(r=>r.id==='network-devices').detail,/1 saved register/);
});
