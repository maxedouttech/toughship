import test from 'node:test';
import assert from 'node:assert/strict';
import {createLocalAddressService} from '../lib/local-addresses.mjs';

const cases=[['true',()=>({memory:true})],['false',()=>({memory:false})],['undefined',()=>({memory:undefined})],['inherited',()=>Object.create({memory:true})],['getter',reads=>Object.defineProperty({},'memory',{get(){reads.memory++;throw Error('SYNTHETIC memory getter must not run');}})]];
for(const[label,optionsFor]of cases)test('native-only local addresses reject original memory '+label+' before other options or IO',()=>{
 const reads={memory:0,directory:0,timeout:0},options=optionsFor(reads);
 Object.defineProperty(options,'directory',{get(){reads.directory++;throw Object.assign(Error('SYNTHETIC directory access prevented'),{code:'SYNTHETIC_DIRECTORY_ACCESS'});}});
 Object.defineProperty(options,'timeoutMs',{get(){reads.timeout++;throw Error('SYNTHETIC timeout access prevented');}});
 assert.throws(()=>createLocalAddressService(options),{code:'STORAGE_MEMORY_UNSUPPORTED'});assert.deepEqual(reads,{memory:0,directory:0,timeout:0});
});
test('local-address options reject invalid containers without selecting a path',()=>{for(const options of [null,[],5,'invalid',()=>{}])assert.throws(()=>createLocalAddressService(options),{code:'STORAGE_OPTIONS_INVALID'});});
test('omitted, undefined and null address directories preserve the intentional no-IO disabled service',async()=>{
 for(const options of [undefined,{directory:undefined},{directory:null}]){const service=createLocalAddressService(options);try{const status=await service.status();assert.equal(status.available,false);assert.equal(status.installed,false);assert.equal(status.source,'offline-database');const result=await service.suggest({query:'123 SYNTHETIC ST',country:'US',postalCode:'95354',city:'Modesto',state:'CA'});assert.deepEqual(result.suggestions,[]);assert.equal(result.available,false);}finally{await service.close();}}
});
