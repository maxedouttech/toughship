import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {execFile} from 'node:child_process';
import {mkdir,mkdtemp,readFile,rm,truncate,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {promisify} from 'node:util';
import path from 'node:path';
import {signReviewedRelease} from '../scripts/release/sign-release.mjs';
import {checkSignedRelease} from '../scripts/release/verify-signed-release.mjs';
import {releaseDigest,releaseFileByteLimit,releaseRelative,RELEASE_LIMITS} from '../lib/release-manifest.mjs';
import {readRunningRelease} from '../lib/release-compatibility.mjs';
import {releaseFixture} from './cluster-update-r04-fixture.mjs';

test('the Windows runtime exception applies to the exact supported file only',()=>{
  assert.equal(releaseFileByteLimit('runtime/node.exe'),RELEASE_LIMITS.runtimeBytes);
  assert.equal(releaseFileByteLimit('lib/node.exe'),RELEASE_LIMITS.fileBytes);
  assert.equal(releaseFileByteLimit('runtime/node.exe.extra'),RELEASE_LIMITS.fileBytes);
});

test('scoped vendor license names are allowed while unsafe Windows paths are rejected',()=>{
  const vendorLicense='lib/mailbox-forms-vendor/node_modules_@cantoo_pdf-lib-LICENSE.md';
  assert.equal(releaseRelative(vendorLicense),vendorLicense);
  for(const unsafe of ['../@vendor','lib/@vendor.','lib/CON.@vendor','lib/@vendor:stream','lib\\@vendor']){
    assert.throws(()=>releaseRelative(unsafe),{code:'RELEASE_PATH_INVALID'});
  }
});

test('the publisher signs only an approved matching Windows archive and separate public trust verifies its large runtime', {skip:process.platform!=='win32'},async t=>{
  const root=await mkdtemp(path.join(tmpdir(),'shipsimple-release-signing-'));
  t.after(async()=>{assert.equal(path.dirname(path.resolve(root)),path.resolve(tmpdir()));assert.match(path.basename(root),/^shipsimple-release-signing-/);await rm(root,{recursive:true,force:true});});
  const extractedDirectory=path.join(root,'ShipSimple'),runtime=path.join(extractedDirectory,'runtime','node.exe');
  await releaseFixture(extractedDirectory);
  await mkdir(path.dirname(runtime));
  await writeFile(runtime,'SYNTHETIC runtime bytes');
  await truncate(runtime,65*1024*1024);
  const vendorLicense='lib/mailbox-forms-vendor/node_modules_@cantoo_pdf-lib-LICENSE.md';
  await mkdir(path.join(extractedDirectory,path.dirname(vendorLicense)));
  await writeFile(path.join(extractedDirectory,vendorLicense),'SYNTHETIC scoped vendor license');
  const release=await readRunningRelease({root:extractedDirectory,version:'9.4.1'});
  const relative=['server.mjs','package.json','lib/app-version.mjs','dist/index.html','windows/launcher.mjs','runtime/node.exe',vendorLicense];
  const sums=await Promise.all(relative.map(async name=>`${releaseDigest(await readFile(path.join(extractedDirectory,name)))}  ${name.replaceAll('/','\\')}`));
  await writeFile(path.join(extractedDirectory,'SHA256SUMS.txt'),'\uFEFF'+sums.join('\r\n')+'\r\n');
  const archivePath=path.join(root,'audited.zip'),auditPath=path.join(root,'audit.json'),manifestPath=path.join(root,'signed.json'),publisherTrustPath=path.join(root,'trusted-publisher.json'),privateKeyPath=path.join(root,'private-key.pem');
  const system=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0');
  await promisify(execFile)(path.join(system,'powershell.exe'),['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; Compress-Archive -LiteralPath $env:SHIPSIMPLE_TEST_ARCHIVE_ROOT -DestinationPath $env:SHIPSIMPLE_TEST_ARCHIVE_FILE"],{windowsHide:true,timeout:30_000,env:{...process.env,SHIPSIMPLE_TEST_ARCHIVE_ROOT:extractedDirectory,SHIPSIMPLE_TEST_ARCHIVE_FILE:archivePath}});
  const archive=await readFile(archivePath),audit=JSON.stringify({format:'shipsimple-independent-release-audit-v1',pass:true,preliminary:false,productionFilesOnly:true,safeUniqueWindowsPaths:true,blockers:[],sha256:releaseDigest(archive),sizeBytes:archive.length,appVersion:release.version,auditRoot:root,totalFiles:relative.length+1});
  await writeFile(auditPath,audit);
  await writeFile(privateKeyPath,generateKeyPairSync('ed25519').privateKey.export({type:'pkcs8',format:'pem'}));
  const input={archivePath,auditPath,expectedAuditSha256:releaseDigest(audit),privateKeyPath,keyId:'synthetic-release-operator',manifestPath,confirmSameSchema:true};
  await assert.rejects(signReviewedRelease({...input,confirmSameSchema:false}),/unchanged data schema/);
  await assert.rejects(signReviewedRelease({...input,expectedAuditSha256:'0'.repeat(64)}),/differs from the expected SHA-256/);
  const signed=await signReviewedRelease(input);
  await writeFile(publisherTrustPath,JSON.stringify(signed.publisherTrust));
  assert.deepEqual(signed.release,release);
  assert.doesNotMatch(JSON.stringify(signed),/PRIVATE KEY/);
  const checked=await checkSignedRelease({manifestPath,publisherTrustPath,archivePath,extractedDirectory});
  assert.equal(checked.manifestSha256,signed.manifestSha256);
  assert.equal(checked.applicationManifestSignatureVerified,true);
  assert.equal(checked.applicationAuthenticodeVerified,false);
  assert.equal(checked.executed,false);
  await writeFile(path.join(extractedDirectory,'dist/index.html'),'Altered after independent audit');
  await assert.rejects(signReviewedRelease({...input,manifestPath:path.join(root,'changed.json')}),/differs from the audited archive/);
  await assert.rejects(checkSignedRelease({manifestPath,publisherTrustPath,archivePath,extractedDirectory}),{code:'RELEASE_TREE_CHANGED'});
});
