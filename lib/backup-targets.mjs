import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {lstat,readdir,unlink} from 'node:fs/promises';
import path from 'node:path';

export const BACKUP_FILE_RE=/^(?:ToughShip|ShipSimple)-[0-9TZ-]+-[a-f0-9-]{36}\.shipbackup$/;
export const BACKUP_SIDECAR_RE=/^(?:ToughShip|ShipSimple)-[0-9TZ-]+-[a-f0-9-]{36}\.shipbackup\.sha256$/;
export const DEFAULT_SECOND_COPY_RETENTION=30;
export const MIN_SECOND_COPY_RETENTION=5;
export const MAX_SECOND_COPY_RETENTION=365;

// Keep existing and new files in one timeline. Break ties by the full name
// so a rescue cursor can distinguish two copies of the same dated file.
export function compareRecoveryFilenames(a,b){
  const left=a.slice(a.indexOf('-')),right=b.slice(b.indexOf('-'));
  if(left!==right)return left<right?-1:1;
  return a===b?0:a<b?-1:1;
}

export function isDedicatedBackupEntry(filename){
  return BACKUP_FILE_RE.test(filename)||BACKUP_SIDECAR_RE.test(filename);
}

export function normalizeRetentionCount(value,fallback=DEFAULT_SECOND_COPY_RETENTION){
  if(value===undefined||value===null||value==='')return fallback;
  const parsed=Number(value);
  if(!Number.isInteger(parsed))return fallback;
  if(parsed===0)return 0; // 0 = keep all copies
  if(parsed<MIN_SECOND_COPY_RETENTION)return MIN_SECOND_COPY_RETENTION;
  if(parsed>MAX_SECOND_COPY_RETENTION)return MAX_SECOND_COPY_RETENTION;
  return parsed;
}

function sameOrNested(a,b){
  if(!a||!b)return false;
  const left=path.resolve(a).toLowerCase();
  const right=path.resolve(b).toLowerCase();
  return left===right||left.startsWith(right+path.sep)||right.startsWith(left+path.sep);
}

function defaultProbeWindowsDrives(){
  if(process.platform!=='win32')return [];
  try{
    const out=execFileSync('powershell.exe',[
      '-NoLogo','-NoProfile','-NonInteractive','-Command',
      "[IO.DriveInfo]::GetDrives() | Where-Object { $_.IsReady -and $_.DriveType -eq 'Removable' } | ForEach-Object { [pscustomobject]@{ Name=$_.Name; Label=$_.VolumeLabel; FreeGB=[math]::Round($_.AvailableFreeSpace/1GB,1) } } | ConvertTo-Json -Compress",
    ],{encoding:'utf8',timeout:2500,windowsHide:true}).trim();
    if(!out)return [];
    const parsed=JSON.parse(out);
    return Array.isArray(parsed)?parsed:[parsed];
  }catch{
    return [];
  }
}

export function discoverBackupTargets({
  env=process.env,
  platform=process.platform,
  exists=existsSync,
  probeDrives=defaultProbeWindowsDrives,
  primaryFolder='',
}={}){
  const targets=[];
  const seen=new Set();
  const add=entry=>{
    if(!entry?.path)return;
    const key=path.resolve(entry.path).toLowerCase();
    if(seen.has(key))return;
    if(primaryFolder&&sameOrNested(entry.path,primaryFolder))return;
    seen.add(key);
    targets.push(entry);
  };

  if(platform==='win32'){
    for(const drive of probeDrives()||[]){
      const root=String(drive?.Name||'').trim();
      if(!root)continue;
      const letter=root.replace(/\\+$/,'');
      const volLabel=String(drive?.Label||'').trim();
      const freeInfo=Number.isFinite(Number(drive?.FreeGB))?` · ${Number(drive.FreeGB)} GB free`:'';
      add({
        id:`usb-${letter.replace(':','').toLowerCase()}`,
        kind:'usb',
        label:volLabel?`USB Drive (${letter} ${volLabel})`:`USB Drive (${letter})`,
        detail:`Removable drive${freeInfo} — protects against store PC failure`,
        path:path.join(root,'ToughShip Backups'),
        recommended:true,
      });
    }
  }

  const profile=env.USERPROFILE||env.HOME||'';
  const cloudCandidates=[
    {id:'onedrive-commercial',kind:'cloud',label:'OneDrive (Business)',dir:env.OneDriveCommercial,detail:'Automatically syncs encrypted copies off this PC'},
    {id:'onedrive',kind:'cloud',label:'OneDrive',dir:env.OneDrive||env.OneDriveConsumer||(profile?path.join(profile,'OneDrive'):''),detail:'Automatically syncs encrypted copies off this PC'},
    {id:'google-drive',kind:'cloud',label:'Google Drive',dir:profile?path.join(profile,'Google Drive'):'',detail:'Encrypted offsite sync via Google Drive'},
    {id:'google-drive-g',kind:'cloud',label:'Google Drive (G:)',dir:platform==='win32'?'G:\\My Drive':'',detail:'Encrypted offsite sync via Google Drive'},
    {id:'dropbox',kind:'cloud',label:'Dropbox',dir:profile?path.join(profile,'Dropbox'):'',detail:'Encrypted offsite sync via Dropbox'},
  ];

  for(const candidate of cloudCandidates){
    if(!candidate.dir)continue;
    let present=false;
    try{present=Boolean(exists(candidate.dir));}catch{present=false;}
    if(!present)continue;
    add({
      id:candidate.id,
      kind:candidate.kind,
      label:candidate.label,
      detail:candidate.detail,
      path:path.join(candidate.dir,'ToughShip Backups'),
      recommended:true,
    });
  }

  return targets;
}

export async function pruneSecondaryBackups({folder,keepCount=DEFAULT_SECOND_COPY_RETENTION,protectedFilename=''}={}){
  const limit=normalizeRetentionCount(keepCount,DEFAULT_SECOND_COPY_RETENTION);
  if(!folder||limit===0)return {pruned:[],kept:0};
  const entries=await readdir(folder,{withFileTypes:true});
  const backupFiles=entries
    .filter(entry=>entry.isFile()&&BACKUP_FILE_RE.test(entry.name))
    .map(entry=>entry.name)
    .sort((a,b)=>compareRecoveryFilenames(b,a));

  if(backupFiles.length<=limit){
    return {pruned:[],kept:backupFiles.length};
  }

  const keepSet=new Set(backupFiles.slice(0,limit));
  if(protectedFilename&&BACKUP_FILE_RE.test(protectedFilename)){
    keepSet.add(protectedFilename);
  }

  const pruned=[];
  for(const name of backupFiles){
    if(keepSet.has(name))continue;
    const fullPath=path.join(folder,name);
    const info=await lstat(fullPath).catch(()=>null);
    if(!info||!info.isFile()||info.isSymbolicLink())continue;
    await unlink(fullPath);
    pruned.push(name);
    const sidecar=path.join(folder,`${name}.sha256`);
    const sidecarInfo=await lstat(sidecar).catch(()=>null);
    if(sidecarInfo&&sidecarInfo.isFile()&&!sidecarInfo.isSymbolicLink()){
      await unlink(sidecar).catch(()=>{});
    }
  }
  return {pruned,kept:keepSet.size};
}
