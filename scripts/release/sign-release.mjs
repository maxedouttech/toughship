import {createHash,createPrivateKey,createPublicKey,sign} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {lstat,readFile,readdir,realpath,writeFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import path from 'node:path';
import {assertProgramUpdatePath} from '../../lib/cluster-update-journal.mjs';
import {readRunningRelease} from '../../lib/release-compatibility.mjs';
import {canonicalRelease,releaseDigest,releaseFileByteLimit,releaseRelative,RELEASE_LIMITS,verifyReleaseArchive,verifyReleaseManifest,verifyReleaseTree} from '../../lib/release-manifest.mjs';

const run=promisify(execFile),sha=/^[a-f0-9]{64}$/;
const ensure=(condition,message)=>{if(!condition)throw Error(message);};

async function checkedSize(filename,maxBytes){
  await assertProgramUpdatePath(filename);
  const stat=await lstat(filename);
  ensure(stat.isFile()&&stat.size<=maxBytes,'A release input is outside its supported file bounds.');
  return stat.size;
}

async function archiveIdentity(filename){
  const bytes=await checkedSize(filename,RELEASE_LIMITS.archiveBytes);
  let read=0;
  const digest=createHash('sha256');
  for await(const chunk of createReadStream(filename)){
    read+=chunk.length;
    ensure(read<=bytes,'The release archive changed while it was read.');
    digest.update(chunk);
  }
  ensure(read===bytes,'The release archive changed while it was read.');
  return {bytes,sha256:digest.digest('hex')};
}

async function readArchiveChecksums(archivePath){
  ensure(process.platform==='win32','Read the audited Windows archive on the release workstation.');
  const system=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0');
  const script="$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[IO.Compression.ZipFile]::OpenRead($env:SHIPSIMPLE_SIGN_ARCHIVE); try { $matches=@($z.Entries | Where-Object { $_.FullName.Replace('\\','/') -ceq 'ToughShip/SHA256SUMS.txt' }); if($matches.Count -ne 1 -or $matches[0].Length -gt 4194304){throw 'Missing audited checksums'}; $e=$matches[0]; $r=$e.Open(); try { $m=[IO.MemoryStream]::new(); $r.CopyTo($m); [Console]::Write([Convert]::ToBase64String($m.ToArray())); } finally { $r.Dispose(); } } finally { $z.Dispose(); }";
  const {stdout}=await run(path.join(system,'powershell.exe'),['-NoProfile','-NonInteractive','-Command',script],{
    windowsHide:true,timeout:30_000,maxBuffer:6*1024*1024,env:{...process.env,PSModulePath:path.join(system,'Modules'),SHIPSIMPLE_SIGN_ARCHIVE:path.resolve(archivePath)},
  });
  return Buffer.from(stdout.trim(),'base64');
}

async function reviewedFiles(directory,archiveManifest){
  ensure(Buffer.isBuffer(archiveManifest)&&archiveManifest.length>0&&archiveManifest.length<=RELEASE_LIMITS.manifestBytes,'The audited archive checksum list is unavailable.');
  const expected=new Map();
  for(const line of archiveManifest.toString('utf8').replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/)){
    const match=/^([a-f0-9]{64})  (.+)$/.exec(line);
    ensure(match,'The archive checksum list is invalid.');
    const relative=releaseRelative(match[2].replaceAll('\\','/'));
    ensure(!expected.has(relative.toLowerCase()),'The archive checksum list contains duplicate files.');
    expected.set(relative.toLowerCase(),match[1]);
  }
  ensure(!expected.has('sha256sums.txt'),'The archive checksum list includes itself.');
  expected.set('sha256sums.txt',releaseDigest(archiveManifest));
  let total=0;
  const rows=[];
  async function walk(prefix=''){
    for(const name of (await readdir(path.join(directory,prefix))).sort()){
      const relative=releaseRelative(prefix?`${prefix}/${name}`:name),filename=path.join(directory,relative),stat=await lstat(filename);
      ensure(!stat.isSymbolicLink(),'The audited app folder contains a link.');
      if(stat.isDirectory()){await walk(relative);continue;}
      const digest=expected.get(relative.toLowerCase());
      ensure(digest&&stat.isFile()&&stat.size<=releaseFileByteLimit(relative)&&rows.length<RELEASE_LIMITS.files&&(total+=stat.size)<=RELEASE_LIMITS.totalBytes,'The audited app folder contains extra or oversized files.');
      const bytes=await readFile(filename);
      ensure(bytes.length===stat.size&&releaseDigest(bytes)===digest,'An extracted file differs from the audited archive.');
      expected.delete(relative.toLowerCase());
      rows.push({path:relative,bytes:bytes.length,sha256:digest});
    }
  }
  await walk();
  ensure(!expected.size,'The extracted audited app folder is missing files.');
  return rows;
}

export async function signReviewedRelease({archivePath,auditPath,expectedAuditSha256,privateKeyPath,keyId,manifestPath,confirmSameSchema,now=Date.now(),readChecksums=readArchiveChecksums}={}){
  ensure(confirmSameSchema===true,'Confirm this release can use code-only rollback on the unchanged data schema.');
  ensure(/^[A-Za-z0-9._-]{1,80}$/.test(keyId||'')&&sha.test(expectedAuditSha256||''),'Enter the publisher key ID and the checked audit SHA-256.');
  await checkedSize(auditPath,1024*1024);
  const auditBytes=await readFile(auditPath);
  ensure(releaseDigest(auditBytes)===expectedAuditSha256,'The independent audit file differs from the expected SHA-256.');
  const audit=JSON.parse(auditBytes.toString('utf8').replace(/^\uFEFF/,'')),archive=await archiveIdentity(archivePath);
  ensure(audit.format==='shipsimple-independent-release-audit-v1'&&audit.pass===true&&audit.preliminary===false&&audit.productionFilesOnly===true&&audit.safeUniqueWindowsPaths===true&&Array.isArray(audit.blockers)&&!audit.blockers.length&&audit.sha256===archive.sha256&&audit.sizeBytes===archive.bytes&&/^\d+\.\d+\.\d+$/.test(audit.appVersion)&&typeof audit.auditRoot==='string'&&path.isAbsolute(audit.auditRoot),'The final independent audit does not approve this exact archive.');
  const directory=path.resolve(audit.auditRoot,'ToughShip'),output=path.resolve(manifestPath);
  await assertProgramUpdatePath(directory);
  await assertProgramUpdatePath(output);
  const relative=path.relative(directory,output);
  ensure(relative.startsWith('..'+path.sep)||path.isAbsolute(relative),'Save the detached manifest outside the audited app folder.');
  const root=await realpath(directory),files=await reviewedFiles(root,await readChecksums(archivePath));
  ensure(files.length===audit.totalFiles,'The audited app file count differs from the independent audit.');
  const release=await readRunningRelease({root,version:audit.appVersion});
  const manifest={format:'shipsimple-signed-release-v1',release,createdAt:now,expiresAt:now+30*86400000,archive,files,dataSchema:1,rollbackSchema:1};
  await checkedSize(privateKeyPath,32768);
  const privateKey=createPrivateKey(await readFile(privateKeyPath));
  ensure(privateKey.asymmetricKeyType==='ed25519','The publisher key must be Ed25519.');
  const publicKey=createPublicKey(privateKey),pem=publicKey.export({type:'spki',format:'pem'});
  const signature=sign(null,Buffer.from(JSON.stringify(canonicalRelease(manifest))),privateKey).toString('base64');
  const bytes=Buffer.from(JSON.stringify({keyId,manifest,signature}));
  const checked=verifyReleaseManifest(bytes,{trustedKeys:{[keyId]:pem},now});
  await verifyReleaseArchive(archivePath,checked);
  await verifyReleaseTree(root,checked);
  await writeFile(output,bytes,{flag:'wx',mode:0o600});
  return {format:'shipsimple-signed-release-output-v1',release,manifestSha256:checked.digest,archiveSha256:archive.sha256,publisherTrust:{format:'shipsimple-publisher-trust-v1',keys:[{id:keyId,pem,sha256:releaseDigest(publicKey.export({type:'spki',format:'der'}))}]},applicationAuthenticodeVerified:false};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const [archivePath,auditPath,expectedAuditSha256,privateKeyPath,keyId,manifestPath,confirmation]=process.argv.slice(2);
    ensure(manifestPath&&confirmation==='--same-schema-code-only-rollback','Usage: node sign-release.mjs ARCHIVE FINAL_AUDIT AUDIT_SHA256 PRIVATE_KEY KEY_ID MANIFEST_OUT --same-schema-code-only-rollback');
    const result=await signReviewedRelease({archivePath,auditPath,expectedAuditSha256,privateKeyPath,keyId,manifestPath,confirmSameSchema:true});
    console.log(JSON.stringify(result));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
