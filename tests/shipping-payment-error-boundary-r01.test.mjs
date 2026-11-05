// Pure handler controls, defined only. No HTTP/native/store-file activity.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRegisterApi} from '../lib/register-api.mjs';
import {RegisterError} from '../lib/register.mjs';
import {paymentFixture,onlyReader} from './shipping-payment-r01-fixture.mjs';

const publicationError=fields=>Object.assign(Error('SYNTHETIC original native publication changed'),{name:'CapturedPrivateReadError',code:'SOURCE_SNAPSHOT_CHANGED',status:409,...fields});
async function fixture({captureError,lateError,replaceAtCapture=false,replaceAtFinal=false}={}){
 const f=await paymentFixture({multi:true}),register=onlyReader(f.register);let generation='original-pin',staffId=randomUUID(),phase='reading',queued=false,lateProofReached=false,sent=false,reads=0;
 const session={counterPermissionCheckNow:()=>({kind:'staff',authenticated:true,staffId,name:'SYNTHETIC operator',role:'supervisor',authGeneration:generation})},record={...f.job};
 // A test-only pure getter marks evaluation, after original financial pages.
 // The microtask is then exactly between helper return and route continuation.
 Object.defineProperty(record,'shipment',{enumerable:true,get(){phase='evaluating';return f.job.shipment;}});
 const original=register.financialSnapshot;register.financialSnapshot=async options=>{reads++;const reader=await original(options);return {...reader,checkCurrent(){reader.checkCurrent();if(phase==='evaluating'&&!queued){queued=true;queueMicrotask(()=>{phase='final';if(replaceAtFinal)generation='fresh-pin';});}return true;}};};
 const api=createRegisterApi({store:{read:()=>({settings:{}})},security:{requireManager(){},rateLimit(){}},registerStore:register,getShipmentPaymentReadGuard:async()=>{if(replaceAtCapture)staffId=randomUUID();if(captureError)throw captureError;return {record,assertCurrent(){if(phase==='final'){lateProofReached=true;if(lateError)throw lateError;}return true;}};}});
 const invoke=()=>api.handle({method:'GET'},{writeHead(){sent=true;},end(){sent=true;}},new URL('/api/register/shipping/'+f.job.id+'/payment','http://127.0.0.1:43019'),session);
 return {...f,invoke,sent:()=>sent,reads:()=>reads,lateProofReached:()=>lateProofReached};
}
test('exact native publication triple at capture becomes the contextual original-payment409 without a reader or DTO',async()=>{
 const f=await fixture({captureError:publicationError()});await assert.rejects(f.invoke(),error=>error instanceof RegisterError&&error.code==='REGISTER_SHIPPING_PAYMENT_SOURCE_CHANGED'&&error.status===409);assert.equal(f.reads(),0);assert.equal(f.sent(),false);
});
test('exact native publication triple at final route proof becomes contextual409 after the helper completed',async()=>{
 const f=await fixture({lateError:publicationError()}),before=f.register.read();await assert.rejects(f.invoke(),error=>error instanceof RegisterError&&error.code==='REGISTER_SHIPPING_PAYMENT_SOURCE_CHANGED'&&error.status===409);assert.equal(f.reads(),1);assert.equal(f.lateProofReached(),true);assert.equal(f.sent(),false);assert.deepEqual(f.register.read(),before);
});
test('a newer employee access refusal takes precedence over an old capture publication error',async()=>{
 const f=await fixture({captureError:publicationError(),replaceAtCapture:true});await assert.rejects(f.invoke(),{code:'STAFF_SIGN_IN_CHANGED',status:409});assert.equal(f.sent(),false);assert.equal(f.reads(),0);
});
test('a fresh same-person PIN takes precedence before the final source-proof error can be delivered',async()=>{
 const f=await fixture({lateError:publicationError(),replaceAtFinal:true});await assert.rejects(f.invoke(),{code:'STAFF_SIGN_IN_CHANGED',status:409});assert.equal(f.sent(),false);assert.equal(f.reads(),1);
});
for(const [label,fields]of [['different name',{name:'OtherPrivateReadError'}],['different code',{code:'EIO'}],['different status',{status:500}]])test('near-match '+label+' stays its original error and is never converted into unpaid or source409',async()=>{
 const original=publicationError(fields),f=await fixture({captureError:original});await assert.rejects(f.invoke(),error=>error===original);assert.equal(f.sent(),false);
});
test('an unrelated typed financial/storage error retains its original identity',async()=>{
 const original=new RegisterError('SYNTHETIC_ORIGINAL_STORAGE_FAULT','SYNTHETIC original fault',503),f=await fixture({captureError:original});await assert.rejects(f.invoke(),error=>error===original);assert.equal(f.sent(),false);
});
