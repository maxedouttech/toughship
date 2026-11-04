import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {runWithStation,stationFromSession} from '../lib/station-context.mjs';
import {createRegisterRequestAccess} from '../lib/register-request-access.mjs';
import {createIdentifierRequestAccess} from '../lib/catalog-identifiers-access.mjs';

for(const kind of ['counter','owner','identifiers'])test(kind+' request keeps original device revocation checks inside a narrower register context',()=>{
 const session={stationId:randomUUID(),stationName:'SYNTHETIC paired register',managerLeaseId:randomUUID()},current={id:randomUUID(),name:'SYNTHETIC employee',role:'supervisor',signedInAt:1,signInKey:randomUUID()},staffEngine={publicState:()=>({current}),authorize:()=>({kind:'owner',authenticated:true})},security={requireManager:()=>true};let active=true;
 const physical={...session,deviceId:randomUUID(),deviceGeneration:1,assertCurrent:()=>active};
 runWithStation(physical,()=>{
  const access=kind==='identifiers'?createIdentifierRequestAccess({session,staffEngine,security}):createRegisterRequestAccess({session,staffEngine,security,permission:kind});
  runWithStation(stationFromSession(session),()=>{
   assert.equal(access.check(),true,'A narrower internal context still uses the valid original connection');
   runWithStation({...physical,deviceId:randomUUID()},()=>assert.throws(()=>access.check(),error=>['STAFF_SIGN_IN_CHANGED','owner_operator_changed','REGISTER_IDENTIFIER_ACCESS_CHANGED'].includes(error.code)));
   active=false;assert.throws(()=>access.check(),error=>error.code==='STATION_REVOKED','Revocation of the original authenticated device is still enforced');
  });
 });
});
