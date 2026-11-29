#!/usr/bin/env node
/**
 * ShipSimple Release Preflight & Deployment Readiness Checker.
 * Verifies version alignment, release-content completeness, runtime Authenticode signature,
 * syntax across all production .mjs files, and (with --archive) full SHA256SUMS verification.
 */
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {existsSync,lstatSync,mkdtempSync,readdirSync,readFileSync,rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const __dirname=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(__dirname,'..','..');

const args=process.argv.slice(2);
const jsonMode=args.includes('--json');
const archiveIdx=args.indexOf('--archive');
const archivePath=archiveIdx>=0?path.resolve(args[archiveIdx+1]||''):null;

const checks=[];
function record(name,pass,detail){
  checks.push({name,pass:Boolean(pass),detail});
}

function sha256File(filePath){
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function walkFiles(dir,predicate){
  const results=[];
  const stack=[dir];
  while(stack.length){
    const current=stack.pop();
    for(const entry of readdirSync(current,{withFileTypes:true})){
      const full=path.join(current,entry.name);
      if(entry.isSymbolicLink())throw new Error(`Unexpected symlink in production tree: ${full}`);
      if(entry.isDirectory())stack.push(full);
      else if(!predicate||predicate(full))results.push(full);
    }
  }
  return results.sort();
}

// 1. Version & release-doc alignment
let version='';
try{
  const pkg=JSON.parse(readFileSync(path.join(root,'package.json'),'utf8'));
  version=pkg.version;
  const appVerText=readFileSync(path.join(root,'lib','app-version.mjs'),'utf8');
  const match=/APP_VERSION\s*=\s*['"]([^'"]+)['"]/.exec(appVerText);
  const appVer=match?.[1]||'';
  const hasDeps=Boolean(pkg.dependencies&&Object.keys(pkg.dependencies).length);
  const featuresDoc=path.join(root,'docs',`Counter-Features-${version}.md`);
  const validationDoc=path.join(root,'docs',`Validation-Report-${version}.md`);
  const verificationJson=path.join(root,'docs','implementation',`Software-Verification-${version}.json`);
  const missingDocs=[featuresDoc,validationDoc,verificationJson].filter(f=>!existsSync(f));
  let verJsonOk=false;
  if(existsSync(verificationJson)){
    const parsed=JSON.parse(readFileSync(verificationJson,'utf8'));
    verJsonOk=parsed.version===version;
  }
  const ok=/^\d+\.\d+\.\d+$/.test(version)&&appVer===version&&!hasDeps&&!missingDocs.length&&verJsonOk;
  record('version_and_docs',ok,{version,appVersion:appVer,zeroDependencies:!hasDeps,missingDocs:missingDocs.map(f=>path.relative(root,f)),verificationVersionMatch:verJsonOk});
}catch(error){
  record('version_and_docs',false,{error:error.message});
}

// 2. Bundled runtime signature & version
const runtimeExe=path.join(root,'runtime','node.exe');
try{
  if(!existsSync(runtimeExe))throw new Error('runtime/node.exe is missing');
  const nodeVer=execFileSync(runtimeExe,['-v'],{encoding:'utf8'}).trim();
  let signatureStatus='skipped_non_windows';
  let publisher='';
  if(process.platform==='win32'){
    const out=execFileSync('powershell.exe',[
      '-NoProfile','-NonInteractive','-Command',
      `$s = Get-AuthenticodeSignature -LiteralPath '${runtimeExe.replaceAll("'","''")}'; [pscustomobject]@{Status=$s.Status.ToString();Subject=$s.SignerCertificate.Subject} | ConvertTo-Json -Compress`,
    ],{encoding:'utf8'}).trim();
    const parsed=JSON.parse(out);
    signatureStatus=parsed.Status;
    publisher=parsed.Subject||'';
  }
  const major=Number(nodeVer.replace(/^v/,'').split('.')[0]);
  const sigOk=process.platform!=='win32'||(signatureStatus==='Valid'&&publisher.includes('OpenJS Foundation'));
  record('runtime_signature',major>=22&&sigOk,{nodeVersion:nodeVer,signatureStatus,publisher});
}catch(error){
  record('runtime_signature',false,{error:error.message});
}

// 3. Release content policy completeness & no symlinks
try{
  const policy=JSON.parse(readFileSync(path.join(root,'scripts','release','release-content.json'),'utf8'));
  const missing=[];
  for(const f of policy.files||[])if(!existsSync(path.join(root,f)))missing.push(f);
  for(const f of policy.helperFiles||[])if(!existsSync(path.join(root,'browser-helper',f)))missing.push('browser-helper/'+f);
  for(const f of policy.documentation||[]){
    const resolved=f.replace('{version}',version);
    if(!existsSync(path.join(root,'docs',resolved)))missing.push('docs/'+resolved);
  }
  let treeFileCount=0;
  for(const tree of policy.trees||[]){
    const dir=path.join(root,tree);
    if(!existsSync(dir)||lstatSync(dir).isSymbolicLink())missing.push(tree);
    else treeFileCount+=walkFiles(dir).length;
  }
  record('release_policy',policy.format==='shipsimple-release-content-v1'&&!missing.length,{treeFileCount,missing});
}catch(error){
  record('release_policy',false,{error:error.message});
}

// 4. Syntax check every production .mjs file
try{
  const targets=[path.join(root,'server.mjs')];
  for(const tree of ['lib','dist','windows']){
    targets.push(...walkFiles(path.join(root,tree),f=>f.endsWith('.mjs')));
  }
  const failures=[];
  for(const file of targets){
    try{
      execFileSync(existsSync(runtimeExe)?runtimeExe:process.execPath,['--check',file],{stdio:'pipe'});
    }catch(err){
      failures.push({file:path.relative(root,file),error:String(err.stderr||err.message).trim().slice(0,200)});
    }
  }
  record('production_syntax',failures.length===0,{checkedFiles:targets.length,failures});
}catch(error){
  record('production_syntax',false,{error:error.message});
}

// 5. Optional packaged archive verification (--archive)
if(archivePath){
  let tempDir=null;
  try{
    if(!existsSync(archivePath))throw new Error(`Archive not found: ${archivePath}`);
    const actualSha=sha256File(archivePath);
    const sidecarPath=archivePath+'.sha256';
    let sidecarMatch=false;
    if(existsSync(sidecarPath)){
      const sidecar=readFileSync(sidecarPath,'utf8').trim().split(/\s+/)[0].toLowerCase();
      sidecarMatch=sidecar===actualSha;
    }
    tempDir=mkdtempSync(path.join(os.tmpdir(),'shipsimple-preflight-'));
    execFileSync('powershell.exe',[
      '-NoProfile','-NonInteractive','-Command',
      `$ProgressPreference='SilentlyContinue'; Expand-Archive -LiteralPath '${archivePath.replaceAll("'","''")}' -DestinationPath '${tempDir.replaceAll("'","''")}' -Force`,
    ],{stdio:'pipe'});
    const pkgRoot=path.join(tempDir,'ShipSimple');
    const sumsPath=path.join(pkgRoot,'SHA256SUMS.txt');
    const lines=readFileSync(sumsPath,'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).filter(Boolean);
    const mismatches=[];
    for(const line of lines){
      const match=/^([a-f0-9]{64})\s+(.+)$/i.exec(line);
      if(!match){mismatches.push(`Invalid SHA256SUMS line: ${line}`);continue;}
      const expected=match[1].toLowerCase(),rel=match[2].trim();
      const target=path.join(pkgRoot,rel);
      if(!existsSync(target)){mismatches.push(`Missing file: ${rel}`);continue;}
      if(sha256File(target)!==expected)mismatches.push(`Hash mismatch: ${rel}`);
    }
    record('archive_integrity',sidecarMatch&&mismatches.length===0&&lines.length>0,{
      archive:path.basename(archivePath),
      sha256:actualSha,
      sidecarMatch,
      verifiedFiles:lines.length,
      mismatches:mismatches.slice(0,20),
    });
  }catch(error){
    record('archive_integrity',false,{error:error.message});
  }finally{
    if(tempDir)rmSync(tempDir,{recursive:true,force:true});
  }
}

const allPassed=checks.every(c=>c.pass);
const report={format:'shipsimple-preflight-v1',version,passed:allPassed,checkedAt:new Date().toISOString(),checks};

if(jsonMode){
  console.log(JSON.stringify(report,null,2));
}else{
  console.log(`ShipSimple ${version||'(unknown)'} Deployment Preflight`);
  console.log('='.repeat(48));
  for(const c of checks){
    console.log(`${c.pass?'[PASS]':'[FAIL]'} ${c.name}: ${JSON.stringify(c.detail)}`);
  }
  console.log('='.repeat(48));
  console.log(allPassed?'RESULT: ALL PREFLIGHT CHECKS PASSED':'RESULT: PREFLIGHT FAILED');
}
process.exitCode=allPassed?0:1;
