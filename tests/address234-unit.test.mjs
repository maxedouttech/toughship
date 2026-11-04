import test from 'node:test';
import assert from 'node:assert/strict';
import {addressUnitBase,sameUnitBase} from '../dist/address-unit-core.mjs';
const base=changes=>addressUnitBase({query:'123 Main Street',city:'Modesto',state:'CA',postalCode:'95354',country:'US',...changes});
test('apartment association tolerates spelling, case and ZIP+4 normalization for the same base',()=>{
 assert.deepEqual(base(),base({query:'123 MAIN ST.',city:'MODESTO',state:'ca',postalCode:'95354-1001'}));
 assert.equal(sameUnitBase(base(),base({postalCode:'95354-1002'})),true);
});
test('a typed unit survives choosing the completion of that same street',()=>{
 assert.equal(sameUnitBase(base({query:'123 Main'}),base(),{completing:true}),true);
 assert.equal(sameUnitBase(base({query:'123 Main'}),base({query:'123 Main Street North'}),{completing:true}),true);
});
test('a unit never transfers to another street, number, city, ZIP, state or country',()=>{
 for(const change of [{query:'99 Return Ave'},{query:'124 Main Street'},{query:'123 Mansfield Street'},{query:'123 Main Plaza'},{query:'123 Main Street North'},{city:'Sacramento'},{postalCode:'95814'},{state:'NY'},{country:'CA'}])assert.equal(sameUnitBase(base(),base(change),{completing:true}),false,JSON.stringify(change));
 assert.equal(sameUnitBase(base({query:'123 Main'}),base({query:'123 Main Shopping Center'}),{completing:true}),false);
});
test('unfinished editing is allowed only until a different base is entered',()=>{
 assert.equal(sameUnitBase(base(),base({query:'123 Main'}),{editing:true}),true);
 assert.equal(sameUnitBase(base(),base({query:''}),{editing:true}),true);
 assert.equal(sameUnitBase(base(),base({query:'99 Return'}),{editing:true}),false);
});
test('initially missing locality can fill without changing the unit address',()=>{
 assert.equal(sameUnitBase(base({city:'',state:'',postalCode:''}),base(),{completing:true}),true);
 assert.equal(sameUnitBase(addressUnitBase({}),base(),{completing:true}),true);
});
test('partial US and Canadian postal-code keystrokes do not establish a completed locality',()=>{
 for(const postalCode of ['9','95','953','9535','95354-1'])assert.equal(base({postalCode}).postal,'');
 assert.equal(base({country:'CA',postalCode:'K1A'}).postal,'');assert.equal(base({country:'CA',postalCode:'K1A 0B1'}).postal,'k1a0b1');
});
