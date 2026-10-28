// Explicit, isolated performance fixture. Never opens real ShipSimple records.
// Run manually with: node tests/register-history-benchmark.mjs --windows
import {performance} from 'node:perf_hooks';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {createWindowsCipher} from '../lib/store.mjs';
import {initialRegisterState,validateRegisterState} from '../lib/register.mjs';
import {createRegisterStore,REGISTER_FORMAT} from '../lib/register-store.mjs';
import {MAX_REGISTER_CHECKPOINT_BYTES,buildRegisterCheckpoint,writeRegisterCheckpoint,validateRegisterHistoryRecords,registerHistoryDigest,registerProtectedDigest} from '../lib/register-history.mjs';

if(!process.argv.includes('--windows')||process.platform!=='win32')throw Error('Run this isolated Windows benchmark explicitly with --windows.');
const request=patch=>({requestId:randomUUID(),...patch}),rules=Object.fromEntries(['products','packing','postage','services'].map(name=>[name,{exempt:true}])),business=()=>({businessName:'ISOLATED HISTORY PERFORMANCE FIXTURE',origin:{timeZone:'America/Los_Angeles'}});
let clock=Date.UTC(2099,0,2,18);
async function syntheticHistory(count){
  const events=[];let previousHash='',saleNumber=0;
  // Each independent small journal runs every transition through the actual
  // register engine and full validator. They share no item/stock/source IDs.
  // Merge their distinct immutable cash records, then verify the full state
  // and original-event projection before protecting the benchmark fixture.
  for(let start=0;start<count;start+=42){
    const register=await createRegisterStore({memory:true,now:()=>clock++,business});await register.configure(request({expectedRevision:0,taxRules:rules}));await register.saveCatalog(request({expectedRevision:0,items:[]}));
    for(let i=0;i<Math.min(42,count-start);i++){let cart=await register.createCart(request());cart=await register.addService(cart.id,request({expectedRevision:cart.revision,name:'ISOLATED PERFORMANCE SERVICE',amountCents:100}));await register.pay(cart.id,request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:100}));}
    for(const original of register.journal()){
      if(original.patch.sales)for(const record of Object.values(original.patch.sales))record.receiptNumber='SS-20990102-'+String(++saleNumber).padStart(6,'0');
      const {hash,...content}=original;content.sequence=events.length+1;content.previousHash=previousHash;const event={...content,hash:registerHistoryDigest(content)};events.push(event);previousHash=event.hash;
    }
  }
  const ready=await createRegisterStore({memory:true,now:()=>clock++,business});await ready.configure(request({expectedRevision:0,taxRules:rules}));await ready.saveCatalog(request({expectedRevision:0,items:[]}));let pending=await ready.createCart(request());pending=await ready.addService(pending.id,request({expectedRevision:pending.revision,name:'ISOLATED PENDING PERFORMANCE SALE',amountCents:100}));
  for(const original of ready.journal().slice(2)){const{hash,...content}=original;content.sequence=events.length+1;content.previousHash=previousHash;const event={...content,hash:registerHistoryDigest(content)};events.push(event);previousHash=event.hash;}
  return {events,pendingCartId:pending.id};
}
function projection(events){const state=initialRegisterState();for(const event of events)for(const [name,value] of Object.entries(event.patch)){if(['settings','catalog'].includes(name))state[name]=value;else for(const [id,record] of Object.entries(value))state[name][id]=record;}return validateRegisterState(state);}

async function protectFixtureBatch(events){
  const input=JSON.stringify(events.map(event=>Buffer.from(JSON.stringify(event)).toString('base64')));if(events.length>128||Buffer.byteLength(input)>3*1024*1024)throw Error('Fixture batch is too large');
  const script="$ErrorActionPreference='Stop'; try { Add-Type -AssemblyName System.Security; $values=ConvertFrom-Json -InputObject ([Console]::In.ReadToEnd()); $entropy=[Text.Encoding]::UTF8.GetBytes('ShipSimple.local.credentials.v1'); $result=New-Object 'System.Collections.Generic.List[string]'; foreach($value in $values){$bytes=[Convert]::FromBase64String($value); $protected=[Security.Cryptography.ProtectedData]::Protect($bytes,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser); $result.Add([Convert]::ToBase64String($protected)) }; [Console]::Out.Write((ConvertTo-Json -InputObject ($result.ToArray()) -Compress)) } catch { [Console]::Error.Write('Isolated benchmark encryption failed'); exit 1 }";
  return new Promise((resolve,reject)=>{
    const child=spawn(path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoLogo','-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,stdio:['pipe','pipe','pipe']});const chunks=[];let bytes=0;
    const timer=setTimeout(()=>{child.kill();reject(Error('Isolated fixture encryption timed out'));},15000);child.stdout.on('data',value=>{bytes+=value.length;if(bytes>4*1024*1024)child.kill();else chunks.push(value);});child.stderr.resume();child.stdin.on('error',()=>{});child.on('error',()=>reject(Error('Isolated fixture encryption failed')));child.on('close',code=>{clearTimeout(timer);if(code!==0||bytes>4*1024*1024)reject(Error('Isolated fixture encryption failed'));else{try{const result=JSON.parse(Buffer.concat(chunks).toString());if(!Array.isArray(result)||result.length!==events.length)throw Error();resolve(result);}catch{reject(Error('Isolated fixture result invalid'));}}});child.stdin.end(input);
  });
}
const directory=await mkdtemp(path.join(os.tmpdir(),'shipsimple-history-benchmark-')),results={at:new Date().toISOString(),note:'Synthetic independent cash histories; all final states and canonical event projections validated. Real Windows CurrentUser DPAPI, same entropy; checkpoint leaves 127 fully validated tail events.'};
try{
  const eventCipher=createWindowsCipher({maxBytes:2*1024*1024}),checkpointCipher=createWindowsCipher({maxBytes:MAX_REGISTER_CHECKPOINT_BYTES});
  for(const sales of [500,5000]){
    const generationStart=performance.now(),{events,pendingCartId}=await syntheticHistory(sales),generationMs=Math.round(performance.now()-generationStart),target=path.join(directory,'sales-'+sales),eventDirectory=path.join(target,'events');await mkdir(eventDirectory,{recursive:true});
    const seedStart=performance.now(),records=[];
    for(let start=0;start<events.length;start+=128){const batch=events.slice(start,start+128),values=await protectFixtureBatch(batch);for(let i=0;i<batch.length;i++){const bytes=JSON.stringify({format:REGISTER_FORMAT,cipher:eventCipher.id,ciphertext:values[i]});await writeFile(path.join(eventDirectory,batch[i].id+'.protected.json'),bytes);records.push({path:'register/events/'+batch[i].id+'.protected.json',data:batch[i],protectedSha256:registerProtectedDigest(bytes)});}}
    const sequence=events.length-127,state=projection(events.slice(0,sequence)),checkpoint=buildRegisterCheckpoint({state,sequence,hash:events[sequence-1].hash,entries:records.slice(0,sequence).map(record=>({id:record.data.id,sequence:record.data.sequence,eventHash:record.data.hash,protectedSha256:record.protectedSha256})),createdAt:clock++,version:2}),checkpointBytes=Buffer.byteLength(JSON.stringify(checkpoint));
    const full=validateRegisterHistoryRecords({events:records,checkpoint});if(Object.keys(full.state.sales).length!==sales||full.state.carts[pendingCartId]?.status!=='open')throw Error('Synthetic history validation failed');
    const savedCache=await writeRegisterCheckpoint({directory:target,cipher:checkpointCipher,state:checkpoint.state,sequence:checkpoint.sequence,hash:checkpoint.headHash,entries:checkpoint.entries,createdAt:checkpoint.createdAt});const seedMs=Math.round(performance.now()-seedStart);let eventSingles=0,eventBatches=0,checkpointReads=0;
    const countedEvents={...eventCipher,async decrypt(value){eventSingles++;return eventCipher.decrypt(value);},async decryptMany(values){eventBatches++;return eventCipher.decryptMany(values);}},countedCheckpoint={...checkpointCipher,async decrypt(value){checkpointReads++;return checkpointCipher.decrypt(value);}},reopenStart=performance.now(),reopened=await createRegisterStore({directory:target,cipher:countedEvents,checkpointCipher:countedCheckpoint,restrictPermissions:false,business}),reopenMs=Math.round(performance.now()-reopenStart);
    const loaded=reopened.read();if(Object.keys(loaded.sales).length!==sales||Object.values(loaded.sales).reduce((total,sale)=>total+sale.totalCents,0)!==sales*100)throw Error('Protected history reopen verification failed');
    const pending=reopened.cart(pendingCartId),boundaryStart=performance.now(),boundarySale=await reopened.pay(pending.id,request({expectedRevision:pending.revision,tenderType:'cash',tenderedCents:100})),checkpointPaymentMs=Math.round(performance.now()-boundaryStart);if(boundarySale.status!=='paid'||reopened.historyStatus().sequence!==events.length+1)throw Error('Boundary payment verification failed');
    let normal=await reopened.createCart(request());normal=await reopened.addService(normal.id,request({expectedRevision:normal.revision,name:'ISOLATED NORMAL PERFORMANCE SALE',amountCents:100}));const normalStart=performance.now(),normalSale=await reopened.pay(normal.id,request({expectedRevision:normal.revision,tenderType:'cash',tenderedCents:100})),normalPaymentMs=Math.round(performance.now()-normalStart);if(normalSale.status!=='paid'||reopened.historyStatus().sequence!==events.length+1)throw Error('Normal payment verification failed');
    results['sales'+sales]={sales,events:events.length,checkpointSequence:sequence,tailEvents:127,checkpointBytes,checkpointStateBytes:savedCache.stateBytes,checkpointParts:savedCache.parts,generationMs,protectedFixtureSeedMs:seedMs,windowsReopenMs:reopenMs,normalPaymentMs,checkpointPaymentMs,checkpointReads,eventDecryptSingles:eventSingles,eventDecryptBatches:eventBatches};console.log(JSON.stringify(results['sales'+sales]));
  }
  await writeFile(new URL('../output/register-history-performance-sharded.json',import.meta.url),JSON.stringify(results,null,2));
}finally{if(!path.resolve(directory).startsWith(path.join(os.tmpdir(),'shipsimple-history-benchmark-')))throw Error('Unexpected benchmark cleanup target');await rm(directory,{recursive:true,force:true});}
