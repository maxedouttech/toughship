import test from 'node:test';
import assert from 'node:assert/strict';
import {manualShippingSourceReview,shippingSourceReview,validateShippingSourceRecord} from '../lib/shipping-source-binding.mjs';

// Pure in-memory values only: no stores, cipher, paths, provider or devices.
const job=()=>({id:'11111111-1111-4111-8111-111111111111',quoteId:'SYNTHETIC_ORIGINAL_QUOTE',carrier:'ups',status:'handled_on_carrier',carrierAccountFingerprint:'a'.repeat(64),carrierSource:{environment:'production',accountReference:'ca_SYNTHETICORIGINAL'},shipment:{reference:'SYNTHETIC-ORIGINAL-REFERENCE',carrierOptions:{provider:'easypost',environment:'production',carrierAccountId:'ca_SYNTHETICORIGINAL',remoteId:'shp_SYNTHETICORIGINAL'}},packages:[{sequenceNumber:1,trackingNumber:'SYNTHETIC-ORIGINAL-BOX-1'}]});
const actor={kind:'owner',authenticated:true,name:'Owner',staffId:'22222222-2222-4222-8222-222222222222',staffName:'Synthetic original employee',role:'supervisor'};
function review(original,at){return {...manualShippingSourceReview(original,{originalSourceBinding:shippingSourceReview(original).sourceBinding,originalAccountChecked:true,allBoxesAndTrackingChecked:true,newKeyLookupIsNotProof:true,outcome:'handled_on_carrier',note:'Synthetic owner checked the original account and every original box.'},actor,at),paymentSource:'shipsimple_register',saleId:'33333333-3333-4333-8333-333333333333'};}
function saved(){const original=job();original.originalAccountReviews=[review(original,1000),review(original,2000)];return original;}
const immutable={code:'SHIPPING_SOURCE_IMMUTABLE'};

test('a valid v1 record produced by the original owner-review builder validates',()=>{const original=saved(),before=structuredClone(original);assert.equal(validateShippingSourceRecord(original),true);assert.deepEqual(original,before);});
test('a legacy record without original-account history remains valid',()=>{const original=job();assert.equal(validateShippingSourceRecord(original),true);assert.equal(validateShippingSourceRecord(structuredClone(original),{previous:original}),true);});
test('deleting the entire original-account history is refused',()=>{const previous=saved(),next=structuredClone(previous);delete next.originalAccountReviews;assert.throws(()=>validateShippingSourceRecord(next,{previous}),immutable);});
test('replacing the original-account history with undefined is refused',()=>{const previous=saved(),next={...structuredClone(previous),originalAccountReviews:undefined};assert.throws(()=>validateShippingSourceRecord(next,{previous}),immutable);});
test('removing an existing review through an empty replacement is refused',()=>{const previous=saved(),next={...structuredClone(previous),originalAccountReviews:[]};assert.throws(()=>validateShippingSourceRecord(next,{previous}),immutable);});
test('reordering valid existing v1 reviews is refused',()=>{const previous=saved(),next=structuredClone(previous);next.originalAccountReviews.reverse();assert.throws(()=>validateShippingSourceRecord(next,{previous}),immutable);});
test('changing a valid existing v1 review is refused',()=>{const previous=saved(),next=structuredClone(previous);next.originalAccountReviews[0].note='Synthetic changed statement that must never replace the original.';assert.throws(()=>validateShippingSourceRecord(next,{previous}),immutable);});
test('ordinary append retains the exact original prefix and does not change input',()=>{const previous=saved(),next=structuredClone(previous),before=structuredClone(previous);next.originalAccountReviews.push(review(previous,3000));assert.equal(validateShippingSourceRecord(next,{previous}),true);assert.deepEqual(next.originalAccountReviews.slice(0,2),previous.originalAccountReviews);assert.deepEqual(previous,before);});
test('an unchanged history remains accepted',()=>{const previous=saved();assert.equal(validateShippingSourceRecord(structuredClone(previous),{previous}),true);});
