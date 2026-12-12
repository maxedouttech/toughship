import test from 'node:test';
import assert from 'node:assert/strict';
import {findViewer} from '../dist/find-anything-core.mjs';

test('same-person reauthentication invalidates Find replies without depending on an observed lock event',()=>{
 const state={station:{id:'station-one'},staff:{current:{id:'person-one',role:'counter',signedInAt:100,signInKey:'first-authentication',expiresAt:1000}}};
 const initial=findViewer(state,{},200);
 const signedInAgain={...state,staff:{current:{...state.staff.current,signInKey:'second-authentication'}}};
 assert.equal(initial.allowed,true);
 assert.notEqual(findViewer(signedInAgain,{},200).key,initial.key);
 assert.notEqual(findViewer({...state,practice:{id:'training'}},{},200).key,initial.key);
 assert.notEqual(findViewer({...state,staff:{...state.staff,permissions:['counter']}},{},200).key,initial.key);
 assert.notEqual(findViewer({...state,station:{...state.station,authGeneration:2}},{},200).key,initial.key);
 assert.equal(findViewer({...state,staff:{current:{...state.staff.current,expiresAt:2000}}},{},200).key,initial.key);
});
