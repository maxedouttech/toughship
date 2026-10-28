import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createShipmentStore} from '../lib/shipment-store.mjs';

for(const warm of [false,true])test(`history ${warm?'cached':'fresh'} projection preserves pending-index warning and snapshot identity`,async()=>{
  const directory=await mkdtemp(path.join(tmpdir(),'shipsimple-history-pending-'));let rejectRecord=false;
  const cipher={id:'synthetic-history-only',async encrypt(text){if(rejectRecord&&JSON.parse(text).id)throw Error('Synthetic record write interruption');return Buffer.from(text).toString('base64');},async decrypt(text){return Buffer.from(text,'base64').toString();}};
  try{
    const store=await createShipmentStore({directory,cipher,restrictPermissions:false}),job=await store.create({id:randomUUID(),quoteId:randomUUID(),createdAt:Date.now(),carrier:'ups',status:'purchased',carrierChargeCents:10000,shipment:{origin:{},destination:{}},labels:[],packingLines:[]});
    const original=await readFile(path.join(directory,job.id+'.protected.json'));
    const before=warm?await store.historySnapshot():null;rejectRecord=true;
    await assert.rejects(()=>store.update(job.id,j=>{j.status='voided';}),{code:'SHIPMENT_STORAGE_UNAVAILABLE'});
    assert.deepEqual(await readFile(path.join(directory,job.id+'.protected.json')),original,'Original bytes never changed');
    const pending=await store.historySnapshot(),again=await store.historySnapshot();
    assert.equal(pending.records[0].status,'purchased');assert.equal(pending.records[0].storageStatus,'incomplete');assert.equal(again.records[0].storageStatus,'incomplete');assert.equal(again.fingerprint,pending.fingerprint);
    if(before){assert.equal(before.records[0]._sourceHash,pending.records[0]._sourceHash,'Source hash remains actual original encrypted bytes');assert.notEqual(before.fingerprint,pending.fingerprint,'Index warning changes the captured snapshot even with identical original bytes');}
    rejectRecord=false;await store.listAll();const resolved=await store.historySnapshot();assert.equal(resolved.records[0].storageStatus,undefined);assert.notEqual(pending.fingerprint,resolved.fingerprint,'Reconciled index is visible without a sticky cached warning');
    if(before)assert.equal(resolved.fingerprint,before.fingerprint);
  }finally{
    const resolved=path.resolve(directory);if(path.dirname(resolved)!==path.resolve(tmpdir())||!path.basename(resolved).startsWith('shipsimple-history-pending-'))throw Error('Unexpected isolated test directory');await rm(resolved,{recursive:true,force:true});
  }
});
