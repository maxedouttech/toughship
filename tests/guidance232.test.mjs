import test from 'node:test';
import assert from 'node:assert/strict';
import {guidanceIdentity,guidanceStorageKey,readGuidancePreference,guidanceNextAction} from '../dist/counter-guidance-core.mjs';

const now=100000,person='7245d713-30e3-407c-b33e-737b5986b4e1',other='2fe38cea-eb42-4509-ad7c-28a643fe889e';
const signed=(patch={})=>({staff:{signInRequired:false,current:{id:person,name:'Name must not enter preference keys',expiresAt:now+5000}},station:{id:'left-register'},register:{unfulfilledShippingCount:0},...patch});

test('tips choices separate the signed-in employee and register without storing names',()=>{
 const a=guidanceIdentity(signed(),now),b=guidanceIdentity(signed({staff:{current:{id:other,expiresAt:now+5000}}}),now),c=guidanceIdentity(signed({station:{id:'right-register'}}),now);
 assert.notEqual(a,b);assert.notEqual(a,c);assert.match(guidanceStorageKey(a),/left-register/);assert.equal(guidanceStorageKey(a).includes('Name'),false);
});
test('locked, expired, absent and invalid identities cannot reuse another employee’s tips',()=>{
 for(const state of [null,{},signed({staff:{signInRequired:true,current:{id:person,expiresAt:now+5}}}),signed({staff:{current:{id:person,expiresAt:now}}}),signed({staff:{current:{id:person}}}),signed({station:{id:'../bad register'}}),signed({staff:{current:{id:'bad',expiresAt:now+5}}})])assert.equal(guidanceIdentity(state,now),null);
 for(const identity of [null,'left-register:bad','../bad:'+person,'left:'+person+':extra'])assert.equal(guidanceStorageKey(identity),null);
});
test('missing, malformed and newer preferences show tips by default',()=>{
 for(const value of [null,'','broken','true','null','{"version":2,"hidden":true}','{"version":1,"hidden":"true"}','{"version":1,"hidden":false}'])assert.equal(readGuidancePreference(value),false);
 assert.equal(readGuidancePreference('{"version":1,"hidden":true}'),true);
});
test('a purchase hold takes priority and offers review without exposing or executing a purchase',()=>{
 const result=guidanceNextAction(signed({shipping:{hold:{id:'original-job',message:'PRIVATE CARRIER SECRET'}},register:{unfulfilledShippingCount:3}}),{now});
 assert.equal(result.id,'shipping-review');assert.equal(result.kind,'shipping');assert.match(result.button,/Review/);assert.equal(JSON.stringify(result).includes('PRIVATE'),false);assert.equal(Object.values(result).some(v=>typeof v==='function'),false);
});
test('paid-record attention says what is still unknown instead of declaring a missing label',()=>{
 const one=guidanceNextAction(signed({register:{unfulfilledShippingCount:1}}),{now}),many=guidanceNextAction(signed({register:{unfulfilledShippingCount:2}}),{now});
 assert.match(one.message,/labels or a completion check/);assert.match(many.message,/2 paid shipping records/);assert.equal(one.kind,'shipping');
 for(const count of [undefined,-1,0,.5,'2',NaN])assert.equal(guidanceNextAction(signed({register:{unfulfilledShippingCount:count}}),{now}),null);
});
test('printer guidance requires an actual enabled automatic path and does not claim physical disconnection',()=>{
 const printer={printerName:'Zebra',verified:false,enabledCarriers:['ups']};
 const result=guidanceNextAction(signed({shipping:printer,easypost:{configured:true}}),{now});assert.equal(result.kind,'devices');assert.match(result.button,/Check printer setup/);assert.doesNotMatch(result.message,/disconnected|offline|reconnect/i);
 assert.equal(guidanceNextAction(signed({shipping:printer,easypost:{configured:false}}),{now}),null);
 assert.equal(guidanceNextAction(signed({shipping:{...printer,enabledCarriers:[]},easypost:{configured:true}}),{now}),null);
 assert.equal(guidanceNextAction(signed({shipping:{...printer,verified:true},easypost:{configured:true}}),{now}),null);
});
test('offline and signed-out screens offer no stale shared-store action',()=>{
 const state=signed({register:{unfulfilledShippingCount:8}});assert.equal(guidanceNextAction(state,{now,offline:true}),null);state.staff.signInRequired=true;assert.equal(guidanceNextAction(state,{now}),null);
});
