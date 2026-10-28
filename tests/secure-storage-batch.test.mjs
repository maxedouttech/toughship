import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,readdir,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createWindowsCipher,decryptProtectedValues,encryptProtectedValues,createStore} from '../lib/store.mjs';
import {createRegisterStore} from '../lib/register-store.mjs';
import {createBackupService} from '../lib/backups.mjs';

const request=patch=>({requestId:randomUUID(),...patch});
const rules=Object.fromEntries(['products','packing','postage','services'].map(name=>[name,{exempt:true}]));
const cipher={id:'isolated-batch-test',encrypt:async value=>Buffer.from(value).toString('base64'),decrypt:async value=>Buffer.from(value,'base64').toString()};

test('protected decrypt batches preserve order, cap counts and bytes, and support sequential legacy ciphers',async()=>{
  const values=Array.from({length:257},(_,i)=>Buffer.from(String(i)).toString('base64')),batches=[];
  const batched={...cipher,async decryptMany(input){batches.push(input.length);return Promise.all(input.map(cipher.decrypt));}};
  assert.deepEqual(await decryptProtectedValues(batched,values,{maxBytes:1024}),values.map(value=>Buffer.from(value,'base64').toString()));
  assert.deepEqual(batches,[128,128,1]);
  batches.length=0;const large=Array.from({length:4},()=>Buffer.alloc(600,120).toString('base64'));
  assert.equal((await decryptProtectedValues(batched,large,{maxBytes:1024})).length,4);assert.deepEqual(batches,[1,1,1,1]);
  let active=0,peak=0;const legacy={async decrypt(value){active++;peak=Math.max(active,peak);await new Promise(resolve=>setImmediate(resolve));active--;return cipher.decrypt(value);}};
  assert.equal((await decryptProtectedValues(legacy,values,{maxBytes:1024})).length,257);assert.equal(peak,1);
  await assert.rejects(decryptProtectedValues({...batched,decryptMany:async()=>[]},values,{maxBytes:1024}));
  await assert.rejects(decryptProtectedValues(batched,['x'.repeat(70000)],{maxBytes:1024}));
});

test('register startup and backup snapshots use optional batches without weakening hash or file-identity checks',async t=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'shipsimple-batch-isolated-'));t.after(()=>rm(directory,{recursive:true,force:true}));
  const live=path.join(directory,'data'),store=await createStore({directory:live,cipher,restrictPermissions:false}),registerDirectory=path.join(live,'register');
  const register=await createRegisterStore({directory:registerDirectory,cipher,restrictPermissions:false});await register.configure(request({expectedRevision:0,taxRules:rules}));
  let cart=await register.createCart(request());cart=await register.addService(cart.id,request({expectedRevision:0,name:'ISOLATED BATCH SERVICE',amountCents:100}));const sale=await register.pay(cart.id,request({expectedRevision:cart.revision,tenderType:'cash',tenderedCents:100}));
  let batches=0,singles=0;const batched={...cipher,async decryptMany(values){batches++;return Promise.all(values.map(cipher.decrypt));},async decrypt(value){singles++;return cipher.decrypt(value);}};
  const reopened=await createRegisterStore({directory:registerDirectory,cipher:batched,restrictPermissions:false});assert.equal(reopened.sale(sale.id).totalCents,100);assert.equal(batches,1);assert.equal(singles,0);
  await store.update(()=>{});const backups=await createBackupService({store,cipher:batched,restrictPermissions:false});await backups.setup({folder:path.join(directory,'backups'),passphrase:'ISOLATED BATCH BACKUP PASSWORD',automatic:false});batches=0;singles=0;
  assert.equal((await backups.create()).counts.registerSales,1);assert.equal(batches,1);assert.equal(singles,0);
  const eventsDirectory=path.join(registerDirectory,'events'),filename=(await readdir(eventsDirectory))[0],envelope=JSON.parse(await readFile(path.join(eventsDirectory,filename),'utf8')),event=JSON.parse(await cipher.decrypt(envelope.ciphertext));
  event.patch.settings={...event.patch.settings,configured:false};envelope.ciphertext=await cipher.encrypt(JSON.stringify(event));await writeFile(path.join(eventsDirectory,filename),JSON.stringify(envelope));
  await assert.rejects(createRegisterStore({directory:registerDirectory,cipher:batched,restrictPermissions:false}),{code:'REGISTER_STORAGE_UNAVAILABLE'});
  await assert.rejects(backups.create(),{code:'BACKUP_INCOMPLETE'});
});

test('Windows batch DPAPI interoperates with individual records, bounds input and redacts failures',{skip:process.platform!=='win32'},async()=>{
  const windows=createWindowsCipher({maxBytes:1024}),first=await windows.encrypt('ISOLATED PRIVATE ONE'),second=await windows.encrypt('ISOLATED PRIVATE TWO');
  assert.deepEqual(await windows.decryptMany([second,first]),['ISOLATED PRIVATE TWO','ISOLATED PRIVATE ONE']);assert.deepEqual(await windows.decryptMany([first]),['ISOLATED PRIVATE ONE']);assert.deepEqual(await windows.decryptMany([]),[]);
  await assert.rejects(windows.decryptMany(Array.from({length:129},()=>first)),/too large/);
  await assert.rejects(windows.decryptMany(['x'.repeat(70000)]),/too large/);
  await assert.rejects(windows.decryptMany([first,'ISOLATED PRIVATE FAILURE']),error=>!error.message.includes('ISOLATED')&&!error.message.includes(first));
  const large=await windows.encrypt('x'.repeat(800));await assert.rejects(windows.decryptMany([large,large]));
});

test('protected encryption batches cap UTF-8 bytes and record counts, preserve order and validate optional cipher results',async()=>{
  const batches=[],values=Array.from({length:257},(_,index)=>'ISOLATED '+index),batched={...cipher,async encryptMany(input){batches.push(input.length);return Promise.all(input.map(cipher.encrypt));}};
  assert.deepEqual(await encryptProtectedValues(batched,values,{maxBytes:4096}),await Promise.all(values.map(cipher.encrypt)));assert.deepEqual(batches,[128,128,1]);
  batches.length=0;const unicode=['🚚'.repeat(150),'🚚'.repeat(150)];assert.equal((await encryptProtectedValues(batched,unicode,{maxBytes:1024})).length,2);assert.deepEqual(batches,[1,1]);await assert.rejects(encryptProtectedValues(batched,['🚚'.repeat(257)],{maxBytes:1024}),/too large/);
  let active=0,peak=0;const legacy={async encrypt(value){active++;peak=Math.max(peak,active);await new Promise(resolve=>setImmediate(resolve));active--;return cipher.encrypt(value);}};assert.equal((await encryptProtectedValues(legacy,values,{maxBytes:4096})).length,257);assert.equal(peak,1);
  for(const malformed of [[],null,[1],['x'.repeat(80000)]])await assert.rejects(encryptProtectedValues({...batched,encryptMany:async()=>malformed},['ISOLATED'],{maxBytes:1024}));
});

test('Windows batch encryption interoperates with old single decrypt and preserves Unicode for all128 records',{skip:process.platform!=='win32'},async()=>{
  const windows=createWindowsCipher({maxBytes:4096}),values=Array.from({length:128},(_,index)=>`ISOLATED ${index} · 名字 🚚`),encrypted=await windows.encryptMany(values);assert.equal(encrypted.length,128);assert.equal(await windows.decrypt(encrypted[0]),values[0]);assert.deepEqual(await windows.decryptMany(encrypted),values);assert.equal(await windows.decrypt((await windows.encryptMany(['ISOLATED café']))[0]),'ISOLATED café');assert.deepEqual(await windows.encryptMany([]),[]);
  await assert.rejects(windows.encryptMany(Array.from({length:129},()=>'')),/too large/);await assert.rejects(windows.encryptMany([null]),/too large/);await assert.rejects(createWindowsCipher({maxBytes:1024}).encryptMany(['🚚'.repeat(257)]),/too large/);
});
