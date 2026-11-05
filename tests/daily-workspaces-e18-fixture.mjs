import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import {lstat,realpath,open} from '../lib/storage-fs.mjs';
import {createHash} from 'node:crypto';
import {requireTestStorageScope,assertTestStoragePath} from '../lib/test-storage-scope.mjs';
import {createCanonicalHealthFixture} from './owner-health-canonical240-fixture.mjs';
import {validateMailServicesSnapshot,MAX_MAIL_SERVICES_BYTES,MAIL_SERVICES_FORMAT} from '../lib/mail-services.mjs';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const unrelated=value=>{const copy=structuredClone(value);delete copy.counterWorkspaceLayouts;delete copy.ownerSecurity;delete copy.managerAuth;return copy;};
export async function createDailyWorkspacesFixture(){
 requireTestStorageScope();const parent=path.resolve(os.tmpdir()),prefix='shipsimple-health-canonical240-';assertTestStoragePath(parent);const info=await lstat(parent);assert.ok(info.isDirectory()&&!info.isSymbolicLink());assert.equal((await realpath(parent)).toLowerCase(),parent.toLowerCase());assert.equal(path.dirname(path.join(parent,prefix)),parent);
 return createCanonicalHealthFixture({shipments:0,tempPrefix:prefix,additionalTestFiles:['tests/daily-workspaces-e18-fixture.mjs','tests/daily-workspaces-e18-flow.mjs','tests/daily-workspaces-e18-run.mjs'],fixtureExtension:{async prepare({store,nodes}){
  const original=hash(unrelated(store.read())),sessions=new Map(),mailFile=path.join(store.directory,'mail-services','state.protected.json'),cipher=nodes[0].cipher;let expiries=0;
  async function mailCounts(){
   assertTestStoragePath(mailFile);let file;try{file=await open(mailFile,'r');}catch(error){if(error.code==='ENOENT')return {packages:0,leases:0,charges:0};throw error;}
   try{
    const before=await file.stat({bigint:true});assert.ok(before.isFile()&&before.size>0n&&before.size<=BigInt(MAX_MAIL_SERVICES_BYTES*2));const bytes=Buffer.alloc(Number(before.size)+1);let size=0;
    while(size<bytes.length){const result=await file.read(bytes,size,bytes.length-size,null);if(!result.bytesRead)break;size+=result.bytesRead;}assert.equal(size,Number(before.size));
    const envelope=JSON.parse(bytes.subarray(0,size).toString('utf8'));assert.equal(envelope.format,MAIL_SERVICES_FORMAT);assert.equal(envelope.cipher,cipher.id);const text=await cipher.decrypt(envelope.ciphertext);assertTestStoragePath(mailFile);assert.ok(Buffer.byteLength(text)<=MAX_MAIL_SERVICES_BYTES);
    const data=validateMailServicesSnapshot(JSON.parse(text)),after=await lstat(mailFile,{bigint:true});assert.ok(after.isFile()&&!after.isSymbolicLink());for(const key of ['dev','ino','size','mtimeNs','ctimeNs'])assert.equal(after[key],before[key]);return {packages:data.packages.length,leases:data.leases.length,charges:data.charges.length};
   }finally{await file.close();}
  }
  for(const [index,node]of nodes.entries()){const requireManager=node.security.requireManager;node.security.requireManager=session=>{const result=requireManager(session);sessions.set(index,session);return result;};}
  return {metadata:{workspacePreferencesOnly:true},status:()=>({unrelatedBusinessPreserved:hash(unrelated(store.read()))===original,workspaceRevision:store.read().counterWorkspaceLayouts?.revision||0,ownerExpiryControls:expiries}),async control(req,res){if(req.url==='/e18-mail-counts'){res.setHeader('content-type','application/json');res.end(JSON.stringify(await mailCounts()));return true;}const match=req.url.match(/^\/e18-expire-owner\?node=([012])$/);if(!match)return false;const session=sessions.get(Number(match[1]));assert.ok(session?.managerUnlocked);session.managerUntil=0;expiries++;res.setHeader('content-type','application/json');res.end(JSON.stringify({expired:true}));return true;}};
 }}});
}
