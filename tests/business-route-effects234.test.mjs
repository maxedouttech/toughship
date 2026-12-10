import test from 'node:test';
import assert from 'node:assert/strict';
import {continuityRequestEffects,isReadOnlyBusinessRequest,storeNetworkChangeDomains} from '../lib/business-route-effects.mjs';

test('claim changes notify paired registers without treating list and export as writes',()=>{
 for(const path of ['/api/claims','/api/claims/6dd35f08-b986-4528-a206-77dbf1722809/update']){
  assert.deepEqual(storeNetworkChangeDomains('POST',path),['claims']);
 }
 for(const path of ['/api/claims','/api/claims/export'])assert.deepEqual(storeNetworkChangeDomains('GET',path),[]);
});

test('protected searches and reviews have one read-only policy for backup and shared refresh',()=>{
 for(const route of ['/api/operations/search','/api/mail-services/search','/api/operations/pickups/preview','/api/register/inventory/preview','/api/register/inventory/preview/amend','/api/register/inventory/stock/preview','/api/register/inventory/barcode','/api/address/local-suggest','/api/address/postal','/api/counter/suggest']){
  assert.equal(isReadOnlyBusinessRequest('POST',route),true,route);
  assert.deepEqual(continuityRequestEffects('POST',route),{recordIntent:false,capture:false},route);
  assert.deepEqual(storeNetworkChangeDomains('POST',route),[],route);
 }
});

test('similar paths, different methods, real saves and authentication retain durable fencing',()=>{
 for(const [method,route] of [['POST','/api/operations/search/save'],['DELETE','/api/operations/search'],['POST','/api/register/inventory/import'],['POST','/api/operations/pickups/commit'],['POST','/api/register/carts/a/pay'],['POST','/api/staff/sign-in'],['POST','/api/address-database/install'],['POST','/api/new-future-write']])assert.deepEqual(continuityRequestEffects(method,route),{recordIntent:true,capture:true},`${method} ${route}`);
 assert.deepEqual(storeNetworkChangeDomains('POST','/api/operations/pickups/commit'),['operations']);
 assert.deepEqual(continuityRequestEffects('GET','/api/register/catalog'),{recordIntent:false,capture:false});
 // Unreviewed GET handlers keep the earlier snapshot behavior: do not infer
 // side-effect freedom just because a route uses GET.
 assert.deepEqual(continuityRequestEffects('GET','/api/register/state'),{recordIntent:false,capture:true});
});
