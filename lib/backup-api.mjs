import {RecoveryKitError} from './recovery-kit.mjs';
import {BackupError} from './backups.mjs';
import {OffsiteBackupError} from './offsite-backup.mjs';

const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));};

// Capture the actual employee and owner lease before lazy store initialization or
// request-body awaits. The view inherits live session values rather than copies.
export function backupRequestSession({session,security,employeeNow}={}){
  if(!session||!security||typeof employeeNow!=='function')throw TypeError('Backup requests need current owner and employee checks.');
  const fingerprint=()=>{security.requireManager(session);const who=employeeNow();if(who&&typeof who.then==='function'){who.catch?.(()=>{});throw new BackupError('RECOVERY_OWNER_REQUIRED','The owner check must finish before opening backup tools.',401);}return JSON.stringify([session.id,session.managerLeaseId,session.managerCredentialEpoch,who?.kind,who?.staffId,who?.name,who?.role,who?.signedInAt,who?.authGeneration]);},first=fingerprint(),view=Object.create(session);
  Object.defineProperty(view,'backupEmployeeNow',{value:employeeNow});Object.defineProperty(view,'backupRequestCheckNow',{value:()=>{if(fingerprint()!==first)throw new BackupError('RECOVERY_OWNER_CHANGED','The owner or employee changed while backup tools were opening. Reopen them with your name.',401);return true;}});return view;
}

/** The parent API owns host/origin/CSRF and bounded body parsing. Every route,
 * including the encrypted download, independently requires manager access. */
export function createBackupApi({backups,security}={}) {
  if(!backups||!security)throw new Error('Backup routes require backup storage and manager security.');
  return {
    async handle(req,res,url,session,payload) {
      const route=url.pathname;
      if(!route.startsWith('/api/backups/'))return false;
      security.requireManager(session);
      const ownerBinding=()=>{session.backupRequestCheckNow?.();security.requireManager(session);const who=typeof session?.backupEmployeeNow==='function'?session.backupEmployeeNow():typeof session?.inventoryEmployeeNow==='function'?session.inventoryEmployeeNow():session?.counterActor;if(who&&typeof who.then==='function'){who.catch?.(()=>{});throw new BackupError('RECOVERY_OWNER_REQUIRED','Reopen owner backup tools before continuing.',401);}return JSON.stringify([session?.id,session?.managerLeaseId,session?.managerCredentialEpoch,who?.kind,who?.staffId,who?.name,who?.role,who?.signedInAt,who?.authGeneration]);},binding=ownerBinding();
      const authorizeNow=()=>{security.requireManager(session);if(ownerBinding()!==binding)throw new BackupError('RECOVERY_OWNER_CHANGED','Owner or employee access changed. Reopen backup tools before continuing.',401);},access={authorizeNow,authorizationKey:binding};
      try {
        if(req.method==='GET'&&route==='/api/backups/status'){const result=await backups.status();authorizeNow();json(res,200,result);return true;}
        if(req.method==='GET'&&route==='/api/backups/suggested-targets'){const result=typeof backups.suggestedTargets==='function'?await backups.suggestedTargets(undefined,access):{targets:[]};authorizeNow();json(res,200,result);return true;}
        if(req.method==='GET'&&route==='/api/backups/offsite/status'){if(typeof backups.offsiteStatus!=='function')throw new BackupError('BACKUP_UNAVAILABLE','Offsite copies work in the installed Windows counter.',409);const result=await backups.offsiteStatus(undefined,access);authorizeNow();json(res,200,result);return true;}
        const capacityReceipt=route.match(/^\/api\/backups\/capacity\/requests\/([a-f0-9-]{36})$/);if(req.method==='GET'&&capacityReceipt){const result=await backups.capacityMeasurementReceipt(capacityReceipt[1],access);authorizeNow();json(res,200,result);return true;}
        if(req.method==='GET'&&route==='/api/backups/capacity'){const result=await backups.capacityStatus(undefined,access);authorizeNow();json(res,200,result);return true;}
        if(req.method==='GET'&&route==='/api/backups/recovery/status'){if(typeof backups.recoveryStatus!=='function')throw new BackupError('BACKUP_UNAVAILABLE','Recovery kits work in the installed Windows counter.',409);const result=await backups.recoveryStatus(undefined,access);authorizeNow();json(res,200,result);return true;}
        if(req.method==='GET'&&route==='/api/backups/recovery-kit'){if(typeof backups.recoveryKit!=='function')throw new BackupError('BACKUP_UNAVAILABLE','Recovery kits work in the installed Windows counter.',409);const result=await backups.recoveryKit(undefined,access);authorizeNow();res.writeHead(200,{'Content-Type':'application/zip','Content-Disposition':`attachment; filename="${result.filename}"`,'Content-Length':result.bytes.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(result.bytes);return true;}
        const drillReceipt=route.match(/^\/api\/backups\/recovery-drills\/receipts\/([a-f0-9-]{36})$/i);if(req.method==='GET'&&drillReceipt){const result=await backups.recoveryDrillReceipt(drillReceipt[1],access);authorizeNow();json(res,200,result);return true;}
        const download=route.match(/^\/api\/backups\/([a-f0-9-]{36})\/download$/);
        if(req.method==='GET'&&download){if(typeof backups.download!=='function')throw new BackupError('BACKUP_UNAVAILABLE','Use the installed Windows counter to download backups.',409);const result=await backups.download(download[1]);authorizeNow();res.writeHead(200,{'Content-Type':'application/vnd.shipsimple.backup+json','Content-Disposition':`attachment; filename="${result.filename}"`,'Content-Length':result.bytes.length,'Cache-Control':'no-store'});res.end(result.bytes);return true;}
        if(req.method!=='POST'){json(res,404,{code:'BACKUP_ACTION_NOT_FOUND',error:'That backup action is not available.'});return true;}
        const methods={'/api/backups/capacity/measure':'measureCapacity','/api/backups/setup':'setup','/api/backups/create':'create','/api/backups/inspect':'inspect','/api/backups/restore':'stageRestore','/api/backups/copy-settings':'configureCopy','/api/backups/copy':'copyLatest','/api/backups/offsite/settings':'configureOffsite','/api/backups/offsite/copy':'copyOffsite','/api/backups/test-recovery':'testRecovery','/api/backups/recovery-source':'recoverySource','/api/backups/recovery-drills':'recordRecoveryDrill'};
        const method=methods[route];if(!method){json(res,404,{code:'BACKUP_ACTION_NOT_FOUND',error:'That backup action is not available.'});return true;}
        if(typeof backups[method]!=='function')throw new BackupError('BACKUP_UNAVAILABLE','Use the installed Windows counter to back up or recover local records.',409);
        security.rateLimit?.(session,`backups:${method}`,{limit:['inspect','stageRestore','testRecovery'].includes(method)?8:20,windowMs:15*60*1000});
        const result=await backups[method](payload,access);authorizeNow();json(res,200,result);return true;
      } catch(error) {
        if(!(error instanceof BackupError)&&!(error instanceof RecoveryKitError)&&!(error instanceof OffsiteBackupError)&&!['CapacityError','RecordHistoryError'].includes(error.name))throw error;
        json(res,error.status,{code:error.code,error:error.message});return true;
      }
    },
  };
}
