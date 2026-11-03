import test from 'node:test';
import assert from 'node:assert/strict';
import {storeNetworkChangeDomains} from '../lib/store-network-runtime.mjs';

test('protected POST searches and ephemeral import reviews never announce saved business changes',()=>{
 for(const path of ['/api/operations/search','/api/mail-services/search','/api/operations/pickups/preview','/api/register/inventory/preview','/api/register/inventory/preview/amend','/api/register/inventory/stock/preview','/api/register/inventory/barcode'])assert.deepEqual(storeNetworkChangeDomains('POST',path),[],path);
});
test('actual shared business mutations retain their refresh domains',()=>{
 for(const [path,domains]of [['/api/register/inventory/import',['register']],['/api/register/inventory/items',['register']],['/api/operations/intakes',['operations']],['/api/operations/pickups/commit',['operations']],['/api/mail-services/packages',['mail-services']],['/api/customer-accounts/customers',['customer-accounts','register']],['/api/website-workflows/confirm',['shipments','register']],['/api/store-network/stations',['connection']],['/api/store-appearance',['appearance']]])assert.deepEqual(storeNetworkChangeDomains('POST',path),domains,path);
 assert.deepEqual(storeNetworkChangeDomains('POST','/api/register/new-future-write'),['register']);
});
test('safe HTTP methods and unrelated or pairing routes do not publish business updates',()=>{
 for(const method of ['GET','HEAD','OPTIONS'])assert.deepEqual(storeNetworkChangeDomains(method,'/api/register/catalog'),[]);
 for(const path of ['/api/store-network/pair','/api/store-network/firewall','/api/health','/api/register-not-a-domain/save'])assert.deepEqual(storeNetworkChangeDomains('POST',path),[]);
 assert.deepEqual(storeNetworkChangeDomains('DELETE','/api/register/inventory/preview'),['register']);
});
