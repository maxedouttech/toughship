import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createStaffService,validateStaffSnapshot,STAFF_FORMAT,staffReportCsv} from '../lib/staff.mjs';
import {createStaffStore} from '../lib/staff-store.mjs';
import {STAFF_CAPACITY_LIMITS,STAFF_AUTH_RESERVE_BYTES,MAX_STAFF_BYTES,staffCapacityMetrics} from '../lib/staff-capacity.mjs';
import {catalogCapacityMetrics,CATALOG_CAPACITY_MESSAGE} from '../lib/catalog-capacity.mjs';
import {measureStoreCapacity} from '../lib/store-capacity.mjs';
import {buildStorageHealth} from '../lib/storage-health.mjs';
import {createStore} from '../lib/store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createContinuitySource} from '../lib/continuity-source.mjs';
import {materializePortableBusinessEntries,validatePortableBusinessEntries} from '../lib/backups.mjs';
import {exportCatalogCsv,previewCatalogCsv,CATALOG_CSV_HEADERS} from '../lib/counter-utilities.mjs';

const now=Date.UTC(2099,0,2,18),request=patch=>({requestId:randomUUID(),...patch});
const hash=value=>createHash('sha256').update(typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value)).digest('hex');
const ownerActor={kind:'owner',authenticated:true,name:'Owner',verifiedAt:now};
function cipher(){const key=randomBytes(32);return {id:'synthetic-capacity234-'+randomUUID(),async encrypt(value){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(value,'utf8'),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(value){const bytes=Buffer.from(value,'base64'),d=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));d.setAuthTag(bytes.subarray(-16));return Buffer.concat([d.update(bytes.subarray(12,-16)),d.final()]).toString('utf8');}};}
async function temp(t){const root=await mkdtemp(path.join(os.tmpdir(),'shipsimple-capacity234-'));t.after(async()=>{const absolute=path.resolve(root);assert.equal(path.dirname(absolute),path.resolve(os.tmpdir()));assert.ok(path.basename(absolute).startsWith('shipsimple-capacity234-'));await rm(absolute,{recursive:true,force:true});});return root;}
async function staffFixture({directory,cipher:secure,memory=!directory}={}){
  const storage=await createStaffStore({directory,cipher:secure,memory,restrictPermissions:false}),owner={managerUnlocked:true,expiresAt:now+3600000},session={managerUnlocked:false,expiresAt:now+3600000};let tick=now;
  const service=createStaffService(storage,{now:()=>tick,identityRequired:true,onLock:s=>{s.managerUnlocked=false;}}),person=await service.savePerson(owner,request({name:'SYNTHETIC Capacity Staff',role:'supervisor',active:true,pin:'654321'}));
  await service.configure(owner,request({expectedRevision:0,enabled:true,autoLockMinutes:0}));
  const shift={id:randomUUID(),staffId:person.id,startedAt:now-3600000,endedAt:now-1800000,breaks:[],original:{startedAt:now-3600000,endedAt:now-1800000,breaks:[]},revision:1,corrections:[],createdAt:now-3600000,updatedAt:now-1800000};
  await storage.update(state=>{state.shifts.push(shift);state.audit=Array.from({length:25000},()=>({id:randomUUID(),at:now,action:'synthetic_capacity_probe',actor:ownerActor}));});
  return {storage,service,owner,session,person,advance:ms=>tick+=ms};
}

test('exact 25,000-entry staff history permits PIN maintenance access without rewriting originals or granting business rights',async t=>{
  const root=await temp(t),secure=cipher(),f=await staffFixture({directory:path.join(root,'staff'),cipher:secure}),before=f.storage.snapshot(),file=path.join(root,'staff','state.protected.json'),protectedBefore=await readFile(file);
  assert.equal(validateStaffSnapshot(before).audit.length,25000);assert.ok(Buffer.byteLength(JSON.stringify(before))<16*1024*1024);
  const state=await f.service.signIn(f.session,{staffId:f.person.id,pin:'654321'});
  assert.equal(state.current.id,f.person.id);assert.equal(state.current.authenticationAuditSaved,false);assert.equal(state.maintenanceRequired,true);assert.equal(state.signInRequired,false);assert.deepEqual(state.permissions,[]);assert.match(state.maintenanceMessage,/Saved history & space/);
  assert.equal(f.service.actor(f.session),null);for(const permission of ['counter','catalog','refunds','cash_management','reports'])assert.throws(()=>f.service.authorize(f.session,permission),e=>e.code==='STAFF_MAINTENANCE_REQUIRED');
  assert.throws(()=>f.service.authorize(f.session,'owner'),e=>e.code==='STAFF_OWNER_REQUIRED');
  await assert.rejects(f.service.clock(f.session,request({action:'in',expectedStaffId:f.person.id,expectedShiftId:null})),e=>e.code==='STAFF_MAINTENANCE_REQUIRED');
  assert.equal(f.service.authorize(f.owner,'owner').kind,'owner');assert.equal(f.service.admin(f.owner).capacity.audit.count,25000);
  const report=f.service.report(f.owner,{from:'2099-01-02',to:'2099-01-02'});assert.equal(report.shifts.length,1);assert.match(staffReportCsv(report),/1800000/);assert.equal(f.service.ownTime(f.session).shifts.length,1);
  assert.deepEqual(f.storage.snapshot(),before);assert.deepEqual(await readFile(file),protectedBefore);
  const reopened=await createStaffStore({directory:path.join(root,'staff'),cipher:secure,restrictPermissions:false});assert.equal(hash(reopened.snapshot()),hash(before));assert.equal(reopened.storageMetrics().audit.count,25000);
  await f.service.signOut(f.session);assert.equal(f.service.publicState(f.session).current,null);assert.deepEqual(await readFile(file),protectedBefore);
});

test('full-history maintenance keeps persisted wrong-PIN lockout and never upgrades a role or owner permission',async()=>{
  const f=await staffFixture(),original=hash(f.storage.read().audit);
  for(let index=0;index<5;index++)await assert.rejects(f.service.signIn(f.session,{staffId:f.person.id,pin:'000000'}),e=>e.code===(index===4?'STAFF_LOCKED_OUT':'STAFF_SIGN_IN_FAILED'));
  await assert.rejects(f.service.signIn(f.session,{staffId:f.person.id,pin:'654321'}),e=>e.code==='STAFF_LOCKED_OUT');assert.equal(f.storage.read().people[0].auth.failedAttempts,5);assert.equal(f.service.publicState(f.session).current,null);
  f.advance(15*60000+1);const view=await f.service.signIn(f.session,{staffId:f.person.id,pin:'654321'});assert.equal(view.current.id,f.person.id);assert.equal(view.maintenanceRequired,true);assert.equal(f.storage.read().people[0].auth.failedAttempts,0);assert.equal(hash(f.storage.read().audit),original);assert.equal(view.ownerUnlocked,false);
});

test('reserved byte headroom fits persisted lockout counters for all 500 supported staff without losing history',async()=>{
  const f=await staffFixture(),lastId=randomUUID();
  await f.storage.update(state=>{const sample=state.people[0];state.people=Array.from({length:500},(_,index)=>({...sample,id:index===499?lastId:index===0?sample.id:randomUUID(),name:'SYNTHETIC Person '+index,auth:{failedAttempts:0,lockedUntil:0}}));const current=Buffer.byteLength(JSON.stringify(state));state.audit[0].capacityFixturePadding='';const overhead=Buffer.byteLength(JSON.stringify(state))-current;state.audit[0].capacityFixturePadding='x'.repeat(MAX_STAFF_BYTES-STAFF_AUTH_RESERVE_BYTES-current-overhead);},{allowArchive:false});
  assert.equal(f.storage.storageMetrics().bytes.count,MAX_STAFF_BYTES-STAFF_AUTH_RESERVE_BYTES);const originals=hash(f.storage.read().audit);
  // Seed an existing full legacy state without a business-write rollover.
  // Simulate the maximum persisted authentication-only growth for the first 499 people, then use
  // the real PIN path for the final person and its lockout.
  await f.storage.update(state=>{for(const person of state.people.slice(0,-1))person.auth={failedAttempts:5,lockedUntil:now+900000};},{allowArchive:false});
  for(let index=0;index<5;index++)await assert.rejects(f.service.signIn(f.session,{staffId:lastId,pin:'000000'}),e=>e.code===(index===4?'STAFF_LOCKED_OUT':'STAFF_SIGN_IN_FAILED'));
  assert.equal(f.storage.read().people.at(-1).auth.failedAttempts,5);assert.ok(f.storage.storageMetrics().bytes.count<=MAX_STAFF_BYTES);assert.equal(hash(f.storage.read().audit),originals);assert.equal(f.service.publicState(f.session).current,null);
});

test('full staff state remains portable through independent continuity capture, different-cipher materialization and reopen',async t=>{
  const root=await temp(t),source=path.join(root,'Source'),target=path.join(root,'Restored'),secure=cipher(),main=await createStore({directory:source,cipher:secure,restrictPermissions:false});
  await main.update(data=>{data.settings.businessName='SYNTHETIC CAPACITY STORE';});const f=await staffFixture({directory:path.join(source,'staff'),cipher:secure}),original=f.storage.snapshot(),originalHash=hash(original.audit),sourceFile=await readFile(path.join(source,'staff','state.protected.json'));
  const captured=await createContinuitySource({directory:source,cipher:secure,now:()=>now}).capture({force:true});assert.equal(captured.deleted.length,0);assert.equal(validatePortableBusinessEntries(captured.changes).hasStaff,true);
  const different=cipher();await materializePortableBusinessEntries({directory:target,cipher:different,entries:captured.changes,restrictPermissions:false});
  const restored=await createStaffStore({directory:path.join(target,'staff'),cipher:different,restrictPermissions:false}),service=createStaffService(restored,{now:()=>now,identityRequired:true}),session={expiresAt:now+3600000};
  assert.equal(hash(restored.snapshot()),hash(original));assert.equal(hash(restored.snapshot().audit),originalHash);const view=await service.signIn(session,{staffId:f.person.id,pin:'654321'});assert.equal(view.maintenanceRequired,true);assert.equal(view.current.authenticationAuditSaved,false);assert.deepEqual(await readFile(path.join(source,'staff','state.protected.json')),sourceFile);assert.equal(STAFF_FORMAT,'shipsimple-staff-v1');
});

test('capacity summaries warn at the measured 80% and 95% boundaries and sanitize all domain data',()=>{
  const synthetic={people:[],shifts:[],audit:Array(20000).fill({}),requests:[]},metrics=staffCapacityMetrics(synthetic);assert.equal(metrics.audit.status,'attention');synthetic.audit.length=23750;assert.equal(staffCapacityMetrics(synthetic).audit.status,'review');assert.equal(STAFF_CAPACITY_LIMITS.audit,25000);
  const domains=measureStoreCapacity({accounts:{customers:Array(4000).fill({name:'PRIVATE CUSTOMER'}),invoices:[],charges:[],actions:[],audit:[],imports:Array(95).fill({private:'PRIVATE IMPORT'})},recipients:{counterData:{contacts:Array(200).fill({name:'PRIVATE RECIPIENT'})},customerImportReceipts:[]},notifications:{messages:Array(1900).fill({recipient:'PRIVATE EMAIL'}),consents:[],actions:[],audit:[]},importedLabels:{records:Array(800).fill({base64:'PRIVATE LABEL'})}},{unavailable:['mail']});
  const health=buildStorageHealth({staff:metrics,catalog:catalogCapacityMetrics({items:Array(500).fill({active:false,name:'PRIVATE PRODUCT'})}),domains});
  assert.equal(health.items.find(row=>row.id==='staff-capacity').status,'attention');assert.equal(health.items.find(row=>row.id==='catalog-capacity').status,'review');assert.equal(health.catalog.inactiveCount,500);assert.equal(health.items.find(row=>row.id==='domain-capacity-accounts').status,'review');assert.equal(health.items.find(row=>row.id==='domain-capacity-notifications').status,'review');assert.equal(health.items.find(row=>row.id==='domain-capacity-mail').status,'attention');assert.match(health.items.find(row=>row.id==='domain-capacity-mail').detail,/could not be opened/);
  assert.equal(JSON.stringify(health).includes('PRIVATE'),false);assert.equal(health.staff.archiveAvailable,false);assert.equal(health.catalog.archiveAvailable,true);assert.deepEqual(buildStorageHealth(health).staff,health.staff);assert.deepEqual(buildStorageHealth(health).domains,health.domains);
});

test('500-item catalog keeps existing edits, receipt/refund links and stock while rejecting a new item with truthful advice',async()=>{
  const register=await createRegisterStore({memory:true,now:()=>now}),items=Array.from({length:500},(_,index)=>({id:randomUUID(),name:'SYNTHETIC Item '+index,category:'products',barcode:'CAP'+String(index).padStart(4,'0'),unitPriceCents:100,trackStock:true,stockQuantity:10,reorderPoint:1,active:index===0}));
  await register.configure(request({expectedRevision:0,taxRules:{products:{exempt:true},packing:{exempt:true},postage:{exempt:true},services:{exempt:true}},acceptChecks:false,receiptFooter:'SYNTHETIC'}));await register.saveCatalog(request({expectedRevision:0,items}));
  let cart=await register.createCart(request());cart=await register.addItem(cart.id,request({expectedRevision:cart.revision,itemId:items[0].id,quantity:1}));const sale=await register.pay(cart.id,request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:100})),saleHash=hash(register.read().sales[sale.id]);
  let saved=register.catalog({manager:true});await register.saveCatalog(request({expectedRevision:saved.revision,expectedCatalogFingerprint:saved.fingerprint,items:saved.items.map(item=>({...item,active:false}))}));saved=register.catalog({manager:true});assert.equal(saved.capacity.count,500);assert.equal(saved.capacity.activeCount,0);assert.equal(saved.capacity.inactiveCount,500);const before=hash(register.read());
  const extra={...items[0],id:randomUUID(),barcode:'NEW-CAP'};await assert.rejects(register.saveCatalog(request({expectedRevision:saved.revision,items:[...saved.items,extra]})),e=>e.code==='REGISTER_CATALOG_FULL'&&e.message===CATALOG_CAPACITY_MESSAGE);assert.equal(hash(register.read()),before);
  await assert.rejects(register.saveCatalog(request({expectedRevision:saved.revision,items:[...saved.items.slice(1),extra]})),e=>e.code==='REGISTER_CATALOG_FULL');assert.equal(hash(register.read()),before);
  const changed=saved.items.map((item,index)=>index?item:{...item,name:'SYNTHETIC Renamed',unitPriceCents:200});await register.saveCatalog(request({expectedRevision:saved.revision,items:changed}));assert.equal(hash(register.read().sales[sale.id]),saleHash);
  const refund=await register.refund(sale.id,request({lines:[{lineId:sale.lines[0].id,quantity:1}],reason:'SYNTHETIC capacity refund',restock:true}));assert.equal(refund.totalCents,100);assert.equal(register.catalog({manager:true}).items[0].stockQuantity,10);assert.equal(register.sale(sale.id).lines[0].name,items[0].name);assert.equal(register.sale(sale.id).lines[0].unitPriceCents,100);
  saved=register.catalog({manager:true});const csv=exportCatalogCsv(saved).replace('SYNTHETIC Renamed','SYNTHETIC CSV edit'),preview=previewCatalogCsv(csv,saved);assert.equal(preview.items.length,500);assert.equal(preview.canSave,true);
  const values=['','SYNTHETIC New','products','1.00','NEW-CAP','true','1','0','','true'],newPreview=previewCatalogCsv(CATALOG_CSV_HEADERS.join(',')+'\r\n'+values.join(','),saved);assert.equal(newPreview.canSave,false);assert.match(newPreview.errors.find(error=>error.field==='catalog').message,/Retire a stopped item|retire a stopped item|Stopping an item alone/);assert.equal(register.publicState().catalogCapacity.count,500);
});
