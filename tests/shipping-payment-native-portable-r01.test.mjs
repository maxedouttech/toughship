// SOURCE DEFINITIONS ONLY until root reviews this explicit native cohort.
// Synthetic AES, explicit inherited temp paths, retained roots. No imported
// .test entries, Windows cipher, certificate, provider, printer or cleanup.
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp,lstat,realpath,readFile,readdir,writeFile,rename,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomUUID,randomBytes,createHash,createCipheriv,createDecipheriv} from 'node:crypto';
import {requireTestStorageScope,assertTestStoragePath} from '../lib/test-storage-scope.mjs';
import {directoryIdentity,assertOriginalDirectoryProof} from '../lib/directory-acl-proof.mjs';
import {createStore} from '../lib/store.mjs';
import {createShipmentStore} from '../lib/shipment-store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createSecurity} from '../lib/security.mjs';
import {createApi} from '../lib/api.mjs';
import {createAppServer} from '../server.mjs';
import {releaseToken} from '../lib/release-compatibility.mjs';
import {createBackupService,applyPendingRestore,validatePortableBusinessEntries} from '../lib/backups.mjs';
import {createContinuitySource} from '../lib/continuity-source.mjs';
import {normalizeShipment} from '../lib/shipment.mjs';
import {PRIMARY_STATION_ID} from '../lib/station-context.mjs';
import {settings,packageDetails,boxes} from './easypost-fixture.mjs';

const PREFIX='shipsimple-health-canonical240-',request=fields=>({requestId:randomUUID(),...fields}),digest=value=>createHash('sha256').update(value).digest('hex'),trusted={authorizeNow:()=>true};
const gate=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};};
function aes(id){const key=randomBytes(32);return {id,async encrypt(text){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,cipher.update(text),cipher.final(),cipher.getAuthTag()]).toString('base64');},async decrypt(text){const bytes=Buffer.from(text,'base64'),decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));decipher.setAuthTag(bytes.subarray(-16));return Buffer.concat([decipher.update(bytes.subarray(12,-16)),decipher.final()]).toString();}};}
async function retainedRoot(t){
 const scope=requireTestStorageScope(),parent=path.resolve(tmpdir()),prefix=path.join(parent,PREFIX);assert.equal(parent,path.join(scope.root,'Temp'));assert.equal(path.dirname(prefix),parent);assert.equal(path.basename(prefix),PREFIX);assertTestStoragePath(parent);
 const root=await mkdtemp(prefix),info=await lstat(root,{bigint:true});assert.equal(info.isDirectory(),true);assert.equal(info.isSymbolicLink(),false);assert.equal(path.resolve(await realpath(root)).toLowerCase(),root.toLowerCase());const identity=directoryIdentity(info),check=()=>{assert.deepEqual(requireTestStorageScope(),scope);assertTestStoragePath(root);assertOriginalDirectoryProof(root,identity);return true;};check();
 t.diagnostic(JSON.stringify({fixtureRoot:root,identity,testStorageScope:scope,retained:true}));t.after(()=>{check();t.diagnostic('Retained original native fixture '+root);});return {root,check};
}
async function files(folder,check){
 check();const rows=[];async function visit(current){check();assertTestStoragePath(current);for(const entry of await readdir(current,{withFileTypes:true})){check();assert.equal(entry.isSymbolicLink(),false);const filename=path.join(current,entry.name);assertTestStoragePath(filename);if(entry.isDirectory())await visit(filename);else{assert.equal(entry.isFile(),true);rows.push({path:path.relative(folder,filename).replaceAll('\\','/'),sha256:digest(await readFile(filename))});check();}}}await visit(folder);return rows.sort((a,b)=>a.path.localeCompare(b.path));
}
async function nativeFixture(t,{paid=true}={}){
 const retained=await retainedRoot(t),{root,check}=retained,cipher=aes('synthetic-shipping-payment-source'),directory=path.join(root,'Source','Data'),now=()=>Date.UTC(2099,0,2,16);check();assertTestStoragePath(directory);
 const store=await createStore({directory,cipher,restrictPermissions:false});await store.update(data=>{data.settings=structuredClone(settings);});
 const jobs=await createShipmentStore({directory:path.join(directory,'shipments'),cipher,restrictPermissions:false,now}),packingLines=[{itemId:'synthetic-small-box',name:'SYNTHETIC small box',quantity:2,unitPriceCents:250,lineTotalCents:500,unitCostCents:100,lineCostCents:200}],shipment=normalizeShipment({...packageDetails,packages:boxes},settings,'2099-01-02');
 const job=await jobs.create({id:randomUUID(),quoteId:randomUUID(),status:'prepared',source:'website',carrier:'ups',serviceName:'SYNTHETIC Ground',shipment,customerTotalCents:12500,shippingCustomerTotalCents:12000,packingTotalCents:500,packingLines,packingCatalogRevision:0});
 const quote={quote:{id:job.quoteId,carrier:'ups',serviceName:job.serviceName,totalCents:12000},shipment,totalCents:job.customerTotalCents,packing:{lines:packingLines,catalogRevision:0},expiresAt:now()+60000};
 const options={directory:path.join(directory,'register'),cipher,checkpointCipher:cipher,restrictPermissions:false,now,business:()=>store.read().settings,verifyQuote:async()=>quote,verifyShipment:id=>jobs.get(id)},register=await createRegisterStore(options);
 await register.configure(request({expectedRevision:0,taxRules:{products:{percent:'8.375'},packing:{exempt:true},postage:{exempt:true},services:{exempt:true}}}));
 let cart=await register.createCart(request());cart=await register.addShipping(cart.id,request({expectedRevision:cart.revision,quoteId:job.quoteId,shipmentId:job.id}));let sale;
 if(paid){sale=await register.pay(cart.id,request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:cart.totalCents}));await jobs.update(job.id,row=>({...row,saleId:sale.id,receiptNumber:sale.receiptNumber,paymentSource:'shipsimple_register'}));}
 return {...retained,directory,cipher,store,jobs,job,register,options,sale,cart,now};
}
async function app(t,f,{store=f.store,jobs=f.jobs,register=f.register,cipher=f.cipher}={}){
 f.check();const effects={outside:0,native:0},forbidden=()=>{effects.native++;throw Error('Physical/native effect forbidden');},security=createSecurity({store}),api=createApi({store,security,storageCipher:cipher,registerStore:register,shipmentStore:jobs,requireStaffIdentity:false,restrictPermissions:false,coordinatedBackground:true,postageReferenceAutoRefresh:false,localAddressDirectory:null,adapters:{},shippingAdapters:{},fetchImpl:async()=>{effects.outside++;throw Error('Outside request forbidden');},printer:{listPrinters:forbidden,printZpl:forbidden}});let server;
 t.after(async()=>{if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));assert.equal(server.listening,false);}await api.close();assert.deepEqual(effects,{outside:0,native:0});f.check();});
 // A supplied actual API deliberately skips server network/bootstrap creation.
 // All derived ancillary/continuity path checks still remain in the owned root.
 server=await createAppServer({store,security,apiHandler:api,releaseOptions:{enforceBrowser:true},apiOptions:{postageReferenceDirectory:path.join(f.root,'Reference'),localAddressDirectory:null}});server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;assert.ok(![4173,4174,4175,4188].includes(port));t.diagnostic('Owned payment compatibility listener '+port);
 const origin='http://127.0.0.1:'+port,initial=await fetch(origin+'/api/session'),cookie=initial.headers.get('set-cookie').split(';')[0],body=await initial.json();assert.ok(body.csrfToken);
 const get=async(id=f.job.id)=>{f.check();const response=await fetch(origin+'/api/register/shipping/'+id+'/payment',{headers:{cookie,'x-shipsimple-browser-release':releaseToken(server.releaseIdentity)},signal:AbortSignal.timeout(15000)});return {status:response.status,body:await response.json()};};return {get,api,server,effects};
}
async function archive(f){f.check();const state=f.register.historyArchiveStatus();return f.register.archiveHistory(request({actor:{kind:'owner',name:'SYNTHETIC compatibility owner'},stationId:PRIMARY_STATION_ID,stationName:'Register 1',expectedSequence:state.sequence,expectedHash:state.headHash}),{authorizeNow:f.check});}
async function independentRestore(t,f){
 f.check();const service=await createBackupService({directory:f.directory,store:f.store,cipher:f.cipher,restrictPermissions:false});t.after(()=>service.stop());const phrase='SYNTHETIC shipping payment independent portable recovery phrase';await service.setup({folder:path.join(f.root,'Backups'),passphrase:phrase,automatic:false});const created=await service.create(),download=await service.download(created.id),backup=download.bytes.toString('utf8');
 const cipher=aes('synthetic-shipping-payment-independent'),directory=path.join(f.root,'Replacement','Data');assertTestStoragePath(directory);const target=await createStore({directory,cipher,restrictPermissions:false}),security=createSecurity({store:target});await security.setupManager('963852');const ownerHash=target.read().managerPinHash,recovery=await createBackupService({directory,store:target,cipher,restrictPermissions:false});t.after(()=>recovery.stop());
 const inspection=await recovery.inspect({backup,passphrase:phrase});await recovery.stageRestore({backup,passphrase:phrase,inspectionDigest:inspection.inspectionDigest,confirmed:true});assert.equal((await applyPendingRestore({directory,cipher,restrictPermissions:false})).applied,true);
 const store=await createStore({directory,cipher,restrictPermissions:false}),jobs=await createShipmentStore({directory:path.join(directory,'shipments'),cipher,restrictPermissions:false}),register=await createRegisterStore({...f.options,directory:path.join(directory,'register'),cipher,checkpointCipher:cipher,business:()=>store.read().settings});assert.equal(store.read().managerPinHash,ownerHash);assert.ok(store.read().restoreReviewRequired);return {directory,cipher,store,jobs,register,backup};
}

test('native encrypted originals and reopened actual GET preserve exact paid JSON, UUID, cents and read-only files',async t=>{
 const f=await nativeFixture(t),expected=f.register.shippingPayment(f.job),beforeState=f.register.read(),register=await createRegisterStore(f.options),jobs=await createShipmentStore({directory:path.join(f.directory,'shipments'),cipher:f.cipher,restrictPermissions:false});
 const originalPayment=register.shippingPayment.bind(register);register.shippingPayment=()=>{throw Error('Old full payment route forbidden');};register.read=()=>{throw Error('Public full projection fallback forbidden');};const live=await app(t,f,{register,jobs}),before=await files(f.directory,f.check),result=await live.get();assert.equal(result.status,200,JSON.stringify(result));assert.equal(JSON.stringify(result.body),JSON.stringify(expected));assert.equal(result.body.saleId,f.sale.id);assert.equal(originalPayment(await jobs.get(f.job.id)).saleId,f.sale.id);assert.deepEqual(f.register.read(),beforeState);assert.deepEqual(await files(f.directory,f.check),before);
});
test('native complete unpaid and original-group-refunded results keep exact legacy DTOs after reopen',async t=>{
 for(const paid of [false,true]){const f=await nativeFixture(t,{paid});if(paid)await f.register.refund(f.sale.id,request({lines:[{lineId:f.sale.lines.find(row=>row.shippingPart==='packing').id,quantity:1}],reason:'SYNTHETIC original packing partial refund'}));const expected=f.register.shippingPayment(f.job),register=await createRegisterStore(f.options),live=await app(t,f,{register});assert.deepEqual((await live.get()).body,expected);assert.equal(expected.paid,false);if(paid)assert.equal(register.read().sales[f.sale.id].requestId,f.sale.requestId);}
});
test('existing owner archive and restart retain old paid GET and original financial request without cold-state pruning',async t=>{
 const f=await nativeFixture(t),expected=f.register.shippingPayment(f.job),state=f.register.read(),result=await archive(f);assert.ok(result.archivedActions>0);const register=await createRegisterStore(f.options);assert.deepEqual(register.read(),state);assert.ok(register.historyArchiveStatus().archivedJournalActions>0);assert.equal(register.historyArchiveStatus().journalActions,0);const live=await app(t,f,{register});assert.equal(JSON.stringify((await live.get()).body),JSON.stringify(expected));assert.equal(register.read().sales[f.sale.id].requestId,f.sale.requestId);
});
test('a selected native job changed during the financial await cannot deliver an old paid result or change original money',async t=>{
 const f=await nativeFixture(t),entered=gate(),release=gate(),original=f.register.financialSnapshot.bind(f.register),state=f.register.read();let armed=true;t.after(()=>release.resolve());f.register.financialSnapshot=async options=>{const reader=await original(options);if(armed){armed=false;entered.resolve();await release.promise;}return reader;};const live=await app(t,f),pending=live.get();await entered.promise;await f.jobs.update(f.job.id,row=>({...row,customerTotalCents:row.customerTotalCents+1}));release.resolve();const result=await pending;assert.equal(result.status,409,JSON.stringify(result));assert.equal(result.body.paid,undefined);assert.deepEqual(f.register.read(),state);assert.deepEqual((await live.get()).body,f.register.shippingPayment(await f.jobs.get(f.job.id)));
});
test('an indexed native record moved into an owned retained quarantine refuses instead of false unpaid or ordinary404',async t=>{
 const f=await nativeFixture(t),live=await app(t,f),source=path.join(f.directory,'shipments',f.job.id+'.protected.json'),quarantine=path.join(f.root,'Retained missing-original proof');f.check();assertTestStoragePath(source);assertTestStoragePath(quarantine);await mkdir(quarantine);await rename(source,path.join(quarantine,path.basename(source)));f.check();const result=await live.get();assert.equal(result.body.code,'SHIPMENT_REQUIRES_REVIEW');assert.notEqual(result.status,200);assert.notEqual(result.status,404);assert.equal(result.body.paid,undefined);
});
test('an in-place native index replacement refuses the actual GET rather than adopting an incomplete selection',async t=>{
 const f=await nativeFixture(t),live=await app(t,f),filename=path.join(f.directory,'shipments','index.protected.json'),retained=path.join(f.root,'Retained original shipment index.protected.json');f.check();assertTestStoragePath(filename);assertTestStoragePath(retained);await writeFile(retained,await readFile(filename),{flag:'wx'});await writeFile(filename,'SYNTHETIC INVALID OWNED INDEX');f.check();const result=await live.get();assert.equal(result.body.code,'TRACKING_INDEX_CHANGED');assert.equal(result.status,409);assert.equal(result.body.paid,undefined);assert.equal(f.register.read().sales[f.sale.id].requestId,f.sale.requestId);
});
test('a corrupted committed archive blocks reopening before any payment GET can claim unpaid',async t=>{
 const f=await nativeFixture(t);await archive(f);const history=path.join(f.directory,'register','history'),names=(await readdir(history)).filter(name=>name.endsWith('.protected.json'));assert.ok(names.length);const filename=path.join(history,names[0]),retained=path.join(f.root,'Retained original '+names[0]);f.check();assertTestStoragePath(filename);assertTestStoragePath(retained);await writeFile(retained,await readFile(filename),{flag:'wx'});await writeFile(filename,'SYNTHETIC CORRUPTED OWNED ARCHIVE');f.check();await assert.rejects(createRegisterStore(f.options),{code:'REGISTER_STORAGE_UNAVAILABLE'});assert.equal(f.register.read().sales[f.sale.id].requestId,f.sale.requestId);
});
test('independent-key portable archived originals produce the same actual GET and retain target owner access plus restore review',async t=>{
 const f=await nativeFixture(t),expected=f.register.shippingPayment(f.job),originalState=f.register.read();await archive(f);const restored=await independentRestore(t,f),live=await app(t,f,restored),result=await live.get();assert.equal(result.status,200,JSON.stringify(result));assert.equal(JSON.stringify(result.body),JSON.stringify(expected));assert.deepEqual(restored.register.read(),originalState);assert.equal(restored.register.read().sales[f.sale.id].requestId,f.sale.requestId);assert.ok(restored.register.historyArchiveStatus().archivedJournalActions>0);
 const originalEnvelope=JSON.parse(await readFile(path.join(f.directory,'shipments',f.job.id+'.protected.json'),'utf8'));await assert.rejects(restored.cipher.decrypt(originalEnvelope.ciphertext));
});
test('independent-key portable refund history keeps exact false status, original refund UUID, pennies and source request',async t=>{
 const f=await nativeFixture(t),refund=await f.register.refund(f.sale.id,request({lines:[{lineId:f.sale.lines.find(row=>row.shippingPart==='packing').id,quantity:1}],reason:'SYNTHETIC original portable refund'}));await archive(f);const expected=f.register.shippingPayment(f.job),restored=await independentRestore(t,f),live=await app(t,f,restored);assert.deepEqual((await live.get()).body,expected);assert.equal(expected.paid,false);assert.deepEqual(restored.register.read().refunds[refund.id],f.register.read().refunds[refund.id]);assert.equal(restored.register.read().sales[f.sale.id].requestId,f.sale.requestId);
});
test('portable graph admission rejects omitted original archive closure instead of making a false absence proof',async t=>{
 const f=await nativeFixture(t);await archive(f);const source=createContinuitySource({directory:f.directory,cipher:f.cipher}),delta=await source.capture({force:true});assert.ok(validatePortableBusinessEntries(delta.changes));const archivePath=delta.changes.find(row=>row.path.startsWith('register/history/'))?.path;assert.ok(archivePath);const incomplete=delta.changes.filter(row=>row.path!==archivePath);assert.throws(()=>validatePortableBusinessEntries(incomplete),{code:'BACKUP_INCOMPLETE'});assert.equal(f.register.read().sales[f.sale.id].requestId,f.sale.requestId);
});
