import test from 'node:test';
import assert from 'node:assert/strict';
import {buildStoreReadiness} from '../lib/readiness.mjs';
const now=Date.UTC(2026,9,30,18),base={available:true,configured:true,automatic:true,lastSuccessAt:now-1000},row=backup=>buildStoreReadiness({now,backups:{...base,...backup}}).items.find(item=>item.id==='backups');
test('readiness distinguishes a good main backup from an unconfirmed extra copy without exposing paths or error text',()=>{
 for(const backup of [{secondCopyFolder:'E:\\PRIVATE FOLDER',secondCopyCurrent:false},{secondCopyFolder:'E:\\PRIVATE FOLDER',secondCopyCurrent:true,lastCopyError:'PRIVATE ERROR'}]){const result=row(backup);assert.equal(result.status,'attention');assert.match(result.detail,/extra copy needs attention/);assert.equal(JSON.stringify(result).includes('PRIVATE'),false);}
 assert.equal(row({secondCopyFolder:'E:\\PRIVATE FOLDER',secondCopyCurrent:true}).status,'ready');
});
test('readiness marks a failed recovery rehearsal separately from valid main backup creation',()=>{
 const failed=row({lastRecoveryCheckError:'PRIVATE ERROR'});assert.equal(failed.status,'attention');assert.match(failed.detail,/recovery test needs attention/);assert.equal(JSON.stringify(failed).includes('PRIVATE'),false);assert.equal(row({lastRecoveryCheckError:null,recoveryCheckCurrent:true}).status,'ready');
});
