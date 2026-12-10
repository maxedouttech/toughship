import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createAddressDatabaseSetup} from '../lib/address-database-setup.mjs';
import {createLocalAddressService} from '../lib/local-addresses.mjs';
import {createPostageReferenceService} from '../lib/postage-reference.mjs';
// Definitions only: no tests, constructors, SQLite workers, downloads or native
// fixtures were run before root reviewed the combined real test-scope guard.
const source=file=>readFile(new URL('../lib/'+file,import.meta.url),'utf8');
test('address install requires explicit storage before reading fetch or extractor options',async()=>{let touched=0;await assert.rejects(createAddressDatabaseSetup({get fetchImpl(){touched++;throw Error('Fetch must not be read');},get runTar(){touched++;throw Error('Extractor must not be read');}}),{code:'STORAGE_DIRECTORY_REQUIRED'});assert.equal(touched,0);await assert.rejects(createAddressDatabaseSetup({memory:true,get directory(){throw Error('Unsupported memory must refuse first');}}),{code:'STORAGE_MEMORY_UNSUPPORTED'});});
test('unspecified offline lookup remains disabled without opening a worker or a real database',async()=>{const service=createLocalAddressService();try{const status=await service.status();assert.equal(status.installed,false);assert.equal(status.available,false);assert.deepEqual((await service.suggest({query:'100 Main St',country:'US',postalCode:'95354'})).suggestions,[]);}finally{await service.close();}});
test('undefined postage directory retains a nonpersisting bundled cache',async()=>{const bundled=JSON.parse(await readFile(new URL('../lib/usps-retail-reference.json',import.meta.url),'utf8'));let fetches=0;const service=await createPostageReferenceService({bundled,autoRefresh:false,fetchImpl:async()=>{fetches++;throw Error('Network forbidden');}});try{const value=await service.view();assert.equal(value.rows.length,38);assert.equal(fetches,0);}finally{await service.close();}});
test('ancillary libraries use the selected store and never choose user AppData independently', async () => {
  const files = [
    'api.mjs', 'counter-api.mjs', 'address-database-setup.mjs', 'local-addresses.mjs', 'postage-reference.mjs',
  ];
  const modules = await Promise.all(files.map(source));
  for (const [i, text] of modules.entries()) assert.doesNotMatch(text, /LOCALAPPDATA/i, files[i]);

  // Check the storage boundary and both consumers without depending on line wrapping.
  const [api, counter] = modules;
  assert.match(api, /path\.join\(\s*path\.dirname\(store\.directory\),\s*path\.basename\(store\.directory\)\s*\+\s*suffix\s*\)/);
  assert.match(api, /\bdirectory:\s*effectiveAddressDirectory\b/);
  assert.match(api, /\blocalAddressDirectory:\s*effectiveAddressDirectory\b/);
  assert.match(api, /\bdirectory:\s*effectivePostageDirectory\b/);
  assert.match(counter, /createLocalAddressService\(\s*\{\s*directory:\s*localAddressDirectory,\s*now\s*,?\s*\}\s*\)/);
});
test('worker retains declared child scope and checks its actual SQLite target',async()=>{const parent=await source('local-addresses.mjs'),worker=await source('local-addresses-worker.mjs');assert.ok(parent.includes('isIsolatedTestProcess()'));assert.ok(parent.includes('execArgv:testNodeArguments([]),env:testChildEnvironment()'));assert.ok(worker.indexOf('assertTestStoragePath(workerData.filename)')<worker.indexOf('lstatSync(workerData.filename)'));assert.ok(worker.includes('assertTestStoragePath(workerData.filename);assertDatabaseFiles();db=new DatabaseSync'));assert.ok(worker.includes('assertTestStoragePath(workerData.filename);assertDatabaseFiles();rows.push(...statement.all(...parameters))'));});
test('address activation and cache publication guard both exact paths immediately before rename',async()=>{const install=await source('address-database-setup.mjs'),postage=await source('postage-reference.mjs');assert.ok(install.includes('assertTestStoragePath(extracted);assertTestStoragePath(destination);await rename(extracted,destination);activated=true;installed=true;'));assert.ok(install.includes('assertTestStoragePath(metaTemp);assertTestStoragePath(metadataPath);await rename(metaTemp,metadataPath)'));assert.ok(install.includes('assertTestStoragePath(partial);assertTestStoragePath(archive);await rename(partial,archive)'));assert.ok(postage.includes('assertTestStoragePath(temp);assertTestStoragePath(filename);await rename(temp,filename)'));});
test('storage reads and normal temporary cleanup use the real guard rather than a fallback stub',async()=>{for(const file of ['address-database-setup.mjs','local-addresses.mjs','local-addresses-worker.mjs','postage-reference.mjs']){const text=await source(file);assert.ok(text.includes("from './test-storage-scope.mjs'"));assert.ok(text.includes('assertTestStoragePath('));assert.doesNotMatch(text,/assertTestStoragePath\s*=\s*\(.*=>\s*true/);}assert.ok((await source('postage-reference.mjs')).includes('try{assertTestStoragePath(temp);await unlink(temp);}catch{}'));});
