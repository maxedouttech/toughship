import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {testHashes,productionSources} from '../scripts/release/release-proof.mjs';
const root=new URL('..',import.meta.url),asset='tests/qa-vendor/axe-core/';
test('accessibility fixture assets retain exact pinned upstream source, minified bytes and licenses',async()=>{
 const source=JSON.parse(await readFile(new URL(asset+'SOURCE.json',root),'utf8'));assert.equal(source.name,'axe-core');assert.equal(source.version,'4.14.0');assert.equal(source.license,'MPL-2.0');assert.equal(source.integrity,'sha512-9WTZxEjsZ7b13TH8JPmbV2z8CHbl80/2hm3XPEG4JgNdQLK81IBRXmSxHfMAOkSqQeRxT/0dwNDz2GOm3zzpcQ==');assert.equal(source.unmodifiedUpstream,true);assert.equal(source.developmentOnly,true);
 const hashes=await testHashes(fileURLToPath(root));
 for(const [name,expected]of Object.entries(source.files)){const bytes=await readFile(new URL(asset+name,root));assert.equal(bytes.length,expected.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),expected.sha256);assert.equal(hashes.find(row=>row.path===asset+name)?.sha256,expected.sha256);}
 assert.match(await readFile(new URL(asset+'LICENSE',root),'utf8'),/Mozilla Public License, version 2\.0/);
 const version=JSON.parse(await readFile(new URL('package.json',root),'utf8')).version;assert.equal([...(await productionSources(fileURLToPath(root),version))].some(([name])=>name.startsWith('tests/')),false);
});
test('all six accessibility fixtures use tracked assets instead of ignored developer leftovers',async()=>{
 for(const name of ['accessibility234-run.mjs','commissioning-r15-browser-server.mjs','history-care235-browser-server.mjs','sealed-rescue-activation-browser-server.mjs','sealed-rescue-r13-browser-server.mjs','shipment-draft236-browser-server.mjs']){const source=await readFile(new URL('tests/'+name,root),'utf8');assert.ok(source.includes(asset+'axe.min.js'));assert.ok(!source.includes('output/deep-audit-2026-11-03/tools/package/axe.min.js'));}
});
