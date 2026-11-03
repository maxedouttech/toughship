import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createMemoryStore} from '../lib/store.mjs';
import {CUSTOMER_IMPORT_HEADERS,customerCsvText,previewCustomerImport,customerImportSelection,applyCustomerImport} from '../lib/customer-import.mjs';

function importInput(){const plan=previewCustomerImport({target:'recipients',csvBase64:Buffer.from(customerCsvText([CUSTOMER_IMPORT_HEADERS.recipients,['','Synthetic imported recipient','','2095550100','recipient233@example.test','1 Synthetic Street','','Modesto','CA','95354','US','true','yes']])).toString('base64')},[]);assert.equal(plan.canSave,true);return {plan,payload:{target:'recipients',requestId:randomUUID(),previewId:randomUUID(),contentFingerprint:plan.contentFingerprint,planFingerprint:plan.planFingerprint,baseFingerprint:plan.baseFingerprint,selectionFingerprint:customerImportSelection(plan,[2]).selectionFingerprint,reviewedRows:[2],confirmed:true}};}
const employee=()=>({kind:'staff',authenticated:true,staffId:randomUUID(),name:'Synthetic Rebecca',role:'supervisor',signedInAt:1000,authGeneration:randomUUID()});
test('customer import receipt and saved consent record the approved employee without storing authentication material',async()=>{
 const storage=createMemoryStore(),actor=employee(),input=importInput(),receipt=await applyCustomerImport({storage,...input,session:{},authorizeOwner:async()=>actor});
 assert.equal(receipt.staff,actor.name);assert.equal(storage.read().counterData.contacts[0].consent.staff,actor.name);assert.equal(JSON.stringify(storage.read()).includes(actor.authGeneration),false);
});
test('an employee switch or same-person reauthentication while an import waits cannot save under stale attribution',async()=>{
 for(const samePerson of [false,true]){const storage=createMemoryStore(),input=importInput();let actor=employee(),release,ready,captured;const gate=new Promise(r=>release=r),entered=new Promise(r=>ready=r),firstProof=new Promise(r=>captured=r),holding=storage.update(async()=>{ready();await gate;});await entered;const original=storage.read(),pending=applyCustomerImport({storage,...input,session:{},authorizeOwner:async()=>{captured();return actor;}}),rejected=assert.rejects(pending,{code:'STAFF_SIGN_IN_CHANGED'});await firstProof;await new Promise(r=>setImmediate(r));actor=samePerson?{...actor,authGeneration:randomUUID()}:employee();release();await holding;await rejected;assert.deepEqual(storage.read(),original);}
});
