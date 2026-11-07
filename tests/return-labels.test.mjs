import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {classifyReturnTracking} from '../dist/return-labels-core.mjs';
import {normalizeReturnDetails} from '../lib/return-labels.mjs';
import {createOperationsStore,validateOperationsSnapshot} from '../lib/operations.mjs';
import {createOperationsApi} from '../lib/operations-api.mjs';
import {createStore,createMemoryStore} from '../lib/store.mjs';
import {createBackupService,applyPendingRestore} from '../lib/backups.mjs';
import {createAppServer} from '../server.mjs';
import {createApi} from '../lib/api.mjs';
import {createSecurity,hashPin} from '../lib/security.mjs';
import {createImportedLabelsStore} from '../lib/imported-labels-store.mjs';
import {importedLabelFingerprint,normalizeImportedLabel} from '../lib/imported-labels.mjs';
import {importedLabelInput,syntheticLabelPdf} from './imported-labels-fixtures.mjs';

const UPS='1Z999AA10123456784',UPS2='1Z999AA10123456785',PIN='824691',NOW=Date.UTC(2026,9,29,18);
const receive=(changes={})=>({requestKey:randomUUID(),retailer:'amazon',carrier:'ups',trackingNumbers:[UPS],packageCount:1,customerName:'Synthetic return customer',note:'Synthetic boxed return',staff:'QA',returnLabelConfirmed:true,...changes});
const memory=()=>createOperationsStore({memory:true,now:()=>NOW});
function cipher(){const key=randomBytes(32);return {id:'returns-fixture-aes-gcm',async encrypt(text){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.update(text),c.final(),c.getAuthTag()]).toString('base64');},async decrypt(text){const bytes=Buffer.from(text,'base64'),c=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));c.setAuthTag(bytes.subarray(-16));return Buffer.concat([c.update(bytes.subarray(12,-16)),c.final()]).toString('utf8');}};}
async function folder(t){const root=await mkdtemp(path.join(tmpdir(),'ShipSimple-return-labels-'));t.after(async()=>{const absolute=path.resolve(root);if(!absolute.startsWith(path.join(path.resolve(tmpdir()),'ShipSimple-return-labels-')))throw Error('Unexpected cleanup target');await rm(absolute,{recursive:true,force:true});});return root;}

test('return number hints normalize scanner text but do not claim postage validation',()=>{
 assert.deepEqual(classifyReturnTracking('1z999aa1 0123-456784').candidates,['ups']);assert.equal(classifyReturnTracking('1z999aa1 0123-456784').normalized,UPS);
 for(const [number,carrier]of [['1234567890','dhl'],['123456789012','fedex'],['123456789012345','fedex'],['123456789012345678901','usps'],['AA123456789US','usps']]){const result=classifyReturnTracking(number);assert.equal(result.kind,'tracking');assert.ok(result.candidates.includes(carrier));assert.equal(result.valid,undefined);}
 for(const value of ['12345678901234567890','1234567890123456789012']){const result=classifyReturnTracking(value);assert.equal(result.ambiguous,true);assert.deepEqual(result.candidates,['fedex','usps']);assert.match(result.message,/Check the carrier/);}
});
test('QR URLs, structured codes, markup and unsupported identifiers never become tracking hints',()=>{
 for(const value of ['https://returns.amazon.com/qr/SECRET','{"return":"SECRET"}','AMAZON-RETURN-CODE','<script>',null,{},'X'.repeat(121),']Q1123456789012','12345678901','1234567890123456']){const result=classifyReturnTracking(value);assert.equal(result.kind,'unsupported');assert.equal(result.normalized,'');assert.deepEqual(result.candidates,[]);}
});
test('return metadata accepts only the explicit prepaid-label schema',()=>{
 assert.deepEqual(normalizeReturnDetails({version:1,retailer:'amazon',source:'prepaid_label'}),{version:1,retailer:'amazon',source:'prepaid_label'});
 for(const value of [null,{},[],{version:1,retailer:'amazon',source:'qr'},{version:1,retailer:'__proto__',source:'prepaid_label'},{version:1,retailer:'amazon',source:'prepaid_label',orderPassword:'SECRET'}])assert.throws(()=>normalizeReturnDetails(value),{code:'INVALID_RETURN_DETAILS'});
});
test('receiving a confirmed prepaid return saves physical custody without claiming refund or carrier acceptance',async()=>{
 const ops=await memory(),record=await ops.saveReturn(receive());assert.equal(record.type,'dropoff');assert.equal(record.status,'labeled');assert.deepEqual(record.returnDetails,{version:1,retailer:'amazon',source:'prepaid_label'});assert.equal(record.events[0].action,'store_received');for(const key of ['payment','refund','refundConfirmed','carrierAcceptanceVerified','returnRequests'])assert.equal(record[key],undefined);assert.equal(ops.read().intakes[0].returnRequests.length,1);assert.equal(validateOperationsSnapshot(ops.read()).intakes.length,1);
});
test('return receipt requires confirmation, a counted package for every label, supported matching numbers and a stable request key',async()=>{
 const ops=await memory();for(const changes of [{returnLabelConfirmed:false},{returnLabelConfirmed:'true'},{packageCount:0},{packageCount:'1'},{packageCount:21},{packageCount:2},{carrier:'fedex'},{trackingNumbers:['AMAZON-QR-123']},{trackingNumbers:['https://returns.example/secret']},{requestKey:null},{requestKey:'not-a-uuid'},{qrCode:'PRIVATE'}])await assert.rejects(ops.saveReturn(receive(changes)));assert.equal(ops.read().intakes.length,0);assert.equal(ops.read().audit.length,0);
});
test('format overlap still requires the staff-selected carrier printed on the physical label',async()=>{
 for(const carrier of ['fedex','usps']){const ops=await memory(),record=await ops.saveReturn(receive({carrier,trackingNumbers:['12345678901234567890']}));assert.equal(record.carrier,carrier);}const ops=await memory();await assert.rejects(ops.saveReturn(receive({carrier:'dhl',trackingNumbers:['12345678901234567890']})),{code:'RETURN_TRACKING_CHECK_REQUIRED'});
});
test('same return retried concurrently records custody once and rejects a changed request replay',async()=>{
 const ops=await memory(),payload=receive(),records=await Promise.all([ops.saveReturn(payload),ops.saveReturn(payload),ops.saveReturn({...payload,trackingNumbers:['1Z999AA1 0123-456784']})]);assert.ok(records.every(r=>r.id===records[0].id));assert.equal(ops.read().intakes.length,1);assert.equal(ops.read().audit.length,1);for(const changes of [{trackingNumbers:[UPS2]},{retailer:'target'},{customerName:'Changed customer'},{staff:'Different staff'}])await assert.rejects(ops.saveReturn({...payload,...changes}),{code:'RETURN_REQUEST_CHANGED'});assert.equal(ops.read().intakes.length,1);
});
test('two registers receiving the same tracking label with different requests cannot create duplicate custody',async()=>{
 const ops=await memory(),results=await Promise.allSettled([ops.saveReturn(receive()),ops.saveReturn(receive({staff:'Register two'}))]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.find(r=>r.status==='rejected').reason.code,'DUPLICATE_DROPOFF');assert.equal(ops.read().intakes.length,1);assert.equal(ops.read().audit.length,1);
});
test('duplicates across ordinary prepaid packages and return packages are blocked in both directions',async()=>{
 const first=await memory();await first.saveIntake({type:'dropoff',packageCount:1,carrier:'ups',trackingNumbers:[UPS],staff:'QA'});await assert.rejects(first.saveReturn(receive()),{code:'DUPLICATE_DROPOFF'});
 const second=await memory();await second.saveReturn(receive());await assert.rejects(second.saveIntake({type:'dropoff',packageCount:1,carrier:'ups',trackingNumbers:['1z999aa1 0123-456784'],staff:'QA'}),{code:'DUPLICATE_DROPOFF'});
});
test('multiple-box returns keep one distinct label per counted package and keep ordinary handoff checks',async()=>{
 const ops=await memory(),record=await ops.saveReturn(receive({packageCount:2,trackingNumbers:[UPS,UPS2]}));await assert.rejects(ops.handover(record.id,{staff:'QA',confirmed:true,actualBoxCount:1}),{code:'HANDOVER_COUNT_MISMATCH'});const sent=await ops.handover(record.id,{staff:'QA',confirmed:true,actualBoxCount:2});assert.equal(sent.status,'handed_over');assert.equal(sent.handover.carrierAcceptanceVerified,false);assert.deepEqual(sent.trackingNumbers,[UPS,UPS2]);
});
test('reviewed page matches are saved once against the protected original and cannot silently change with a return edit',async()=>{
 const ops=await memory(),original={id:randomUUID(),originalSha256:'a'.repeat(64),pageCount:2};
 const document={id:original.id,sha256:original.originalSha256,pages:[{pageNumber:1,trackingNumber:UPS2},{pageNumber:2,trackingNumber:UPS}]};
 const payload=receive({packageCount:2,trackingNumbers:[UPS,UPS2],labelDocument:document}),access={labelDocumentOriginal:original};
 await assert.rejects(ops.saveReturn(payload),{code:'RETURN_LABEL_DOCUMENT_CHANGED'});
 await assert.rejects(ops.saveReturn(payload,{labelDocumentOriginal:{...original,pageCount:1}}),{code:'RETURN_LABEL_DOCUMENT_CHANGED'});
 await assert.rejects(ops.saveReturn({...payload,trackingNumbers:[UPS]},access));
 const record=await ops.saveReturn(payload,access);
 assert.deepEqual(record.returnDetails.labelDocument,document);
 assert.equal((await ops.saveReturn(payload,access)).id,record.id);
 const changed={...document,pages:[{pageNumber:1,trackingNumber:UPS},{pageNumber:2,trackingNumber:UPS2}]};
 await assert.rejects(ops.saveReturn({...payload,id:record.id,requestKey:randomUUID(),labelDocument:changed},access),{code:'RETURN_LABEL_DOCUMENT_CHANGED'});
 const saved=await ops.saveReturn({...payload,id:record.id,requestKey:randomUUID(),labelDocument:undefined,note:'Reviewed note'});
 assert.deepEqual(saved.returnDetails.labelDocument,document);
 assert.equal(ops.read().intakes.length,1);
 assert.equal(ops.read().audit.length,2);
 assert.doesNotThrow(()=>validateOperationsSnapshot(ops.read()));
});
test('omitting return metadata during a confirmed edit preserves it; unconfirmed edits cannot silently change a return',async()=>{
 const ops=await memory(),record=await ops.saveReturn(receive()),edit={id:record.id,type:'dropoff',requestKey:randomUUID(),packageCount:1,carrier:'ups',trackingNumbers:[UPS],customerName:record.customerName,note:'Edited local note',staff:'QA'};await assert.rejects(ops.saveIntake(edit),{code:'RETURN_LABEL_CHECK_REQUIRED'});assert.equal(ops.get(record.id).note,'Synthetic boxed return');const saved=await ops.saveIntake({...edit,returnLabelConfirmed:true});assert.deepEqual(saved.returnDetails,record.returnDetails);assert.equal(saved.note,edit.note);assert.equal(ops.read().intakes[0].returnRequests.length,2);
 await assert.rejects(ops.saveIntake({...edit,requestKey:randomUUID(),returnLabelConfirmed:true,returnDetails:null}),{code:'INVALID_RETURN_DETAILS'});
});
test('dedicated return edits retry once, retain metadata, and reject ordinary intake reclassification through that endpoint',async()=>{
 const ops=await memory(),record=await ops.saveReturn(receive()),edit=receive({id:record.id,note:'An edited return note'}),a=await ops.saveReturn(edit),b=await ops.saveReturn(edit);assert.equal(a.id,b.id);assert.equal(ops.read().audit.length,2);await assert.rejects(ops.saveReturn({...edit,note:'Changed retry'}),{code:'RETURN_REQUEST_CHANGED'});
 const ordinary=await ops.saveIntake({type:'dropoff',packageCount:1,carrier:'ups',trackingNumbers:[UPS2],staff:'QA'});await assert.rejects(ops.saveReturn(receive({id:ordinary.id,trackingNumbers:[UPS2]})),{code:'RETURN_RECORD_REQUIRED'});
});
test('ordinary shipment records cannot receive return metadata and legacy requests cannot bypass return confirmation',async()=>{
 const ops=await memory(),payload=receive(),record=await ops.saveReturn(payload);await assert.rejects(ops.saveIntake({type:'dropoff',requestKey:payload.requestKey,packageCount:1,carrier:'ups',trackingNumbers:[UPS],staff:'QA'}),{code:'RETURN_REQUEST_CHANGED'});
 await assert.rejects(ops.saveIntake({type:'shipment',customerName:'QA',packageCount:1,carrier:'ups',trackingNumbers:[UPS2],staff:'QA',requestKey:randomUUID(),returnLabelConfirmed:true,returnDetails:record.returnDetails}),{code:'INVALID_RETURN_DETAILS'});assert.equal(ops.read().intakes.length,1);
});
test('the general intake endpoint cannot bypass return counts, confirmation or changed-request detection',async()=>{
 const ops=await memory(),details={version:1,retailer:'amazon',source:'prepaid_label'},base={type:'dropoff',requestKey:randomUUID(),returnDetails:details,returnLabelConfirmed:true,packageCount:1,carrier:'ups',trackingNumbers:[UPS],staff:'QA'};
 await assert.rejects(ops.saveIntake({...base,packageCount:0}),{code:'INVALID_BOX_COUNT'});await assert.rejects(ops.saveIntake({...base,returnLabelConfirmed:false}),{code:'RETURN_LABEL_CHECK_REQUIRED'});await ops.saveIntake(base);await assert.rejects(ops.saveIntake({...base,contents:'Changed retry content'}),{code:'RETURN_REQUEST_CHANGED'});assert.equal(ops.read().audit.length,1);
});
test('return search filters are explicit, searchable by retailer and do not expose replay receipts',async()=>{
 const ops=await memory();await ops.saveReturn(receive());await ops.saveReturn(receive({retailer:'walmart',trackingNumbers:[UPS2]}));await ops.saveIntake({type:'shipment',customerName:'Amazon customer shipment',packageCount:1,staff:'QA'});const returns=ops.list({returnsOnly:true});assert.equal(returns.total,2);assert.equal(ops.list({returnsOnly:true,query:'amazon'}).total,1);assert.equal(ops.list({query:'amazon'}).total,2);assert.ok(returns.records.every(r=>!Object.hasOwn(r,'returnRequests')));assert.throws(()=>ops.list({returnsOnly:'true'}),{code:'INVALID_RETURN_FILTER'});
});
test('return schema corruption is rejected during snapshot restore validation without weakening legacy snapshots',async()=>{
 const ops=await memory();await ops.saveReturn(receive());const source=ops.read();for(const mutate of [s=>s.intakes[0].returnDetails.source='qr',s=>s.intakes[0].returnDetails.retailer='unknown',s=>s.intakes[0].returnDetails.extra='SECRET',s=>s.intakes[0].type='shipment',s=>s.intakes[0].trackingNumbers=['RETURNQR'],s=>delete s.intakes[0].returnRequests,s=>s.intakes[0].returnRequests[0].fingerprint='bad',s=>s.intakes[0].returnRequests.push(s.intakes[0].returnRequests[0]),s=>delete s.intakes[0].returnDetails]){const value=structuredClone(source);mutate(value);assert.throws(()=>validateOperationsSnapshot(value),{code:'OPERATIONS_STORAGE_UNAVAILABLE'});}const legacy=await memory();await legacy.saveIntake({type:'dropoff',packageCount:1,carrier:'ups',trackingNumbers:['LEGACY-TRACKING'],staff:'QA'});assert.equal(validateOperationsSnapshot(legacy.read()).intakes.length,1);
});
test('return custody and retry receipts survive encrypted disk reopen without plaintext customer details',async t=>{
 const root=await folder(t),directory=path.join(root,'Data'),secure=cipher(),ops=await createOperationsStore({directory,cipher:secure,restrictPermissions:false}),payload=receive(),record=await ops.saveReturn(payload),bytes=await readFile(path.join(directory,'state.protected.json'),'utf8');assert.ok(!bytes.includes(payload.customerName));assert.ok(!bytes.includes(UPS));const reopened=await createOperationsStore({directory,cipher:secure,restrictPermissions:false});assert.deepEqual(reopened.get(record.id).returnDetails,record.returnDetails);assert.equal((await reopened.saveReturn(payload)).id,record.id);assert.equal(reopened.read().audit.length,1);
});
test('portable encrypted backup restores the original matched pages, return and replay protection with a different Windows cipher',async t=>{
 const root=await folder(t),directory=path.join(root,'Store'),secure=cipher();
 const store=await createStore({directory,cipher:secure,restrictPermissions:false});
 const ops=await createOperationsStore({directory:path.join(directory,'operations'),cipher:secure,restrictPermissions:false});
 const labels=await createImportedLabelsStore({directory:path.join(directory,'imported-labels'),cipher:secure,restrictPermissions:false});
 const input=normalizeImportedLabel(importedLabelInput({pages:2,original:syntheticLabelPdf({pages:2})}),{dpi:203}),at=new Date(NOW).toISOString();
 const label=await labels.create({id:randomUUID(),version:1,...input,fingerprint:importedLabelFingerprint(input),createdAt:at,updatedAt:at,actorName:'Synthetic label staff',attempts:[]});
 const labelDocument={id:label.id,sha256:label.originalSha256,pages:[{pageNumber:1,trackingNumber:UPS},{pageNumber:2,trackingNumber:UPS2}]};
 const payload=receive({packageCount:2,trackingNumbers:[UPS,UPS2],labelDocument}),record=await ops.saveReturn(payload,{labelDocumentOriginal:labels.returnEvidence(label.id)});
 const backup=await createBackupService({store,cipher:secure,restrictPermissions:false,now:()=>NOW}),passphrase='Synthetic returns recovery phrase';
 await store.update(data=>{data.settings.businessName='Synthetic returns backup';});
 await backup.setup({folder:path.join(root,'Backups'),passphrase,automatic:false});
 const metadata=await backup.create(),{bytes}=await backup.download(metadata.id),portable=bytes.toString('utf8');
 assert.equal(metadata.counts.hasOperations,true);assert.ok(!portable.includes(UPS));
 const target=path.join(root,'Restored'),other=cipher(),targetStore=await createStore({directory:target,cipher:other,restrictPermissions:false});
 const recovery=await createBackupService({store:targetStore,cipher:other,restrictPermissions:false,now:()=>NOW+100});
 const inspection=await recovery.inspect({backup:portable,passphrase});
 await recovery.stageRestore({backup:portable,passphrase,confirmed:true,inspectionDigest:inspection.inspectionDigest});
 await applyPendingRestore({directory:target,cipher:other,restrictPermissions:false,now:()=>NOW+200});
 const restored=await createOperationsStore({directory:path.join(target,'operations'),cipher:other,restrictPermissions:false});
 const originals=await createImportedLabelsStore({directory:path.join(target,'imported-labels'),cipher:other,restrictPermissions:false});
 assert.deepEqual(restored.get(record.id).returnDetails,record.returnDetails);
 assert.deepEqual(originals.get(label.id),label);
 assert.equal((await restored.saveReturn(payload,{labelDocumentOriginal:originals.returnEvidence(label.id)})).id,record.id);
 assert.equal(restored.read().audit.length,1);
});

async function app(t){
 const store=createMemoryStore({managerPinHash:await hashPin(PIN),settings:{configured:true,businessName:'Synthetic return desk',origin:{countryCode:'US',postalCode:'95354',timeZone:'America/Los_Angeles'}}}),security=createSecurity({store}),api=createApi({store,security,fetchImpl:async()=>{throw Error('External requests are excluded from return desk tests');}}),server=await createAppServer({store,security,apiHandler:api});server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await api.close();});
 function client(){let cookie='',token='';return {async request(route,payload,extra={}){const method=payload===undefined?'GET':'POST',response=await fetch(base+route,{method,headers:{cookie,...(method==='POST'?{origin:base,'content-type':'application/json','x-csrf-token':token}:{}),...extra},...(method==='POST'?{body:JSON.stringify(payload)}:{})});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const body=await response.json();if(body.csrfToken)token=body.csrfToken;return {status:response.status,body};}};}return {store,client};
}
test('real HTTP return endpoint keeps CSRF protection and stable cross-session duplicate handling',async t=>{
 const f=await app(t),a=f.client(),b=f.client();await a.request('/api/session');await b.request('/api/session');const payload=receive();assert.equal((await a.request('/api/operations/returns',payload,{'x-csrf-token':'0'.repeat(64)})).status,403);const saved=await a.request('/api/operations/returns',payload);assert.equal(saved.status,200);const retry=await a.request('/api/operations/returns',payload);assert.equal(retry.body.record.id,saved.body.record.id);assert.equal((await b.request('/api/operations/returns',receive())).status,409);assert.equal((await a.request('/api/operations/search',{returnsOnly:true})).body.total,1);const changed=await a.request('/api/operations/returns',{...payload,retailer:'other'});assert.equal(changed.status,409);assert.equal(changed.body.code,'RETURN_REQUEST_CHANGED');
});
test('restore maintenance blocks return writes through the actual API and leaves custody empty',async t=>{
 const f=await app(t),client=f.client();await client.request('/api/session');await f.store.update(data=>{data.maintenanceRestorePending=true;});const response=await client.request('/api/operations/returns',receive());assert.equal(response.status,409);await f.store.update(data=>{delete data.maintenanceRestorePending;});assert.equal((await client.request('/api/operations/search',{returnsOnly:true})).body.total,0);
});
test('owner recovery review and a shipping hold block both receive endpoints through the real HTTP API',async t=>{
 const f=await app(t),client=f.client();await client.request('/api/session');for(const [field,value,code]of [['restoreReviewRequired',true,'RESTORE_REVIEW_REQUIRED'],['shippingHold',{id:randomUUID()},'PURCHASE_ON_HOLD']]){await f.store.update(data=>{data[field]=value;});for(const [route,payload]of [['/api/operations/returns',receive()],['/api/operations/intakes',{type:'dropoff',carrier:'ups',packageCount:1,trackingNumbers:[UPS],staff:'QA'}]]){const response=await client.request(route,payload);assert.equal(response.status,409);assert.equal(response.body.code,code);}await f.store.update(data=>{delete data[field];});}assert.equal((await client.request('/api/operations/search',{returnsOnly:true})).body.total,0);assert.equal((await client.request('/api/operations/search',{})).body.total,0);
});
test('recovery beginning while a receive waits in the operations queue blocks custody and audit writes',async()=>{
 for(const route of ['/api/operations/returns','/api/operations/intakes']){const ops=await memory(),store=createMemoryStore(),service=createOperationsApi({store,security:{rateLimit(){}},operationsStore:ops});let entered,release;const gate=new Promise(resolve=>release=resolve),started=new Promise(resolve=>entered=resolve),blocker=ops.update(async()=>{entered();await gate;});await started;const response={writeHead(){},end(){throw Error('A blocked receive must not return success');}},payload=route.endsWith('/returns')?receive():{type:'dropoff',carrier:'ups',packageCount:1,trackingNumbers:[UPS],staff:'QA'},pending=service.handle({method:'POST'},response,new URL(route,'http://127.0.0.1'),{},payload);await new Promise(resolve=>setImmediate(resolve));await store.update(data=>{data.restoreReviewRequired=true;});release();await blocker;await assert.rejects(pending,{code:'RESTORE_REVIEW_REQUIRED',status:409});assert.equal(ops.read().intakes.length,0);assert.equal(ops.read().audit.length,0);}
});
test('a recovery hold appearing during encryption prevents replacing the protected operations file',async t=>{
 const root=await folder(t),directory=path.join(root,'Data'),secure=cipher();let block=false,entered,release;const gate=new Promise(resolve=>release=resolve),started=new Promise(resolve=>entered=resolve),ops=await createOperationsStore({directory,cipher:{...secure,async encrypt(text){if(block){entered();await gate;}return secure.encrypt(text);}},restrictPermissions:false});await ops.saveIntake({type:'dropoff',carrier:'ups',packageCount:1,trackingNumbers:[UPS2],staff:'QA'});const previous=await readFile(path.join(directory,'state.protected.json'),'utf8'),store=createMemoryStore(),service=createOperationsApi({store,security:{rateLimit(){}},operationsStore:ops});block=true;const pending=service.handle({method:'POST'},{writeHead(){},end(){throw Error('A blocked receive must not return success');}},new URL('http://127.0.0.1/api/operations/returns'),{},receive());await started;await store.update(data=>{data.shippingHold={id:randomUUID()};});release();await assert.rejects(pending,{code:'PURCHASE_ON_HOLD',status:409});assert.equal(await readFile(path.join(directory,'state.protected.json'),'utf8'),previous);assert.equal(ops.read().intakes.length,1);assert.equal(ops.read().audit.length,1);
});
