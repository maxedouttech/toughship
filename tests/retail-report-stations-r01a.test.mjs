import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {createRegisterStore} from '../lib/register-store.mjs';import {validateRegisterState} from '../lib/register.mjs';import {createLegacyFinancialReader} from '../lib/financial-reader.mjs';import {buildRetailReportReader} from '../lib/retail-report-reader.mjs';
test('a global saved-register metadata overflow asks for owner capacity review rather than filters that cannot fix it',async()=>{
 const register=await createRegisterStore({memory:true});await register.configure({requestId:randomUUID(),expectedRevision:0,taxRules:Object.fromEntries(['products','packing','postage','services'].map(key=>[key,{exempt:true}]))});const saved=await register.openTill({requestId:randomUUID(),openingCashCents:0}),state=register.read();
 // This is a synthetic, schema-validated metadata budget fixture, not a claim
 // that these station records were genuine user transactions or replayed events.
 for(let i=0;i<700;i++){const id=randomUUID();state.tillShifts[id]={...saved,id,requestId:id,stationId:randomUUID(),stationName:'SYNTHETIC REGISTER '+String(i).padStart(20,'0')};}validateRegisterState(state);const before=JSON.stringify(state);
 for(const stationId of ['all','current'])await assert.rejects(buildRetailReportReader(createLegacyFinancialReader({state}),{kind:'daily',from:'2000-01-01',to:'2000-01-01',stationId},{capturedAt:Date.now()}),error=>error.code==='RETAIL_REPORT_STATIONS_LIMIT'&&error.status===413&&/owner.*capacity/i.test(error.message)&&!/fewer dates|one register|one item/i.test(error.message));assert.equal(JSON.stringify(state),before);
});
