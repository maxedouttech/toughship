import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import {lstat,realpath} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {requireTestStorageScope,assertTestStoragePath} from '../lib/test-storage-scope.mjs';
import {createCanonicalHealthFixture} from './owner-health-canonical240-fixture.mjs';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const unrelated=value=>{const copy=structuredClone(value);delete copy.counterWorkspaceLayouts;delete copy.ownerSecurity;delete copy.managerAuth;return copy;};
export async function createDailyWorkspacesFixture(){
 requireTestStorageScope();const parent=path.resolve(os.tmpdir()),prefix='shipsimple-health-canonical240-';assertTestStoragePath(parent);const info=await lstat(parent);assert.ok(info.isDirectory()&&!info.isSymbolicLink());assert.equal((await realpath(parent)).toLowerCase(),parent.toLowerCase());assert.equal(path.dirname(path.join(parent,prefix)),parent);
 return createCanonicalHealthFixture({shipments:0,tempPrefix:prefix,additionalTestFiles:['tests/daily-workspaces-e18-fixture.mjs','tests/daily-workspaces-e18-flow.mjs','tests/daily-workspaces-e18-run.mjs'],fixtureExtension:{async prepare({store,nodes}){
  const original=hash(unrelated(store.read())),sessions=new Map();let expiries=0;
  for(const [index,node]of nodes.entries()){const requireManager=node.security.requireManager;node.security.requireManager=session=>{const result=requireManager(session);sessions.set(index,session);return result;};}
  return {metadata:{workspacePreferencesOnly:true},status:()=>({unrelatedBusinessPreserved:hash(unrelated(store.read()))===original,workspaceRevision:store.read().counterWorkspaceLayouts?.revision||0,ownerExpiryControls:expiries}),async control(req,res){const match=req.url.match(/^\/e18-expire-owner\?node=([012])$/);if(!match)return false;const session=sessions.get(Number(match[1]));assert.ok(session?.managerUnlocked);session.managerUntil=0;expiries++;res.setHeader('content-type','application/json');res.end(JSON.stringify({expired:true}));return true;}};
 }}});
}
