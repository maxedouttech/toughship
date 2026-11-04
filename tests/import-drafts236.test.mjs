import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createRegisterStore,replayRegisterEvents} from '../lib/register-store.mjs';
import {initialRegisterState,validateRegisterState} from '../lib/register.mjs';
import {createRetailInventory} from '../lib/retail-inventory.mjs';
import {RETAIL_CSV_HEADERS} from '../lib/counter-utilities.mjs';
import {registerHistoryDigest} from '../lib/register-history.mjs';
import {createWorkDraftClient} from '../dist/work-drafts-client.mjs';
import {inventoryImportDraft,rebuildInventoryCsv,restoreInventoryReview,inventoryImportSourceContent,volatileImportEntries,rememberVolatileImport,removeVolatileImport} from '../dist/import-draft-core.mjs';

const csv=rows=>[RETAIL_CSV_HEADERS.join(','),...rows.map(row=>RETAIL_CSV_HEADERS.map(key=>'"'+String(row[key]??'').replaceAll('"','""')+'"').join(','))].join('\r\n');
const request=patch=>({requestId:randomUUID(),...patch});
function secureCipher(){const key=randomBytes(32);return {id:'synthetic-import236-aes-gcm',async encrypt(value){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(value),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(value){const bytes=Buffer.from(value,'base64'),d=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));d.setAuthTag(bytes.subarray(-16));return Buffer.concat([d.update(bytes.subarray(12,-16)),d.final()]).toString('utf8');}};}
async function directory(t){const prefix=path.join(os.tmpdir(),'shipsimple-import236-'),dir=await mkdtemp(prefix);t.after(async()=>{if(path.dirname(dir)!==path.resolve(os.tmpdir())||!path.resolve(dir).startsWith(prefix))throw Error('Unexpected cleanup path');await rm(dir,{recursive:true,force:true});});return dir;}
function inventory(register,{session={id:randomUUID(),managerUnlocked:true}}={}){
  const security={requireManager(s){if(s.managerUnlocked!==true)throw Object.assign(Error('Owner access ended'),{status:401,code:'manager_locked'});},rateLimit(){},assertMutation(){}};
  const api=createRetailInventory({getRegister:()=>register,security});
  const call=async(route,payload)=>{let raw;const res={writeHead(){},end(value){raw=value;}};await api.handle({method:payload===undefined?'GET':'POST'},res,new URL('/api/register/inventory'+route,'http://fixture.test'),session,payload);return JSON.parse(raw);};
  return {call,session};
}

test('inventory import receipt survives protected reopen and later catalog edits; exact original retry cannot reapply stock',async t=>{
  const dir=await directory(t),cipher=secureCipher();let register=await createRegisterStore({directory:dir,cipher,restrictPermissions:false});let api=inventory(register);
  const preview=await api.call('/preview',{csv:csv([{item_name:'Synthetic counted tape',selling_price:'4.50',barcode:'000236',track_stock:'yes',stock_quantity:'7',unit_cost:'1.25'}])}),payload=request({previewToken:preview.previewToken,confirmed:true}),saved=await api.call('/import',payload),original=structuredClone(saved.receipt);
  assert.equal(original.contentFingerprint,preview.contentFingerprint);assert.equal(Object.keys(register.read().stockAdjustments).length,1);assert.equal(original.summary.added,1);assert.equal(JSON.stringify(original).includes('Synthetic counted tape'),false);assert.equal(JSON.stringify(original).includes('1.25'),false);
  const beforeEdit=register.catalog({manager:true}),item=beforeEdit.items[0];await register.saveInventoryItem(request({expectedRevision:beforeEdit.revision,expectedCatalogFingerprint:beforeEdit.fingerprint,item:{...item,name:'Synthetic current name',stockQuantity:5}}),{catalogAuthorizationCheckNow(){}});
  const afterEdit=register.read(),moves=Object.keys(afterEdit.stockAdjustments).length;register=await createRegisterStore({directory:dir,cipher,restrictPermissions:false});api=inventory(register);
  assert.deepEqual((await api.call('/imports/receipts/'+payload.requestId)).receipt,original);const retry=await api.call('/import',payload);assert.deepEqual(retry.receipt,original);assert.equal(retry.catalog.items[0].stockQuantity,5);assert.equal(retry.catalog.items[0].name,'Synthetic current name');assert.equal(Object.keys(register.read().stockAdjustments).length,moves);assert.deepEqual(register.read(),afterEdit);
  for(const change of [{previewToken:randomUUID()},{stockReason:'Changed reason'}])await assert.rejects(api.call('/import',{...payload,...change}),{code:'REGISTER_REQUEST_CONFLICT'});
  await assert.rejects(register.saveInventoryItem({...payload,expectedRevision:retry.catalog.revision,item:retry.catalog.items[0]},{catalogAuthorizationCheckNow(){}}),{code:'REGISTER_REQUEST_CONFLICT'});
});

test('inventory import appends one immutable receipt in the same replayable transaction and preserves legacy hashes before first use',async()=>{
  const original=initialRegisterState(),hash=registerHistoryDigest(original);validateRegisterState(original);assert.equal(Object.hasOwn(original,'catalogImportReceipts'),false);assert.equal(registerHistoryDigest(original),hash);
  const register=await createRegisterStore({memory:true}),api=inventory(register),p=await api.call('/preview',{csv:csv([{item_name:'Synthetic import',selling_price:'2',track_stock:'yes',stock_quantity:'3'}])}),input=request({previewToken:p.previewToken,confirmed:true});await api.call('/import',input);
  const events=register.journal();assert.equal(events.length,1);assert.ok(events[0].patch.catalogImportReceipts[input.requestId]);assert.ok(events[0].patch.catalog);assert.ok(events[0].patch.stockAdjustments);assert.deepEqual(replayRegisterEvents(events).state,register.read());
  await assert.rejects(register.update(state=>{state.catalogImportReceipts[input.requestId].summary.added=0;}),{code:'REGISTER_STORAGE_UNAVAILABLE'});
  const receipt=register.catalogImportReceipt({requestId:input.requestId});receipt.summary.added=0;assert.equal(register.catalogImportReceipt({requestId:input.requestId}).summary.added,1);
});

test('a reviewed no-change import has a durable result after restart without changing catalog revision or stock',async t=>{
  const dir=await directory(t),cipher=secureCipher();let register=await createRegisterStore({directory:dir,cipher,restrictPermissions:false}),api=inventory(register);
  const first=await api.call('/preview',{csv:csv([{item_name:'Synthetic unchanged item',selling_price:'2.50',barcode:'000236NOOP',track_stock:'yes',stock_quantity:'4'}])});await api.call('/import',request({previewToken:first.previewToken,confirmed:true}));
  const original=register.read(),item=original.catalog.items[0],same=await api.call('/preview',{csv:csv([{item_id:item.id,selling_price:'2.50'}])}),input=request({previewToken:same.previewToken,confirmed:true}),result=await api.call('/import',input);
  assert.equal(result.receipt.summary.unchanged,1);assert.deepEqual(register.read().catalog,original.catalog);assert.deepEqual(register.read().stockAdjustments,original.stockAdjustments);
  register=await createRegisterStore({directory:dir,cipher,restrictPermissions:false});api=inventory(register);assert.deepEqual((await api.call('/imports/receipts/'+input.requestId)).receipt,result.receipt);assert.deepEqual((await api.call('/import',input)).receipt,result.receipt);assert.equal(register.read().catalog.revision,original.catalog.revision);
});

test('queued owner loss keeps inventory and durable receipt completely unchanged; JSON cannot forge trusted import metadata',async()=>{
  const register=await createRegisterStore({memory:true}),api=inventory(register),p=await api.call('/preview',{csv:csv([{item_name:'Synthetic protected import',selling_price:'2'}])}),input=request({previewToken:p.previewToken,confirmed:true});let release,entered;const ready=new Promise(r=>entered=r),gate=new Promise(r=>release=r),hold=register.update(async()=>{entered();await gate;});await ready;const saving=api.call('/import',input),rejected=assert.rejects(saving,{code:'manager_locked'});await new Promise(r=>setImmediate(r));api.session.managerUnlocked=false;release();await hold;await rejected;assert.deepEqual(register.read(),initialRegisterState());
  await register.saveCatalog(request({expectedRevision:0,items:[],catalogImportReceiptNow:{contentFingerprint:'a'.repeat(64),submissionFingerprint:'b'.repeat(64),summary:{added:0,updated:0,unchanged:0,total:0,preserved:0,removed:0}}}));assert.equal(register.read().catalogImportReceipts,undefined);
});

test('inventory draft retains corrections, removals and partial editor fields but never approvals, preview tokens or generated item IDs',()=>{
  const model={previewToken:randomUUID(),reviewed:true,sourceRows:[{line:2,editable:true,fields:{item_id:'',item_name:'Tape, "Small"\nSecond line',selling_price:'4.50',barcode:'0001',unit_cost:'1.25'}},{line:5,editable:true,fields:{item_name:'Removed',selling_price:'2'},removed:true},{line:6,editable:true,fields:{item_name:'Last',selling_price:'3'}}],rows:[{line:2,item:{id:randomUUID()}}]},editor={line:6,fields:{item_name:'Partly typed',unit_cost:'',item_id:randomUUID(),approval:true}};
  const draft=inventoryImportDraft(model,{editor});assert.equal(draft.sourceRows[1].removed,true);assert.equal(draft.editor.fields.item_name,'Partly typed');assert.equal(draft.editor.fields.item_id,undefined);assert.equal(draft.editor.fields.approval,undefined);assert.equal(draft.previewToken,undefined);assert.equal(draft.reviewed,undefined);assert.deepEqual(inventoryImportSourceContent(draft.sourceRows),inventoryImportSourceContent(model.sourceRows));assert.deepEqual(inventoryImportSourceContent(draft.sourceRows),inventoryImportSourceContent(draft.sourceRows.map(row=>({...row,line:row.line+50}))));
  const rebuilt=rebuildInventoryCsv(draft.sourceRows);assert.equal(rebuilt.lineMap.get(2),2);assert.equal(rebuilt.lineMap.get(4),6);assert.equal(rebuilt.csv.includes('Removed'),false);const refreshed=restoreInventoryReview({previewToken:randomUUID(),rows:[{line:2},{line:4}],errors:[{line:4,message:'Check current barcode'}]},rebuilt.rows,rebuilt.lineMap);assert.deepEqual(refreshed.rows.map(r=>r.line),[2,6]);assert.equal(refreshed.errors[0].line,6);assert.equal(refreshed.sourceRows[1].removed,true);assert.equal(refreshed.restoredDraft,true);
  const malformed=rebuildInventoryCsv([{line:2,editable:false,fields:{item_name:'Broken'}}]);assert.equal(malformed.malformed,true);assert.equal(malformed.csv,null);
});

test('private draft transport resolves an accepted lost response using the original receipt and preserves the exact pending request',async()=>{
  const epoch=randomUUID(),draftId=randomUUID(),leaseId=randomUUID(),calls=[];let revision=1,lost=true,stored=null;
  const api=async(path,payload,method)=>{calls.push({path,payload:structuredClone(payload),method});if(path.includes('/list?'))return {epoch,drafts:[]};if(path.endsWith('/claim'))return {epoch,draft:{id:draftId,revision,leaseId,data:null},receipt:{draftId,revision,leaseId,status:'active'}};if(path.endsWith('/save')){stored={draftId,revision:++revision,leaseId,status:'active'};if(lost){lost=false;throw Error('Synthetic response loss');}return {epoch,receipt:stored};}if(path.includes('/requests/'))return {epoch,receipt:stored};throw Error(path);};
  const client=createWorkDraftClient({api,kind:'inventory_import',identity:()=>['employee','generation']});await client.list();await client.claim();const data={version:1,sourceRows:[]};await assert.rejects(client.save(data),/response loss/);const pending=client.current().pending;assert.equal(pending.payload.expectedRevision,1);await assert.rejects(client.save(data),{code:'WORK_DRAFT_SAVE_UNCERTAIN'});await client.recover();assert.equal(client.current().draft.revision,2);assert.deepEqual(client.current().draft.data,data);assert.equal(client.current().pending,null);assert.equal(calls.filter(c=>c.path.endsWith('/save')).length,1);assert.equal(calls.at(-1).path.endsWith(pending.payload.requestId),true);
});

test('private draft transport never applies a late response after employee change/reset and never retries a definitive CAS conflict',async()=>{
  const epoch=randomUUID(),id=randomUUID(),leaseId=randomUUID();let person='first',release,saveCalls=0;const api=async(path,payload)=>{if(path.includes('/list?'))return {epoch,drafts:[]};if(path.endsWith('/claim'))return {epoch,draft:{id,revision:1,leaseId,data:null},receipt:{draftId:id,revision:1,leaseId}};if(path.endsWith('/save')){saveCalls++;await new Promise(r=>release=r);return {epoch,receipt:{draftId:id,revision:2,leaseId}};}throw Error(path);};
  const client=createWorkDraftClient({api,kind:'customer_import',identity:()=>person});await client.list();await client.claim();const saving=client.save({version:1,target:'accounts',csvBase64:''}),rejected=assert.rejects(saving,{code:'WORK_DRAFT_EMPLOYEE_CHANGED'});await new Promise(r=>setImmediate(r));person='second';client.reset();release();await rejected;assert.equal(client.current().draft,null);assert.equal(client.current().pending,null);
  const conflict=createWorkDraftClient({api:async(path,payload)=>{if(path.endsWith('/save'))throw Object.assign(Error('Changed elsewhere'),{status:409,code:'WORK_DRAFT_CHANGED'});return api(path,payload);},kind:'inventory_import',identity:()=>person});await conflict.list();await conflict.claim();await assert.rejects(conflict.save({version:1,sourceRows:[]}),{code:'WORK_DRAFT_CHANGED'});await assert.rejects(conflict.retry(),{code:'WORK_DRAFT_REVIEW_REQUIRED'});assert.equal(saveCalls,1);
});

test('a draft request lost before reaching storage retries the identical original request after an absent receipt',async()=>{
  const epoch=randomUUID(),id=randomUUID(),leaseId=randomUUID(),sent=[];let missed=true;
  const api=async(path,payload)=>{if(path.includes('/list?'))return {epoch,drafts:[]};if(path.endsWith('/claim'))return {epoch,draft:{id,revision:1,leaseId,data:null},receipt:{draftId:id,revision:1,leaseId}};if(path.includes('/requests/'))throw Object.assign(Error('Not received'),{status:404,code:'WORK_DRAFT_REQUEST_NOT_FOUND'});if(path.endsWith('/save')){sent.push(structuredClone(payload));if(missed){missed=false;throw Error('Synthetic request lost before sending');}return {epoch,receipt:{draftId:id,revision:2,leaseId,status:'active'}};}throw Error(path);};
  const client=createWorkDraftClient({api,kind:'inventory_import',identity:()=>['one','generation']});await client.list();await client.claim();const data={version:1,sourceRows:[]};await assert.rejects(client.save(data),/before sending/);await assert.rejects(client.recover(),{code:'WORK_DRAFT_REQUEST_NOT_FOUND'});await client.retry();assert.deepEqual(sent[1],sent[0]);assert.equal(client.current().draft.revision,2);assert.equal(client.current().pending,null);
});

test('volatile import recovery keeps independent files and editors for their original employee until one explicit entry is removed',()=>{
 const map=new Map(),staff=randomUUID(),other=randomUUID(),one={version:1,target:'accounts',csvBase64:'Zmlyc3Q=',fileName:'First.csv'},two={version:1,target:'recipients',csvBase64:'c2Vjb25k',fileName:'Second.csv'},entry=rememberVolatileImport(map,staff,one);rememberVolatileImport(map,staff,two);rememberVolatileImport(map,staff,one);rememberVolatileImport(map,other,one);one.fileName='Changed outside the store';assert.equal(volatileImportEntries(map,staff).length,2);assert.equal(volatileImportEntries(map,staff)[0].data.fileName,'First.csv');removeVolatileImport(map,staff,entry.id);assert.deepEqual(volatileImportEntries(map,staff).map(row=>row.data.fileName),['Second.csv']);assert.equal(volatileImportEntries(map,other).length,1);assert.deepEqual(volatileImportEntries(map,randomUUID()),[]);
});
