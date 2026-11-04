import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {buildCapacityRegistry} from '../lib/capacity-registry.mjs';
import {createStore} from '../lib/store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {createStaffService} from '../lib/staff.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createRetailTagBatchStore} from '../lib/retail-tag-batches-store.mjs';
import {createStationPrintStore} from '../lib/station-print-store.mjs';
import {createBackupService} from '../lib/backups.mjs';
import {preparedFixture,req} from './retail-tag-batches-fixture-e20.mjs';

test('a genuine protected2/3/1 tag batch counts three retained product snapshots in direct and fresh backup capacity scans',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'shipsimple-capacity-tags-a06-'));
 t.after(async()=>{assert.equal(path.dirname(path.resolve(root)),path.resolve(os.tmpdir()));await rm(root,{recursive:true,force:true});});
 const key=randomBytes(32),cipher={id:'synthetic-a06-capacity-aes',async encrypt(text){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(text),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(text){const b=Buffer.from(text,'base64'),d=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));d.setAuthTag(b.subarray(-16));return Buffer.concat([d.update(b.subarray(12,-16)),d.final()]).toString();}};
 const directory=path.join(root,'SYNTHETIC Data'),store=await createStore({directory,cipher,restrictPermissions:false});await createSecurity({store}).setupManager('824691');
 const staffStore=await createStaffStore({directory:path.join(directory,'staff'),cipher,restrictPermissions:false}),staff=createStaffService(staffStore),person=await staff.savePerson({managerUnlocked:true},req({name:'SYNTHETIC owner',role:'supervisor',active:true,pin:'246810'}));
 const register=await createRegisterStore({directory:path.join(directory,'register'),cipher,restrictPermissions:false}),storage=await createRetailTagBatchStore({directory:path.join(directory,'retail-tag-batches'),cipher,restrictPermissions:false}),queue=await createStationPrintStore({directory:path.join(root,'SYNTHETIC Queue'),cipher,restrictPermissions:false});
 const f=await preparedFixture({store,register,storage,queue,actor:{kind:'staff',authenticated:true,staffId:person.id,name:person.name,role:person.role,authGeneration:'synthetic-capacity-original'}});t.after(()=>f.printer.stop());
 const original=storage.read();assert.deepEqual(original.batches[0].items.map(row=>row.quantity),[2,3,1]);
 const direct=buildCapacityRegistry({entries:[{path:'retail-tag-batches/state.protected.json',data:original}]}),backups=await createBackupService({store,cipher,restrictPermissions:false}),fresh=await backups.capacityStatus(undefined,{authorizeNow:()=>true});
 for(const report of [direct,fresh]){const row=report.rows.find(row=>row.id==='retail-tags');assert.equal(row.availability,'measured');assert.equal(row.metrics.find(m=>m.id==='retail-tags.batches').value,1);assert.equal(row.metrics.find(m=>m.id==='retail-tags.retainedLines').value,3);assert.equal(row.metrics.find(m=>m.id==='retail-tags.retainedLines').limit,10000);}
 assert.deepEqual(storage.read(),original);assert.equal(f.spools.length,0);assert.equal(Object.keys(queue.read().jobs).length,0);
});
