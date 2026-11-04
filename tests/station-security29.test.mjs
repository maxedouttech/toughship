import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemoryStore} from '../lib/store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {PRIMARY_STATION_ID,SECONDARY_STATION_ID,runWithStation,currentStation} from '../lib/station-context.mjs';

test('a copied browser session cannot carry owner access into another paired register',async()=>{
 const security=createSecurity({store:createMemoryStore()}),res={setHeader(){}},req={headers:{}},a=security.getSession(req,res,{stationId:PRIMARY_STATION_ID,stationName:'Register 1'});await security.setupManager('824691');await security.unlock(a,'824691');
 const copied={headers:{cookie:'shipsimple_session='+a.id}},b=security.getSession(copied,res,{stationId:SECONDARY_STATION_ID,stationName:'Register 2',deviceId:'synthetic-device',deviceGeneration:1,assertCurrent:()=>true});
 assert.notEqual(a.id,b.id);assert.equal(b.managerUnlocked,false);assert.equal(b.stationId,SECONDARY_STATION_ID);assert.throws(()=>{b.stationId=PRIMARY_STATION_ID;},TypeError);
 const c=security.getSession({headers:{cookie:'shipsimple_session='+b.id}},res,{stationId:SECONDARY_STATION_ID,stationName:'Register 2',deviceId:'synthetic-device',deviceGeneration:2,assertCurrent:()=>true});assert.notEqual(c.id,b.id);assert.equal(c.managerUnlocked,false);
});
test('station revocation is checked again before mutation and owner authorization',async()=>{
 let active=true;const security=createSecurity({store:createMemoryStore()}),session=security.getSession({headers:{}},{setHeader(){}},{stationId:SECONDARY_STATION_ID,stationName:'Register 2',deviceId:'synthetic-device',assertCurrent:()=>active});await security.setupManager('824691');await security.unlock(session,'824691');
 const req={headers:{host:'127.0.0.1:4173',origin:'http://127.0.0.1:4173','x-csrf-token':session.csrfToken}};security.assertMutation(req,session);security.requireManager(session);active=false;assert.throws(()=>security.assertMutation(req,session),{code:'STATION_REVOKED'});assert.throws(()=>security.requireManager(session),{code:'STATION_REVOKED'});
});
test('parallel async request contexts never switch another register’s printer destination',async()=>{
 let release;const wait=new Promise(r=>release=r),seen=[];const a=runWithStation({stationId:PRIMARY_STATION_ID,stationName:'Register 1'},async()=>{await wait;seen.push(currentStation().stationId);});
 await runWithStation({stationId:SECONDARY_STATION_ID,stationName:'Register 2'},async()=>{seen.push(currentStation().stationId);release();await new Promise(r=>setTimeout(r,1));assert.equal(currentStation().stationId,SECONDARY_STATION_ID);});await a;assert.deepEqual(seen,[SECONDARY_STATION_ID,PRIMARY_STATION_ID]);
});
