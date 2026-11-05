import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {createAppServer,desktopStorageOptions} from '../server.mjs';
import {createMemoryStore} from '../lib/store.mjs';

test('library startup refuses missing settings intent before continuity or restore initialization',async()=>{
 await assert.rejects(createAppServer(),{code:'STORAGE_DIRECTORY_REQUIRED'});
 await assert.rejects(createAppServer({storeOptions:{memory:true}}),{code:'STORAGE_MEMORY_UNSUPPORTED'});
 await assert.rejects(createAppServer({storeOptions:{memory:false,directory:'not-used'}}),{code:'STORAGE_MEMORY_UNSUPPORTED'});
});

test('an injected native store cannot silently choose the Windows connection profile',async()=>{
 const directory=path.join(process.env.TEMP,'native-server-intent-only');
 await assert.rejects(createAppServer({store:{directory}}),/explicit register connection/);
 await assert.rejects(createAppServer({storeOptions:{directory},networkOptions:{memory:'true'}}),{code:'STORAGE_OPTIONS_INVALID'});
});

test('intentional desktop path resolution remains explicit and does not create storage',()=>{
 const root=process.env.LOCALAPPDATA,options=desktopStorageOptions({localAppData:root});
 assert.deepEqual(options,{storeOptions:{directory:path.join(root,'ShipSimple')},networkOptions:{directory:path.join(root,'ShipSimple-Network')},continuityOptions:{directory:path.join(root,'ShipSimple-Continuity')},apiOptions:{postageReferenceDirectory:path.join(root,'ShipSimple-Reference'),localAddressDirectory:path.join(root,'ShipSimple-Address-Data')}});
 for(const value of [null,'',' ','relative'])assert.throws(()=>desktopStorageOptions({localAppData:value}),TypeError);
});

test('explicit memory application server keeps its safe no-persistent-root path',async()=>{
 const store=createMemoryStore(),api=async()=>false;api.close=async()=>{};
 const server=await createAppServer({store,apiHandler:api});
 assert.equal(server.listening,false);await server.closeResources();
});
